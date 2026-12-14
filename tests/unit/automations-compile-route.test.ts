import { beforeEach, describe, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  membership: { tenantId: "t1", role: "owner" } as {
    tenantId: string
    role: "owner" | "admin" | "member"
  } | null,
  enabled: true,
  budget: "ok" as "ok" | "warn" | "blocked",
}))

const { compileMock, recordUsageMock } = vi.hoisted(() => ({
  compileMock: vi.fn(),
  recordUsageMock: vi.fn(),
}))

vi.mock("next-intl/server", () => ({ getLocale: async () => "pt-BR" }))
vi.mock("@/lib/auth", () => ({ getUser: async () => state.user }))
vi.mock("@/lib/tenant", () => ({
  getActiveMembership: async () => state.membership,
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: () => ({}) }),
}))
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))
vi.mock("@/server/queries/automations", () => ({
  isAutomationsEnabled: async () => state.enabled,
}))
vi.mock("@/server/rate-limit", () => ({
  checkAiRateLimit: async () => "allowed",
}))
vi.mock("@/server/ai/usage", () => ({
  BUDGET_BLOCKED_MESSAGE: "limite atingido",
  checkAiBudget: async () => ({ state: state.budget }),
  recordAiUsage: recordUsageMock,
}))
vi.mock("@/lib/ai/automation-compile", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return { ...actual, compileDefinition: compileMock }
})

import { POST } from "@/app/api/ai/automacoes/compilar/route"

function request(body: unknown): Request {
  return new Request("http://127.0.0.1/api/ai/automacoes/compilar", {
    method: "POST",
    body: JSON.stringify(body),
  })
}

const validBody = {
  text: "Quando uma fatura vencer, me avise e crie uma tarefa de cobrança.",
  scope: "tenant" as const,
}

describe("POST /api/ai/automacoes/compilar", () => {
  beforeEach(() => {
    state.user = { id: "u1" }
    state.membership = { tenantId: "t1", role: "owner" }
    state.enabled = true
    state.budget = "ok"
    compileMock.mockReset()
    recordUsageMock.mockReset()
    compileMock.mockResolvedValue({
      name: "Fatura vencida",
      definition: {
        version: 1,
        trigger: "invoice.overdue",
        conditions: [],
        actions: [{ action: "notify_user", params: {} }],
      },
      canonical: "Fatura vencida → avisar a pessoa.",
      explanation: "Fatura vencida → avisar a pessoa.",
      model: "m1",
      inputTokens: 10,
      outputTokens: 5,
      providerMetadata: {},
    })
  })

  it("401 sem usuário", async () => {
    state.user = null
    const response = await POST(request(validBody))
    expect(response.status).toBe(401)
  })

  it("403 sem empresa ativa", async () => {
    state.membership = null
    expect((await POST(request(validBody))).status).toBe(403)
  })

  it("404 com automações desligadas", async () => {
    state.enabled = false
    expect((await POST(request(validBody))).status).toBe(404)
  })

  it("400 com texto curto", async () => {
    const response = await POST(request({ text: "curto", scope: "user" }))
    expect(response.status).toBe(400)
  })

  it("403 quando membro pede regra da empresa", async () => {
    state.membership = { tenantId: "t1", role: "member" }
    expect((await POST(request(validBody))).status).toBe(403)
  })

  it("402 quando o orçamento está bloqueado", async () => {
    state.budget = "blocked"
    expect((await POST(request(validBody))).status).toBe(402)
  })

  it("200 devolve a frase canônica do servidor e grava uso", async () => {
    const response = await POST(request(validBody))
    expect(response.status).toBe(200)
    const body = (await response.json()) as { canonical: string }
    expect(body.canonical).toBe("Fatura vencida → avisar a pessoa.")
    expect(recordUsageMock).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: "automation" }),
    )
  })

  it("400 quando a compilação falha", async () => {
    compileMock.mockRejectedValue(new Error("boom"))
    expect((await POST(request(validBody))).status).toBe(400)
  })
})
