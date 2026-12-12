import { beforeEach, describe, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  membership: { tenantId: "t1", role: "owner" } as {
    tenantId: string
    role: "owner" | "admin" | "member"
  } | null,
  enabled: true,
  rule: { id: "rule-1", definition: { version: 1 } } as unknown,
}))

const { simulateMock } = vi.hoisted(() => ({ simulateMock: vi.fn() }))

vi.mock("next-intl/server", () => ({
  getTimeZone: async () => "America/Sao_Paulo",
}))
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
  getRule: async () => state.rule,
}))
vi.mock("@/server/automations/simulate", () => ({ simulateRule: simulateMock }))

import { POST } from "@/app/api/ai/automacoes/[id]/simular/route"

const context = { params: Promise.resolve({ id: "rule-1" }) }

function request(body?: unknown): Request {
  return new Request("http://127.0.0.1/api/ai/automacoes/rule-1/simular", {
    method: "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

describe("POST /api/ai/automacoes/[id]/simular", () => {
  beforeEach(() => {
    state.user = { id: "u1" }
    state.membership = { tenantId: "t1", role: "owner" }
    state.enabled = true
    state.rule = { id: "rule-1", definition: { version: 1 } }
    simulateMock.mockReset()
    simulateMock.mockResolvedValue({
      scanned: 12,
      matched: 3,
      truncated: false,
      days: 30,
      items: [],
    })
  })

  it("401 sem usuário", async () => {
    state.user = null
    expect((await POST(request({ days: 30 }), context)).status).toBe(401)
  })

  it("404 quando automações estão desligadas", async () => {
    state.enabled = false
    expect((await POST(request({ days: 30 }), context)).status).toBe(404)
  })

  it("404 quando a regra não existe", async () => {
    state.rule = null
    expect((await POST(request({ days: 30 }), context)).status).toBe(404)
  })

  it("200 devolve o resultado da simulação", async () => {
    const response = await POST(request({ days: 30 }), context)
    expect(response.status).toBe(200)
    const body = (await response.json()) as { matched: number }
    expect(body.matched).toBe(3)
    expect(simulateMock).toHaveBeenCalledWith(
      expect.objectContaining({ days: 30 }),
    )
  })

  it("limita a janela pedida a 30 dias", async () => {
    await POST(request({ days: 90 }), context)
    expect(simulateMock).toHaveBeenCalledWith(
      expect.objectContaining({ days: 30 }),
    )
  })
})
