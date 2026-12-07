import { beforeEach, describe, expect, it, vi } from "vitest"
import { createSupabaseMock, hasCall } from "./supabase-mock"

const TENANT = "11111111-1111-4111-8111-111111111111"
const USER = "22222222-2222-4222-8222-222222222222"
const THREAD = "33333333-3333-4333-8333-333333333333"
const LEAD = "44444444-4444-4444-8444-444444444444"
const PROJECT = "55555555-5555-4555-8555-555555555555"
const STATUS = "66666666-6666-4666-8666-666666666666"
const COMPANY = "77777777-7777-4777-8777-777777777777"
const SOURCE = "88888888-8888-4888-8888-888888888888"

const state = vi.hoisted(() => ({
  membership: null as { tenantId: string; role: string } | null,
  supabase: null as unknown,
}))

vi.mock("@/lib/tenant", () => ({
  getActiveMembership: async () => state.membership,
}))
vi.mock("@/lib/auth", () => ({
  getUser: async () => ({ id: "22222222-2222-4222-8222-222222222222" }),
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.supabase,
}))
vi.mock("@/server/plan-limits", () => ({
  checkPlanLimit: vi.fn(async () => ({ ok: true })),
}))
vi.mock("@/server/queries/user-prefs", () => ({
  getUserPrefs: async () => ({
    locale: "de-DE",
    timeZone: "Europe/Berlin",
    textScale: 100,
  }),
}))
vi.mock("@/server/tasks/insert-task", () => ({
  insertTask: vi.fn(async () => ({ id: "task-9" })),
}))
vi.mock("@/server/queries/social", () => ({
  getSocialSettings: vi.fn(async () => ({ approval_required: false })),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import { revalidatePath } from "next/cache"
import { logger } from "@/lib/logger"
import { checkPlanLimit } from "@/server/plan-limits"
import { insertTask } from "@/server/tasks/insert-task"
import {
  confirmCalendarEventAction,
  confirmLeadAction,
  confirmLeadActivityAction,
  confirmLeadStatusAction,
  confirmSocialPostAction,
  confirmTaskAction,
  discardCardAction,
} from "@/server/actions/copilot-cards"

type Call = { method: string; args: unknown[] }
type Mock = ReturnType<typeof createSupabaseMock>

const has = (calls: Call[], method: string) =>
  calls.some((c) => c.method === method)

/**
 * Banco falso: a mensagem tem uma parte `tool-<tool>` em `input-available` e
 * `assistant_tool_calls` guarda estado de verdade (PK, conflito, update
 * condicional), para testar o duplo clique.
 */
function setup(
  tool: string,
  opts: {
    lead?: unknown
    status?: unknown
    source?: unknown
    project?: unknown
    company?: unknown
    member?: unknown
  } = {},
) {
  const rows = new Map<string, { status: string; result: unknown }>()
  let parts: Record<string, unknown>[] = [
    {
      type: `tool-${tool}`,
      toolCallId: "call-1",
      state: "input-available",
      input: {},
    },
  ]
  const pick = (key: keyof typeof opts, fallback: unknown) =>
    key in opts ? opts[key] : fallback

  const mock = createSupabaseMock({
    assistant_messages: (calls) => {
      const update = calls.find((c) => c.method === "update")
      if (update) {
        parts = (update.args[0] as { parts: typeof parts }).parts
        return { data: null, error: null }
      }
      return { data: { id: "msg-1", parts }, error: null }
    },
    assistant_tool_calls: (calls) => {
      const insert = calls.find((c) => c.method === "insert")
      if (insert) {
        if (rows.has("call-1")) {
          return { data: null, error: { code: "23505", message: "dup" } }
        }
        rows.set("call-1", { status: "pending", result: null })
        return { data: null, error: null }
      }
      const update = calls.find((c) => c.method === "update")
      if (update) {
        const values = update.args[0] as { status: string; result: unknown }
        const cond = calls.find(
          (c) => c.method === "eq" && c.args[0] === "status",
        )
        const current = rows.get("call-1")
        if (cond && current?.status !== cond.args[1]) {
          return { data: [], error: null }
        }
        rows.set("call-1", { ...current, ...values } as never)
        return { data: [{ tool_call_id: "call-1" }], error: null }
      }
      return { data: rows.get("call-1") ?? null, error: null }
    },
    leads: (calls) =>
      has(calls, "insert")
        ? { data: { id: "lead-new" }, error: null }
        : has(calls, "update")
          ? { data: null, error: null }
          : { data: pick("lead", { id: LEAD }), error: null },
    lead_statuses: { data: pick("status", { id: STATUS }), error: null },
    lead_sources: { data: pick("source", { id: SOURCE }), error: null },
    projects: { data: pick("project", { id: PROJECT }), error: null },
    companies: { data: pick("company", { id: COMPANY }), error: null },
    memberships: { data: pick("member", { user_id: USER }), error: null },
    calendar_events: { data: { id: "event-1" }, error: null },
  })
  state.supabase = mock.client
  return { mock, rows, parts: () => parts }
}

const ids = { threadId: THREAD, messageId: "msg-1", toolCallId: "call-1" }

function writes(mock: Mock, table: string, method: string) {
  return mock.callsFor(table).filter((calls) => has(calls, method))
}

function insertedRow(mock: Mock, table: string) {
  const calls = writes(mock, table, "insert").at(-1)
  return calls?.find((c) => c.method === "insert")?.args[0] as
    Record<string, unknown> | undefined
}

describe("cartões do Copiloto", () => {
  beforeEach(() => {
    state.membership = { tenantId: TENANT, role: "member" }
    vi.mocked(checkPlanLimit).mockResolvedValue({ ok: true } as never)
    vi.mocked(insertTask).mockClear()
    vi.mocked(revalidatePath).mockClear()
  })

  describe("confirmLeadAction", () => {
    const fields = {
      name: "Ana Souza",
      company: "Padaria Sol",
      email: "ana@sol.com",
      status_id: STATUS,
      source_id: SOURCE,
      value: 1500,
    }

    it("cria o lead, fecha o cartão e registra accepted", async () => {
      const { mock, rows, parts } = setup("proposeLead")

      const result = await confirmLeadAction({ ...ids, fields })

      expect(result).toEqual({
        status: "done",
        id: "lead-new",
        url: "/app/leads/lead-new",
      })
      expect(insertedRow(mock, "leads")).toMatchObject({
        tenant_id: TENANT,
        created_by: USER,
        name: "Ana Souza",
        company: "Padaria Sol",
        status_id: STATUS,
        source_id: SOURCE,
        value: 1500,
      })
      expect(rows.get("call-1")).toEqual({ status: "done", result })
      expect(parts()[0]).toMatchObject({
        state: "output-available",
        output: result,
      })
      expect(insertedRow(mock, "assistant_feedback")).toMatchObject({
        tenant_id: TENANT,
        user_id: USER,
        briefing_id: null,
        item_key: "proposeLead",
        action: "accepted",
        metadata: { threadId: THREAD, id: "lead-new" },
      })
      expect(revalidatePath).toHaveBeenCalledWith("/app/leads")
    })

    it("duplo clique: um único insert em leads", async () => {
      const { mock } = setup("proposeLead")

      const [a, b] = await Promise.all([
        confirmLeadAction({ ...ids, fields }),
        confirmLeadAction({ ...ids, fields }),
      ])

      expect(writes(mock, "leads", "insert")).toHaveLength(1)
      const results = [a, b]
      const done = results.filter((r) => r.status === "done")
      expect(done.length).toBeGreaterThanOrEqual(1)
      for (const r of results) {
        if (r.status !== "done") {
          expect(r).toEqual({
            status: "error",
            message: "Esta ação já está sendo processada.",
          })
        } else {
          expect(r).toEqual(done[0])
        }
      }
    })

    it("depois de feito, confirmar de novo devolve o mesmo resultado sem gravar", async () => {
      const { mock } = setup("proposeLead")
      const first = await confirmLeadAction({ ...ids, fields })

      const second = await confirmLeadAction({ ...ids, fields })

      expect(second).toEqual(first)
      expect(writes(mock, "leads", "insert")).toHaveLength(1)
    })

    it("limite do plano atingido → erro com a mensagem do plano", async () => {
      vi.mocked(checkPlanLimit).mockResolvedValue({
        ok: false,
        message: "Seu plano permite até 50 leads.",
      } as never)
      const { mock, rows } = setup("proposeLead")

      const result = await confirmLeadAction({ ...ids, fields })

      expect(result).toEqual({
        status: "error",
        message: "Seu plano permite até 50 leads.",
      })
      expect(writes(mock, "leads", "insert")).toHaveLength(0)
      expect(rows.get("call-1")?.status).toBe("error")
    })

    it("etapa de outro tenant → erro, nada inserido", async () => {
      const { mock } = setup("proposeLead", { status: null })

      const result = await confirmLeadAction({ ...ids, fields })

      expect(result.status).toBe("error")
      expect(writes(mock, "leads", "insert")).toHaveLength(0)
      const query = mock.callsFor("lead_statuses")[0]!
      expect(hasCall(query, "eq", "tenant_id", TENANT)).toBe(true)
    })

    it("origem de outro tenant → erro, nada inserido", async () => {
      const { mock } = setup("proposeLead", { source: null })

      const result = await confirmLeadAction({ ...ids, fields })

      expect(result.status).toBe("error")
      expect(writes(mock, "leads", "insert")).toHaveLength(0)
    })

    it("depois de um erro, pode tentar de novo", async () => {
      const { mock } = setup("proposeLead", { status: null })
      expect((await confirmLeadAction({ ...ids, fields })).status).toBe("error")

      const retry = await confirmLeadAction({
        ...ids,
        fields: { ...fields, status_id: undefined },
      })

      expect(retry.status).toBe("done")
      expect(writes(mock, "leads", "insert")).toHaveLength(1)
    })

    it("mensagem ainda não gravada → pede para aguardar", async () => {
      setup("proposeTask")

      const result = await confirmLeadAction({ ...ids, fields })

      expect(result).toEqual({
        status: "error",
        message: "Aguarde um instante e tente de novo.",
      })
    })

    it("sem empresa ativa", async () => {
      state.membership = null
      const { mock } = setup("proposeLead")

      const result = await confirmLeadAction({ ...ids, fields })

      expect(result.status).toBe("error")
      expect(writes(mock, "assistant_tool_calls", "insert")).toHaveLength(0)
    })
  })

  describe("confirmLeadActivityAction", () => {
    it("converte o próximo passo do fuso da pessoa (Berlim) e fecha o aberto", async () => {
      const { mock } = setup("proposeLeadActivity")

      const result = await confirmLeadActivityAction({
        ...ids,
        fields: {
          lead_id: LEAD,
          type: "call",
          description: "Pediu retorno",
          next_step_at: "2026-12-04T10:00",
          next_step_note: "Ligar de novo",
        },
      })

      expect(result).toEqual({
        status: "done",
        id: LEAD,
        url: `/app/leads/${LEAD}`,
      })
      const [close, insert] = mock.callsFor("lead_activities")
      expect(close).toContainEqual({ method: "eq", args: ["lead_id", LEAD] })
      expect(close).toContainEqual({
        method: "is",
        args: ["next_step_done_at", null],
      })
      expect(insert).toContainEqual({
        method: "insert",
        args: [
          {
            tenant_id: TENANT,
            lead_id: LEAD,
            author_id: USER,
            type: "call",
            description: "Pediu retorno",
            next_step_at: "2026-12-04T09:00:00.000Z",
            next_step_note: "Ligar de novo",
          },
        ],
      })
    })

    it("lead de outro tenant → erro, nada inserido", async () => {
      const { mock } = setup("proposeLeadActivity", { lead: null })

      const result = await confirmLeadActivityAction({
        ...ids,
        fields: { lead_id: LEAD, type: "note", description: "x" },
      })

      expect(result).toEqual({
        status: "error",
        message: "Lead não encontrado.",
      })
      expect(mock.callsFor("lead_activities")).toHaveLength(0)
      const query = mock.callsFor("leads")[0]!
      expect(hasCall(query, "eq", "tenant_id", TENANT)).toBe(true)
    })
  })

  describe("confirmLeadStatusAction", () => {
    it("muda a etapa do lead", async () => {
      const { mock } = setup("proposeLeadStatusChange")

      const result = await confirmLeadStatusAction({
        ...ids,
        fields: { lead_id: LEAD, status_id: STATUS },
      })

      expect(result).toEqual({
        status: "done",
        id: LEAD,
        url: `/app/leads/${LEAD}`,
      })
      const [update] = writes(mock, "leads", "update")
      expect(update).toContainEqual({
        method: "update",
        args: [{ status_id: STATUS }],
      })
      expect(hasCall(update!, "eq", "tenant_id", TENANT)).toBe(true)
    })

    it("etapa de outro tenant → erro, lead não muda", async () => {
      const { mock } = setup("proposeLeadStatusChange", { status: null })

      const result = await confirmLeadStatusAction({
        ...ids,
        fields: { lead_id: LEAD, status_id: STATUS },
      })

      expect(result.status).toBe("error")
      expect(writes(mock, "leads", "update")).toHaveLength(0)
    })

    it("lead de outro tenant → erro", async () => {
      const { mock } = setup("proposeLeadStatusChange", { lead: null })

      const result = await confirmLeadStatusAction({
        ...ids,
        fields: { lead_id: LEAD, status_id: STATUS },
      })

      expect(result.status).toBe("error")
      expect(writes(mock, "leads", "update")).toHaveLength(0)
    })
  })

  describe("confirmTaskAction", () => {
    it("sem project_id → erro de validação, nada gravado", async () => {
      const { mock } = setup("proposeTask")

      const result = await confirmTaskAction({
        ...ids,
        fields: { name: "Enviar proposta" },
      })

      expect(result.status).toBe("error")
      expect(insertTask).not.toHaveBeenCalled()
      expect(writes(mock, "assistant_tool_calls", "insert")).toHaveLength(0)
    })

    it("erro lançado no exec loga só o nome, nunca a mensagem", async () => {
      setup("proposeTask")
      vi.mocked(logger.error).mockClear()
      vi.mocked(insertTask).mockRejectedValueOnce(
        new Error("falha com dado do cliente Ana Souza"),
      )

      const result = await confirmTaskAction({
        ...ids,
        fields: { project_id: PROJECT, name: "Enviar proposta" },
      })

      expect(result.status).toBe("error")
      const logged = JSON.stringify(vi.mocked(logger.error).mock.calls)
      expect(logged).toContain("copilot.card_failed")
      expect(logged).toContain("error_name")
      expect(logged).not.toContain("Ana Souza")
    })

    it("com projeto do tenant → insertTask e url da tarefa", async () => {
      const { mock } = setup("proposeTask")

      const result = await confirmTaskAction({
        ...ids,
        fields: {
          project_id: PROJECT,
          name: "Enviar proposta",
          due_date: "2026-12-10",
          priority: 3,
        },
      })

      expect(result).toEqual({
        status: "done",
        id: "task-9",
        url: "/app/tarefas/task-9",
      })
      expect(insertTask).toHaveBeenCalledWith(
        mock.client,
        TENANT,
        USER,
        expect.objectContaining({
          project_id: PROJECT,
          name: "Enviar proposta",
          due_date: "2026-12-10",
          priority: 3,
          status: 1,
          assignee_id: USER,
        }),
      )
      const query = mock.callsFor("projects")[0]!
      expect(hasCall(query, "eq", "tenant_id", TENANT)).toBe(true)
    })

    it("projeto de outro tenant → erro, insertTask não chamado", async () => {
      setup("proposeTask", { project: null })

      const result = await confirmTaskAction({
        ...ids,
        fields: { project_id: PROJECT, name: "Enviar proposta" },
      })

      expect(result.status).toBe("error")
      expect(insertTask).not.toHaveBeenCalled()
    })

    it("responsável que não é membro → erro", async () => {
      setup("proposeTask", { member: null })

      const result = await confirmTaskAction({
        ...ids,
        fields: {
          project_id: PROJECT,
          name: "Enviar proposta",
          assignee_id: COMPANY,
        },
      })

      expect(result).toEqual({
        status: "error",
        message: "Responsável inválido.",
      })
      expect(insertTask).not.toHaveBeenCalled()
    })
  })

  describe("confirmCalendarEventAction", () => {
    it("converte o início do fuso da pessoa (Berlim)", async () => {
      const { mock } = setup("proposeCalendarEvent")

      const result = await confirmCalendarEventAction({
        ...ids,
        fields: {
          title: "Reunião com a Ana",
          start_at: "2026-12-04T10:00",
          end_at: "2026-12-04T11:00",
          company_id: COMPANY,
          project_id: PROJECT,
        },
      })

      expect(result).toEqual({
        status: "done",
        id: "event-1",
        url: "/app/calendario?month=2026-12",
      })
      expect(insertedRow(mock, "calendar_events")).toEqual({
        tenant_id: TENANT,
        created_by: USER,
        title: "Reunião com a Ana",
        description: null,
        start_at: "2026-12-04T09:00:00.000Z",
        end_at: "2026-12-04T10:00:00.000Z",
        company_id: COMPANY,
        project_id: PROJECT,
      })
      expect(revalidatePath).toHaveBeenCalledWith("/app/calendario")
    })

    it("cliente de outro tenant → erro, nada inserido", async () => {
      const { mock } = setup("proposeCalendarEvent", { company: null })

      const result = await confirmCalendarEventAction({
        ...ids,
        fields: {
          title: "Reunião",
          start_at: "2026-12-04T10:00",
          company_id: COMPANY,
        },
      })

      expect(result.status).toBe("error")
      expect(writes(mock, "calendar_events", "insert")).toHaveLength(0)
    })

    it("projeto de outro tenant → erro, nada inserido", async () => {
      const { mock } = setup("proposeCalendarEvent", { project: null })

      const result = await confirmCalendarEventAction({
        ...ids,
        fields: {
          title: "Reunião",
          start_at: "2026-12-04T10:00",
          project_id: PROJECT,
        },
      })

      expect(result.status).toBe("error")
      expect(writes(mock, "calendar_events", "insert")).toHaveLength(0)
    })
  })

  describe("discardCardAction", () => {
    it("grava declined e a parte fica output-available com discarded", async () => {
      const { mock, rows, parts } = setup("proposeLead")

      const result = await discardCardAction({ ...ids, tool: "proposeLead" })

      expect(result).toEqual({ status: "discarded" })
      expect(rows.get("call-1")).toEqual({
        status: "discarded",
        result: { status: "discarded" },
      })
      expect(parts()[0]).toMatchObject({
        state: "output-available",
        output: { status: "discarded" },
      })
      expect(insertedRow(mock, "assistant_feedback")).toMatchObject({
        item_key: "proposeLead",
        action: "declined",
        metadata: { threadId: THREAD, id: null },
      })
    })

    it("ferramenta desconhecida → erro", async () => {
      setup("proposeLead")

      const result = await discardCardAction({
        ...ids,
        tool: "deleteEverything" as never,
      })

      expect(result.status).toBe("error")
    })

    it("depois de descartado, confirmar devolve discarded sem gravar", async () => {
      const { mock } = setup("proposeLead")
      await discardCardAction({ ...ids, tool: "proposeLead" })

      const result = await confirmLeadAction({
        ...ids,
        fields: { name: "Ana" },
      })

      expect(result).toEqual({ status: "discarded" })
      expect(writes(mock, "leads", "insert")).toHaveLength(0)
    })
  })

  describe("confirmSocialPostAction", () => {
    it("cria post social com contas válidas e retorna link /app/social/<id>", async () => {
      const ACCOUNT = "99999999-9999-4999-8999-999999999999"
      const rows = new Map<string, { status: string; result: unknown }>()
      let parts: Record<string, unknown>[] = [
        {
          type: "tool-proposeSocialPost",
          toolCallId: "call-1",
          state: "input-available",
          input: {},
        },
      ]
      const mock = createSupabaseMock({
        assistant_messages: (calls) => {
          const update = calls.find((c) => c.method === "update")
          if (update) {
            parts = (update.args[0] as { parts: typeof parts }).parts
            return { data: null, error: null }
          }
          return { data: { id: "msg-1", parts }, error: null }
        },
        assistant_tool_calls: (calls) => {
          if (calls.find((c) => c.method === "insert")) {
            rows.set("call-1", { status: "pending", result: null })
            return { data: null, error: null }
          }
          if (calls.find((c) => c.method === "update")) {
            return { data: [{ tool_call_id: "call-1" }], error: null }
          }
          return { data: rows.get("call-1") ?? null, error: null }
        },
        companies: { data: { id: COMPANY }, error: null },
        social_accounts: {
          data: [{ id: ACCOUNT, company_id: COMPANY }],
          error: null,
        },
        social_posts: { data: { id: "post-1" }, error: null },
        social_post_targets: { data: null, error: null },
        social_post_events: { data: null, error: null },
        assistant_feedback: { data: null, error: null },
      })
      state.supabase = mock.client

      const result = await confirmSocialPostAction({
        ...ids,
        fields: {
          company_id: COMPANY,
          content: "Lançamento da campanha de verão!",
          target_ids: [ACCOUNT],
          requires_approval: true,
        },
      })

      expect(result).toEqual({
        status: "done",
        id: "post-1",
        url: "/app/social/post-1",
      })
      expect(writes(mock, "social_posts", "insert")).toHaveLength(1)
      expect(writes(mock, "social_post_targets", "insert")).toHaveLength(1)
    })

    it("rejeita conta social pertencente a outro cliente", async () => {
      const ACCOUNT = "99999999-9999-4999-8999-999999999999"
      const OTHER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
      const { mock } = setup("proposeSocialPost")
      const mockWithAccounts = createSupabaseMock({
        assistant_messages: {
          data: {
            id: "msg-1",
            parts: [
              {
                type: "tool-proposeSocialPost",
                toolCallId: "call-1",
                state: "input-available",
                input: {},
              },
            ],
          },
          error: null,
        },
        assistant_tool_calls: { data: null, error: null },
        companies: { data: { id: COMPANY }, error: null },
        social_accounts: {
          data: [{ id: ACCOUNT, company_id: OTHER }],
          error: null,
        },
      })
      state.supabase = mockWithAccounts.client
      expect(mock).toBeDefined()

      const result = await confirmSocialPostAction({
        ...ids,
        fields: {
          company_id: COMPANY,
          content: "Post teste",
          target_ids: [ACCOUNT],
        },
      })

      expect(result.status).toBe("error")
      expect(writes(mockWithAccounts, "social_posts", "insert")).toHaveLength(0)
    })
  })
})

describe("ferramentas de cartão", () => {
  it("seis cartões sem execute, com saída validada", async () => {
    const { buildCopilotCardTools } =
      await import("@/server/ai/assistant/copilot/tools-cards")
    const tools = buildCopilotCardTools()

    expect(Object.keys(tools).sort()).toEqual([
      "proposeCalendarEvent",
      "proposeLead",
      "proposeLeadActivity",
      "proposeLeadStatusChange",
      "proposeSocialPost",
      "proposeTask",
    ])
    for (const tool of Object.values(tools)) {
      expect(tool).not.toHaveProperty("execute")
      expect(tool.outputSchema).toBeDefined()
    }
  })

  it("buildCopilotTools inclui os cartões e o draftEmail", async () => {
    const { buildCopilotTools } = await import("@/server/ai/assistant/copilot")
    const tools = buildCopilotTools({
      supabase: createSupabaseMock().client as never,
      tenantId: TENANT,
      userId: USER,
      role: "member",
      prefs: { locale: "pt-BR", timeZone: "Europe/Berlin", textScale: 100 },
    })

    expect(Object.keys(tools)).toEqual(
      expect.arrayContaining([
        "proposeLead",
        "proposeTask",
        "proposeCalendarEvent",
        "proposeSocialPost",
        "getClientBrandKit",
        "draftEmail",
        "listTasks",
      ]),
    )
    expect(tools.draftEmail).not.toHaveProperty("execute")
  })
})
