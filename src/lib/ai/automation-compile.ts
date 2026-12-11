import { Output, generateText } from "ai"
import { z } from "zod"
import {
  AUTOMATION_ACTIONS,
  AUTOMATION_FIELDS,
  AUTOMATION_TRIGGERS,
  automationDefinitionSchema,
  describeDefinition,
  type AutomationDefinition,
} from "@/lib/ai/automations"
import type { Locale } from "@/lib/user-prefs"
import { getChatModel } from "@/server/ai/model"

export const compileRequestSchema = z.object({
  text: z.string().trim().min(10).max(1200),
  scope: z.enum(["tenant", "user"]),
})

export type CompileRequest = z.infer<typeof compileRequestSchema>

const modelOutputSchema = z.object({
  name: z.string().trim().min(3).max(120),
  definition: automationDefinitionSchema,
})

const LOCALE_NAMES: Record<Locale, string> = {
  "pt-BR": "português do Brasil",
  "de-DE": "alemão",
  en: "inglês",
}

function buildSystemPrompt(locale: Locale): string {
  return [
    "Você transforma um pedido em português em uma regra estruturada do Orbit CRM.",
    "Use SOMENTE o catálogo abaixo. Não invente gatilho, campo ou ação.",
    "Se o pedido não couber no catálogo, devolva a regra mais próxima possível usando apenas itens do catálogo.",
    `O nome da regra deve estar em ${LOCALE_NAMES[locale]}, curto e específico.`,
    "",
    `Gatilhos: ${JSON.stringify(AUTOMATION_TRIGGERS)}`,
    `Campos por gatilho: ${JSON.stringify(AUTOMATION_FIELDS)}`,
    `Ações: ${JSON.stringify(AUTOMATION_ACTIONS)}`,
    "",
    "Condições usam { field, op, value } com op em eq, neq, gt, lt, gte, lte, in, is_null, not_null, contains, not_contains.",
    "Ações usam { action, params }. Para create_task inclua name e, se fizer sentido, due_in_days.",
    "create_task exige project_id no params quando a entidade da regra não for tarefa nem projeto (fatura, lead, ticket e contrato não têm projeto).",
    "change_lead_stage exige status_id (o id da etapa do funil), nunca o nome da etapa.",
    "assign_ticket exige assignee_id (o id da pessoa).",
  ].join("\n")
}

export type CompileResult = {
  name: string
  definition: AutomationDefinition
  canonical: string
  explanation: string
  model: string
  inputTokens: number
  outputTokens: number
  providerMetadata: unknown
}

/**
 * A linguagem natural entra uma vez e sai como DSL validada. O texto que a
 * pessoa lê (`canonical`/`explanation`) é gerado pelo servidor, nunca pelo
 * modelo — assim não há número nem link inventado na revisão.
 */
export async function compileDefinition(input: {
  text: string
  scope: "tenant" | "user"
  locale: Locale
}): Promise<CompileResult> {
  const result = await generateText({
    model: getChatModel("briefing"),
    system: buildSystemPrompt(input.locale),
    prompt: input.text,
    output: Output.object({ schema: modelOutputSchema }),
    maxOutputTokens: 600,
    maxRetries: 1,
  })

  if (!result.output) {
    throw new Error("A IA não devolveu uma regra válida.")
  }

  const canonical = describeDefinition(result.output.definition)

  return {
    name: result.output.name,
    definition: result.output.definition,
    canonical,
    explanation: canonical,
    model: result.response.modelId,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    providerMetadata: result.providerMetadata,
  }
}
