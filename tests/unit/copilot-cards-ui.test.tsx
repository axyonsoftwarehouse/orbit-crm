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

const actions = vi.hoisted(() => ({
  confirmLeadAction: vi.fn(),
  confirmLeadActivityAction: vi.fn(),
  confirmLeadStatusAction: vi.fn(),
  confirmTaskAction: vi.fn(),
  confirmCalendarEventAction: vi.fn(),
  confirmSocialPostAction: vi.fn(),
  discardCardAction: vi.fn(),
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}))
vi.mock("@/server/actions/copilot-cards", () => actions)
const labels = vi.hoisted(() => ({
  getCardLabelsAction: vi.fn(),
  getSocialPostCardLabelsAction: vi.fn(async () => ({
    companyName: "Padaria Central",
    accountNames: ["@padaria (instagram)"],
    assetName: "banner.png",
  })),
}))
vi.mock("@/server/actions/copilot-labels", () => labels)

import { CopilotChat } from "@/components/app/copilot/copilot-chat"
import { SafeText } from "@/components/app/copilot/safe-text"
import { DEFAULT_PREFS } from "@/lib/user-prefs"
import type { CopilotUIMessage } from "@/server/ai/assistant/copilot/tools-cards"

const THREAD = "11111111-1111-4111-8111-111111111111"
const LEAD = "33333333-3333-4333-8333-333333333333"
const PROJECT = "44444444-4444-4444-8444-444444444444"

function renderWith(messages: CopilotUIMessage[]) {
  return render(
    <CopilotChat
      threadId={THREAD}
      initialMessages={messages}
      defaultModel="anthropic/claude-opus-5.5"
      prefs={DEFAULT_PREFS}
      budget={{ state: "ok", spentUsd: 0, budgetUsd: 30 }}
      canSeeBudget={false}
    />,
  )
}

function activityMessage(
  overrides: Record<string, unknown> = {},
): CopilotUIMessage {
  return {
    id: "a1",
    role: "assistant",
    parts: [
      {
        type: "tool-proposeLeadActivity",
        toolCallId: "tc1",
        state: "input-available",
        input: { lead_id: LEAD, type: "call", description: "Liguei hoje" },
        ...overrides,
      },
    ],
  } as CopilotUIMessage
}

describe("SafeText", () => {
  it("links https não viram link; links /app/ viram", () => {
    render(
      <SafeText
        text={
          "Veja [site](https://x.com) e [o lead](/app/leads/1).\nSegunda linha"
        }
      />,
    )
    const links = screen.getAllByRole("link")
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute("href", "/app/leads/1")
    expect(links[0]).toHaveTextContent("o lead")
    expect(screen.getByText(/\[site\]\(https:\/\/x\.com\)/)).toBeInTheDocument()
  })

  it("rejeita pontos codificados em percent", () => {
    render(<SafeText text="[x](/app/%2e%2e/login)" />)
    expect(screen.queryByRole("link")).not.toBeInTheDocument()
  })

  it("não aceita href parecido com /app/ mas que escapa", () => {
    render(<SafeText text="[a](//evil.com) [b](/app/../x) [c](javascript:1)" />)
    expect(screen.queryByRole("link")).not.toBeInTheDocument()
  })

  it("negrito vira <strong>, sem mostrar os asteriscos", () => {
    const { container } = render(<SafeText text="Veja **Kontakt:** Ana" />)
    expect(container.querySelector("strong")).toHaveTextContent("Kontakt:")
    expect(container.textContent).not.toContain("**")
  })

  it("linhas com - ou * viram lista; 1. vira lista numerada", () => {
    const { container } = render(
      <SafeText text={"Itens:\n- um\n* dois\n\nPassos:\n1. a\n2. b"} />,
    )
    const bullets = container.querySelectorAll("ul > li")
    expect(Array.from(bullets).map((li) => li.textContent)).toEqual([
      "um",
      "dois",
    ])
    const steps = container.querySelectorAll("ol > li")
    expect(Array.from(steps).map((li) => li.textContent)).toEqual(["a", "b"])
    expect(container.textContent).not.toMatch(/(^|\n)[-*] /)
  })

  it("lista numerada mantém o número do texto (não vira 1.)", () => {
    const { container } = render(
      <SafeText text={"5. Dezember: Arzttermin\n6. Dezember: Einkauf"} />,
    )
    const items = Array.from(container.querySelectorAll("ol > li"))
    expect(items.map((li) => (li as HTMLLIElement).value)).toEqual([5, 6])
  })

  it("lista numerada separada por linha em branco continua a contagem", () => {
    const { container } = render(<SafeText text={"1. a\n\n2. b\n\n3. c"} />)
    const items = Array.from(container.querySelectorAll("ol > li"))
    expect(items.map((li) => (li as HTMLLIElement).value)).toEqual([1, 2, 3])
  })

  it("link continua clicável dentro de negrito e de item de lista", () => {
    render(
      <SafeText
        text={"**[o lead](/app/leads/1)**\n- veja [a tarefa](/app/tarefas/2)"}
      />,
    )
    const links = screen.getAllByRole("link")
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/app/leads/1",
      "/app/tarefas/2",
    ])
  })

  it("negrito dentro do rótulo do link; link inseguro em negrito segue texto", () => {
    const { container } = render(
      <SafeText text="[**Ana**](/app/leads/1) e **[x](https://x.com)**" />,
    )
    expect(screen.getAllByRole("link")).toHaveLength(1)
    expect(container.querySelector("a strong")).toHaveTextContent("Ana")
    expect(container.textContent).toContain("[x](https://x.com)")
  })

  it("HTML hostil dentro do negrito é só texto", () => {
    const { container } = render(
      <SafeText text="**<img src=x onerror=alert(1)>**" />,
    )
    expect(container.querySelector("img")).toBeNull()
    expect(container.querySelector("strong")?.textContent).toBe(
      "<img src=x onerror=alert(1)>",
    )
  })

  it("negrito sem fechar fica como texto", () => {
    const { container } = render(<SafeText text="abc **sem fim" />)
    expect(container.querySelector("strong")).toBeNull()
    expect(container.textContent).toBe("abc **sem fim")
  })
})

