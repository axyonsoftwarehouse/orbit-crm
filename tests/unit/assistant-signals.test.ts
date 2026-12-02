import { describe, expect, it, vi } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import type { Role } from "@/lib/constants"
import { addDaysIso, formatMoney } from "@/lib/format"
import { formatNextStep } from "@/lib/lead-activity"
import { createSupabaseMock, hasCall } from "./supabase-mock"

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }))

import { collectTodaySignals } from "@/server/ai/assistant/tenant/signals"

type Mock = ReturnType<typeof createSupabaseMock>

const TODAY = "2026-12-01"

function collect(client: Mock["client"], role: Role = "member", userId = "u1") {
  return collectTodaySignals({
    supabase: client as unknown as SupabaseClient<Database>,
    tenantId: "t1",
    userId,
    role,
    today: TODAY,
  })
}

function taskRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "task-1",
    name: "Revisar proposta",
    status: 1,
    priority: 2,
    due_date: "2026-11-20",
    project: { name: "Site" },
    ...overrides,
  }
}

function projectRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "p1",
    name: "Site",
    status: 2,
    deadline: "2026-12-05",
    progress: 40,
    company: { name: "Padaria Sol" },
    ...overrides,
  }
}

function invoiceRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "inv-1",
    formatted_number: "INV-1",
    status: 1,
    total: 4200,
    currency: "BRL",
    due_date: "2026-11-28",
    company: { name: "Padaria Sol" },
    ...overrides,
  }
}

function contractRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "c-1",
    title: "Suporte anual",
    status: 1,
    value: 12000,
    end_date: "2026-12-20",
    ...overrides,
  }
}

function ticketRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "ticket-1",
    formatted_number: "TK-1",
    subject: "Erro no login",
    status: 1,
    priority: 2,
    updated_at: "2026-11-25T12:00:00.000Z",
    assignee_id: "u1",
    ...overrides,
  }
}

function leadActivityRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "act-1",
    lead_id: "lead-1",
    type: "call",
    author_id: "u1",
    next_step_at: "2026-11-30T13:00:00.000Z",
    next_step_note: "Ligar para confirmar",
    lead: { name: "Padaria Central", assignee_id: "u1", deleted_at: null },
    ...overrides,
  }
}

function byKind(
  signals: Awaited<ReturnType<typeof collectTodaySignals>>,
  kind: string,
) {
  return signals.find((signal) => signal.kind === kind)
}

