import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { render as rtlRender, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"
import type { ReactElement } from "react"
import { createUIMessageStream, createUIMessageStreamResponse } from "ai"
import ptBR from "@/messages/pt-BR.json"

function render(ui: ReactElement) {
  return rtlRender(
    <NextIntlClientProvider
      locale="pt-BR"
      timeZone="America/Sao_Paulo"
      messages={ptBR}
    >
      {ui}
    </NextIntlClientProvider>,
  )
}

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }))

vi.mock("next/navigation", () => ({ useRouter: () => router }))
vi.mock("@/server/actions/copilot-labels", () => ({
  getCardLabelsAction: vi.fn(async () => ({
    leadName: null,
    statusName: null,
  })),
}))
vi.mock("@/server/actions/copilot-cards", () => ({
  confirmLeadAction: vi.fn(),
  confirmLeadActivityAction: vi.fn(),
  confirmLeadStatusAction: vi.fn(),
  confirmTaskAction: vi.fn(),
  confirmCalendarEventAction: vi.fn(),
  discardCardAction: vi.fn(),
}))

import { CopilotChat } from "@/components/app/copilot/copilot-chat"
import { DEFAULT_PREFS } from "@/lib/user-prefs"
import type { CopilotUIMessage } from "@/server/ai/assistant/copilot/tools-cards"

const THREAD = "11111111-1111-4111-8111-111111111111"
const NEW_THREAD = "22222222-2222-4222-8222-222222222222"

function streamResponse(text: string, headers: Record<string, string> = {}) {
  return createUIMessageStreamResponse({
    headers,
    stream: createUIMessageStream({
      execute: ({ writer }) => {
        writer.write({ type: "text-start", id: "t1" })
        writer.write({ type: "text-delta", id: "t1", delta: text })
        writer.write({ type: "text-end", id: "t1" })
      },
    }),
  })
}

const history: CopilotUIMessage[] = [
  { id: "u0", role: "user", parts: [{ type: "text", text: "Oi antigo" }] },
  { id: "a0", role: "assistant", parts: [{ type: "text", text: "Olá!" }] },
]

function renderChat(
  props: Partial<React.ComponentProps<typeof CopilotChat>> = {},
) {
  return render(
    <CopilotChat
      threadId={THREAD}
      initialMessages={history}
      defaultModel="anthropic/claude-opus-5.5"
      prefs={DEFAULT_PREFS}
      budget={{ state: "ok", spentUsd: 1, budgetUsd: 30 }}
      canSeeBudget
      {...props}
    />,
  )
}

describe("CopilotChat", () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    router.replace.mockReset()
    router.refresh.mockReset()
    vi.stubGlobal("fetch", fetchMock)
    window.history.replaceState(null, "", `/app/assistente/${THREAD}`)
  })
  afterEach(() => vi.unstubAllGlobals())

  it("envia só a última mensagem, com threadId e modelo", async () => {
    fetchMock.mockResolvedValue(streamResponse("Certo."))
    renderChat()

    await userEvent.type(screen.getByLabelText("Mensagem"), "Qual meu dia?")
    await userEvent.click(screen.getByRole("button", { name: "Enviar" }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("/api/ai/assistente")
    const body = JSON.parse(init.body as string)
    expect(body.threadId).toBe(THREAD)
    expect(body.model).toBe("anthropic/claude-opus-5.5")
    expect(body.messages).toBeUndefined()
    expect(body.message.role).toBe("user")
    expect(body.message.parts).toEqual([
      { type: "text", text: "Qual meu dia?" },
    ])
    expect(await screen.findByText("Certo.")).toBeInTheDocument()
  })

  it("na conversa nova troca a URL pelo x-thread-id sem perder a conversa", async () => {
    window.history.replaceState(null, "", "/app/assistente/nova")
    fetchMock
      .mockResolvedValueOnce(
        streamResponse("Primeira.", {
          "x-thread-id": NEW_THREAD,
          "x-thread-title": encodeURIComponent("Olá, tudo bem?"),
        }),
      )
      .mockResolvedValueOnce(streamResponse("Segunda."))
    renderChat({ threadId: null, initialMessages: [] })

    await userEvent.type(screen.getByLabelText("Mensagem"), "Olá")
    await userEvent.click(screen.getByRole("button", { name: "Enviar" }))

    expect(await screen.findByText("Primeira.")).toBeInTheDocument()
    expect(window.location.pathname).toBe(`/app/assistente/${NEW_THREAD}`)
    expect(document.title).toBe("Olá, tudo bem? · Orbit CRM")
    expect(screen.getByText("Olá")).toBeInTheDocument()
    expect(router.replace).not.toHaveBeenCalled()
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())

    const first = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    expect(first.threadId).toBeUndefined()

    await userEvent.type(screen.getByLabelText("Mensagem"), "Outra")
    await userEvent.click(screen.getByRole("button", { name: "Enviar" }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    const second = JSON.parse(fetchMock.mock.calls[1][1].body as string)
    expect(second.threadId).toBe(NEW_THREAD)
    expect(screen.getByText("Primeira.")).toBeInTheDocument()
  })

  it("com o limite atingido desabilita o envio e mostra a mensagem", () => {
    renderChat({ budget: { state: "blocked", spentUsd: 30, budgetUsd: 30 } })
    expect(
      screen.getByText("O limite mensal do assistente foi atingido."),
    ).toBeInTheDocument()
    expect(screen.getByLabelText("Mensagem")).toBeDisabled()
    expect(screen.getByRole("button", { name: "Enviar" })).toBeDisabled()
  })

  it("avisa a 80% só para quem pode ver o orçamento", () => {
    const budget = { state: "warn" as const, spentUsd: 24, budgetUsd: 30 }
    const { unmount } = renderChat({ budget, canSeeBudget: true })
    expect(screen.getByText(/já usou 80% do limite mensal/)).toBeInTheDocument()
    unmount()
    renderChat({ budget, canSeeBudget: false })
    expect(screen.queryByText(/limite mensal/)).not.toBeInTheDocument()
  })

  it("mostra o erro de texto da rota (402)", async () => {
    fetchMock.mockResolvedValue(
      new Response("O limite mensal do assistente foi atingido.", {
        status: 402,
      }),
    )
    renderChat()
    await userEvent.type(screen.getByLabelText("Mensagem"), "Oi")
    await userEvent.click(screen.getByRole("button", { name: "Enviar" }))
    expect(
      await screen.findByText("O limite mensal do assistente foi atingido."),
    ).toBeInTheDocument()
  })

  it("erro da rota mostra só a mensagem, sem Tentar novamente", async () => {
    fetchMock.mockResolvedValue(new Response("Falhou.", { status: 500 }))
    renderChat()
    await userEvent.type(screen.getByLabelText("Mensagem"), "Oi")
    await userEvent.click(screen.getByRole("button", { name: "Enviar" }))
    expect(await screen.findByText("Falhou.")).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: /Tentar novamente/ }),
    ).not.toBeInTheDocument()
  })

  it("rascunho de e-mail aparece e não dispara nenhuma requisição", async () => {
    renderChat({
      initialMessages: [
        {
          id: "d1",
          role: "assistant",
          parts: [
            {
              type: "tool-draftEmail",
              toolCallId: "tcd",
              state: "input-available",
              input: { subject: "Proposta", body: "Segue." },
            },
          ],
        } as CopilotUIMessage,
      ],
    })
    expect(screen.getByText("Proposta")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Copiar/ })).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
