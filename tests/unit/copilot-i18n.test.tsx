import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"
import type { ReactNode } from "react"

vi.mock("@/server/actions/copilot-cards", () => ({
  confirmLeadAction: vi.fn(),
  discardCardAction: vi.fn(),
}))

import { buildCopilotSystemPrompt } from "@/server/ai/assistant/copilot/prompt"
import { buildTodaySystemPrompt } from "@/server/ai/assistant/tenant/prompt"
import { LeadCard } from "@/components/app/copilot/cards/lead-card"
import { VoiceButton } from "@/components/app/copilot/voice-button"
import ptBR from "@/messages/pt-BR.json"
import deDE from "@/messages/de-DE.json"
import en from "@/messages/en.json"

const MESSAGES = { "pt-BR": ptBR, "de-DE": deDE, en } as const

function wrap(locale: keyof typeof MESSAGES, children: ReactNode) {
  return (
    <NextIntlClientProvider
      locale={locale}
      timeZone="Europe/Berlin"
      messages={MESSAGES[locale]}
    >
      {children}
    </NextIntlClientProvider>
  )
}

describe("copilot & briefing i18n", () => {
  it("prompt para en contém a regra de responder em inglês", () => {
    const prompt = buildCopilotSystemPrompt({
      userName: "Alice",
      role: "owner",
      prefs: {
        locale: "en",
        timeZone: "Europe/Berlin",
        textScale: 100,
      },
      now: new Date("2026-12-05T10:00:00Z"),
      todaySummary: null,
    })

    expect(prompt).toMatch(/English|inglês/i)
    expect(prompt).not.toContain("Responda sempre em português do Brasil")
  })

  it("cartão de criar lead em de-DE mostra 'Bestätigen'/'Verwerfen'", () => {
    render(
      wrap(
        "de-DE",
        <LeadCard
          tool="proposeLead"
          threadId="th-1"
          messageId="m-1"
          toolCallId="tc-1"
          state="input-available"
          input={{ name: "Max Mustermann" }}
          onResolved={vi.fn()}
        />,
      ),
    )

    expect(
      screen.getByRole("button", { name: "Bestätigen" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Verwerfen" }),
    ).toBeInTheDocument()
    expect(screen.getByText("Neuer Lead")).toBeInTheDocument()
  })

  it("briefing recebe o locale do perfil", () => {
    const dePrompt = buildTodaySystemPrompt({
      userName: "Max",
      today: "2026-12-05",
      locale: "de-DE",
    })
    const enPrompt = buildTodaySystemPrompt({
      userName: "Alice",
      today: "2026-12-05",
      locale: "en",
    })

    expect(dePrompt).toMatch(/Deutsch|alemão/i)
    expect(enPrompt).toMatch(/English|inglês/i)
  })

  it("reconhecimento de voz usa lang de-DE", async () => {
    let capturedLang = ""
    class FakeRecognition {
      lang = ""
      interimResults = false
      continuous = false
      onresult = null
      onend = null
      onerror = null
      start() {
        capturedLang = this.lang
      }
      stop() {}
      abort() {}
    }

    const prev = (window as unknown as Record<string, unknown>)
      .SpeechRecognition
    ;(window as unknown as Record<string, unknown>).SpeechRecognition =
      FakeRecognition

    try {
      const user = userEvent.setup()
      render(
        wrap(
          "de-DE",
          <VoiceButton locale="de-DE" value="" onChange={vi.fn()} />,
        ),
      )

      const btn = screen.getByRole("button", { name: "Sprechen" })
      await user.click(btn)
      expect(capturedLang).toBe("de-DE")
    } finally {
      ;(window as unknown as Record<string, unknown>).SpeechRecognition = prev
    }
  })
})
