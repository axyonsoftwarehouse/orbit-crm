"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import {
  AUTOMATION_LIMITS,
  REVERSIBLE_ACTIONS,
  automationDefinitionSchema,
} from "@/lib/ai/automations"
import type { AutomationMode } from "@/lib/ai/automations"
import { getUser } from "@/lib/auth"
import { dbError } from "@/lib/db-error"
import { createClient } from "@/lib/supabase/server"
import { getActiveMembership } from "@/lib/tenant"
import { EXECUTORS, type ExecutorInput } from "@/server/automations/executors"
import type {
  AutomationRecord,
  AutomationValue,
} from "@/server/automations/engine"
import {
  countActiveRules,
  getRule,
  getSuggestion,
  isAutomationsEnabled,
  resolveSuggestion,
} from "@/server/queries/automations"

export type AutomationActionResult =
  { ok: true; id: string } | { ok: false; error: string }

const saveSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(2000),
  scope: z.enum(["tenant", "user"]),
  dailyLimit: z.number().int().min(1).max(200),
  definition: automationDefinitionSchema,
})

function fail(error: string): AutomationActionResult {
  return { ok: false, error }
}

function recordFrom(value: unknown): AutomationRecord | null {
  if (!value || typeof value !== "object") return null
  const raw = value as Record<string, unknown>
  if (
    typeof raw.entityId !== "string" ||
    typeof raw.entityType !== "string" ||
    typeof raw.url !== "string"
  ) {
    return null
  }
  return {
    entityType: raw.entityType as AutomationRecord["entityType"],
    entityId: raw.entityId,
    values: (raw.values ?? {}) as Record<string, AutomationValue>,
    facts: Array.isArray(raw.facts)
      ? raw.facts.filter((fact): fact is string => typeof fact === "string")
      : [],
    url: raw.url,
  }
}

/**
 * Cria ou atualiza uma regra. O modo nunca vem do formulário: nasce em
 * `suggest` e só muda por `setAutomationMode`, com papel verificado.
 */
export async function saveAutomationRule(
  input: z.input<typeof saveSchema>,
): Promise<AutomationActionResult> {
  const user = await getUser()
  if (!user) return fail("sem_sessao")
  const active = await getActiveMembership()
  if (!active) return fail("sem_empresa")

  const parsed = saveSchema.safeParse(input)
  if (!parsed.success) return fail("dados_invalidos")

  const supabase = await createClient()
  if (!(await isAutomationsEnabled(active.tenantId, supabase))) {
    return fail("desligado")
  }

  const isManager = active.role === "owner" || active.role === "admin"
  if (parsed.data.scope === "tenant" && !isManager) return fail("sem_permissao")

  if (!parsed.data.id) {
    const counts = await countActiveRules({
      tenantId: active.tenantId,
      userId: user.id,
      client: supabase,
    })
    if (
      parsed.data.scope === "tenant" &&
      counts.tenant >= AUTOMATION_LIMITS.rulesPerTenant
    ) {
      return fail("limite_regras")
    }
    if (
      parsed.data.scope === "user" &&
      counts.user >= AUTOMATION_LIMITS.rulesPerUser
    ) {
      return fail("limite_regras")
    }
  }

  const values = {
    name: parsed.data.name,
    description: parsed.data.description,
    scope: parsed.data.scope,
    user_id: parsed.data.scope === "user" ? user.id : null,
    definition: parsed.data.definition,
    daily_limit: parsed.data.dailyLimit,
  }

  const result = parsed.data.id
    ? await supabase
        .from("automation_rules")
        .update(values)
        .eq("id", parsed.data.id)
        .eq("tenant_id", active.tenantId)
        .select("id")
        .maybeSingle()
    : await supabase
        .from("automation_rules")
        .insert({
          ...values,
          tenant_id: active.tenantId,
          created_by: user.id,
        })
        .select("id")
        .single()

  if (result.error) {
    dbError("automation.actions.save", result.error)
    return fail("falhou")
  }
  if (!result.data) return fail("sem_permissao")

  revalidatePath("/app/automacoes")
  return { ok: true, id: result.data.id }
}

export async function setAutomationsEnabled(input: {
  enabled: boolean
}): Promise<AutomationActionResult> {
  const user = await getUser()
  if (!user) return fail("sem_sessao")
  const active = await getActiveMembership()
  if (!active) return fail("sem_empresa")
  if (active.role === "member") return fail("sem_permissao")

  const supabase = await createClient()
  const { data, error } = await supabase
    .from("automation_settings")
    .upsert(
      { tenant_id: active.tenantId, enabled: input.enabled },
      { onConflict: "tenant_id" },
    )
    .select("tenant_id")
    .maybeSingle()

  if (error) {
    dbError("automation.actions.settings", error)
    return fail("falhou")
  }
  if (!data) return fail("sem_permissao")

  revalidatePath("/app/automacoes")
  return { ok: true, id: data.tenant_id }
}

