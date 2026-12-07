import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { createSupabaseMock, hasCall } from "./supabase-mock"

const { loggerError, getCachedBriefing, collectTodaySignals } = vi.hoisted(
  () => ({
    loggerError: vi.fn(),
    getCachedBriefing: vi.fn(),
    collectTodaySignals: vi.fn(),
  }),
)
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: loggerError },
}))
vi.mock("@/server/queries/assistant-briefings", () => ({ getCachedBriefing }))
vi.mock("@/server/ai/assistant/tenant/signals", () => ({ collectTodaySignals }))

import { buildCopilotTools } from "@/server/ai/assistant/copilot"
import { buildCopilotReadTools } from "@/server/ai/assistant/copilot/tools-read"
import { copilotUrl } from "@/server/ai/assistant/copilot/links"
import type { CopilotContext } from "@/server/ai/assistant/copilot/context"

type Mock = ReturnType<typeof createSupabaseMock>

const ID = "11111111-1111-4111-8111-111111111111"

function ctxOf(mock: Mock, over: Partial<CopilotContext> = {}) {
  return {
    supabase: mock.client as unknown as SupabaseClient<Database>,
    tenantId: "t1",
    userId: "u1",
    role: "admin",
    prefs: { locale: "de-DE", timeZone: "Europe/Berlin", textScale: 100 },
    ...over,
  } as CopilotContext
}

async function run(mock: Mock, name: string, input: unknown = {}, over = {}) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tools = buildCopilotReadTools(ctxOf(mock, over)) as Record<string, any>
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
  // 00:30 de 04/12 em Berlim; ainda 03/12 em São Paulo.
  vi.setSystemTime(new Date("2026-12-03T23:30:00Z"))
  loggerError.mockClear()
  getCachedBriefing.mockReset()
  collectTodaySignals.mockReset()
})
afterEach(() => vi.useRealTimers())

describe("copilotUrl", () => {
  it("monta os caminhos das telas", () => {
    expect(copilotUrl("company", "a")).toBe("/app/clientes/a")
    expect(copilotUrl("lead", "a")).toBe("/app/leads/a")
    expect(copilotUrl("project", "a")).toBe("/app/projetos/a")
    expect(copilotUrl("task", "a")).toBe("/app/tarefas/a")
    expect(copilotUrl("invoice", "a")).toBe("/app/faturas/a")
    expect(copilotUrl("estimate", "a")).toBe("/app/orcamentos/a")
    expect(copilotUrl("contract", "a")).toBe("/app/contratos/a")
    expect(copilotUrl("ticket", "a")).toBe("/app/tickets/a")
    expect(copilotUrl("kb", "a")).toBe("/app/base-conhecimento/a")
    expect(copilotUrl("calendar")).toBe("/app/calendario")
  })
})

describe("buildCopilotTools", () => {
  it("member não recebe ferramentas financeiras; admin recebe", () => {
    const mock = createSupabaseMock()
    const member = Object.keys(
      buildCopilotTools(ctxOf(mock, { role: "member" })),
    )
    const admin = Object.keys(buildCopilotTools(ctxOf(mock, { role: "admin" })))
    expect(member).toContain("listTasks")
    expect(member).not.toContain("listInvoices")
    expect(member).not.toContain("getFinancialSummary")
    expect(admin).toEqual(
      expect.arrayContaining(["listInvoices", "getFinancialSummary"]),
    )
  })

  it("nenhuma ferramenta de leitura é cartão; cartões não têm execute", () => {
    const ctx = ctxOf(createSupabaseMock(), { role: "owner" })
    const readNames = Object.keys(buildCopilotReadTools(ctx))
    expect(readNames.some((n) => n.startsWith("propose"))).toBe(false)
    const cards = Object.entries(buildCopilotTools(ctx)).filter(([n]) =>
      n.startsWith("propose"),
    )
    expect(cards.length).toBeGreaterThan(0)
    for (const [, card] of cards) expect(card).not.toHaveProperty("execute")
  })
})

