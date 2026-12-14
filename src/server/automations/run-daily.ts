import type { SupabaseClient } from "@supabase/supabase-js"
import { AUTOMATION_LIMITS } from "@/lib/ai/automations"
import type { Database } from "@/lib/database.types"
import { dbError } from "@/lib/db-error"
import { APP_TIME_ZONE, todayIso } from "@/lib/format"
import { logger } from "@/lib/logger"
import { startOfDayUtc } from "@/lib/timezone"
import { executeRule } from "@/server/automations/execute"
import { collectCandidates } from "@/server/automations/sources"
import { parseRuleRow, RULE_COLUMNS } from "@/server/queries/automations"

export type AutomationDailyResult = {
  rules: number
  runs: number
  errors: number
  capped: boolean
}

const EMPTY: AutomationDailyResult = {
  rules: 0,
  runs: 0,
  errors: 0,
  capped: false,
}

/**
 * Varredura diária das regras ativas de tenants habilitados. Usa o client
 * admin (service role) e é idempotente no dia: o `event_id` inclui o dia e a
 * entidade, então reexecutar o cron não duplica nada.
 */
export async function runAutomations(
  client: SupabaseClient<Database>,
): Promise<AutomationDailyResult> {
  if (process.env.AUTOMATIONS_ENABLED !== "true") return EMPTY

  const now = new Date()
  const day = todayIso(now, APP_TIME_ZONE)
  const dayStart = startOfDayUtc(day, APP_TIME_ZONE).toISOString()

  const { count } = await client
    .from("automation_runs")
    .select("id", { count: "exact", head: true })
    .gte("created_at", dayStart)
  let totalRuns = count ?? 0

  const { data: settings, error } = await client
    .from("automation_settings")
    .select("tenant_id")
    .eq("enabled", true)
  if (error) {
    dbError("automation.daily.settings", error)
    return EMPTY
  }

  let rules = 0
  let runs = 0
  let errors = 0
  let capped = false

  for (const setting of settings ?? []) {
    if (totalRuns >= AUTOMATION_LIMITS.runsPerInstancePerDay) {
      capped = true
      break
    }

    const { data: rows, error: rulesError } = await client
      .from("automation_rules")
      .select(RULE_COLUMNS)
      .eq("tenant_id", setting.tenant_id)
      .eq("status", "active")
    if (rulesError) {
      dbError("automation.daily.rules", rulesError)
      errors += 1
      continue
    }

    for (const row of rows ?? []) {
      const rule = parseRuleRow(row)
      if (!rule) continue
      // `task.created` é evento, não varredura: rodar uma vez por dia perderia
      // tudo que nasceu depois do cron. Fica fora até existir hook de evento.
      if (rule.definition.trigger === "task.created") continue
      rules += 1

      try {
        const records = await collectCandidates({
          trigger: rule.definition.trigger,
          definition: rule.definition,
          ctx: {
            tenantId: rule.tenantId,
            userId: rule.createdBy,
            role: "owner",
            client,
            now,
            timeZone: APP_TIME_ZONE,
          },
        })

        for (const record of records) {
          if (totalRuns >= AUTOMATION_LIMITS.runsPerInstancePerDay) {
            capped = true
            break
          }
          const outcome = await executeRule({
            rule,
            record,
            eventId: `${rule.id}:${day}:${record.entityId}`,
            ctx: {
              tenantId: rule.tenantId,
              userId: rule.createdBy,
              role: "owner",
              client,
              now,
              timeZone: APP_TIME_ZONE,
            },
          })
          if (outcome.kind === "failed") errors += 1
          // `no_match`/`inactive` não reservam run: não podem consumir o teto.
          if (outcome.runId === null) continue
          runs += 1
          totalRuns += 1
        }
      } catch (error) {
        errors += 1
        logger.error("automation.daily.failed", {
          rule_id: rule.id,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }
  }

  return { rules, runs, errors, capped }
}
