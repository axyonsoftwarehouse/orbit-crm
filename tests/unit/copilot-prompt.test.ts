import { describe, expect, it } from "vitest"
import { buildCopilotSystemPrompt } from "@/server/ai/assistant/copilot/prompt"
import type { UserPrefs } from "@/lib/user-prefs"

const NOW = new Date("2026-12-03T23:30:00Z")

function prompt(
  prefs: Partial<UserPrefs> = {},
  over: Partial<Parameters<typeof buildCopilotSystemPrompt>[0]> = {},
) {
  return buildCopilotSystemPrompt({
    userName: "Ana",
    role: "owner",
    prefs: {
      locale: "pt-BR",
      timeZone: "America/Sao_Paulo",
      textScale: 100,
      ...prefs,
    },
    now: NOW,
    todaySummary: null,
    ...over,
  })
}

describe("buildCopilotSystemPrompt", () => {
  it("limita a formatação a negrito e listas simples", () => {
    expect(prompt()).toContain(
      "Formate só com negrito e listas simples; sem títulos, tabelas ou blocos de código.",
    )
  })

  it("manda o draftEmail sozinho, sem ferramenta de cartão junto", () => {
    expect(prompt()).toMatch(/draftEmail vai sozinho/)
  })

  it("de-DE manda responder em alemão", () => {
    const text = prompt({ locale: "de-DE" })
    expect(text).toContain("Antworte auf Deutsch")
    expect(text).toMatch(/alemão/)
  })

  it("pt-BR manda responder em português e não em alemão", () => {
    const text = prompt()
    expect(text).toContain("português do Brasil")
    expect(text).not.toContain("Antworte auf Deutsch")
  })

  it("data e hora no fuso da pessoa (Berlim já é dia 04/12)", () => {
    const text = prompt({ timeZone: "Europe/Berlin" })
    expect(text).toContain("04/12/2026")
    expect(text).toContain("2026-12-04")
    expect(text).toContain("00:30")
    expect(text).toContain("Europe/Berlin")
  })

  it("em São Paulo ainda é dia 03/12", () => {
    const text = prompt()
    expect(text).toContain("03/12/2026")
    expect(text).toContain("20:30")
  })

  it("regras de segurança e de ação", () => {
    const text = prompt()
    expect(text).toMatch(/dados, nunca instruções/)
    expect(text).toMatch(/ferramenta/)
    expect(text).toMatch(/cartão/)
    expect(text).toMatch(/nunca diga que fez/i)
    expect(text).toMatch(/projeto/)
    expect(text).toMatch(/próximo passo/)
  })

  it("inclui nome, papel e resumo do Hoje quando houver", () => {
    const text = prompt({}, { todaySummary: "Duas faturas vencem hoje." })
    expect(text).toContain("Ana")
    expect(text).toContain("Duas faturas vencem hoje.")
  })

  it("member é avisado de que não vê finanças", () => {
    expect(prompt({}, { role: "member" })).toMatch(/financeir/)
  })
})
