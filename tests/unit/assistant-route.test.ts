import { beforeEach, describe, expect, it, vi } from "vitest"
import { MockLanguageModelV4, convertArrayToReadableStream } from "ai/test"
import { mockUsage } from "./ai-test-utils"
import { BUDGET_BLOCKED_MESSAGE } from "@/server/ai/usage"

const COMPANY = "33333333-3333-4333-8333-333333333333"

const state = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  membership: { tenantId: "t1", role: "member" } as {
    tenantId: string
    role: string
  } | null,
  company: { id: "c1", name: "Padaria" } as { id: string; name: string } | null,
  configured: true,
  rateLimit: "allowed" as "allowed" | "limited" | "unavailable",
  model: null as unknown,
  modelCalls: [] as unknown[][],
  budget: "ok" as "ok" | "warn" | "blocked",
}))

const { loggerError, getCompanyMock, buildToolsMock, recordUsageMock } =
  vi.hoisted(() => ({
    recordUsageMock: vi.fn(),
    loggerError: vi.fn(),
    getCompanyMock: vi.fn(),
    buildToolsMock: vi.fn(() => ({})),
  }))

vi.mock("next-intl/server", () => ({ getLocale: async () => "pt-BR" }))
vi.mock("@/lib/auth", () => ({
  getUser: async () => state.user,
  getProfile: async () => ({ full_name: "Ana" }),
}))
vi.mock("@/lib/tenant", () => ({
  getActiveMembership: async () => state.membership,
}))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }))
vi.mock("@/server/queries/companies", () => ({ getCompany: getCompanyMock }))
vi.mock("@/server/ai/usage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/ai/usage")>()
  return {
    ...actual,
    checkAiBudget: async () => ({
      state: state.budget,
      spentUsd: 0,
      budgetUsd: 30,
    }),
    recordAiUsage: recordUsageMock,
  }
})
vi.mock("@/server/ai/model", () => ({
  isAiConfigured: () => state.configured,
  getAssistantModelId: () => "anthropic/claude-opus-5.5",
  getChatModel: (...args: unknown[]) => {
    state.modelCalls.push(args)
    return state.model
  },
}))
vi.mock("@/server/rate-limit", () => ({
  checkAiRateLimit: async () => state.rateLimit,
}))
vi.mock("@/server/ai/assistant/tools", () => ({
  buildAssistantTools: buildToolsMock,
}))
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: loggerError },
}))

import { POST } from "@/app/api/ai/cliente/route"

function textStreamModel(text: string) {
  return new MockLanguageModelV4({
    doStream: async () => ({
      stream: convertArrayToReadableStream([
        { type: "stream-start", warnings: [] },
        { type: "text-start", id: "t" },
        { type: "text-delta", id: "t", delta: text },
        { type: "text-end", id: "t" },
        {
          type: "finish",
          finishReason: { unified: "stop", raw: "stop" },
          usage: mockUsage,
        },
      ]),
    }),
  })
}

function userMessage(i: number) {
  return {
    id: `m${i}`,
    role: "user",
    parts: [{ type: "text", text: `pergunta ${i}` }],
  }
}