describe("getToday", () => {
  const item = {
    signalId: "invoice:1",
    kind: "invoice",
    title: "Fatura",
    facts: [],
    why: "x",
    nextStep: "y",
    url: "/app/faturas/1",
  }

  it("usa o briefing em cache, filtrado pelo papel, e o dia no fuso da pessoa", async () => {
    getCachedBriefing.mockResolvedValue({
      payload: { summary: "1 item pede atenção hoje.", items: [item] },
    })
    const result = await run(
      createSupabaseMock(),
      "getToday",
      {},
      {
        role: "member",
      },
    )
    expect(getCachedBriefing).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-12-04",
        tenantId: "t1",
        userId: "u1",
      }),
    )
    expect(result.items).toEqual([])
    expect(collectTodaySignals).not.toHaveBeenCalled()
  })

  it("sem cache devolve os sinais, sem IA", async () => {
    getCachedBriefing.mockResolvedValue(null)
    collectTodaySignals.mockResolvedValue([
      {
        id: "task:1",
        kind: "task",
        title: "T",
        facts: ["f"],
        severity: 1,
        url: "/app/tarefas/1",
      },
    ])
    const result = await run(createSupabaseMock(), "getToday")
    expect(collectTodaySignals).toHaveBeenCalledWith(
      expect.objectContaining({ role: "admin", today: "2026-12-04" }),
    )
    expect(result.items[0]).toMatchObject({ url: "/app/tarefas/1" })
  })
})

describe("searchAll", () => {
  it("busca 4 tipos com termo saneado, 5 por tipo", async () => {
    const mock = createSupabaseMock({
      companies: { data: [{ id: "c1", name: "Acme" }], error: null },
      contacts: {
        data: [
          {
            id: "k1",
            first_name: "Ana",
            last_name: null,
            email: null,
            company_id: "c1",
          },
        ],
        error: null,
      },
      leads: { data: [{ id: "l1", name: "Lia", company: null }], error: null },
      projects: { data: [{ id: "p1", name: "Site", status: 2 }], error: null },
    })
    const result = await run(mock, "searchAll", { query: "ac%me,x" })
    for (const table of ["companies", "contacts", "leads", "projects"]) {
      const calls = mock.callsFor(table)[0]!
      expect(hasCall(calls, "eq", "tenant_id", "t1")).toBe(true)
      expect(hasCall(calls, "is", "deleted_at", null)).toBe(true)
      expect(hasCall(calls, "limit", 5)).toBe(true)
    }
    expect(
      hasCall(mock.callsFor("companies")[0]!, "ilike", "name", "%ac me x%"),
    ).toBe(true)
    expect(result.companies[0].url).toBe("/app/clientes/c1")
    expect(result.contacts[0]).toMatchObject({
      name: "Ana",
      url: "/app/clientes/c1",
    })
    expect(result.projects[0]).toMatchObject({
      status: "Em andamento",
      url: "/app/projetos/p1",
    })
  })
})

describe("getCompany360", () => {
  const tables = {
    companies: { data: { id: ID, name: "Acme" }, error: null },
    contacts: { data: [], error: null },
    projects: {
      data: [{ id: "p1", name: "Site", status: 2, deadline: "2026-12-10" }],
      error: null,
    },
    tickets: {
      data: [
        {
          id: "t9",
          formatted_number: "TK-1",
          subject: "S",
          status: 1,
          priority: 4,
        },
      ],
      error: null,
    },
    invoices: {
      data: [
        {
          id: "i1",
          formatted_number: "F-1",
          status: 1,
          total: 10,
          currency: "BRL",
          due_date: null,
        },
      ],
      error: null,
    },
  }

  it("admin vê faturas abertas; tudo no tenant e com limite", async () => {
    const mock = createSupabaseMock(tables)
    const result = await run(mock, "getCompany360", { company_id: ID })
    for (const t of ["contacts", "projects", "tickets", "invoices"]) {
      expect(scoped(mock.callsFor(t)[0]!)).toBe(true)
    }
    expect(result.projects[0]).toMatchObject({
      status: "Em andamento",
      deadline: { at: "2026-12-10", local: "10.12.26" },
    })
    expect(result.openTickets[0]).toMatchObject({ priority: "Crítica" })
    expect(result.openInvoices[0]).toMatchObject({
      status: "Em aberto",
      url: "/app/faturas/i1",
    })
  })

  it("member não consulta faturas", async () => {
    const mock = createSupabaseMock(tables)
    const result = await run(
      mock,
      "getCompany360",
      { company_id: ID },
      { role: "member" },
    )
    expect(mock.callsFor("invoices")).toHaveLength(0)
    expect(result).not.toHaveProperty("openInvoices")
  })
})

