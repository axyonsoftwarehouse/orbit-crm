import { describe, expect, it } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import {
  collectCandidates,
  type AutomationContext,
} from "@/server/automations/sources"

type Call = { table: string; method: string; args: unknown[] }

function makeClient(
  results: Record<string, unknown[]>,
  calls: Call[] = [],
): SupabaseClient<Database> {
  const client = {
    from(table: string) {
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
        "neq",
        "in",
        "gte",
        "lte",
        "lt",
        "not",
        "is",
        "order",
        "limit",
      ]) {
        chain[method] = record(method)
      }
      chain.then = (
        onFulfilled: (value: unknown) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) =>
        Promise.resolve({ data: results[table] ?? [], error: null }).then(
          onFulfilled,
          onRejected,
        )
      return chain
    },
  }
  return client as unknown as SupabaseClient<Database>
}

function ctxWith(
  client: SupabaseClient<Database>,
  overrides: Partial<AutomationContext> = {},
): AutomationContext {
  return {
    tenantId: "t1",
    userId: "u1",
    role: "owner",
    client,
    now: new Date("2026-12-11T12:00:00.000Z"),
    timeZone: "America/Sao_Paulo",
    ...overrides,
  }
}

const emptyDefinition = {
  version: 1 as const,
  trigger: "invoice.overdue" as const,
  conditions: [],
  actions: [{ action: "notify_user" as const, params: {} }],
}

describe("fontes de candidatos", () => {
  it("invoice.overdue lê status 1/3 vencidas e calcula dias", async () => {
    const calls: Call[] = []
    const client = makeClient(
      {
        invoices: [
          {
            id: "inv-1",
            formatted_number: "INV-104",
            total: 4200,
            currency: "BRL",
            due_date: "2026-12-08",
            status: 1,
            company_id: "c1",
          },
        ],
      },
      calls,
    )
    const records = await collectCandidates({
      trigger: "invoice.overdue",
      definition: emptyDefinition,
      ctx: ctxWith(client),
    })
    expect(calls).toContainEqual({
      table: "invoices",
      method: "in",
      args: ["status", [1, 3]],
    })
    expect(records[0].values.days_overdue).toBe(3)
    expect(records[0].url).toBe("/app/faturas/inv-1")
  })

  it("lead.stalled usa o days da definição e enriquece com o lead", async () => {
    const client = makeClient({
      lead_activities: [
        {
          id: "act-1",
          lead_id: "lead-1",
          next_step_at: "2026-12-01T12:00:00.000Z",
          next_step_done_at: null,
        },
      ],
      leads: [{ id: "lead-1", name: "Padaria Central", assignee_id: "u9" }],
    })
    const records = await collectCandidates({
      trigger: "lead.stalled",
      definition: { ...emptyDefinition, trigger: "lead.stalled", days: 7 },
      ctx: ctxWith(client),
    })
    expect(records).toHaveLength(1)
    expect(records[0].values.days_without_next_step).toBe(10)
    expect(records[0].values.assignee_id).toBe("u9")
  })

  it("time.unbilled agrega horas por projeto", async () => {
    const client = makeClient({
      time_entries: [
        { id: "te-1", project_id: "p1", duration_seconds: 3600 },
        { id: "te-2", project_id: "p1", duration_seconds: 1800 },
        { id: "te-3", project_id: "p2", duration_seconds: 7200 },
      ],
    })
    const records = await collectCandidates({
      trigger: "time.unbilled",
      definition: { ...emptyDefinition, trigger: "time.unbilled" },
      ctx: ctxWith(client),
    })
    const byProject = Object.fromEntries(
      records.map((r) => [r.values.project_id, r.values.hours]),
    )
    expect(byProject).toEqual({ p1: 1.5, p2: 2 })
  })

  it("daily.scan devolve um único registro agregado", async () => {
    const client = makeClient({
      time_entries: [
        { id: "te-1", project_id: "p1", duration_seconds: 3600 },
        { id: "te-2", project_id: "p2", duration_seconds: 3600 },
      ],
    })
    const records = await collectCandidates({
      trigger: "daily.scan",
      definition: { ...emptyDefinition, trigger: "daily.scan" },
      ctx: ctxWith(client),
    })
    expect(records).toHaveLength(1)
    expect(records[0].values).toEqual({ count: 2, sum_hours: 2 })
  })

  it("ticket.idle corta pelo limiar de dias", async () => {
    const calls: Call[] = []
    const client = makeClient(
      {
        tickets: [
          {
            id: "tk-1",
            subject: "Sem retorno",
            status: 1,
            priority: 2,
            updated_at: "2026-12-01T12:00:00.000Z",
            assignee_id: "u3",
            company_id: "c1",
          },
        ],
      },
      calls,
    )
    const records = await collectCandidates({
      trigger: "ticket.idle",
      definition: { ...emptyDefinition, trigger: "ticket.idle", days: 5 },
      ctx: ctxWith(client),
    })
    const lt = calls.find((c) => c.method === "lt")
    expect(lt?.args[0]).toBe("updated_at")
    expect(records[0].values.days_without_update).toBe(10)
  })

  it("invoice.overdue ignora registros antigos e ordena pelos mais recentes", async () => {
    const calls: Call[] = []
    const client = makeClient({ invoices: [] }, calls)
    await collectCandidates({
      trigger: "invoice.overdue",
      definition: emptyDefinition,
      ctx: ctxWith(client),
    })
    const floor = calls.find(
      (c) => c.method === "gte" && c.args[0] === "due_date",
    )
    expect(floor).toBeDefined()
    expect(calls).toContainEqual({
      table: "invoices",
      method: "order",
      args: ["due_date", { ascending: false }],
    })
  })
})
