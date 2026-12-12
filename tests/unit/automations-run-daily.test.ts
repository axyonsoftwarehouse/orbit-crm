import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"

const { collectMock, executeMock } = vi.hoisted(() => ({
  collectMock: vi.fn(),
  executeMock: vi.fn(),
}))

vi.mock("@/server/automations/sources", () => ({
  collectCandidates: collectMock,
}))
vi.mock("@/server/automations/execute", () => ({ executeRule: executeMock }))

import { runAutomations } from "@/server/automations/run-daily"

type Row = Record<string, unknown>

function makeClient(input: {
  settings: Row[]
  rules: Row[]
  runsToday?: number
}): SupabaseClient<Database> {
  return {
    from(table: string) {
      const chain: Record<string, unknown> = {}
      const pass = () => chain
      for (const method of ["select", "eq", "gte"]) chain[method] = pass
      chain.then = (
        ok: (value: unknown) => unknown,
        no?: (reason: unknown) => unknown,
      ) => {
        const payload =
          table === "automation_settings"
            ? { data: input.settings, error: null, count: null }
            : table === "automation_rules"
              ? { data: input.rules, error: null, count: null }
              : { data: null, error: null, count: input.runsToday ?? 0 }
        return Promise.resolve(payload).then(ok, no)
      }
      return chain
    },
  } as unknown as SupabaseClient<Database>
}

const ruleRow = {
  id: "rule-1",
  tenant_id: "t1",
  created_by: "u1",
  scope: "tenant",
  user_id: null,
  name: "Fatura vencida",
  description: "Avisa quando a fatura vence",
  definition: {
    version: 1,
    trigger: "invoice.overdue",
    conditions: [],
    actions: [{ action: "notify_user", params: {} }],
  },
  mode: "suggest",
  status: "active",
  daily_limit: 20,
  last_run_at: null,
}

const record = (id: string) => ({
  entityType: "invoice",
  entityId: id,
  values: { status: 1 },
  facts: ["Fatura vencida"],
  url: `/app/faturas/${id}`,
})

describe("runAutomations", () => {
  beforeEach(() => {
    process.env.AUTOMATIONS_ENABLED = "true"
    collectMock.mockReset()
    executeMock.mockReset()
    collectMock.mockResolvedValue([
      record("11111111-1111-4111-8111-111111111111"),
      record("22222222-2222-4222-8222-222222222222"),
    ])
    executeMock.mockResolvedValue({ kind: "suggested", runId: "run-1" })
  })

  afterEach(() => {
    delete process.env.AUTOMATIONS_ENABLED
  })

  it("não roda com a flag desligada", async () => {
    delete process.env.AUTOMATIONS_ENABLED
    const result = await runAutomations(makeClient({ settings: [], rules: [] }))
    expect(result).toEqual({ rules: 0, runs: 0, errors: 0, capped: false })
    expect(executeMock).not.toHaveBeenCalled()
  })

  it("roda cada registro com eventId do dia e da entidade", async () => {
    const result = await runAutomations(
      makeClient({ settings: [{ tenant_id: "t1" }], rules: [ruleRow] }),
    )
    expect(result.rules).toBe(1)
    expect(result.runs).toBe(2)
    const ids = executeMock.mock.calls.map(
      (call) => (call[0] as { eventId: string }).eventId,
    )
    expect(ids[0]).toContain("rule-1:")
    expect(ids[0]).toContain("11111111-1111-4111-8111-111111111111")
    expect(new Set(ids).size).toBe(2)
  })

  it("erro numa regra não impede a próxima", async () => {
    collectMock.mockRejectedValueOnce(new Error("boom"))
    collectMock.mockResolvedValue([
      record("33333333-3333-4333-8333-333333333333"),
    ])
    const result = await runAutomations(
      makeClient({
        settings: [{ tenant_id: "t1" }],
        rules: [ruleRow, { ...ruleRow, id: "rule-2" }],
      }),
    )
    expect(result.rules).toBe(2)
    expect(result.errors).toBe(1)
    expect(result.runs).toBe(1)
  })

  it("duplicado no dia não conta como run", async () => {
    executeMock.mockResolvedValue({
      kind: "skipped",
      runId: null,
      reason: "duplicate",
    })
    const result = await runAutomations(
      makeClient({ settings: [{ tenant_id: "t1" }], rules: [ruleRow] }),
    )
    expect(result.runs).toBe(0)
  })

  it("registro que não casou não consome o teto", async () => {
    executeMock.mockResolvedValue({
      kind: "skipped",
      runId: null,
      reason: "no_match",
    })
    const result = await runAutomations(
      makeClient({
        settings: [{ tenant_id: "t1" }, { tenant_id: "t2" }],
        rules: [ruleRow],
      }),
    )
    expect(result.runs).toBe(0)
    expect(collectMock).toHaveBeenCalledTimes(2)
  })
})
