import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { createSupabaseMock, hasCall } from "./supabase-mock"

const { loggerError } = vi.hoisted(() => ({ loggerError: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: loggerError },
}))

import { buildCopilotFinanceTools } from "@/server/ai/assistant/copilot/tools-finance"
import type { CopilotContext } from "@/server/ai/assistant/copilot/context"

type Mock = ReturnType<typeof createSupabaseMock>
const ID = "11111111-1111-4111-8111-111111111111"

async function run(
  mock: Mock,
  name: string,
  input: unknown = {},
  zone?: { timeZone: string; locale: string },
) {
  const ctx = {
    supabase: mock.client as unknown as SupabaseClient<Database>,
    tenantId: "t1",
    userId: "u1",
    role: "owner",
    prefs: {
      locale: "de-DE",
      timeZone: "Europe/Berlin",
      textScale: 100,
      ...zone,
    },
  } as CopilotContext
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tools = buildCopilotFinanceTools(ctx) as Record<string, any>
  return tools[name].execute(input, { toolCallId: "c1", messages: [] })
}

function scoped(calls: { method: string; args: unknown[] }[]) {
  return (
    hasCall(calls, "eq", "tenant_id", "t1") &&
    hasCall(calls, "is", "deleted_at", null) &&
    hasCall(calls, "limit", 20)
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2026-12-03T23:30:00Z")) // 04/12 em Berlim
  loggerError.mockClear()
})
afterEach(() => vi.useRealTimers())

