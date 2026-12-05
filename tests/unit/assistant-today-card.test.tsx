import { beforeEach, describe, expect, it, vi } from "vitest"
import { render as rtlRender, screen, waitFor } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import userEvent from "@testing-library/user-event"
import type { ComponentProps } from "react"
import type { TodayBriefingResponse } from "@/lib/ai/today"

const { recordMock } = vi.hoisted(() => ({ recordMock: vi.fn() }))

vi.mock("@/server/actions/assistant-feedback", () => ({
  recordBriefingFeedbackAction: recordMock,
}))

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))

import { TodayCardClient } from "@/components/app/assistant/today-card-client"

const briefingWithTwoItems: TodayBriefingResponse = {
  briefingId: "b1",
  summary: "Resumo do dia",
  items: [
    {
      signalId: "signal-1",
      kind: "invoice",
      title: "Fatura INV-104",
      facts: ["Vence hoje", "Total: R$ 1.200,00"],
      why: "Está atrasada.",
      nextStep: "Cobrar o cliente.",
      url: "/app/faturas/f1",
    },
    {
      signalId: "signal-2",
      kind: "task",
      title: "Tarefa urgente",
      facts: ["Vence amanhã"],
      why: "Perto do prazo.",
      nextStep: "Planejar a entrega.",
      url: "/app/tarefas/t1",
    },
  ],
  source: "ai",
  generatedAt: "2026-12-01T12:00:00.000Z",
}

const fallbackBriefing: TodayBriefingResponse = {
  ...briefingWithTwoItems,
  briefingId: null,
  source: "fallback",
}

import ptBR from "@/messages/pt-BR.json"

function PtProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextIntlClientProvider locale="pt-BR" messages={ptBR}>
      {children}
    </NextIntlClientProvider>
  )
}

function render(ui: React.ReactElement) {
  return rtlRender(ui, { wrapper: PtProvider })
}

describe("TodayCardClient", () => {
  beforeEach(() => {
    recordMock.mockReset()
    recordMock.mockResolvedValue(undefined)
    vi.unstubAllGlobals()
  })

  it("renderiza o briefing inicial e dispensa um item", async () => {
    render(<TodayCardClient initial={briefingWithTwoItems} />)

    expect(screen.getByText("Fatura INV-104")).toBeInTheDocument()

    await userEvent.click(
      screen.getAllByRole("button", { name: "Dispensar" })[0]!,
    )

    expect(screen.queryByText("Fatura INV-104")).not.toBeInTheDocument()
    expect(recordMock).toHaveBeenCalledWith(
      expect.objectContaining({
        briefingId: "b1",
        action: "dismissed",
        itemKey: "signal-1",
      }),
    )
  })

  it("busca a rota quando não há cache", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(briefingWithTwoItems)),
    )

    render(<TodayCardClient initial={null} />)

    expect(await screen.findByText("Resumo do dia")).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      "/api/ai/hoje",
      expect.objectContaining({ method: "POST" }),
    )
  })

  it("com fallback busca a rota e mostra o aviso de resumo automático", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(briefingWithTwoItems)),
    )

    render(<TodayCardClient initial={fallbackBriefing} />)

    expect(
      screen.getByText(
        "Resumo automático indisponível; mostrando os itens prioritários.",
      ),
    ).toBeInTheDocument()
    expect(await screen.findByText("Resumo do dia")).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      "/api/ai/hoje",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ regenerate: false }),
      }),
    )
  })

  it("mantém a dispensa feita durante a busca e a regrava com o briefingId", async () => {
    let resolveFetch: (response: Response) => void = () => {}
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveFetch = resolve
          }),
      ),
    )

    render(<TodayCardClient initial={fallbackBriefing} />)

    expect(screen.getByText("Fatura INV-104")).toBeInTheDocument()
    await userEvent.click(
      screen.getAllByRole("button", { name: "Dispensar" })[0]!,
    )
    expect(screen.queryByText("Fatura INV-104")).not.toBeInTheDocument()
    expect(recordMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: "dismissed", briefingId: null }),
    )

    resolveFetch(Response.json(briefingWithTwoItems))

    await waitFor(() =>
      expect(recordMock).toHaveBeenCalledWith(
        expect.objectContaining({
          briefingId: "b1",
          itemKey: "signal-1",
          action: "dismissed",
        }),
      ),
    )
    expect(screen.queryByText("Fatura INV-104")).not.toBeInTheDocument()
    expect(screen.getByText("Tarefa urgente")).toBeInTheDocument()
  })

  it("Atualizar pede a regeneração da rota", async () => {
    const updated: TodayBriefingResponse = {
      ...briefingWithTwoItems,
      summary: "Resumo atualizado",
    }
    const fetchMock = vi.fn(async () => Response.json(updated))
    vi.stubGlobal("fetch", fetchMock)

    render(<TodayCardClient initial={briefingWithTwoItems} />)

    await userEvent.click(screen.getByRole("button", { name: "Atualizar" }))

    expect(await screen.findByText("Resumo atualizado")).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/ai/hoje",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ regenerate: true }),
      }),
    )
  })

  it("mostra erro e deixa tentar de novo", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(Response.json(briefingWithTwoItems))
    vi.stubGlobal("fetch", fetchMock)

    render(<TodayCardClient initial={null} />)

    expect(
      await screen.findByText("Não foi possível carregar o Hoje agora."),
    ).toBeInTheDocument()

    await userEvent.click(
      screen.getByRole("button", { name: "Tentar de novo" }),
    )

    expect(await screen.findByText("Resumo do dia")).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("registra viewed uma única vez por briefing", async () => {
    const { rerender } = render(
      <TodayCardClient initial={briefingWithTwoItems} />,
    )

    await waitFor(() =>
      expect(recordMock).toHaveBeenCalledWith(
        expect.objectContaining({ briefingId: "b1", action: "viewed" }),
      ),
    )

    rerender(<TodayCardClient initial={briefingWithTwoItems} />)

    const viewedCalls = recordMock.mock.calls.filter(
      ([input]) => (input as { action?: string }).action === "viewed",
    )
    expect(viewedCalls).toHaveLength(1)
  })

  it("Abrir registra o clique no item", async () => {
    render(<TodayCardClient initial={briefingWithTwoItems} />)

    const link = screen.getAllByRole("link", { name: "Abrir" })[0]!
    link.addEventListener("click", (event) => event.preventDefault())

    await userEvent.click(link)

    expect(recordMock).toHaveBeenCalledWith(
      expect.objectContaining({
        briefingId: "b1",
        action: "clicked",
        itemKey: "signal-1",
      }),
    )
  })

  it("remonta com outro key e reseta o estado do briefing", async () => {
    const { rerender } = render(
      <TodayCardClient key="t1:2026-12-01" initial={briefingWithTwoItems} />,
    )

    await userEvent.click(
      screen.getAllByRole("button", { name: "Dispensar" })[0]!,
    )
    expect(screen.queryByText("Fatura INV-104")).not.toBeInTheDocument()

    rerender(
      <TodayCardClient
        key="t2:2026-12-01"
        initial={{
          ...briefingWithTwoItems,
          briefingId: "b2",
          summary: "Resumo do outro tenant",
        }}
      />,
    )

    expect(screen.getByText("Resumo do outro tenant")).toBeInTheDocument()
    expect(screen.getByText("Fatura INV-104")).toBeInTheDocument()
  })
})
