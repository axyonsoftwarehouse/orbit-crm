import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, render as rtlRender, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"
import { useState, type ReactElement } from "react"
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

import { ListenButton } from "@/components/app/copilot/listen-button"
import { VoiceButton } from "@/components/app/copilot/voice-button"

type Handler = ((event: unknown) => void) | null

class FakeRecognition {
  static last: FakeRecognition | null = null
  lang = ""
  interimResults = false
  continuous = false
  onresult: Handler = null
  onend: Handler = null
  onerror: Handler = null
  start = vi.fn()
  stop = vi.fn(() => this.onend?.({}))
  abort = vi.fn()
  constructor() {
    FakeRecognition.last = this
  }
  say(...parts: string[]) {
    const results = parts.map((transcript) => ({
      0: { transcript },
      isFinal: false,
      length: 1,
    }))
    this.onresult?.({ resultIndex: 0, results })
  }
}

function Harness({
  locale = "pt-BR" as "pt-BR" | "de-DE",
  initial = "",
  disabled = false,
}) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <textarea
        aria-label="Mensagem"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <VoiceButton
        locale={locale}
        value={value}
        onChange={setValue}
        disabled={disabled}
      />
    </>
  )
}

describe("VoiceButton", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    FakeRecognition.last = null
  })

  it("sem SpeechRecognition no navegador não renderiza o microfone", () => {
    render(<Harness />)
    expect(
      screen.queryByRole("button", { name: /Falar/ }),
    ).not.toBeInTheDocument()
  })

  it("usa o idioma do perfil e põe o texto na caixa sem enviar", async () => {
    vi.stubGlobal("SpeechRecognition", FakeRecognition)
    render(<Harness locale="de-DE" />)
    await userEvent.click(screen.getByRole("button", { name: /Falar/ }))
    const rec = FakeRecognition.last!
    expect(rec.lang).toBe("de-DE")
    expect(rec.interimResults).toBe(true)
    expect(rec.start).toHaveBeenCalled()
    expect(screen.getByText("Ouvindo…")).toBeInTheDocument()

    act(() => rec.say("Guten Tag"))
    expect(screen.getByLabelText("Mensagem")).toHaveValue("Guten Tag")
    act(() => rec.say("Guten Tag", " Herr Müller"))
    expect(screen.getByLabelText("Mensagem")).toHaveValue(
      "Guten Tag Herr Müller",
    )
  })

  it("acrescenta ao texto já digitado e nunca o apaga", async () => {
    vi.stubGlobal("webkitSpeechRecognition", FakeRecognition)
    render(<Harness initial="Já digitei isto" />)
    await userEvent.click(screen.getByRole("button", { name: /Falar/ }))
    act(() => FakeRecognition.last!.say("e mais isto"))
    expect(screen.getByLabelText("Mensagem")).toHaveValue(
      "Já digitei isto e mais isto",
    )
    act(() => FakeRecognition.last!.say("e mais isto, trocado"))
    expect(screen.getByLabelText("Mensagem")).toHaveValue(
      "Já digitei isto e mais isto, trocado",
    )
  })

  it("mantém o que a pessoa digita durante o ditado", async () => {
    vi.stubGlobal("SpeechRecognition", FakeRecognition)
    render(<Harness initial="Oi" />)
    await userEvent.click(screen.getByRole("button", { name: /Falar/ }))
    act(() => FakeRecognition.last!.say("a"))
    expect(screen.getByLabelText("Mensagem")).toHaveValue("Oi a")
    await userEvent.type(screen.getByLabelText("Mensagem"), " b")
    act(() => FakeRecognition.last!.say("a c"))
    expect(screen.getByLabelText("Mensagem")).toHaveValue("Oi a b c")
  })

  it("para o microfone ao desmontar", async () => {
    vi.stubGlobal("SpeechRecognition", FakeRecognition)
    const { unmount } = render(<Harness />)
    await userEvent.click(screen.getByRole("button", { name: /Falar/ }))
    unmount()
    expect(FakeRecognition.last!.abort).toHaveBeenCalled()
  })

  it("para o microfone quando o campo é desabilitado", async () => {
    vi.stubGlobal("SpeechRecognition", FakeRecognition)
    const { rerender } = render(<Harness />)
    await userEvent.click(screen.getByRole("button", { name: /Falar/ }))
    rerender(<Harness disabled />)
    expect(FakeRecognition.last!.stop).toHaveBeenCalled()
  })

  it("avisa quando o microfone não pode ser usado", async () => {
    vi.stubGlobal("SpeechRecognition", FakeRecognition)
    render(<Harness />)
    await userEvent.click(screen.getByRole("button", { name: /Falar/ }))
    act(() => FakeRecognition.last!.onerror?.({ error: "not-allowed" }))
    expect(screen.getByRole("alert")).toHaveTextContent(/microfone/)
  })

  it("funciona pelo teclado e para ao apertar de novo", async () => {
    vi.stubGlobal("SpeechRecognition", FakeRecognition)
    render(<Harness />)
    await userEvent.tab()
    await userEvent.tab()
    const button = screen.getByRole("button", { name: /Falar/ })
    expect(button).toHaveFocus()
    await userEvent.keyboard("{Enter}")
    expect(screen.getByText("Ouvindo…")).toBeInTheDocument()
    await userEvent.keyboard(" ")
    expect(FakeRecognition.last!.stop).toHaveBeenCalled()
    expect(screen.queryByText("Ouvindo…")).not.toBeInTheDocument()
  })

  it("explica a privacidade ao lado do microfone", () => {
    vi.stubGlobal("SpeechRecognition", FakeRecognition)
    render(<Harness />)
    expect(
      screen.getByText(
        "No Chrome e no Edge, o navegador envia o áudio ao Google ou à Microsoft para transcrever. O Orbit não grava áudio.",
      ),
    ).toBeInTheDocument()
  })
})