describe("leads", () => {
  it("listLeads: padrão não perdidos, tenant, limite, etapa e link", async () => {
    const mock = createSupabaseMock({
      leads: {
        data: [
          {
            id: "l1",
            name: "Lia",
            company: "X",
            email: null,
            value: 5,
            lost: false,
            updated_at: "2026-12-01T10:00:00Z",
            assignee_id: "u2",
            status: { name: "Novo" },
            source: { name: "Site" },
          },
        ],
        error: null,
      },
      profiles: { data: [{ id: "u2", full_name: "Bia" }], error: null },
    })
    const result = await run(mock, "listLeads")
    const calls = mock.callsFor("leads")[0]!
    expect(scoped(calls)).toBe(true)
    expect(hasCall(calls, "eq", "lost", false)).toBe(true)
    expect(result.leads[0]).toMatchObject({
      stage: "Novo",
      assignee: "Bia",
      url: "/app/leads/l1",
    })
  })

  it("listLeads stale_days compara updated_at com o limite no fuso", async () => {
    const mock = createSupabaseMock({ leads: { data: [], error: null } })
    await run(mock, "listLeads", { stale_days: 7 })
    // hoje em Berlim = 04/12; menos 7 dias = 27/11, 00:00 Berlim = 26/11 23:00Z
    expect(
      hasCall(
        mock.callsFor("leads")[0]!,
        "lt",
        "updated_at",
        "2026-11-26T23:00:00.000Z",
      ),
    ).toBe(true)
  })

  it("listLeads no_next_step descarta leads com passo em aberto", async () => {
    const mock = createSupabaseMock({
      leads: {
        data: [
          { id: "a", name: "A", status: null, source: null },
          { id: "b", name: "B", status: null, source: null },
        ],
        error: null,
      },
      lead_activities: { data: [{ lead_id: "a" }], error: null },
    })
    const result = await run(mock, "listLeads", { no_next_step: true })
    expect(result.leads.map((l: { id: string }) => l.id)).toEqual(["b"])
    expect(
      hasCall(
        mock.callsFor("lead_activities")[0]!,
        "is",
        "next_step_done_at",
        null,
      ),
    ).toBe(true)
  })

  it("getLead traz atividades e próximo passo em aberto no fuso", async () => {
    const mock = createSupabaseMock({
      leads: {
        data: {
          id: ID,
          name: "Lia",
          assignee_id: null,
          created_at: "2026-12-01T10:00:00Z",
          updated_at: "2026-12-02T10:00:00Z",
          status: { name: "Novo" },
          source: null,
        },
        error: null,
      },
      lead_activities: (calls) =>
        calls.some((c) => c.method === "not")
          ? {
              data: [
                {
                  id: "n1",
                  type: "call",
                  next_step_at: "2026-12-05T13:00:00Z",
                  next_step_note: "ligar",
                },
              ],
              error: null,
            }
          : {
              data: [
                {
                  id: "a1",
                  type: "note",
                  description: "oi",
                  created_at: "2026-12-01T10:00:00Z",
                  author_id: null,
                },
              ],
              error: null,
            },
    })
    const result = await run(mock, "getLead", { lead_id: ID })
    expect(result.lead).toMatchObject({
      stage: "Novo",
      url: `/app/leads/${ID}`,
    })
    expect(result.nextStep.at).toEqual({
      at: "2026-12-05T13:00:00Z",
      local: "05.12.26, 14:00",
    })
    expect(result.activities).toHaveLength(1)
    for (const calls of mock.callsFor("lead_activities")) {
      expect(hasCall(calls, "eq", "tenant_id", "t1")).toBe(true)
    }
  })

  it("listLeadOptions devolve etapas, origens e membros", async () => {
    const mock = createSupabaseMock({
      lead_statuses: {
        data: [
          {
            id: "s1",
            name: "Novo",
            position: 0,
            is_won: false,
            is_lost: false,
          },
        ],
        error: null,
      },
      lead_sources: { data: [{ id: "o1", name: "Site" }], error: null },
      memberships: {
        data: [{ user_id: "u1", role: "owner", profile: { full_name: "Eu" } }],
        error: null,
      },
    })
    const result = await run(mock, "listLeadOptions")
    expect(result.stages[0]).toMatchObject({ id: "s1", name: "Novo" })
    expect(result.members[0]).toEqual({ id: "u1", name: "Eu", role: "owner" })
    for (const t of ["lead_statuses", "lead_sources", "memberships"]) {
      expect(hasCall(mock.callsFor(t)[0]!, "eq", "tenant_id", "t1")).toBe(true)
      expect(hasCall(mock.callsFor(t)[0]!, "limit", 20)).toBe(true)
    }
  })
})

