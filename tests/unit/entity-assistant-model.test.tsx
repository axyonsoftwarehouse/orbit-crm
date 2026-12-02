import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

const state = vi.hoisted(() => ({
  transport: null as { body?: unknown } | null,
  chat: null as Record<string, unknown> | null,
}))

vi.mock("@ai-sdk/react", () => ({
  useChat: (options: Record<string, unknown>) => {
    state.chat = options
    return {
      messages: [],
      status: "ready",
      error: null,
      sendMessage: vi.fn(),
      addToolOutput: vi.fn(),
      regenerate: vi.fn(),
    }
  },
}))

vi.mock("ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("ai")>()
  return {
    ...actual,
    DefaultChatTransport: class {
      constructor(options: Record<string, unknown>) {
        state.transport = options
      }
    },
    lastAssistantMessageIsCompleteWithToolCalls: () => false,
  }
})

import { EntityAssistant } from "@/components/app/assistant/entity-assistant"

describe("EntityAssistant model selector", () => {
  it("mostra os três modelos e usa a escolha no body", async () => {
    render(
      <EntityAssistant
        api="/api/ai/cliente"
        body={{ companyId: "c1" }}
        defaultModel="anthropic/claude-opus-5.5"
        enabled
        intro="Intro"
        placeholder="Pergunte"
      />,
    )

    const select = screen.getByLabelText("Modelo")
    expect(select).toHaveValue("anthropic/claude-opus-5.5")
    expect(
      screen.getByRole("option", { name: "DeepSeek V4.1 Flash" }),
    ).toBeInTheDocument()

    await userEvent.selectOptions(select, "deepseek/deepseek-v4.1-flash-1017")
    expect(select).toHaveValue("deepseek/deepseek-v4.1-flash-1017")

    const body = (state.transport?.body as () => Record<string, unknown>)()
    expect(body).toEqual({
      companyId: "c1",
      model: "deepseek/deepseek-v4.1-flash-1017",
    })
  })
})
