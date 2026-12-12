import type { SupabaseClient } from "@supabase/supabase-js"
import {
  automationDefinitionSchema,
  type AutomationDefinition,
  type AutomationMode,
} from "@/lib/ai/automations"
import type { Role } from "@/lib/constants"
import type { Database, Json } from "@/lib/database.types"
import { dbError } from "@/lib/db-error"
import { logger } from "@/lib/logger"
import { createClient } from "@/lib/supabase/server"
import type { AutomationEntity } from "@/server/automations/engine"

type Db = SupabaseClient<Database>

export type AutomationRuleRow = {
  id: string
  tenantId: string
  createdBy: string
  scope: "tenant" | "user"
  userId: string | null
  name: string
  description: string
  definition: AutomationDefinition
  mode: AutomationMode
  status: "active" | "paused"
  dailyLimit: number
  lastRunAt: string | null
}

export type AutomationSuggestionRow = {
  id: string
  ruleId: string
  entityType: AutomationEntity
  entityId: string
  action: string
  params: Record<string, unknown>
  createdAt: string
}

/** Regra salva é validada na leitura: uma regra antiga não derruba a varredura. */
export function parseRuleRow(row: {
  id: string
  tenant_id: string
  created_by: string
  scope: string
  user_id: string | null
  name: string
  description: string
  definition: Json
  mode: string
  status: string
  daily_limit: number
  last_run_at: string | null
}): AutomationRuleRow | null {
  const definition = automationDefinitionSchema.safeParse(row.definition)
  if (!definition.success) {
    logger.warn("automation.rule_invalid", { rule_id: row.id })
    return null
  }
  return {
    id: row.id,
    tenantId: row.tenant_id,
    createdBy: row.created_by,
    scope: row.scope === "user" ? "user" : "tenant",
    userId: row.user_id,
    name: row.name,
    description: row.description,
    definition: definition.data,
    mode: row.mode === "act" ? "act" : "suggest",
    status: row.status === "paused" ? "paused" : "active",
    dailyLimit: row.daily_limit,
    lastRunAt: row.last_run_at,
  }
}

export const RULE_COLUMNS =
  "id, tenant_id, created_by, scope, user_id, name, description, definition, mode, status, daily_limit, last_run_at"

export async function isAutomationsEnabled(
  tenantId: string,
  client?: Db,
): Promise<boolean> {
  const supabase = client ?? (await createClient())
  const { data, error } = await supabase
    .from("automation_settings")
    .select("enabled")
    .eq("tenant_id", tenantId)
    .maybeSingle()
  if (error) {
    dbError("automation.settings", error)
    return false
  }
  return data?.enabled === true
}

export async function listRules(input: {
  tenantId: string
  userId: string
  role: Role
  client: Db
}): Promise<AutomationRuleRow[]> {
  const { data, error } = await input.client
    .from("automation_rules")
    .select(RULE_COLUMNS)
    .eq("tenant_id", input.tenantId)
    .order("updated_at", { ascending: false })
  if (error) {
    dbError("automation.rules.list", error)
    return []
  }
  return (data ?? [])
    .map((row) => parseRuleRow(row))
    .filter((row): row is AutomationRuleRow => row !== null)
}

export async function getRule(input: {
  id: string
  tenantId: string
  userId: string
  role: Role
  client: Db
}): Promise<AutomationRuleRow | null> {
  const { data, error } = await input.client
    .from("automation_rules")
    .select(RULE_COLUMNS)
    .eq("id", input.id)
    .eq("tenant_id", input.tenantId)
    .maybeSingle()
  if (error) {
    dbError("automation.rules.get", error)
    return null
  }
  return data ? parseRuleRow(data) : null
}

export async function countActiveRules(input: {
  tenantId: string
  userId: string
  client: Db
}): Promise<{ tenant: number; user: number }> {
  const [tenant, user] = await Promise.all([
    input.client
      .from("automation_rules")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", input.tenantId)
      .eq("scope", "tenant")
      .eq("status", "active"),
    input.client
      .from("automation_rules")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", input.tenantId)
      .eq("scope", "user")
      .eq("user_id", input.userId)
      .eq("status", "active"),
  ])
  if (tenant.error) dbError("automation.rules.count_tenant", tenant.error)
  if (user.error) dbError("automation.rules.count_user", user.error)
  return { tenant: tenant.count ?? 0, user: user.count ?? 0 }
}

export async function countRunsToday(input: {
  tenantId: string
  ruleId: string
  dayStartUtc: string
  client: Db
}): Promise<number> {
  const { count, error } = await input.client
    .from("automation_runs")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", input.tenantId)
    .eq("rule_id", input.ruleId)
    .gte("created_at", input.dayStartUtc)
  if (error) {
    dbError("automation.runs.count", error)
    return 0
  }
  return count ?? 0
}