describe("projetos e tarefas", () => {
  it("listProjects traduz status, filtra prazo e dá link", async () => {
    const mock = createSupabaseMock({
      projects: {
        data: [
          {
            id: "p1",
            name: "Site",
            status: 3,
            start_date: null,
            deadline: "2026-12-10",
            progress: 10,
            company: { name: "Acme" },
          },
        ],
        error: null,
      },
    })
    const result = await run(mock, "listProjects", {
      status: 3,
      deadline_until: "hoje",
    })
    const calls = mock.callsFor("projects")[0]!
    expect(scoped(calls)).toBe(true)
    expect(hasCall(calls, "eq", "status", 3)).toBe(true)
    expect(hasCall(calls, "lte", "deadline", "2026-12-04")).toBe(true)
    expect(result.projects[0]).toMatchObject({
      status: "Em espera",
      client: "Acme",
      url: "/app/projetos/p1",
    })
  })

  it("getProjectStatus conta tarefas por status e atrasadas", async () => {
    const mock = createSupabaseMock({
      projects: {
        data: { id: ID, name: "Site", status: 2, progress: 0, company: null },
        error: null,
      },
      tasks: {
        data: [
          { status: 1, due_date: "2026-12-01" },
          { status: 1, due_date: null },
          { status: 5, due_date: "2026-11-01" },
        ],
        error: null,
      },
      milestones: {
        data: [{ id: "m1", name: "Beta", status: 1, due_date: null }],
        error: null,
      },
    })
    const result = await run(mock, "getProjectStatus", { project_id: ID })
    expect(result.tasksByStatus).toContainEqual({
      status: "Não iniciada",
      count: 2,
    })
    expect(result.overdueTasks).toBe(1)
    expect(result.milestones[0]).toMatchObject({ status: "Pendente" })
    expect(scoped(mock.callsFor("milestones")[0]!)).toBe(true)
  })

  it("listTasks sem filtro usa o próprio usuário e exclui concluídas", async () => {
    const mock = createSupabaseMock({
      tasks: {
        data: [
          {
            id: "k1",
            name: "Revisar",
            status: 4,
            priority: 3,
            due_date: "2026-12-04",
            assignee_id: "u1",
            project: { name: "Site" },
          },
        ],
        error: null,
      },
      profiles: { data: [{ id: "u1", full_name: "Eu" }], error: null },
    })
    const result = await run(mock, "listTasks")
    const calls = mock.callsFor("tasks")[0]!
    expect(scoped(calls)).toBe(true)
    expect(hasCall(calls, "eq", "assignee_id", "u1")).toBe(true)
    expect(hasCall(calls, "neq", "status", 5)).toBe(true)
    expect(result.tasks[0]).toMatchObject({
      status: "Em andamento",
      priority: "Alta",
      url: "/app/tarefas/k1",
    })
  })

  it("listTasks vencimento até hoje usa o dia no fuso da pessoa", async () => {
    const mock = createSupabaseMock({ tasks: { data: [], error: null } })
    await run(mock, "listTasks", { assignee: "all", due_until: "hoje" })
    const calls = mock.callsFor("tasks")[0]!
    expect(hasCall(calls, "lte", "due_date", "2026-12-04")).toBe(true)
    expect(
      calls.some((c) => c.method === "eq" && c.args[0] === "assignee_id"),
    ).toBe(false)
  })
})

describe("getCalendar", () => {
  it("sem período: 7 dias do início de hoje no fuso, com próximos passos", async () => {
    const mock = createSupabaseMock({
      calendar_events: {
        data: [
          {
            id: "e1",
            title: "Reunião",
            description: null,
            start_at: "2026-12-04T09:00:00Z",
            end_at: null,
          },
        ],
        error: null,
      },
      lead_activities: {
        data: [
          {
            id: "a",
            lead_id: "l1",
            type: "call",
            author_id: null,
            next_step_at: "2026-12-05T10:00:00Z",
            next_step_note: null,
            lead: { name: "Lia", assignee_id: null, deleted_at: null },
          },
        ],
        error: null,
      },
    })
    const result = await run(mock, "getCalendar")
    const calls = mock.callsFor("calendar_events")[0]!
    expect(scoped(calls)).toBe(true)
    expect(hasCall(calls, "gte", "start_at", "2026-12-03T23:00:00.000Z")).toBe(
      true,
    )
    expect(hasCall(calls, "lt", "start_at", "2026-12-10T23:00:00.000Z")).toBe(
      true,
    )
    expect(result.events[0]).toMatchObject({
      title: "Reunião",
      url: "/app/calendario",
    })
    expect(result.leadNextSteps[0]).toMatchObject({
      lead: "Lia",
      url: "/app/leads/l1",
    })
    expect(
      hasCall(
        mock.callsFor("lead_activities")[0]!,
        "is",
        "next_step_done_at",
        null,
      ),
    ).toBe(true)
  })
})

