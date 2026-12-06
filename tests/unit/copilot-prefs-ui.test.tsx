import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { render as rtlRender, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"
import type { ReactElement } from "react"
import ptBR from "@/messages/pt-BR.json"

function IntlWrapper({ children }: { children: React.ReactNode }) {
  return (
    <NextIntlClientProvider
      locale="pt-BR"
      timeZone="America/Sao_Paulo"
      messages={ptBR}
    >
      {children}
    </NextIntlClientProvider>
  )
}

function render(ui: ReactElement) {
  return rtlRender(ui, { wrapper: IntlWrapper })
}

const action = vi.hoisted(() => ({
  updateUserPrefsAction: vi.fn(async () => ({ ok: true as const })),
}))
vi.mock("@/server/actions/profile", () => action)
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
}))
vi.mock("@/server/actions/copilot-labels", () => ({
  getCardLabelsAction: vi.fn(async () => ({
    leadName: "Ana",
    statusName: "Novo",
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
import { TextScaleButton } from "@/components/app/copilot/text-scale-button"
import { TimezoneHint } from "@/components/app/copilot/timezone-hint"
import { LeadStatusCard } from "@/components/app/copilot/cards/lead-status-card"
import { DEFAULT_PREFS } from "@/lib/user-prefs"
import { getCardLabelsAction } from "@/server/actions/copilot-labels"

beforeEach(() => {
  action.updateUserPrefsAction.mockClear()
  vi.mocked(getCardLabelsAction).mockClear()
  window.sessionStorage.clear()
})
afterEach(() => vi.unstubAllGlobals())

describe("TextScaleButton", () => {
  it("de 150 volta a 100 e grava a preferência", async () => {
    const onChange = vi.fn()
    render(<TextScaleButton scale={150} onChange={onChange} />)
    await userEvent.click(screen.getByRole("button", { name: /A\+/ }))
    expect(onChange).toHaveBeenCalledWith(100)
    expect(action.updateUserPrefsAction).toHaveBeenCalledWith({
      textScale: 100,
    })
  })

  it("alterna 100 → 125 → 150", async () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <TextScaleButton scale={100} onChange={onChange} />,
    )
    await userEvent.click(screen.getByRole("button", { name: /A\+/ }))
    expect(onChange).toHaveBeenLastCalledWith(125)
    rerender(<TextScaleButton scale={125} onChange={onChange} />)
    await userEvent.click(screen.getByRole("button", { name: /A\+/ }))
    expect(onChange).toHaveBeenLastCalledWith(150)
  })
})

describe("CopilotChat escala", () => {
  const props = {
    threadId: null,
    initialMessages: [],
    defaultModel: "anthropic/claude-opus-5.5" as const,
    budget: { state: "ok" as const, spentUsd: 0, budgetUsd: 30 },
    canSeeBudget: true,
  }

  it("aplica fontSize em % no contêiner e atualiza na hora", async () => {
    render(<CopilotChat {...props} prefs={DEFAULT_PREFS} />)
    const root = screen.getByTestId("copilot-root")
    expect(root.style.fontSize).toBe("100%")
    expect(root.style.zoom).toBe("")
    expect(root.dataset.textScale).toBe("100")
    expect(root.style.getPropertyValue("--chat-scale")).toBe("1")
    await userEvent.click(screen.getByRole("button", { name: /A\+/ }))
    expect(root.style.fontSize).toBe("125%")
    expect(root.dataset.textScale).toBe("125")
    expect(root.style.getPropertyValue("--chat-scale")).toBe("1.25")
    expect(action.updateUserPrefsAction).toHaveBeenCalledWith({
      textScale: 125,
    })
  })
})

describe("TimezoneHint", () => {
  function stubZone(zone: string) {
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      timeZone: zone,
    } as Intl.ResolvedDateTimeFormatOptions)
  }
  afterEach(() => vi.restoreAllMocks())

  it("aparece com fuso diferente e some após Agora não", async () => {
    stubZone("Europe/Berlin")
    render(<TimezoneHint timeZone="America/Sao_Paulo" />)
    expect(
      await screen.findByText("Seu fuso parece ser Europe/Berlin — usar este?"),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Agora não" }))
    expect(screen.queryByText(/Seu fuso parece/)).not.toBeInTheDocument()
    expect(action.updateUserPrefsAction).not.toHaveBeenCalled()
  })

  it("não reaparece depois de dispensado na sessão", async () => {
    stubZone("Europe/Berlin")
    window.sessionStorage.setItem("orbit:tz-hint-dismissed", "1")
    render(<TimezoneHint timeZone="America/Sao_Paulo" />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByText(/Seu fuso parece/)).not.toBeInTheDocument()
  })

  it("Usar grava o fuso do navegador", async () => {
    stubZone("Europe/Berlin")
    render(<TimezoneHint timeZone="America/Sao_Paulo" />)
    await userEvent.click(await screen.findByRole("button", { name: "Usar" }))
    expect(action.updateUserPrefsAction).toHaveBeenCalledWith({
      timeZone: "Europe/Berlin",
    })
    await waitFor(() =>
      expect(screen.queryByText(/Seu fuso parece/)).not.toBeInTheDocument(),
    )
  })

  it("não aparece quando o fuso é o mesmo", async () => {
    stubZone("America/Sao_Paulo")
    render(<TimezoneHint timeZone="America/Sao_Paulo" />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByText(/Seu fuso parece/)).not.toBeInTheDocument()
  })
})

describe("cartão já resolvido", () => {
  it("não chama a action de rótulos", async () => {
    render(
      <LeadStatusCard
        input={{ lead_id: "l1", status_id: "s1" }}
        tool="proposeLeadStatusChange"
        threadId="t"
        messageId="m"
        toolCallId="c"
        state="output-available"
        output={{ status: "done", url: "/app/leads/l1" } as never}
        onResolved={vi.fn()}
      />,
    )
    await new Promise((r) => setTimeout(r, 20))
    expect(getCardLabelsAction).not.toHaveBeenCalled()
  })
})
