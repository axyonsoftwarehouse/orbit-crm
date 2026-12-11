import { describe, expect, it, vi } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { createSupabaseMock } from "./supabase-mock"

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }))

import {
  buildFallbackBriefing,
  limitBriefingForRole,
  sanitizeModelBriefing,
} from "@/server/ai/assistant/tenant/briefing"
import { collectTodaySignals } from "@/server/ai/assistant/tenant/signals"
import { isBriefingInLocale } from "@/server/queries/assistant-briefings"

function collect(locale: "de-DE" | "en") {
  const mock = createSupabaseMock({
    tasks: {
      data: [
        {
          id: "t",
          name: "Logo",
          status: 1,
          priority: 2,
          due_date: "2026-11-20",
          project: { name: "Site" },
        },
      ],
      error: null,
    },
    projects: {
      data: [
        {
          id: "p",
          name: "Site",
          status: 2,
          deadline: "2026-12-05",
          progress: 40,
          company: { name: "Sol" },
        },
      ],
      error: null,
    },
    invoices: {
      data: [
        {
          id: "i",
          formatted_number: "INV-1",
          status: 1,
          total: 4200,
          currency: "EUR",
          due_date: "2026-11-28",
          company: { name: "Sol" },
        },
      ],
      error: null,
    },
    contracts: {
      data: [
        {
          id: "c",
          title: "Suporte",
          status: 1,
          value: 10,
          end_date: "2026-12-20",
        },
      ],
      error: null,
    },
    lead_activities: {
      data: [
        {
          id: "a",
          lead_id: "l",
          type: "call",
          author_id: "u1",
          next_step_at: "2026-11-30T13:00:00.000Z",
          next_step_note: null,
          lead: { name: "Sol", assignee_id: "u1", deleted_at: null },
        },
      ],
      error: null,
    },
    tickets: {
      data: [
        {
          id: "k",
          formatted_number: "TK-1",
          subject: "Login",
          status: 1,
          priority: 2,
          updated_at: "2026-11-25T12:00:00.000Z",
          assignee_id: "u1",
        },
      ],
      error: null,
    },
  })
  return collectTodaySignals({
    supabase: mock.client as unknown as SupabaseClient<Database>,
    tenantId: "t1",
    userId: "u1",
    role: "owner",
    today: "2026-12-01",
    locale,
    timeZone: "Europe/Berlin",
  })
}

describe("cartão Hoje no idioma da pessoa", () => {
  it("sinais saem em alemão, com data, valor e fuso alemães", async () => {
    const signals = await collect("de-DE")
    const of = (kind: string) => signals.find((s) => s.kind === kind)!

    expect(signals).toHaveLength(6)
    expect(of("task").title).toBe("Aufgabe: Logo")
    expect(of("task").facts).toEqual([
      "Fällig am 20.11.2026",
      "Projekt: Site",
      "Status: Nicht begonnen",
    ])
    expect(of("project").facts[1]).toBe("Fortschritt: 40%")
    expect(of("invoice").title).toBe("Rechnung INV-1")
    expect(of("invoice").facts[1]).toMatch(/^Gesamt: 4\.200,00\s€$/)
    expect(of("contract").facts[0]).toBe("Endet am 20.12.2026")
    expect(of("lead").title).toBe("Nächster Schritt: Sol")
    expect(of("lead").facts[0]).toContain("14:00")
    expect(of("lead").facts[1]).toBe("Notiz: keine Notiz")
    expect(of("ticket").facts).toEqual([
      "Status: Offen",
      "Priorität: Mittel",
      "Keine Aktualisierung seit 25.11.2026",
    ])
  })

  it("resumo e textos genéricos seguem o idioma", async () => {
    expect(buildFallbackBriefing([], "de-DE").summary).toBe(
      "Heute steht nichts Dringendes an.",
    )
    expect(buildFallbackBriefing([], "en").summary).toBe(
      "Nothing urgent here today.",
    )

    const signals = await collect("de-DE")
    const briefing = buildFallbackBriefing(signals.slice(0, 1), "de-DE")
    expect(briefing.summary).toBe("1 Punkt braucht heute Ihre Aufmerksamkeit.")
    expect(briefing.items[0]?.why).toBe(
      "Dieser Punkt braucht heute Ihre Aufmerksamkeit.",
    )
    expect(
      limitBriefingForRole(
        buildFallbackBriefing(signals, "de-DE"),
        "member",
        "de-DE",
      ).summary,
    ).toMatch(/Punkte brauchen heute/)
    expect(
      sanitizeModelBriefing({ summary: "99 x", items: [] }, [], "de-DE")
        .summary,
    ).toBe("Heute steht nichts Dringendes an.")
  })

  it("resumo salvo em outro idioma não é reaproveitado", () => {
    const row = (locale?: "de-DE") => ({
      id: "b",
      payload: { summary: "x", items: [], ...(locale ? { locale } : {}) },
      role: "owner" as const,
      source: "ai" as const,
      generatedAt: "2026-12-01T00:00:00Z",
    })
    expect(isBriefingInLocale(row("de-DE"), "de-DE")).toBe(true)
    expect(isBriefingInLocale(row("de-DE"), "pt-BR")).toBe(false)
    // Registros antigos não têm idioma: eram gravados em português.
    expect(isBriefingInLocale(row(), "pt-BR")).toBe(true)
    expect(isBriefingInLocale(row(), "de-DE")).toBe(false)
  })
})