export async function setAutomationStatus(input: {
  id: string
  status: "active" | "paused"
}): Promise<AutomationActionResult> {
  const user = await getUser()
  if (!user) return fail("sem_sessao")
  const active = await getActiveMembership()
  if (!active) return fail("sem_empresa")

  const supabase = await createClient()
  const { data, error } = await supabase
    .from("automation_rules")
    .update({ status: input.status })
    .eq("id", input.id)
    .eq("tenant_id", active.tenantId)
    .select("id")
    .maybeSingle()

  if (error) {
    dbError("automation.actions.status", error)
    return fail("falhou")
  }
  if (!data) return fail("sem_permissao")

  revalidatePath("/app/automacoes")
  return { ok: true, id: data.id }
}

export async function setAutomationMode(input: {
  id: string
  mode: AutomationMode
}): Promise<AutomationActionResult> {
  const user = await getUser()
  if (!user) return fail("sem_sessao")
  const active = await getActiveMembership()
  if (!active) return fail("sem_empresa")
  if (active.role === "member") return fail("sem_permissao")

  const supabase = await createClient()
  const rule = await getRule({
    id: input.id,
    tenantId: active.tenantId,
    userId: user.id,
    role: active.role,
    client: supabase,
  })
  if (!rule) return fail("nao_encontrada")

  if (
    input.mode === "act" &&
    rule.definition.actions.some(
      (action) =>
        !(REVERSIBLE_ACTIONS as readonly string[]).includes(action.action),
    )
  ) {
    return fail("acao_sensivel")
  }

  const { data, error } = await supabase
    .from("automation_rules")
    .update({ mode: input.mode })
    .eq("id", input.id)
    .eq("tenant_id", active.tenantId)
    .select("id")
    .maybeSingle()

  if (error) {
    dbError("automation.actions.mode", error)
    return fail("falhou")
  }
  if (!data) return fail("sem_permissao")

  revalidatePath("/app/automacoes")
  return { ok: true, id: data.id }
}

export async function deleteAutomationRule(input: {
  id: string
}): Promise<AutomationActionResult> {
  const user = await getUser()
  if (!user) return fail("sem_sessao")
  const active = await getActiveMembership()
  if (!active) return fail("sem_empresa")

  const supabase = await createClient()
  const { error } = await supabase
    .from("automation_rules")
    .delete()
    .eq("id", input.id)
    .eq("tenant_id", active.tenantId)

  if (error) {
    dbError("automation.actions.delete", error)
    return fail("falhou")
  }

  revalidatePath("/app/automacoes")
  return { ok: true, id: input.id }
}

/**
 * Aceitar executa a ação da sugestão (o retrato do registro vem gravado em
 * `params._record`); recusar só fecha a pendência.
 */
export async function resolveAutomationSuggestion(input: {
  id: string
  decision: "accepted" | "dismissed"
}): Promise<AutomationActionResult> {
  const user = await getUser()
  if (!user) return fail("sem_sessao")
  const active = await getActiveMembership()
  if (!active) return fail("sem_empresa")

  const supabase = await createClient()
  const suggestion = await getSuggestion({
    id: input.id,
    tenantId: active.tenantId,
    client: supabase,
  })
  if (!suggestion) return fail("nao_encontrada")

  if (input.decision === "accepted") {
    const record = recordFrom(
      (suggestion.params as Record<string, unknown>)._record,
    )
    const executor =
      EXECUTORS[suggestion.action as keyof typeof EXECUTORS] ?? null
    if (!record || !executor) return fail("acao_indisponivel")

    const enabled = await isAutomationsEnabled(active.tenantId, supabase)
    if (!enabled) return fail("desligado")

    const rule = await getRule({
      id: suggestion.ruleId,
      tenantId: active.tenantId,
      userId: user.id,
      role: active.role,
      client: supabase,
    })
    if (!rule || rule.status !== "active") return fail("regra_pausada")

    // Reserva a pendência antes de executar: duas abas não executam duas vezes.
    const claimed = await resolveSuggestion({
      id: input.id,
      tenantId: active.tenantId,
      decision: "accepted",
      client: supabase,
    })
    if (!claimed) return fail("ja_resolvida")

    const params = { ...(suggestion.params as Record<string, unknown>) }
    delete params._record
    try {
      await executor({
        tenantId: active.tenantId,
        userId: user.id,
        client: supabase,
        record,
        params: params as ExecutorInput["params"],
      })
    } catch (error) {
      dbError("automation.actions.accept", {
        message: error instanceof Error ? error.message : String(error),
      })
      return fail("execucao_falhou")
    }

    revalidatePath("/app/automacoes")
    return { ok: true, id: input.id }
  }

  const resolved = await resolveSuggestion({
    id: input.id,
    tenantId: active.tenantId,
    decision: input.decision,
    client: supabase,
  })
  if (!resolved) return fail("ja_resolvida")

  revalidatePath("/app/automacoes")
  return { ok: true, id: input.id }
}
