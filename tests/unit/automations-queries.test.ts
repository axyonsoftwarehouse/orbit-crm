import { describe, expect, it } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import {
  claimRun,
  countRunsToday,
  getRule,
  isAutomationsEnabled,
} from "@/server/queries/automations"

type FakeResult = {
  data?: unknown
  error?: { code?: string; message?: string } | null
  count?: number | null
}

type Call = { table: string; method: string; args: unknown[] }

function makeClient(
  results: Record<string, FakeResult>,
  calls: Call[] = [],
): SupabaseClient<Database> {
  const client = {
    from(table: string) {
      const result = results[table] ?? { data: null, error: null }
      const chain: Record<string, unknown> = {}
      const record =
        (method: string) =>
        (...args: unknown[]) => {
          calls.push({ table, method, args })
          return chain
        }
      for (const method of [
        "select",
        "eq",
        "gte",
        "in",
        "order",
        "limit",
        "insert",
        "update",
        "delete",
        "upsert",
      ]) {
        chain[method] = record(method)
      }
      const resolve = () =>
        Promise.resolve({
          data: result.data ?? null,
          error: result.error ?? null,
          count: result.count ?? null,
        })
      chain.maybeSingle = resolve
      chain.single = resolve
      chain.then = (
        onFulfilled: (value: unknown) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) => resolve().then(onFulfilled, onRejected)
      return chain
    },
  }
  return client as unknown as SupabaseClient<Database>
}

const baseRuleRow = {
  id: "rule-1",
  tenant_id: "t1",
  created_by: "u1",
  scope: "tenant" as const,
  user_id: null,
  name: "Fatura vencida",
  description: "Avisa quando a fatura vence",
  definition: {
    version: 1,
    trigger: "invoice.overdue",
    conditions: [],
    actions: [{ action: "notify_user", params: {} }],
  },
  mode: "suggest" as const,
  status: "active" as const,
  daily_limit: 20,
  last_run_at: null,
}

describe("queries de automação", () => {
  it("claimRun devolve claimed=false quando o evento já foi executado", async () => {
    const client = makeClient({
      automation_runs: { error: { code: "23505", message: "duplicate" } },
    })
    await expect(
      claimRun({
        tenantId: "t1",
        ruleId: "rule-1",
        eventId: "e1",
        entityType: "invoice",
        entityId: "11111111-1111-1111-1111-111111111111",
        mode: "suggest",
        client,
      }),
    ).resolves.toEqual({ claimed: false, runId: null })
  })

  it("claimRun devolve o id quando reserva a execução", async () => {
    const client = makeClient({ automation_runs: { data: { id: "run-1" } } })
    await expect(
      claimRun({
        tenantId: "t1",
        ruleId: "rule-1",
        eventId: "e1",
        entityType: "invoice",
        entityId: "11111111-1111-1111-1111-111111111111",
        mode: "suggest",
        client,
      }),
    ).resolves.toEqual({ claimed: true, runId: "run-1" })
  })

  it("isAutomationsEnabled é false quando não há linha", async () => {
    const client = makeClient({ automation_settings: { data: null } })
    await expect(isAutomationsEnabled("t1", client)).resolves.toBe(false)
  })

  it("isAutomationsEnabled é true com a linha ligada", async () => {
    const client = makeClient({
      automation_settings: { data: { enabled: true } },
    })
    await expect(isAutomationsEnabled("t1", client)).resolves.toBe(true)
  })

  it("regra com definition inválida volta null", async () => {
    const client = makeClient({
      automation_rules: {
        data: { ...baseRuleRow, definition: { version: 9, trigger: "x" } },
      },
    })
    await expect(
      getRule({
        id: "rule-1",
        tenantId: "t1",
        userId: "u1",
        role: "owner",
        client,
      }),
    ).resolves.toBeNull()
  })

  it("regra válida volta no formato do domínio", async () => {
    const client = makeClient({ automation_rules: { data: baseRuleRow } })
    const rule = await getRule({
      id: "rule-1",
      tenantId: "t1",
      userId: "u1",
      role: "owner",
      client,
    })
    expect(rule).toMatchObject({
      id: "rule-1",
      dailyLimit: 20,
      mode: "suggest",
    })
  })

  it("countRunsToday filtra pelo início do dia informado", async () => {
    const calls: Call[] = []
    const client = makeClient({ automation_runs: { count: 3 } }, calls)
    await expect(
      countRunsToday({
        tenantId: "t1",
        ruleId: "rule-1",
        dayStartUtc: "2026-12-11T03:00:00.000Z",
        client,
      }),
    ).resolves.toBe(3)
    expect(calls).toContainEqual({
      table: "automation_runs",
      method: "gte",
      args: ["created_at", "2026-12-11T03:00:00.000Z"],
    })
  })
})