describe("cartões do Copiloto", () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    Object.values(actions).forEach((fn) => fn.mockReset())
    labels.getCardLabelsAction.mockReset()
    labels.getCardLabelsAction.mockResolvedValue({
      leadName: "Ana Souza",
      statusName: "Proposta enviada",
    })
    fetchMock.mockReset()
    fetchMock.mockImplementation(async () =>
      createUIMessageStreamResponse({
        stream: createUIMessageStream({
          execute: ({ writer }) => {
            writer.write({ type: "start-step" })
            writer.write({ type: "text-start", id: "t" })
            writer.write({ type: "text-delta", id: "t", delta: "Pronto." })
            writer.write({ type: "text-end", id: "t" })
            writer.write({ type: "finish-step" })
          },
        }),
      }),
    )
    vi.stubGlobal("fetch", fetchMock)
  })
  afterEach(() => vi.unstubAllGlobals())

  it("confirma a atividade com os ids e mostra Feito", async () => {
    actions.confirmLeadActivityAction.mockResolvedValue({
      status: "done",
      id: "act1",
      url: `/app/leads/${LEAD}`,
    })
    renderWith([activityMessage()])

    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }))

    await waitFor(() =>
      expect(actions.confirmLeadActivityAction).toHaveBeenCalledWith({
        threadId: THREAD,
        messageId: "a1",
        toolCallId: "tc1",
        fields: expect.objectContaining({
          lead_id: LEAD,
          type: "call",
          description: "Liguei hoje",
        }),
      }),
    )
    const link = await screen.findByRole("link", { name: /Feito/ })
    expect(link).toHaveAttribute("href", `/app/leads/${LEAD}`)
    // o resultado volta ao modelo (continuação automática)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    expect(body.message.role).toBe("assistant")
  })

  it("envia os campos editados", async () => {
    actions.confirmLeadActivityAction.mockResolvedValue({
      status: "done",
      id: "x",
      url: "/app/leads/1",
    })
    renderWith([activityMessage()])

    const field = screen.getByLabelText("Descrição")
    await userEvent.clear(field)
    await userEvent.type(field, "Editado")
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }))

    await waitFor(() =>
      expect(actions.confirmLeadActivityAction).toHaveBeenCalledWith(
        expect.objectContaining({
          fields: expect.objectContaining({ description: "Editado" }),
        }),
      ),
    )
  })

  it("erro da action mostra a mensagem, mantém o botão e não responde ao modelo", async () => {
    actions.confirmLeadActivityAction.mockResolvedValue({
      status: "error",
      message: "Lead não encontrado.",
    })
    renderWith([activityMessage()])

    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }))

    expect(await screen.findByText("Lead não encontrado.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeEnabled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("descartar chama discardCardAction e mostra Descartado", async () => {
    actions.discardCardAction.mockResolvedValue({ status: "discarded" })
    renderWith([activityMessage()])

    await userEvent.click(screen.getByRole("button", { name: "Descartar" }))

    await waitFor(() =>
      expect(actions.discardCardAction).toHaveBeenCalledWith({
        threadId: THREAD,
        messageId: "a1",
        toolCallId: "tc1",
        tool: "proposeLeadActivity",
      }),
    )
    expect(await screen.findByText("Descartado")).toBeInTheDocument()
  })

  it("cartão já resolvido (done) mostra o link; descartado mostra Descartado", () => {
    renderWith([
      activityMessage({
        state: "output-available",
        output: { status: "done", id: "i", url: "/app/leads/9" },
      }),
      {
        id: "a2",
        role: "assistant",
        parts: [
          {
            type: "tool-proposeLead",
            toolCallId: "tc2",
            state: "output-available",
            input: { name: "Ana" },
            output: { status: "discarded" },
          },
        ],
      } as CopilotUIMessage,
    ])
    expect(screen.getByRole("link", { name: /Feito/ })).toHaveAttribute(
      "href",
      "/app/leads/9",
    )
    expect(screen.getByText("Descartado")).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Confirmar" }),
    ).not.toBeInTheDocument()
  })

  it.each([
    ["tool-proposeLead", { name: "Ana Souza" }, "confirmLeadAction", "Nome"],
    [
      "tool-proposeLeadStatusChange",
      { lead_id: LEAD, status_id: PROJECT },
      "confirmLeadStatusAction",
      null,
    ],
    [
      "tool-proposeTask",
      { project_id: PROJECT, name: "Ligar", priority: 2 },
      "confirmTaskAction",
      "Título",
    ],
    [
      "tool-proposeCalendarEvent",
      { title: "Reunião", start_at: "2026-12-10T14:00" },
      "confirmCalendarEventAction",
      "Título",
    ],
    [
      "tool-proposeSocialPost",
      {
        company_id: LEAD,
        content: "Promoção da semana!",
        target_ids: [PROJECT],
      },
      "confirmSocialPostAction",
      "Legenda do post",
    ],
  ])("%s confirma pela action certa", async (type, input, action, label) => {
    ;(actions as Record<string, ReturnType<typeof vi.fn>>)[
      action
    ].mockResolvedValue({ status: "done", id: "i", url: "/app/x" })
    renderWith([
      {
        id: "m",
        role: "assistant",
        parts: [{ type, toolCallId: "tc", state: "input-available", input }],
      } as unknown as CopilotUIMessage,
    ])
    if (label) expect(screen.getByLabelText(label)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }))
    await waitFor(() =>
      expect(
        (actions as Record<string, ReturnType<typeof vi.fn>>)[action],
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          threadId: THREAD,
          messageId: "m",
          toolCallId: "tc",
          fields: expect.objectContaining(input),
        }),
      ),
    )
  })

  it("cartão de etapa mostra o nome do lead e da etapa", async () => {
    renderWith([
      {
        id: "m",
        role: "assistant",
        parts: [
          {
            type: "tool-proposeLeadStatusChange",
            toolCallId: "tc",
            state: "input-available",
            input: { lead_id: LEAD, status_id: PROJECT },
          },
        ],
      } as unknown as CopilotUIMessage,
    ])
    expect(screen.getByText(/Lead: …/)).toBeInTheDocument()
    expect(await screen.findByText("Lead: Ana Souza")).toBeInTheDocument()
    expect(screen.getByText("Nova etapa: Proposta enviada")).toBeInTheDocument()
    expect(labels.getCardLabelsAction).toHaveBeenCalledWith({
      leadId: LEAD,
      statusId: PROJECT,
    })
  })

  it("nome não encontrado mostra aviso e mantém Confirmar", async () => {
    labels.getCardLabelsAction.mockResolvedValue({
      leadName: null,
      statusName: null,
    })
    renderWith([activityMessage()])
    expect(await screen.findByText("Lead: não encontrado")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeEnabled()
  })

  it("valor inválido no cartão de lead não vai como NaN", async () => {
    actions.confirmLeadAction.mockResolvedValue({
      status: "done",
      id: "i",
      url: "/app/x",
    })
    renderWith([
      {
        id: "m",
        role: "assistant",
        parts: [
          {
            type: "tool-proposeLead",
            toolCallId: "tc",
            state: "input-available",
            input: { name: "Ana" },
          },
        ],
      } as unknown as CopilotUIMessage,
    ])
    await userEvent.type(screen.getByLabelText("Valor"), "abc")
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }))
    await waitFor(() => expect(actions.confirmLeadAction).toHaveBeenCalled())
    const fields = actions.confirmLeadAction.mock.calls[0][0].fields
    expect(fields).not.toHaveProperty("value")
  })
})
