import { beforeEach, describe, expect, it, vi } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import type { AutomationRecord } from "@/server/automations/engine"

const { insertTaskMock, notifyMock, activityMock, setStatusMock } = vi.hoisted(
  () => ({
    insertTaskMock: vi.fn(),
    notifyMock: vi.fn(),
    activityMock: vi.fn(),
    setStatusMock: vi.fn(),
  }),
)

vi.mock("@/server/tasks/insert-task", () => ({ insertTask: insertTaskMock }))
vi.mock("@/server/notifications", () => ({
  createNotification: notifyMock,
}))
vi.mock("@/server/leads/insert-activity", () => ({
  insertLeadActivity: activityMock,
}))
vi.mock("@/server/leads/set-status", () => ({ setLeadStatus: setStatusMock }))

import { EXECUTORS } from "@/server/automations/executors"

const PROJECT = "11111111-1111-4111-8111-111111111111"
const TASK = "22222222-2222-4222-8222-222222222222"
const TICKET = "33333333-3333-4333-8333-333333333333"

const invoice: AutomationRecord = {
  entityType: "invoice",
  entityId: "44444444-4444-4444-8444-444444444444",
  values: { project_id: PROJECT, status: 1 },
  facts: ["Fatura INV-104 vencida"],
  url: "/app/faturas/44444444-4444-4444-4444-444444444444",
}

const ticket: AutomationRecord = {
  entityType: "ticket",
  entityId: TICKET,
  values: { status: 1 },
  facts: ["Ticket sem retorno"],
  url: `/app/tickets/${TICKET}`,
}

function chain(result: { data?: unknown; error?: unknown } = {}) {
  const builder: Record<string, unknown> = {}
  const passthrough = () => builder
  for (const method of ["eq", "update", "insert", "select"]) {
    builder[method] = passthrough
  }
  builder.then = (
    ok: (v: unknown) => unknown,
    fail?: (e: unknown) => unknown,
  ) => Promise.resolve({ data: null, error: null, ...result }).then(ok, fail)
  return builder
}

function client(result?: { data?: unknown; error?: unknown }) {
  return {
    from: () => chain(result),
  } as unknown as SupabaseClient<Database>
}

const base = { tenantId: "t1", userId: "u1", client: client() }

describe("executores de automação", () => {
  beforeEach(() => {
    insertTaskMock.mockReset()
    notifyMock.mockReset()
    activityMock.mockReset()
    setStatusMock.mockReset()
  })

  it("create_task chama insertTask com nome, projeto e prazo", async () => {
    insertTaskMock.mockResolvedValue({ id: TASK })
    const out = await EXECUTORS.create_task!({
      ...base,
      record: { ...invoice, entityType: "task", entityId: TASK },
      params: { name: "Cobrar fatura", due_in_days: 2 },
    })
    expect(insertTaskMock).toHaveBeenCalledWith(
      expect.anything(),
      "t1",
      "u1",
      expect.objectContaining({ name: "Cobrar fatura", project_id: PROJECT }),
    )
    expect(out.url).toBe(`/app/tarefas/${TASK}`)
  })

  it("create_task sem projeto recusa", async () => {
    const noProject = { ...invoice, values: {} }
    await expect(
      EXECUTORS.create_task!({
        ...base,
        record: noProject,
        params: { name: "Sem projeto" },
      }),
    ).rejects.toThrow("projeto_obrigatorio")
    expect(insertTaskMock).not.toHaveBeenCalled()
  })

  it("assign_ticket devolve a url do ticket", async () => {
    const out = await EXECUTORS.assign_ticket!({
      ...base,
      record: ticket,
      params: { assignee_id: "u9" },
    })
    expect(out).toEqual({ entityId: TICKET, url: `/app/tickets/${TICKET}` })
  })

  it("add_comment recusa entidade sem comentário", async () => {
    await expect(
      EXECUTORS.add_comment!({
        ...base,
        record: ticket,
        params: {},
      }),
    ).rejects.toThrow("comentario_indisponivel")
  })

  it("draft_email recusa em vez de fingir envio", async () => {
    await expect(
      EXECUTORS.draft_email!({ ...base, record: invoice, params: {} }),
    ).rejects.toThrow("rascunho_indisponivel")
  })

  it("change_lead_stage sem etapa recusa em vez de tirar do funil", async () => {
    const lead = { ...invoice, entityType: "lead" as const }
    await expect(
      EXECUTORS.change_lead_stage!({ ...base, record: lead, params: {} }),
    ).rejects.toThrow("etapa_obrigatoria")
    expect(setStatusMock).not.toHaveBeenCalled()
  })

  it("assign_ticket sem responsável recusa em vez de desatribuir", async () => {
    await expect(
      EXECUTORS.assign_ticket!({ ...base, record: ticket, params: {} }),
    ).rejects.toThrow("responsavel_obrigatorio")
  })

  it("notify_user usa a chave de aviso e a url do registro", async () => {
    notifyMock.mockResolvedValue(true)
    await EXECUTORS.notify_user!({
      ...base,
      record: invoice,
      params: { rule: "Fatura vencida" },
    })
    expect(notifyMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        message: expect.objectContaining({ key: "automationTriggered" }),
        url: invoice.url,
      }),
    )
  })
})