describe("ListenButton", () => {
  const speak = vi.fn()
  const cancel = vi.fn()

  class FakeUtterance {
    lang = ""
    voice: unknown = null
    onend: (() => void) | null = null
    constructor(public text: string) {}
  }

  beforeEach(() => {
    speak.mockReset()
    cancel.mockReset()
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance)
    vi.stubGlobal("speechSynthesis", {
      speak,
      cancel,
      getVoices: () => [
        { lang: "en-US", name: "En" },
        { lang: "de-DE", name: "De" },
      ],
    })
    Object.defineProperty(window, "speechSynthesis", {
      value: globalThis.speechSynthesis,
      configurable: true,
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it("fala o texto com voz e idioma alemães", async () => {
    render(<ListenButton text="Guten Morgen" locale="de-DE" />)
    await userEvent.click(screen.getByRole("button", { name: "Ouvir" }))
    expect(speak).toHaveBeenCalledTimes(1)
    const utterance = speak.mock.calls[0][0] as FakeUtterance
    expect(utterance.text).toBe("Guten Morgen")
    expect(utterance.lang).toBe("de-DE")
    expect(utterance.voice).toEqual({ lang: "de-DE", name: "De" })
  })

  it("o segundo clique cancela a fala", async () => {
    render(<ListenButton text="Olá" locale="pt-BR" />)
    await userEvent.click(screen.getByRole("button", { name: "Ouvir" }))
    await userEvent.click(screen.getByRole("button", { name: "Parar" }))
    expect(cancel).toHaveBeenCalled()
    expect(speak).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("button", { name: "Ouvir" })).toBeInTheDocument()
  })

  it("ao ouvir outra mensagem cancela a anterior e só uma fica falando", async () => {
    render(
      <>
        <ListenButton text="Um" locale="pt-BR" />
        <ListenButton text="Dois" locale="pt-BR" />
      </>,
    )
    const [first, second] = screen.getAllByRole("button", { name: "Ouvir" })
    await userEvent.click(first)
    await userEvent.click(second)
    expect(cancel).toHaveBeenCalledTimes(2)
    expect(speak).toHaveBeenCalledTimes(2)
    expect(screen.getAllByRole("button", { name: "Parar" })).toHaveLength(1)
    expect(screen.getAllByRole("button", { name: "Ouvir" })).toHaveLength(1)
  })

  it("fica oculto sem suporte a speechSynthesis", () => {
    vi.unstubAllGlobals()
    // @ts-expect-error simula navegador sem síntese de voz
    delete window.speechSynthesis
    render(<ListenButton text="Olá" locale="pt-BR" />)
    expect(
      screen.queryByRole("button", { name: "Ouvir" }),
    ).not.toBeInTheDocument()
  })
})