describe("collectTodaySignals", () => {
  it("member vê tarefas, projetos e tickets, mas não finanças", async () => {
    const mock = createSupabaseMock({
      tasks: { data: [taskRow()], error: null },
      project_members: { data: [{ project_id: "p1" }], error: null },
      projects: { data: [projectRow()], error: null },
      lead_activities: { data: [], error: null },
      tickets: { data: [ticketRow()], error: null },
      invoices: { data: [], error: null },
      contracts: { data: [], error: null },
    })

    const signals = await collect(mock.client)

    expect(mock.callsFor("project_members")).toHaveLength(1)
    expect(mock.callsFor("invoices")).toHaveLength(0)
    expect(mock.callsFor("contracts")).toHaveLength(0)
    expect(
      hasCall(mock.callsFor("project_members")[0]!, "eq", "tenant_id", "t1"),
    ).toBe(true)
    expect(
      hasCall(mock.callsFor("project_members")[0]!, "eq", "user_id", "u1"),
    ).toBe(true)
    expect(hasCall(mock.callsFor("projects")[0]!, "in", "id", ["p1"])).toBe(
      true,
    )
    expect(signals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "task", url: "/app/tarefas/task-1" }),
        expect.objectContaining({
          kind: "ticket",
          url: "/app/tickets/ticket-1",
        }),
      ]),
    )
  })

  it("owner vê faturas e contratos e não consulta project_members", async () => {
    const mock = createSupabaseMock({})

    await collect(mock.client, "owner")

    expect(mock.callsFor("project_members")).toHaveLength(0)
    expect(mock.callsFor("invoices")).toHaveLength(1)
    expect(mock.callsFor("contracts")).toHaveLength(1)
  })

  it("admin também vê faturas e contratos", async () => {
    const mock = createSupabaseMock({})

    await collect(mock.client, "admin")

    expect(mock.callsFor("project_members")).toHaveLength(0)
    expect(mock.callsFor("invoices")).toHaveLength(1)
    expect(mock.callsFor("contracts")).toHaveLength(1)
  })

  it("ordena por severidade e limita a 12 sinais", async () => {
    const tasks = Array.from({ length: 20 }, (_, i) =>
      taskRow({ id: `task-${i}` }),
    )
    const mock = createSupabaseMock({ tasks: { data: tasks, error: null } })

    const signals = await collect(mock.client)

    expect(signals).toHaveLength(12)
    expect(signals[0]?.severity).toBeGreaterThanOrEqual(
      signals[1]?.severity ?? 0,
    )
    expect(hasCall(mock.callsFor("tasks")[0]!, "limit", 20)).toBe(true)
  })

  it("member só vê tickets atribuídos a ele ou sem responsável", async () => {
    const mock = createSupabaseMock({
      tickets: {
        data: [
          ticketRow({ assignee_id: "u1" }),
          ticketRow({ id: "ticket-3", assignee_id: null }),
        ],
        error: null,
      },
    })

    const signals = await collect(mock.client)

    expect(signals.map((s) => s.id)).toEqual([
      "ticket:ticket-1",
      "ticket:ticket-3",
    ])
    expect(
      hasCall(
        mock.callsFor("tickets")[0]!,
        "or",
        "assignee_id.eq.u1,assignee_id.is.null",
      ),
    ).toBe(true)
  })

  it("lead de outro responsável não entra para member", async () => {
    const mock = createSupabaseMock({
      lead_activities: {
        data: [
          leadActivityRow(),
          leadActivityRow({
            id: "act-2",
            lead_id: "lead-2",
            author_id: "u2",
            lead: {
              name: "Outra padaria",
              assignee_id: "u2",
              deleted_at: null,
            },
          }),
        ],
        error: null,
      },
    })

    const signals = await collect(mock.client)

    expect(signals.map((s) => s.id)).toEqual(["lead:act-1"])
    expect(
      hasCall(mock.callsFor("lead_activities")[0]!, "eq", "tenant_id", "t1"),
    ).toBe(true)
  })

  it("owner vê os leads de todos os responsáveis", async () => {
    const mock = createSupabaseMock({
      lead_activities: {
        data: [
          leadActivityRow(),
          leadActivityRow({
            id: "act-2",
            lead_id: "lead-2",
            author_id: "u2",
            lead: {
              name: "Outra padaria",
              assignee_id: "u2",
              deleted_at: null,
            },
          }),
        ],
        error: null,
      },
    })

    const signals = await collect(mock.client, "owner")

    expect(signals.map((s) => s.id)).toEqual(["lead:act-1", "lead:act-2"])
  })

  it("dois próximos passos do mesmo lead geram sinais distintos", async () => {
    const mock = createSupabaseMock({
      lead_activities: {
        data: [
          leadActivityRow(),
          leadActivityRow({
            id: "act-2",
            next_step_at: "2026-12-01T13:00:00.000Z",
            next_step_note: "Enviar proposta",
          }),
        ],
        error: null,
      },
    })

    const signals = await collect(mock.client)

    expect(signals.map((s) => s.id)).toEqual(["lead:act-1", "lead:act-2"])
    expect(signals.map((s) => s.url)).toEqual([
      "/app/leads/lead-1",
      "/app/leads/lead-1",
    ])
  })

  it("não passa de 12 sinais com mais de 20 leads", async () => {
    const rows = Array.from({ length: 25 }, (_, i) =>
      leadActivityRow({
        id: `act-${i}`,
        lead_id: `lead-${i}`,
        lead: { name: `Lead ${i}`, assignee_id: "u1", deleted_at: null },
      }),
    )
    const mock = createSupabaseMock({
      lead_activities: { data: rows, error: null },
    })

    const signals = await collect(mock.client)

    expect(signals.map((s) => s.id)).toEqual(
      Array.from({ length: 12 }, (_, i) => `lead:act-${i}`),
    )
  })

  it("monta título, fatos, severidade e URL de cada tipo", async () => {
    const mock = createSupabaseMock({
      tasks: { data: [taskRow()], error: null },
      projects: { data: [projectRow()], error: null },
      invoices: { data: [invoiceRow()], error: null },
      contracts: { data: [contractRow()], error: null },
      tickets: { data: [ticketRow()], error: null },
      lead_activities: { data: [leadActivityRow()], error: null },
    })

    const signals = await collect(mock.client, "owner")

    expect(signals.map((s) => s.kind)).toEqual([
      "task",
      "invoice",
      "lead",
      "project",
      "ticket",
      "contract",
    ])

    expect(byKind(signals, "task")).toEqual({
      id: "task:task-1",
      kind: "task",
      title: "Tarefa: Revisar proposta",
      facts: ["Vence em 20/11/2026", "Projeto: Site", "Status: Não iniciada"],
      severity: 111,
      url: "/app/tarefas/task-1",
    })

    expect(byKind(signals, "project")).toEqual({
      id: "project:p1",
      kind: "project",
      title: "Projeto: Site",
      facts: ["Prazo: 05/12/2026", "Progresso: 40%", "Cliente: Padaria Sol"],
      severity: 71,
      url: "/app/projetos/p1",
    })

    expect(byKind(signals, "invoice")).toEqual({
      id: "invoice:inv-1",
      kind: "invoice",
      title: "Fatura INV-1",
      facts: [
        "Vence em 28/11/2026",
        `Total: ${formatMoney(4200, "BRL")}`,
        "Cliente: Padaria Sol",
      ],
      severity: 101,
      url: "/app/faturas/inv-1",
    })

    expect(byKind(signals, "contract")).toEqual({
      id: "contract:c-1",
      kind: "contract",
      title: "Contrato: Suporte anual",
      facts: ["Termina em 20/12/2026", `Valor: ${formatMoney(12000, "BRL")}`],
      severity: 61,
      url: "/app/contratos/c-1",
    })

    expect(byKind(signals, "lead")).toEqual({
      id: "lead:act-1",
      kind: "lead",
      title: "Próximo passo: Padaria Central",
      facts: [
        `Para ${formatNextStep("2026-11-30T13:00:00.000Z")}`,
        "Nota: Ligar para confirmar",
      ],
      severity: 88,
      url: "/app/leads/lead-1",
    })

    expect(byKind(signals, "ticket")).toEqual({
      id: "ticket:ticket-1",
      kind: "ticket",
      title: "Ticket TK-1: Erro no login",
      facts: [
        "Status: Aberto",
        "Prioridade: Média",
        "Sem atualização desde 25/11/2026",
      ],
      severity: 62,
      url: "/app/tickets/ticket-1",
    })
  })

  it("severidade da tarefa acompanha o prazo", async () => {
    const mock = createSupabaseMock({
      tasks: {
        data: [
          taskRow({ id: "muito-atrasada", due_date: "2026-11-01" }),
          taskRow({ id: "hoje", due_date: TODAY }),
          taskRow({ id: "futura", due_date: addDaysIso(TODAY, 3) }),
        ],
        error: null,
      },
    })

    const signals = await collect(mock.client)

    expect(signals.map((s) => [s.id, s.severity])).toEqual([
      ["task:muito-atrasada", 130],
      ["task:hoje", 95],
      ["task:futura", 77],
    ])
  })

  it("contrato vencido avisa 'Venceu em' e tem severidade com teto", async () => {
    const mock = createSupabaseMock({
      contracts: {
        data: [
          contractRow({ id: "c-vencido", end_date: addDaysIso(TODAY, -6) }),
          contractRow({ id: "c-antigo", end_date: addDaysIso(TODAY, -90) }),
          contractRow({ id: "c-renovacao", end_date: addDaysIso(TODAY, 20) }),
        ],
        error: null,
      },
    })

    const signals = await collect(mock.client, "owner")
    const contracts = signals.filter((signal) => signal.kind === "contract")

    expect(
      hasCall(
        mock.callsFor("contracts")[0]!,
        "gte",
        "end_date",
        addDaysIso(TODAY, -7),
      ),
    ).toBe(true)
    expect(contracts).toEqual([
      expect.objectContaining({
        id: "contract:c-antigo",
        facts: expect.arrayContaining(["Venceu em 02/09/2026"]),
        severity: 85,
      }),
      expect.objectContaining({
        id: "contract:c-vencido",
        facts: expect.arrayContaining(["Venceu em 25/11/2026"]),
        severity: 73,
      }),
      expect.objectContaining({
        id: "contract:c-renovacao",
        facts: expect.arrayContaining(["Termina em 21/12/2026"]),
        severity: 60,
      }),
    ])
  })

  it("aplica os filtros de tenant, data e status", async () => {
    const mock = createSupabaseMock({})

    await collect(mock.client, "owner")

    const taskCalls = mock.callsFor("tasks")[0]!
    expect(
      hasCall(
        taskCalls,
        "select",
        "id, name, status, priority, due_date, project:projects(name)",
      ),
    ).toBe(true)
    expect(hasCall(taskCalls, "eq", "tenant_id", "t1")).toBe(true)
    expect(hasCall(taskCalls, "eq", "assignee_id", "u1")).toBe(true)
    expect(hasCall(taskCalls, "neq", "status", 5)).toBe(true)
    expect(hasCall(taskCalls, "not", "due_date", "is", null)).toBe(true)
    expect(hasCall(taskCalls, "lte", "due_date", addDaysIso(TODAY, 7))).toBe(
      true,
    )
    expect(hasCall(taskCalls, "is", "deleted_at", null)).toBe(true)
    expect(hasCall(taskCalls, "order", "due_date")).toBe(true)

    const projectCalls = mock.callsFor("projects")[0]!
    expect(
      hasCall(
        projectCalls,
        "select",
        "id, name, status, deadline, progress, company:companies(name)",
      ),
    ).toBe(true)
    expect(hasCall(projectCalls, "eq", "tenant_id", "t1")).toBe(true)
    expect(hasCall(projectCalls, "lte", "deadline", addDaysIso(TODAY, 7))).toBe(
      true,
    )
    expect(hasCall(projectCalls, "not", "status", "in", "(4,5)")).toBe(true)
    expect(hasCall(projectCalls, "is", "deleted_at", null)).toBe(true)

    const invoiceCalls = mock.callsFor("invoices")[0]!
    expect(
      hasCall(
        invoiceCalls,
        "select",
        "id, formatted_number, status, total, currency, due_date, company:companies(name)",
      ),
    ).toBe(true)
    expect(hasCall(invoiceCalls, "eq", "tenant_id", "t1")).toBe(true)
    expect(hasCall(invoiceCalls, "in", "status", [1, 3])).toBe(true)
    expect(hasCall(invoiceCalls, "lte", "due_date", addDaysIso(TODAY, 7))).toBe(
      true,
    )
    expect(hasCall(invoiceCalls, "is", "deleted_at", null)).toBe(true)

    const contractCalls = mock.callsFor("contracts")[0]!
    expect(
      hasCall(contractCalls, "select", "id, title, status, value, end_date"),
    ).toBe(true)
    expect(hasCall(contractCalls, "eq", "tenant_id", "t1")).toBe(true)
    expect(hasCall(contractCalls, "eq", "status", 1)).toBe(true)
    expect(
      hasCall(contractCalls, "gte", "end_date", addDaysIso(TODAY, -7)),
    ).toBe(true)
    expect(
      hasCall(contractCalls, "lte", "end_date", addDaysIso(TODAY, 30)),
    ).toBe(true)
    expect(hasCall(contractCalls, "is", "deleted_at", null)).toBe(true)

    const ticketCalls = mock.callsFor("tickets")[0]!
    expect(
      hasCall(
        ticketCalls,
        "select",
        "id, formatted_number, subject, status, priority, updated_at, assignee_id",
      ),
    ).toBe(true)
    expect(hasCall(ticketCalls, "eq", "tenant_id", "t1")).toBe(true)
    expect(hasCall(ticketCalls, "in", "status", [1, 2, 3])).toBe(true)
    expect(
      hasCall(
        ticketCalls,
        "lt",
        "updated_at",
        `${addDaysIso(TODAY, -3)}T00:00:00.000Z`,
      ),
    ).toBe(true)
    expect(hasCall(ticketCalls, "is", "deleted_at", null)).toBe(true)
    expect(
      ticketCalls
        .filter((call) => call.method === "order")
        .map((call) => call.args),
    ).toEqual([["priority", { ascending: false }], ["updated_at"]])
    expect(
      hasCall(ticketCalls, "or", "assignee_id.eq.u1,assignee_id.is.null"),
    ).toBe(false)

    const leadCalls = mock.callsFor("lead_activities")[0]!
    expect(hasCall(leadCalls, "eq", "tenant_id", "t1")).toBe(true)
    expect(hasCall(leadCalls, "is", "next_step_done_at", null)).toBe(true)
  })

  it("devolve lista vazia quando não há dados", async () => {
    const mock = createSupabaseMock({})

    const signals = await collect(mock.client)

    expect(signals).toEqual([])
    expect(mock.callsFor("project_members")).toHaveLength(1)
    expect(mock.callsFor("projects")).toHaveLength(0)
  })

  it("descarta a categoria quando a query falha", async () => {
    const mock = createSupabaseMock({
      tasks: { data: [taskRow()], error: { message: "boom" } },
      tickets: { data: [ticketRow()], error: null },
    })

    const signals = await collect(mock.client)

    expect(signals.map((s) => s.kind)).toEqual(["ticket"])
  })
})
