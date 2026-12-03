import { beforeEach, describe, expect, it, vi } from "vitest"

const envState = vi.hoisted(() => ({
  apiKey: "or-key" as string | undefined,
  assistantModel: undefined as string | undefined,
  briefingModel: undefined as string | undefined,
}))

const { createOpenRouterMock, chatMock } = vi.hoisted(() => {
  const chatMock = vi.fn(() => ({ modelId: "vendor/model-test" }))
  const createOpenRouterMock = vi.fn(() => ({ chat: chatMock }))
  return { createOpenRouterMock, chatMock }
})

vi.mock("@/lib/env", () => ({
  env: () => ({
    OPENROUTER_API_KEY: envState.apiKey,
    OPENROUTER_MODEL: "vendor/model-test",
    OPENROUTER_ASSISTANT_MODEL: envState.assistantModel,
    OPENROUTER_BRIEFING_MODEL: envState.briefingModel,
  }),
}))

vi.mock("@openrouter/ai-sdk-provider", () => ({
  createOpenRouter: createOpenRouterMock,
}))

import {
  AiError,
  getAssistantModelId,
  getBriefingModelId,
  getChatModel,
  isAiConfigured,
} from "@/server/ai/model"

describe("AI model (OpenRouter)", () => {
  beforeEach(() => {
    envState.apiKey = "or-key"
    envState.assistantModel = undefined
    envState.briefingModel = undefined
    createOpenRouterMock.mockClear()
    chatMock.mockClear()
  })

  it("usa a chave e o modelo do env com roteamento sem retenção", () => {
    getChatModel()
    expect(createOpenRouterMock).toHaveBeenCalledWith({ apiKey: "or-key" })
    expect(chatMock).toHaveBeenCalledWith("vendor/model-test", {
      provider: { data_collection: "deny", zdr: true },
      usage: { include: true },
    })
    expect(isAiConfigured()).toBe(true)
  })

  it("lança AiError sem chave", () => {
    envState.apiKey = undefined
    expect(() => getChatModel()).toThrow(AiError)
    expect(isAiConfigured()).toBe(false)
    expect(createOpenRouterMock).not.toHaveBeenCalled()
  })

  it("usa o modelo do briefing por default", () => {
    getChatModel("briefing")
    expect(chatMock).toHaveBeenCalledWith("deepseek/deepseek-v4.1-flash-1017", {
      provider: { data_collection: "deny", zdr: true },
      usage: { include: true },
    })
  })

  it("usa Opus como default do assistente", () => {
    getChatModel("assistant")
    expect(chatMock).toHaveBeenCalledWith(
      "anthropic/claude-opus-5.5",
      expect.anything(),
    )
  })

  it("aceita um slug explícito do assistente", () => {
    getChatModel("assistant", "anthropic/claude-sonnet-5.5")
    expect(chatMock).toHaveBeenCalledWith(
      "anthropic/claude-sonnet-5.5",
      expect.anything(),
    )
  })

  it("mantém o SEO em OPENROUTER_MODEL", () => {
    getChatModel("seo")
    expect(chatMock).toHaveBeenCalledWith(
      "vendor/model-test",
      expect.anything(),
    )
  })

  it("cai no default quando o env do assistente não está na allowlist", () => {
    envState.assistantModel = "vendor/unknown"
    expect(getAssistantModelId()).toBe("anthropic/claude-opus-5.5")
  })

  it("respeita override válido do env do assistente e do briefing", () => {
    envState.assistantModel = "anthropic/claude-sonnet-5.5"
    envState.briefingModel = "deepseek/deepseek-v4.1-flash"
    expect(getAssistantModelId()).toBe("anthropic/claude-sonnet-5.5")
    expect(getBriefingModelId()).toBe("deepseek/deepseek-v4.1-flash")
  })
})