/** Execuções do tenant no dia: é o teto de 200/dia que a spec pede. */
export async function countTenantRunsToday(input: {
  tenantId: string
  dayStartUtc: string
  client: Db
}): Promise<number> {
  const { count, error } = await input.client
    .from("automation_runs")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", input.tenantId)
    .gte("created_at", input.dayStartUtc)
  if (error) {
    dbError("automation.runs.count_tenant", error)
    return 0
  }
  return count ?? 0
}

/**
 * Reserva a execução de um evento. A PK (rule_id, event_id) serializa
 * chamadas concorrentes: só quem insere executa.
 */
export async function claimRun(input: {
  tenantId: string
  ruleId: string
  eventId: string
  entityType: AutomationEntity
  entityId: string
  mode: AutomationMode
  client: Db
}): Promise<{ claimed: boolean; runId: string | null }> {
  const { data, error } = await input.client
    .from("automation_runs")
    .insert({
      tenant_id: input.tenantId,
      rule_id: input.ruleId,
      event_id: input.eventId,
      entity_type: input.entityType,
      entity_id: input.entityId,
      mode: input.mode,
    })
    .select("id")
    .single()

  if (error) {
    if (error.code !== "23505") dbError("automation.runs.claim", error)
    return { claimed: false, runId: null }
  }
  return { claimed: true, runId: data.id }
}

export async function finishRun(input: {
  runId: string
  action: string | null
  result: Json
  error: string | null
  durationMs: number
  client: Db
}): Promise<void> {
  const { error } = await input.client
    .from("automation_runs")
    .update({
      action: input.action,
      result: input.result,
      error: input.error,
      duration_ms: input.durationMs,
    })
    .eq("id", input.runId)
  if (error) dbError("automation.runs.finish", error)
}

export async function insertSuggestion(input: {
  tenantId: string
  ruleId: string
  runId: string
  entityType: AutomationEntity
  entityId: string
  action: string
  params: Json
  client: Db
}): Promise<void> {
  const { error } = await input.client.from("automation_suggestions").insert({
    tenant_id: input.tenantId,
    rule_id: input.ruleId,
    run_id: input.runId,
    entity_type: input.entityType,
    entity_id: input.entityId,
    action: input.action,
    params: input.params,
  })
  if (error) dbError("automation.suggestions.insert", error)
}

export async function listPendingSuggestions(input: {
  tenantId: string
  client: Db
  limit?: number
}): Promise<AutomationSuggestionRow[]> {
  const { data, error } = await input.client
    .from("automation_suggestions")
    .select("id, rule_id, entity_type, entity_id, action, params, created_at")
    .eq("tenant_id", input.tenantId)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(input.limit ?? 20)
  if (error) {
    dbError("automation.suggestions.list", error)
    return []
  }
  return (data ?? []).map((row) => ({
    id: row.id,
    ruleId: row.rule_id,
    entityType: row.entity_type as AutomationEntity,
    entityId: row.entity_id,
    action: row.action,
    params: (row.params ?? {}) as Record<string, unknown>,
    createdAt: row.created_at,
  }))
}

export async function resolveSuggestion(input: {
  id: string
  tenantId: string
  decision: "accepted" | "dismissed"
  client: Db
}): Promise<boolean> {
  const { data, error } = await input.client
    .from("automation_suggestions")
    .update({
      status: input.decision,
      resolved_at: new Date().toISOString(),
    })
    .eq("id", input.id)
    .eq("tenant_id", input.tenantId)
    .eq("status", "pending")
    .select("id")
  if (error) {
    dbError("automation.suggestions.resolve", error)
    return false
  }
  return (data ?? []).length === 1
}

export type AutomationSuggestionDetail = AutomationSuggestionRow & {
  ruleId: string
}

/** Sugestão pendente com o retrato do registro, para o aceite poder agir. */
export async function getSuggestion(input: {
  id: string
  tenantId: string
  client: Db
}): Promise<AutomationSuggestionDetail | null> {
  const { data, error } = await input.client
    .from("automation_suggestions")
    .select("id, rule_id, entity_type, entity_id, action, params, created_at")
    .eq("id", input.id)
    .eq("tenant_id", input.tenantId)
    .eq("status", "pending")
    .maybeSingle()
  if (error) {
    dbError("automation.suggestions.get", error)
    return null
  }
  if (!data) return null
  return {
    id: data.id,
    ruleId: data.rule_id,
    entityType: data.entity_type as AutomationEntity,
    entityId: data.entity_id,
    action: data.action,
    params: (data.params ?? {}) as Record<string, unknown>,
    createdAt: data.created_at,
  }
}