describe("ferramentas financeiras", () => {
  it("listInvoices traduz status, filtra vencidas no fuso e dá link", async () => {
    const mock = createSupabaseMock({
      invoices: {
        data: [
          {
            id: "i1",
            formatted_number: "F-1",
            status: 1,
            total: 100,
            currency: "EUR",
            date: "2026-11-01",
            due_date: "2026-11-30",
            company: { name: "Acme" },
          },
        ],
        error: null,
      },
    })
    const result = await run(mock, "listInvoices", { overdue: true })
    const calls = mock.callsFor("invoices")[0]!
    expect(scoped(calls)).toBe(true)
    expect(hasCall(calls, "in", "status", [1, 3])).toBe(true)
    expect(hasCall(calls, "lt", "due_date", "2026-12-04")).toBe(true)
    expect(result.invoices[0]).toMatchObject({
      status: "Em aberto",
      client: "Acme",
      url: "/app/faturas/i1",
      due: { at: "2026-11-30", local: "30.11.26" },
    })
  })

  it("listEstimates traduz status", async () => {
    const mock = createSupabaseMock({
      estimates: {
        data: [
          {
            id: "e1",
            formatted_number: "O-1",
            status: 4,
            total: 5,
            currency: "BRL",
            date: "2026-11-01",
            expiry_date: null,
            company: null,
          },
        ],
        error: null,
      },
    })
    const result = await run(mock, "listEstimates", { company_id: ID })
    const calls = mock.callsFor("estimates")[0]!
    expect(scoped(calls)).toBe(true)
    expect(hasCall(calls, "eq", "company_id", ID)).toBe(true)
    expect(result.estimates[0]).toMatchObject({
      status: "Aceito",
      url: "/app/orcamentos/e1",
    })
  })

  it("listContracts vence em N dias: só ativos até a data no fuso", async () => {
    const mock = createSupabaseMock({
      contracts: {
        data: [
          {
            id: "c1",
            title: "Suporte",
            status: 1,
            value: 9,
            start_date: null,
            end_date: "2026-12-20",
            company: null,
          },
        ],
        error: null,
      },
    })
    const result = await run(mock, "listContracts", { expires_in_days: 30 })
    const calls = mock.callsFor("contracts")[0]!
    expect(scoped(calls)).toBe(true)
    expect(hasCall(calls, "eq", "status", 1)).toBe(true)
    expect(hasCall(calls, "lte", "end_date", "2027-01-03")).toBe(true)
    expect(result.contracts[0]).toMatchObject({
      status: "Ativo",
      url: "/app/contratos/c1",
    })
  })

  it("getFinancialSummary soma por moeda; mês atual no fuso por padrão", async () => {
    const mock = createSupabaseMock({
      invoices: (calls) =>
        calls.some((c) => c.method === "gte")
          ? {
              data: [
                { total: 100, currency: "EUR" },
                { total: 50, currency: "EUR" },
              ],
              error: null,
            }
          : {
              data: [
                {
                  id: "i1",
                  total: 200,
                  currency: "EUR",
                  due_date: "2026-11-01",
                },
                {
                  id: "i2",
                  total: 80,
                  currency: "EUR",
                  due_date: "2026-12-30",
                },
              ],
              error: null,
            },
      payments: (calls) =>
        calls.some((c) => c.method === "gte")
          ? {
              data: [{ amount: 70, invoice: { currency: "EUR" } }],
              error: null,
            }
          : { data: [{ invoice_id: "i1", amount: 50 }], error: null },
    })
    const result = await run(mock, "getFinancialSummary")
    const billed = mock.callsFor("invoices")[0]!
    expect(hasCall(billed, "eq", "tenant_id", "t1")).toBe(true)
    expect(hasCall(billed, "gte", "date", "2026-12-01")).toBe(true)
    expect(hasCall(billed, "lte", "date", "2026-12-04")).toBe(true)
    expect(result.period).toMatchObject({
      invoiced: { EUR: 150 },
      received: { EUR: 70 },
    })
    expect(result.asOfToday).toMatchObject({
      outstanding: { EUR: 230 },
      overdue: { EUR: 150 },
    })
    expect(result).not.toHaveProperty("outstanding")
    expect(result.truncated).toBe(false)
    const received = mock.callsFor("payments")[0]!
    expect(hasCall(received, "is", "invoice.deleted_at", null)).toBe(true)
  })

  it("getFinancialSummary marca truncated quando os pagamentos estouram o limite", async () => {
    const many = Array.from({ length: 5000 }, () => ({
      invoice_id: "i1",
      amount: 1,
    }))
    const mock = createSupabaseMock({
      invoices: (calls) =>
        calls.some((c) => c.method === "gte")
          ? { data: [], error: null }
          : {
              data: [
                { id: "i1", total: 9000, currency: "EUR", due_date: null },
              ],
              error: null,
            },
      payments: (calls) =>
        calls.some((c) => c.method === "gte")
          ? { data: [], error: null }
          : { data: many, error: null },
    })
    const result = await run(mock, "getFinancialSummary")
    expect(result.truncated).toBe(true)
  })

  it("listUnbilledTime mostra o dia local perto da meia-noite", async () => {
    const mock = createSupabaseMock({
      time_entries: {
        data: [
          {
            id: "t2",
            // 22:00 em São Paulo = 01:00 UTC do dia seguinte
            started_at: "2026-12-02T01:00:00Z",
            duration_seconds: 3600,
            rate: null,
            note: null,
            project: { id: "p1", name: "Site", company: null },
          },
        ],
        error: null,
      },
    })
    const ctxTz = { timeZone: "America/Sao_Paulo", locale: "pt-BR" }
    // reaproveita run() trocando só o fuso
    const result = await run(mock, "listUnbilledTime", {}, ctxTz)
    expect(result.entries[0].started).toEqual({
      at: "2026-12-02T01:00:00Z",
      local: "01/12/2026, 22:00",
    })
  })

  it("listUnbilledTime soma horas faturáveis não faturadas", async () => {
    const mock = createSupabaseMock({
      time_entries: {
        data: [
          {
            id: "t1",
            started_at: "2026-12-01T10:00:00Z",
            duration_seconds: 5400,
            rate: 100,
            note: null,
            project: { id: "p1", name: "Site", company: { name: "Acme" } },
          },
        ],
        error: null,
      },
    })
    const result = await run(mock, "listUnbilledTime", { company_id: ID })
    const calls = mock.callsFor("time_entries")[0]!
    expect(hasCall(calls, "eq", "tenant_id", "t1")).toBe(true)
    expect(hasCall(calls, "eq", "billed", false)).toBe(true)
    expect(hasCall(calls, "eq", "is_billable", true)).toBe(true)
    expect(hasCall(calls, "eq", "project.company_id", ID)).toBe(true)
    expect(hasCall(calls, "limit", 20)).toBe(true)
    expect(result.entries[0]).toMatchObject({
      hours: 1.5,
      client: "Acme",
      project_url: "/app/projetos/p1",
    })
    expect(result.shownHours).toBe(1.5)
  })

  it.each([
    ["listInvoices", {}, "invoices"],
    ["listEstimates", {}, "estimates"],
    ["listContracts", {}, "contracts"],
    ["getFinancialSummary", {}, "invoices"],
    ["listUnbilledTime", {}, "time_entries"],
  ])("%s devolve QUERY_ERROR e loga", async (name, input, table) => {
    const mock = createSupabaseMock({
      [table]: { data: null, error: { message: "boom" } },
    })
    expect(await run(mock, name as string, input)).toEqual({
      error: "Não foi possível consultar os dados.",
    })
    expect(loggerError).toHaveBeenCalled()
  })
})