describe("tickets e base de conhecimento", () => {
  it("listTickets traduz status e prioridade", async () => {
    const mock = createSupabaseMock({
      tickets: {
        data: [
          {
            id: "t1",
            formatted_number: "TK-1",
            subject: "S",
            status: 3,
            priority: 2,
            assignee_id: null,
            created_at: "2026-12-01T10:00:00Z",
            company: { name: "Acme" },
          },
        ],
        error: null,
      },
    })
    const result = await run(mock, "listTickets", { priority: 2 })
    const calls = mock.callsFor("tickets")[0]!
    expect(scoped(calls)).toBe(true)
    expect(hasCall(calls, "eq", "priority", 2)).toBe(true)
    expect(result.tickets[0]).toMatchObject({
      status: "Em andamento",
      priority: "Média",
      client: "Acme",
      url: "/app/tickets/t1",
    })
  })

  it("searchKnowledgeBase devolve link do artigo", async () => {
    const mock = createSupabaseMock({
      kb_articles: {
        data: [{ id: "a1", title: "Senha", excerpt: null, content: "Passos" }],
        error: null,
      },
      faqs: { data: [], error: null },
    })
    const result = await run(mock, "searchKnowledgeBase", { query: "senha" })
    expect(
      hasCall(mock.callsFor("kb_articles")[0]!, "eq", "tenant_id", "t1"),
    ).toBe(true)
    expect(result.articles[0]).toMatchObject({
      url: "/app/base-conhecimento/a1",
    })
  })

  it("getClientBrandKit devolve kit, referências e contas sociais do cliente", async () => {
    const mock = createSupabaseMock({
      companies: { data: { id: ID, name: "Padaria Central" }, error: null },
      company_brand_kits: {
        data: {
          enforce_brand: true,
          primary_color: "#FF6600",
          secondary_color: null,
          accent_color: null,
          tone_of_voice: "Acolhedor",
          visual_style: "Fotos quentes",
          audience: "Bairro",
          guidelines: "Sem jargão",
        },
        error: null,
      },
      company_brand_assets: {
        data: [
          {
            id: "asset-1",
            kind: "image",
            title: "Pão artesanal",
            file_name: "pao.jpg",
            mime_type: "image/jpeg",
            is_reference: true,
            note: "Estilo luz natural",
          },
        ],
        error: null,
      },
      social_accounts: {
        data: [
          {
            id: "acc-1",
            provider: "instagram",
            display_name: "@padariacentral",
            company_id: ID,
          },
        ],
        error: null,
      },
    })
    const result = await run(mock, "getClientBrandKit", { company_id: ID })
    expect(result.company).toMatchObject({
      id: ID,
      name: "Padaria Central",
      url: `/app/clientes/${ID}`,
    })
    expect(result.brandKit?.tone_of_voice).toBe("Acolhedor")
    expect(result.brandBrief).toContain("#FF6600")
    expect(result.assets).toHaveLength(1)
    expect(result.socialAccounts).toEqual([
      {
        id: "acc-1",
        provider: "instagram",
        display_name: "@padariacentral",
        scope: "client",
      },
    ])
  })
})

describe("erros do Supabase", () => {
  it.each([
    ["searchAll", { query: "acme" }, "companies"],
    ["getCompany360", { company_id: ID }, "companies"],
    ["listLeads", {}, "leads"],
    ["getLead", { lead_id: ID }, "leads"],
    ["listLeadOptions", {}, "lead_statuses"],
    ["listProjects", {}, "projects"],
    ["getProjectStatus", { project_id: ID }, "projects"],
    ["listTasks", {}, "tasks"],
    ["getCalendar", {}, "calendar_events"],
    ["listTickets", {}, "tickets"],
    ["searchKnowledgeBase", { query: "senha" }, "kb_articles"],
    ["getClientBrandKit", { company_id: ID }, "companies"],
  ])("%s devolve QUERY_ERROR e loga", async (name, input, table) => {
    const mock = createSupabaseMock({
      [table]: { data: null, error: { message: "boom" } },
    })
    const result = await run(mock, name as string, input)
    expect(result).toEqual({ error: "Não foi possível consultar os dados." })
    expect(loggerError).toHaveBeenCalled()
  })
})
