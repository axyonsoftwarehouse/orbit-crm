import { AUTOMATION_LIMITS, REVERSIBLE_ACTIONS } from "@/lib/ai/automations"
import type { Json } from "@/lib/database.types"
import { logger } from "@/lib/logger"
import { startOfDayUtc } from "@/lib/timezone"
import {
  matchDefinition,
  planActions,
  type AutomationRecord,
} from "@/server/automations/engine"
import { EXECUTORS } from "@/server/automations/executors"
import type { AutomationContext } from "@/server/automations/sources"
import {
  claimRun,
  countRunsToday,
  countTenantRunsToday,
  finishRun,
  insertSuggestion,
  type AutomationRuleRow,
} from "@/server/queries/automations"

export type AutomationOutcome = {
  kind: "suggested" | "executed" | "skipped" | "failed"
  runId: string | null
  reason?: "limit" | "duplicate" | "no_match" | "act_not_allowed" | "inactive"
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Executa uma regra sobre um registro já coletado. A ordem é a do plano:
 * casar → reservar o evento → checar o teto diário → sugerir ou agir.
 * Nunca lança: erro vira `failed` com log.
 */
export async function executeRule(input: {
  rule: AutomationRuleRow
  record: AutomationRecord
  eventId: string
  ctx: AutomationContext
}): Promise<AutomationOutcome> {
  const { rule, record, eventId, ctx } = input
  const startedAt = Date.now()

  if (rule.status !== "active") {
    return { kind: "skipped", runId: null, reason: "inactive" }
  }

  if (!matchDefinition(rule.definition, record).matched) {
    return { kind: "skipped", runId: null, reason: "no_match" }
  }

  const claim = await claimRun({
    tenantId: ctx.tenantId,
    ruleId: rule.id,
    eventId,
    entityType: record.entityType,
    entityId: record.entityId,
    mode: rule.mode,
    client: ctx.client,
  })
  if (!claim.claimed || !claim.runId) {
    return { kind: "skipped", runId: null, reason: "duplicate" }
  }
  const runId = claim.runId
  const duration = () => Date.now() - startedAt

  const dayStart = startOfDayUtc(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: ctx.timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(ctx.now),
    ctx.timeZone,
  ).toISOString()

  // A reserva já entrou na contagem: o teto vale quando passa, não quando chega.
  const used = await countRunsToday({
    tenantId: ctx.tenantId,
    ruleId: rule.id,
    dayStartUtc: dayStart,
    client: ctx.client,
  })
  if (used > rule.dailyLimit) {
    await finishRun({
      runId,
      action: null,
      result: null,
      error: "limite_diario",
      durationMs: duration(),
      client: ctx.client,
    })
    return { kind: "skipped", runId, reason: "limit" }
  }

  const tenantUsed = await countTenantRunsToday({
    tenantId: ctx.tenantId,
    dayStartUtc: dayStart,
    client: ctx.client,
  })
  if (tenantUsed > AUTOMATION_LIMITS.runsPerTenantPerDay) {
    await finishRun({
      runId,
      action: null,
      result: null,
      error: "limite_do_tenant",
      durationMs: duration(),
      client: ctx.client,
    })
    return { kind: "skipped", runId, reason: "limit" }
  }

  const actions = planActions(rule.definition, record)

  if (rule.mode === "suggest") {
    for (const action of actions) {
      await insertSuggestion({
        tenantId: ctx.tenantId,
        ruleId: rule.id,
        runId,
        entityType: record.entityType,
        entityId: record.entityId,
        action: action.action,
        params: {
          ...action.params,
          _record: record,
        } as Json,
        client: ctx.client,
      })
    }
    await finishRun({
      runId,
      action: actions.map((action) => action.action).join(","),
      result: { suggestions: actions.length },
      error: null,
      durationMs: duration(),
      client: ctx.client,
    })
    return { kind: "suggested", runId }
  }

  const blocked = actions.filter(
    (action) =>
      !(REVERSIBLE_ACTIONS as readonly string[]).includes(action.action),
  )
  if (blocked.length > 0) {
    await finishRun({
      runId,
      action: blocked.map((action) => action.action).join(","),
      result: null,
      error: "acao_sensivel",
      durationMs: duration(),
      client: ctx.client,
    })
    return { kind: "skipped", runId, reason: "act_not_allowed" }
  }

  try {
    const results: Json[] = []
    for (const action of actions) {
      const executor = EXECUTORS[action.action]
      if (!executor) throw new Error(`acao_indisponivel:${action.action}`)
      const result = await executor({
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        client: ctx.client,
        record,
        params: action.params,
      })
      results.push(result as Json)
    }
    await finishRun({
      runId,
      action: actions.map((action) => action.action).join(","),
      result: results,
      error: null,
      durationMs: duration(),
      client: ctx.client,
    })
    return { kind: "executed", runId }
  } catch (error) {
    const message = errorMessage(error)
    logger.warn("automation.execute_failed", {
      rule_id: rule.id,
      error: message,
    })
    await finishRun({
      runId,
      action: actions.map((action) => action.action).join(","),
      result: null,
      error: message,
      durationMs: duration(),
      client: ctx.client,
    })
    return { kind: "failed", runId }
  }
}
