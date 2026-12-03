import { generateText } from "ai"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { AiError, getChatModel, getSeoModelId } from "@/server/ai/model"
import { checkAiBudget, recordAiUsage } from "@/server/ai/usage"
import type { SeoAuditResult } from "./audit"
import { UserFacingError } from "@/lib/errors"
import { logger } from "@/lib/logger"

export class SeoAiError extends UserFacingError {}

const SYSTEM_PROMPT =
  "Você é um consultor sênior de SEO técnico e de conteúdo. Responda em português do Brasil, com foco em ações práticas e priorizadas."

/** Contexto do usuário que pediu o resumo (caminho de request, client SSR). */
export type SeoAiContext = {
  supabase: SupabaseClient<Database>
  tenantId: string
  userId: string
}

export async function generateSeoAiSummary(
  result: SeoAuditResult,
  context: SeoAiContext,
): Promise<string> {
  let model
  try {
    model = getChatModel()
  } catch (error) {
    if (error instanceof AiError) {
      logger.warn("seo.ai_summary_unavailable", { error: error.message })
      throw new SeoAiError("O resumo com IA não está disponível no momento.")
    }
    throw error
  }

  const budget = await checkAiBudget(context.tenantId, context.supabase)
  if (budget.state === "blocked") {
    logger.warn("seo.ai_summary_budget_blocked", {
      tenant_id: context.tenantId,
    })
    throw new SeoAiError("O resumo com IA não está disponível no momento.")
  }

  const issues = result.checks
    .filter((check) => check.status !== "pass")
    .map(
      (check) =>
        `- [${check.severity}/${check.status}] ${check.label}: ${check.message}`,
    )
    .join("\n")

  const prompt = [
    `Site auditado: ${result.finalUrl}`,
    `Score: ${result.summary.score}/100`,
    `Verificações: ${result.summary.checksTotal} (${result.summary.passed} aprovadas, ${result.summary.warnings} avisos, ${result.summary.failed} falhas)`,
    "",
    "Problemas encontrados:",
    issues || "Nenhum problema encontrado.",
    "",
    "Escreva um resumo em português do Brasil, em 3 parágrafos curtos:",
    "1) diagnóstico geral do estado do site;",
    "2) as prioridades de correção, citando os problemas mais graves;",
    "3) próximos passos práticos.",
    "Não invente dados que não estão no relatório. Seja direto e técnico, sem saudação.",
  ].join("\n")

  let text: string
  let usage: { inputTokens?: number; outputTokens?: number } = {}
  let providerMetadata: unknown
  try {
    const response = await generateText({
      model,
      system: SYSTEM_PROMPT,
      prompt,
      temperature: 0.3,
      maxOutputTokens: 450,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(8_000),
    })
    text = response.text
    usage = response.usage
    providerMetadata = response.providerMetadata
  } catch {
    throw new SeoAiError("O provedor de IA não conseguiu gerar o resumo.")
  }

  await recordAiUsage({
    supabase: context.supabase,
    tenantId: context.tenantId,
    userId: context.userId,
    purpose: "seo",
    model: getSeoModelId(),
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    providerMetadata,
  })

  const summary = text.trim()
  if (!summary) {
    throw new SeoAiError("O provedor de IA retornou um resumo vazio.")
  }

  return summary
}
