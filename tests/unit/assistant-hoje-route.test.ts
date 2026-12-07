import { beforeEach, describe, expect, it, vi } from "vitest"
import type { TodayBriefing } from "@/lib/ai/today"
import type { TodaySignal } from "@/server/ai/assistant/tenant/signals"
import type { AssistantBriefingRow } from "@/server/queries/assistant-briefings"

const supabaseClient = vi.hoisted(() => ({ tag: "ssr" }))
const budgetState = vi.hoisted(() => ({
  state: "ok" as "ok" | "warn" | "blocked",
}))
const { recordUsageMock } = vi.hoisted(() => ({ recordUsageMock: vi.fn() }))

const state = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  membership: { tenantId: "t1", role: "member" } as {
    tenantId: string
    role: "member" | "admin" | "owner"
  } | null,
  profile: { full_name: "Ana" } as { full_name: string | null } | null,
  locale: "pt-BR",
  enabled: true,
  configured: true,
  rateLimit: "allowed" as "allowed" | "limited" | "unavailable",
}))

const {
  enabledMock,
  getCachedBriefingMock,
  upsertBriefingMock,
  listDismissedItemKeysMock,
  feedbackMock,
  generateMock,
  signalsMock,
  rateLimitMock,
  loggerInfo,
  loggerError,
} = vi.hoisted(() => ({
  enabledMock: vi.fn(),
  getCachedBriefingMock: vi.fn(),
  upsertBriefingMock: vi.fn(),
  listDismissedItemKeysMock: vi.fn(),
  feedbackMock: vi.fn(),
  generateMock: vi.fn(),
  signalsMock: vi.fn(),
  rateLimitMock: vi.fn(),
  loggerInfo: vi.fn(),
  loggerError: vi.fn(),
}))

vi.mock("next-intl/server", () => ({
  getLocale: async () => state.locale,
  getTimeZone: async () => "America/Sao_Paulo",
}))
vi.mock("@/lib/auth", () => ({
  getUser: async () => state.user,
  getProfile: async () => state.profile,
}))
vi.mock("@/lib/tenant", () => ({
  getActiveMembership: async () => state.membership,
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => supabaseClient,
}))
vi.mock("@/server/queries/assistant-settings", () => ({
  isAssistantEnabled: async (tenantId: string, client: unknown) => {
    enabledMock(tenantId, client)
    return state.enabled
  },
}))
vi.mock("@/server/queries/assistant-briefings", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/server/queries/assistant-briefings")
    >()
  return {
    ...actual,
    getCachedBriefing: getCachedBriefingMock,
    upsertBriefing: upsertBriefingMock,
    listDismissedItemKeys: listDismissedItemKeysMock,
    recordBriefingFeedback: feedbackMock,
  }
})
vi.mock("@/server/ai/assistant/tenant/signals", () => ({
  collectTodaySignals: signalsMock,
}))
vi.mock("@/server/ai/assistant/tenant/briefing", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/server/ai/assistant/tenant/briefing")
    >()
  return { ...actual, generateAiBriefing: generateMock }
})
vi.mock("@/server/ai/usage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/ai/usage")>()
  return {
    ...actual,
    checkAiBudget: async () => ({
      state: budgetState.state,
      spentUsd: 0,
      budgetUsd: 30,
    }),
    recordAiUsage: recordUsageMock,
  }
})
vi.mock("@/server/ai/model", () => ({
  isAiConfigured: () => state.configured,
  getChatModel: vi.fn(),
}))
vi.mock("@/server/rate-limit", () => ({
  checkBriefingRateLimit: async (userId: string) => {
    rateLimitMock(userId)
    return state.rateLimit
  },
}))
vi.mock("@/lib/logger", () => ({
  logger: { info: loggerInfo, warn: vi.fn(), error: loggerError },
}))

import { POST } from "@/app/api/ai/hoje/route"

const signal: TodaySignal = {
  id: "signal-1",
  kind: "task",
  title: "Tarefa urgente",
  facts: ["Vence hoje"],
  severity: 90,
  url: "/app/tarefas/1",
}

const briefing: TodayBriefing = {
  summary: "Resumo do dia",
  items: [
    {
      signalId: "signal-1",
      kind: "task",
      title: "Tarefa urgente",
      facts: ["Vence hoje"],
      why: "Atrasada.",
      nextStep: "Revisar o prazo.",
      url: "/app/tarefas/1",
    },
    {
      signalId: "signal-2",
      kind: "task",
      title: "Outra tarefa",
      facts: ["Vence amanhã"],
      why: "Perto do prazo.",
      nextStep: "Planejar a entrega.",
      url: "/app/tarefas/2",
    },
  ],
}

