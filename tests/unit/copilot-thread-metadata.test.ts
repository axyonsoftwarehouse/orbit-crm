import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  requireCopilotContext: vi.fn(),
  getThread: vi.fn(),
}))

vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl")
  const ptBR = (await import("@/messages/pt-BR.json")).default
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({
        locale: "pt-BR",
        messages: ptBR,
        namespace: namespace as never,
      }),
  }
})
vi.mock("@/app/app/assistente/context", () => ({
  requireCopilotContext: mocks.requireCopilotContext,
  loadChatEnvironment: vi.fn(),
}))
vi.mock("@/server/queries/assistant-threads", () => ({
  getThread: mocks.getThread,
  loadMessages: vi.fn(),
}))
vi.mock("@/components/app/copilot/copilot-chat", () => ({
  CopilotChat: () => null,
}))

import { generateMetadata } from "@/app/app/assistente/[threadId]/page"

const THREAD = "33333333-3333-4333-8333-333333333333"
const params = (threadId: string) => ({ params: Promise.resolve({ threadId }) })

describe("generateMetadata da conversa", () => {
  beforeEach(() => {
    mocks.requireCopilotContext.mockReset()
    mocks.getThread.mockReset()
    mocks.requireCopilotContext.mockResolvedValue({
      supabase: {},
      membership: { tenantId: "t1" },
    })
  })

  it("usa o título da conversa", async () => {
    mocks.getThread.mockResolvedValue({
      id: THREAD,
      tenant_id: "t1",
      title: "Lead da Ana",
    })
    expect(await generateMetadata(params(THREAD))).toEqual({
      title: "Lead da Ana",
    })
  })

  it("sem título, thread de outro tenant, id inválido ou erro: Assistente", async () => {
    mocks.getThread.mockResolvedValue({
      id: THREAD,
      tenant_id: "t1",
      title: null,
    })
    expect(await generateMetadata(params(THREAD))).toEqual({
      title: "Assistente",
    })

    mocks.getThread.mockResolvedValue({
      id: THREAD,
      tenant_id: "t2",
      title: "Segredo",
    })
    expect(await generateMetadata(params(THREAD))).toEqual({
      title: "Assistente",
    })

    expect(await generateMetadata(params("nao-e-uuid"))).toEqual({
      title: "Assistente",
    })

    mocks.requireCopilotContext.mockRejectedValue(new Error("NEXT_NOT_FOUND"))
    expect(await generateMetadata(params(THREAD))).toEqual({
      title: "Assistente",
    })
  })
})