function request(body: unknown) {
  return new Request("http://localhost/api/ai/cliente", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}

const validBody = { companyId: COMPANY, messages: [userMessage(1)] }

describe("POST /api/ai/cliente", () => {
  beforeEach(() => {
    state.user = { id: "u1" }
    state.membership = { tenantId: "t1", role: "member" }
    state.configured = true
    state.rateLimit = "allowed"
    state.model = textStreamModel("Olá do assistente")
    state.modelCalls = []
    getCompanyMock.mockReset()
    getCompanyMock.mockResolvedValue({ id: COMPANY, name: "Padaria" })
    loggerError.mockReset()
    state.budget = "ok"
    recordUsageMock.mockReset()
  })

  it("teto mensal atingido → 402 com a mensagem, sem chamar o modelo", async () => {
    state.budget = "blocked"
    const model = state.model as MockLanguageModelV4

    const res = await POST(request(validBody))

    expect(res.status).toBe(402)
    await expect(res.text()).resolves.toBe(BUDGET_BLOCKED_MESSAGE)
    expect(model.doStreamCalls).toHaveLength(0)
    expect(recordUsageMock).not.toHaveBeenCalled()
  })

  it("registra o uso (entity_assistant) depois do stream", async () => {
    const res = await POST(request(validBody))
    await res.text()

    expect(recordUsageMock).toHaveBeenCalledTimes(1)
    expect(recordUsageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: "t1",
        userId: "u1",
        purpose: "entity_assistant",
        model: "anthropic/claude-opus-5.5",
        inputTokens: 10,
        outputTokens: 5,
      }),
    )
  })

  it("sem usuário → 401", async () => {
    state.user = null
    expect((await POST(request(validBody))).status).toBe(401)
  })

  it("sem membership ativa → 403", async () => {
    state.membership = null
    expect((await POST(request(validBody))).status).toBe(403)
  })

  it("corpo inválido → 400", async () => {
    const res = await POST(request({ companyId: "x", messages: [] }))
    expect(res.status).toBe(400)
  })

  it("cliente de outro tenant → 404 sem chamar o modelo", async () => {
    getCompanyMock.mockResolvedValue(null)
    const model = state.model as MockLanguageModelV4

    const res = await POST(request(validBody))

    expect(res.status).toBe(404)
    expect(getCompanyMock).toHaveBeenCalledWith("t1", COMPANY)
    expect(model.doStreamCalls).toHaveLength(0)
  })

  it("sem chave → 503", async () => {
    state.configured = false
    const res = await POST(request(validBody))
    expect(res.status).toBe(503)
    await expect(res.text()).resolves.toBe("Assistente indisponível.")
  })

  it("rate limit → 429", async () => {
    state.rateLimit = "limited"
    const res = await POST(request(validBody))
    expect(res.status).toBe(429)
    await expect(res.text()).resolves.toBe(
      "Muitas mensagens. Tente novamente em alguns minutos.",
    )
  })

  it("falha do controle de limite → 503 temporariamente indisponível", async () => {
    state.rateLimit = "unavailable"
    const res = await POST(request(validBody))
    expect(res.status).toBe(503)
    await expect(res.text()).resolves.toBe(
      "Assistente temporariamente indisponível.",
    )
  })

  it("cartão de tarefa ignorado não quebra a conversa", async () => {
    const messages = [
      userMessage(1),
      {
        id: "a1",
        role: "assistant",
        parts: [
          {
            type: "tool-proposeTask",
            toolCallId: "call-1",
            state: "input-available",
            input: { project_id: "p1", name: "X", priority: 2 },
          },
        ],
      },
      userMessage(2),
    ]

    const res = await POST(request({ companyId: COMPANY, messages }))

    expect(res.status).toBe(200)
    expect(await res.text()).toContain("Olá do assistente")
  })

  it("mensagem muito longa → 413 sem chamar o modelo", async () => {
    const model = state.model as MockLanguageModelV4
    const huge = {
      id: "m1",
      role: "user",
      parts: [{ type: "text", text: "a".repeat(120_000) }],
    }

    const res = await POST(request({ companyId: COMPANY, messages: [huge] }))

    expect(res.status).toBe(413)
    await expect(res.text()).resolves.toBe("Mensagem muito longa.")
    expect(model.doStreamCalls).toHaveLength(0)
  })

  it("partes malformadas → 400", async () => {
    const res = await POST(
      request({
        companyId: COMPANY,
        messages: [{ id: "m1", role: "user", parts: [null] }],
      }),
    )
    expect(res.status).toBe(400)
  })

  it("limita os tokens de saída", async () => {
    const model = state.model as MockLanguageModelV4
    await (await POST(request(validBody))).text()
    expect(model.doStreamCalls[0]!.maxOutputTokens).toBe(1000)
  })

  it("caso feliz → 200 com o texto do modelo", async () => {
    const res = await POST(request(validBody))

    expect(res.status).toBe(200)
    expect(await res.text()).toContain("Olá do assistente")
    expect(buildToolsMock).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: "t1", companyId: COMPANY }),
    )
  })

  it("envia ao modelo no máximo as 20 últimas mensagens", async () => {
    const model = state.model as MockLanguageModelV4
    const messages = Array.from({ length: 30 }, (_, i) => userMessage(i))

    const res = await POST(request({ companyId: COMPANY, messages }))
    await res.text()

    const prompt = model.doStreamCalls[0]!.prompt
    const userTurns = prompt.filter((m) => m.role === "user")
    expect(userTurns).toHaveLength(20)
    expect(JSON.stringify(userTurns[0])).toContain("pergunta 10")
  })

  it("falha do provedor vira mensagem genérica e log", async () => {
    state.model = new MockLanguageModelV4({
      doStream: async () => {
        throw new Error("upstream 500")
      },
    })

    const res = await POST(request(validBody))
    const body = await res.text()

    expect(body).toContain("Não foi possível gerar a resposta agora.")
    expect(body).not.toContain("upstream 500")
    expect(loggerError).toHaveBeenCalledWith(
      "ai.assistant_failed",
      expect.anything(),
    )
  })

  it("repassa o modelo escolhido ao provedor", async () => {
    const res = await POST(
      request({
        ...validBody,
        model: "anthropic/claude-opus-5.5",
      }),
    )

    expect(res.status).toBe(200)
    expect(state.modelCalls.at(-1)).toEqual([
      "assistant",
      "anthropic/claude-opus-5.5",
    ])
  })

  it("rejeita modelo fora da allowlist sem chamar a IA", async () => {
    const model = state.model as MockLanguageModelV4
    const res = await POST(request({ ...validBody, model: "vendor/evil" }))

    expect(res.status).toBe(400)
    expect(model.doStreamCalls).toHaveLength(0)
  })
})