const financeBriefing: TodayBriefing = {
  summary: "Uma fatura vence hoje e uma tarefa está atrasada.",
  items: [
    {
      signalId: "invoice:1",
      kind: "invoice",
      title: "Fatura INV-1",
      facts: ["Vence hoje"],
      why: "Está em aberto.",
      nextStep: "Cobrar o cliente.",
      url: "/app/faturas/1",
    },
    {
      signalId: "contract:1",
      kind: "contract",
      title: "Contrato: Suporte anual",
      facts: ["Termina em 20/12/2026"],
      why: "A renovação está perto.",
      nextStep: "Falar com o cliente.",
      url: "/app/contratos/1",
    },
    briefing.items[0]!,
  ],
}

function cachedRow(
  overrides: Partial<AssistantBriefingRow> = {},
): AssistantBriefingRow {
  return {
    id: "b1",
    payload: briefing,
    role: "member",
    source: "ai",
    generatedAt: new Date().toISOString(),
    ...overrides,
  }
}

function request(body: unknown) {
  return new Request("http://localhost/api/ai/hoje", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  })
}

describe("POST /api/ai/hoje", () => {
  beforeEach(() => {
    state.user = { id: "u1" }
    state.membership = { tenantId: "t1", role: "member" }
    state.profile = { full_name: "Ana" }
    state.locale = "pt-BR"
    state.enabled = true
    state.configured = true
    state.rateLimit = "allowed"

    enabledMock.mockReset()
    getCachedBriefingMock.mockReset()
    getCachedBriefingMock.mockResolvedValue(null)
    upsertBriefingMock.mockReset()
    upsertBriefingMock.mockResolvedValue(cachedRow())
    listDismissedItemKeysMock.mockReset()
    listDismissedItemKeysMock.mockResolvedValue([])
    feedbackMock.mockReset()
    feedbackMock.mockResolvedValue(undefined)
    generateMock.mockReset()
    generateMock.mockResolvedValue({
      briefing,
      model: "openai/gpt-4o-mini",
      inputTokens: 10,
      outputTokens: 20,
    })
    signalsMock.mockReset()
    signalsMock.mockResolvedValue([signal])
    rateLimitMock.mockReset()
    budgetState.state = "ok"
    recordUsageMock.mockReset()
    loggerInfo.mockReset()
    loggerError.mockReset()
  })

  it("teto mensal atingido → fallback sem chamar o modelo", async () => {
    budgetState.state = "blocked"

    const res = await POST(request({}))

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.source).toBe("fallback")
    expect(generateMock).not.toHaveBeenCalled()
    expect(recordUsageMock).not.toHaveBeenCalled()
  })

  it("geração com IA registra o uso como briefing", async () => {
    generateMock.mockResolvedValue({
      briefing,
      model: "deepseek/deepseek-v4.1-flash-1017",
      inputTokens: 10,
      outputTokens: 20,
      providerMetadata: { openrouter: { usage: { cost: 0.001 } } },
    })

    const res = await POST(request({}))

    expect(res.status).toBe(200)
    expect(recordUsageMock).toHaveBeenCalledWith({
      supabase: supabaseClient,
      tenantId: "t1",
      userId: "u1",
      purpose: "briefing",
      model: "deepseek/deepseek-v4.1-flash-1017",
      inputTokens: 10,
      outputTokens: 20,
      providerMetadata: { openrouter: { usage: { cost: 0.001 } } },
    })
  })

  it("sem usuário → 401", async () => {
    state.user = null

    const res = await POST(request({}))

    expect(res.status).toBe(401)
    await expect(res.text()).resolves.toBe("Não autenticado.")
  })

  it("sem membership ativa → 403", async () => {
    state.membership = null

    const res = await POST(request({}))

    expect(res.status).toBe(403)
    await expect(res.text()).resolves.toBe("Nenhuma empresa ativa.")
  })

  it("assistente desligado → 404 com o client SSR", async () => {
    state.enabled = false

    const res = await POST(request({}))

    expect(res.status).toBe(404)
    await expect(res.text()).resolves.toBe("Assistente indisponível.")
    expect(enabledMock).toHaveBeenCalledWith("t1", supabaseClient)
  })

  it("corpo inválido → 400", async () => {
    const res = await POST(request("{"))

    expect(res.status).toBe(400)
    await expect(res.text()).resolves.toBe("Requisição inválida.")
  })

  it("corpo grande → 413", async () => {
    const res = await POST(request("a".repeat(2_001)))

    expect(res.status).toBe(413)
    await expect(res.text()).resolves.toBe("Requisição muito longa.")
    expect(getCachedBriefingMock).not.toHaveBeenCalled()
  })

  it("cache hit devolve o cache e não chama IA nem rate limit", async () => {
    getCachedBriefingMock.mockResolvedValue(cachedRow())

    const res = await POST(request({}))

    expect(res.status).toBe(200)
    expect(generateMock).not.toHaveBeenCalled()
    expect(rateLimitMock).not.toHaveBeenCalled()
    await expect(res.json()).resolves.toMatchObject({ briefingId: "b1" })
  })

  it("cache de owner com member e rate limit → 200 sem finanças", async () => {
    getCachedBriefingMock.mockResolvedValue(
      cachedRow({ role: "owner", payload: financeBriefing }),
    )
    state.membership = { tenantId: "t1", role: "member" }
    state.rateLimit = "limited"

    const res = await POST(request({}))

    expect(res.status).toBe(200)
    expect(generateMock).not.toHaveBeenCalled()
    const body = (await res.json()) as {
      summary: string
      items: { kind: string }[]
    }
    expect(body.items.map((item) => item.kind)).toEqual(["task"])
    expect(body.summary).toBe("1 item pede atenção hoje.")
  })

  it("cache de papel diferente com geração liberada → regenera", async () => {
    getCachedBriefingMock.mockResolvedValue(
      cachedRow({ role: "owner", payload: financeBriefing }),
    )
    state.membership = { tenantId: "t1", role: "member" }
    state.rateLimit = "allowed"

    const res = await POST(request({}))

    expect(res.status).toBe(200)
    expect(generateMock).toHaveBeenCalled()
    expect(upsertBriefingMock).toHaveBeenCalledWith(
      expect.objectContaining({ role: "member" }),
    )
    const body = (await res.json()) as { items: { kind: string }[] }
    expect(body.items.every((item) => item.kind !== "invoice")).toBe(true)
    expect(body.items.every((item) => item.kind !== "contract")).toBe(true)
  })

  it("owner mantém os itens financeiros do próprio cache", async () => {
    getCachedBriefingMock.mockResolvedValue(
      cachedRow({ role: "owner", payload: financeBriefing }),
    )
    state.membership = { tenantId: "t1", role: "owner" }

    const res = await POST(request({}))

    expect(res.status).toBe(200)
    expect(generateMock).not.toHaveBeenCalled()
    const body = (await res.json()) as { items: { kind: string }[] }
    expect(body.items.map((item) => item.kind)).toEqual([
      "invoice",
      "contract",
      "task",
    ])
  })

  it("regenerar chama IA, grava source=ai e registra regenerated", async () => {
    const res = await POST(request({ regenerate: true }))

    expect(res.status).toBe(200)
    expect(generateMock).toHaveBeenCalledWith(
      expect.objectContaining({ userName: "Ana" }),
    )
    expect(upsertBriefingMock).toHaveBeenCalledWith(
      expect.objectContaining({ role: "member", source: "ai" }),
    )
    expect(feedbackMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: "regenerated" }),
    )
    expect(loggerInfo).toHaveBeenCalledWith(
      "assistant.briefing_generated",
      expect.objectContaining({
        tenant_id: "t1",
        user_id: "u1",
        briefing_id: "b1",
        source: "ai",
      }),
    )
    await expect(res.json()).resolves.toMatchObject({
      briefingId: "b1",
      source: "ai",
    })
  })

  it("idioma diferente do cache gera de novo, no idioma da pessoa", async () => {
    getCachedBriefingMock.mockResolvedValue(cachedRow())
    state.locale = "de-DE"

    const res = await POST(request({}))

    expect(res.status).toBe(200)
    expect(generateMock).toHaveBeenCalledWith(
      expect.objectContaining({ locale: "de-DE" }),
    )
    expect(upsertBriefingMock).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ locale: "de-DE" }),
      }),
    )
  })

  it("sem chave de IA → 200 com fallback", async () => {
    state.configured = false

    const res = await POST(request({}))

    expect(res.status).toBe(200)
    expect(generateMock).not.toHaveBeenCalled()
    expect(upsertBriefingMock).toHaveBeenCalledWith(
      expect.objectContaining({ source: "fallback" }),
    )
    await expect(res.json()).resolves.toMatchObject({ source: "fallback" })
  })

  it("sem chave de IA com cache de IA → preserva o cache sem upsert", async () => {
    getCachedBriefingMock.mockResolvedValue(cachedRow({ source: "ai" }))
    state.configured = false

    const res = await POST(request({ regenerate: true }))

    expect(res.status).toBe(200)
    expect(generateMock).not.toHaveBeenCalled()
    expect(upsertBriefingMock).not.toHaveBeenCalled()
    expect(feedbackMock).not.toHaveBeenCalled()
    await expect(res.json()).resolves.toMatchObject({
      briefingId: "b1",
      source: "ai",
    })
  })

  it("erro da IA sem cache → fallback e log", async () => {
    generateMock.mockRejectedValue(new Error("boom"))

    const res = await POST(request({}))

    expect(res.status).toBe(200)
    expect(upsertBriefingMock).toHaveBeenCalledWith(
      expect.objectContaining({ source: "fallback" }),
    )
    expect(loggerError).toHaveBeenCalledWith(
      "assistant.briefing_failed",
      expect.objectContaining({
        tenant_id: "t1",
        user_id: "u1",
        error: "boom",
      }),
    )
  })

  it("erro da IA com cache de IA → devolve o cache sem upsert", async () => {
    getCachedBriefingMock.mockResolvedValue(cachedRow({ source: "ai" }))
    generateMock.mockRejectedValue(new Error("boom"))

    const res = await POST(request({ regenerate: true }))

    expect(res.status).toBe(200)
    expect(upsertBriefingMock).not.toHaveBeenCalled()
    await expect(res.json()).resolves.toMatchObject({ briefingId: "b1" })
  })

  it("rate limit com cache → 200 com o cache e sem IA", async () => {
    getCachedBriefingMock.mockResolvedValue(cachedRow())
    state.rateLimit = "limited"

    const res = await POST(request({ regenerate: true }))

    expect(res.status).toBe(200)
    expect(generateMock).not.toHaveBeenCalled()
    await expect(res.json()).resolves.toMatchObject({ briefingId: "b1" })
  })

  it("rate limit sem cache → 429", async () => {
    state.rateLimit = "limited"

    const res = await POST(request({}))

    expect(res.status).toBe(429)
    await expect(res.text()).resolves.toBe(
      "Limite de atualizações do dia atingido.",
    )
    expect(generateMock).not.toHaveBeenCalled()
  })

  it("controle indisponível com cache → 200 com o cache e sem IA", async () => {
    getCachedBriefingMock.mockResolvedValue(cachedRow())
    state.rateLimit = "unavailable"

    const res = await POST(request({ regenerate: true }))

    expect(res.status).toBe(200)
    expect(generateMock).not.toHaveBeenCalled()
    await expect(res.json()).resolves.toMatchObject({ briefingId: "b1" })
  })

  it("controle indisponível sem cache → 503", async () => {
    state.rateLimit = "unavailable"

    const res = await POST(request({}))

    expect(res.status).toBe(503)
    await expect(res.text()).resolves.toBe(
      "Assistente temporariamente indisponível.",
    )
  })

  it("sem sinais → 200 com fallback vazio e sem IA", async () => {
    signalsMock.mockResolvedValue([])

    const res = await POST(request({}))

    expect(res.status).toBe(200)
    expect(generateMock).not.toHaveBeenCalled()
    expect(upsertBriefingMock).toHaveBeenCalledWith(
      expect.objectContaining({ source: "fallback" }),
    )
    await expect(res.json()).resolves.toMatchObject({
      source: "fallback",
      items: [],
    })
  })

  it("fallback stale → tenta gerar de novo", async () => {
    getCachedBriefingMock.mockResolvedValue(
      cachedRow({
        source: "fallback",
        generatedAt: new Date(Date.now() - 16 * 60 * 1000).toISOString(),
      }),
    )

    const res = await POST(request({}))

    expect(res.status).toBe(200)
    expect(generateMock).toHaveBeenCalled()
  })

  it("itens dispensados saem da resposta", async () => {
    getCachedBriefingMock.mockResolvedValue(cachedRow())
    listDismissedItemKeysMock.mockResolvedValue(["signal-1"])

    const res = await POST(request({}))

    expect(res.status).toBe(200)
    const body = (await res.json()) as { items: { signalId: string }[] }
    expect(body.items.map((item) => item.signalId)).toEqual(["signal-2"])
    expect(listDismissedItemKeysMock).toHaveBeenCalledWith(
      expect.objectContaining({ briefingId: "b1" }),
    )
  })
})
