import { beforeEach, describe, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  enabled: true,
  membership: { tenantId: "t1", role: "owner" } as {
    tenantId: string
    role: "owner" | "admin" | "member"
  } | null,
}))

const { countsMock, getRuleMock, getSuggestionMock, resolveMock, execMock } =
  vi.hoisted(() => ({
    countsMock: vi.fn(),
    getRuleMock: vi.fn(),
    getSuggestionMock: vi.fn(),
    resolveMock: vi.fn(),
    execMock: vi.fn(),
  }))

const db = vi.hoisted(() => ({
  insertResult: { data: { id: "rule-new" }, error: null } as {
    data: { id: string } | null
    error: unknown
  },
  updateResult: { data: { id: "rule-1" }, error: null } as {
    data: { id: string } | null
    error: unknown
  },
}))

function chain(result: { data: unknown; error: unknown }) {
  const builder: Record<string, unknown> = {}
  const pass = () => builder
  for (const method of ["insert", "update", "select", "eq", "delete"]) {
    builder[method] = pass
  }
  builder.maybeSingle = () => Promise.resolve(result)
  builder.single = () => Promise.resolve(result)
  builder.then = (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) =>
    Promise.resolve(result).then(ok, no)
  return builder
}

vi.mock("@/lib/auth", () => ({ getUser: async () => state.user }))
vi.mock("@/lib/tenant", () => ({
  getActiveMembership: async () => state.membership,
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) =>
      chain(table === "automation_rules" ? db.insertResult : db.updateResult),
  }),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/server/queries/automations", () => ({
  isAutomationsEnabled: async () => state.enabled,
  countActiveRules: countsMock,
  getRule: getRuleMock,
  getSuggestion: getSuggestionMock,
  resolveSuggestion: resolveMock,
}))
vi.mock("@/server/automations/executors", () => ({
  EXECUTORS: { notify_user: execMock },
}))

import {
  resolveAutomationSuggestion,
  saveAutomationRule,
  setAutomationMode,
} from "@/server/actions/automations"

const definition = {
  version: 1 as const,
  trigger: "invoice.overdue" as const,
  conditions: [],
  actions: [{ action: "notify_user" as const, params: {} }],
}

const baseInput = {
  name: "Fatura vencida",
  description: "Avisa quando a fatura vence",
  dailyLimit: 20,
  definition,
}

describe("actions de automação", () => {
  beforeEach(() => {
    state.user = { id: "u1" }
    state.enabled = true
    state.membership = { tenantId: "t1", role: "owner" }
    countsMock.mockReset()
    countsMock.mockResolvedValue({ tenant: 0, user: 0 })
    getRuleMock.mockReset()
    getRuleMock.mockResolvedValue({
      id: "rule-1",
      status: "active",
      definition,
    })
    getSuggestionMock.mockReset()
    resolveMock.mockReset()
    execMock.mockReset()
    db.insertResult = { data: { id: "rule-new" }, error: null }
    db.updateResult = { data: { id: "rule-1" }, error: null }
  })

  it("membro não cria regra de escopo tenant", async () => {
    state.membership = { tenantId: "t1", role: "member" }
    const result = await saveAutomationRule({ ...baseInput, scope: "tenant" })
    expect(result).toEqual({ ok: false, error: "sem_permissao" })
  })

  it("membro cria regra pessoal", async () => {
    state.membership = { tenantId: "t1", role: "member" }
    const result = await saveAutomationRule({ ...baseInput, scope: "user" })
    expect(result).toEqual({ ok: true, id: "rule-new" })
  })

  it("recusa além do limite de regras", async () => {
    countsMock.mockResolvedValue({ tenant: 50, user: 0 })
    const result = await saveAutomationRule({ ...baseInput, scope: "tenant" })
    expect(result).toEqual({ ok: false, error: "limite_regras" })
  })

  it("recusa dailyLimit zero", async () => {
    const result = await saveAutomationRule({
      ...baseInput,
      scope: "tenant",
      dailyLimit: 0,
    })
    expect(result).toEqual({ ok: false, error: "dados_invalidos" })
  })

  it("não liga act em regra com ação sensível", async () => {
    getRuleMock.mockResolvedValue({
      id: "rule-1",
      definition: {
        ...definition,
        actions: [{ action: "draft_email", params: {} }],
      },
    })
    const result = await setAutomationMode({ id: "rule-1", mode: "act" })
    expect(result).toEqual({ ok: false, error: "acao_sensivel" })
  })

  it("aceitar sugestão executa a ação e fecha a pendência", async () => {
    getSuggestionMock.mockResolvedValue({
      id: "s1",
      ruleId: "rule-1",
      action: "notify_user",
      params: {
        rule: "Fatura vencida",
        _record: {
          entityType: "invoice",
          entityId: "11111111-1111-4111-8111-111111111111",
          values: { status: 1 },
          facts: ["Fatura vencida"],
          url: "/app/faturas/1",
        },
      },
    })
    resolveMock.mockResolvedValue(true)

    const result = await resolveAutomationSuggestion({
      id: "s1",
      decision: "accepted",
    })

    expect(result).toEqual({ ok: true, id: "s1" })
    expect(execMock).toHaveBeenCalledTimes(1)
    expect(execMock.mock.calls[0][0].params).toEqual({ rule: "Fatura vencida" })
    expect(resolveMock).toHaveBeenCalledWith(
      expect.objectContaining({ decision: "accepted" }),
    )
  })

  it("aceitar sem retrato do registro recusa", async () => {
    getSuggestionMock.mockResolvedValue({
      id: "s1",
      ruleId: "rule-1",
      action: "notify_user",
      params: {},
    })
    const result = await resolveAutomationSuggestion({
      id: "s1",
      decision: "accepted",
    })
    expect(result).toEqual({ ok: false, error: "acao_indisponivel" })
  })
})
