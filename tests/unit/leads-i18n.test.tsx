import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"
import type { ReactNode } from "react"

const state = vi.hoisted(() => ({
  locale: "de-DE" as "pt-BR" | "de-DE" | "en",
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  redirect: vi.fn(),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next-intl/server", () => ({
  getLocale: async () => state.locale,
  getTimeZone: async () => "Europe/Berlin",
  getTranslations: async (namespace?: string) => {
    const messages = MESSAGES[state.locale] as Record<string, unknown>
    const root = namespace
      ? namespace
          .split(".")
          .reduce<unknown>(
            (acc, part) =>
              acc && typeof acc === "object"
                ? (acc as Record<string, unknown>)[part]
                : undefined,
            messages,
          )
      : messages
    return (key: string) => {
      const value = key
        .split(".")
        .reduce<unknown>(
          (acc, part) =>
            acc && typeof acc === "object"
              ? (acc as Record<string, unknown>)[part]
              : undefined,
          root,
        )
      return typeof value === "string" ? value : key
    }
  },
}))
vi.mock("@/lib/tenant", () => ({
  getActiveMembership: async () => ({ tenantId: "t1", role: "owner" }),
}))
vi.mock("@/lib/auth", () => ({
  getUser: async () => ({ id: "u1" }),
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({}),
}))
vi.mock("@/server/plan-limits", () => ({
  checkPlanLimit: async () => ({ ok: true }),
}))
vi.mock("@/server/custom-fields", () => ({
  saveCustomFieldValues: vi.fn(),
}))
vi.mock("@/server/leads/insert-lead", () => ({
  insertLead: vi.fn(async () => ({ id: "lead-1" })),
}))
vi.mock("@/server/leads/set-status", () => ({
  setLeadStatus: vi.fn(),
}))
vi.mock("@/server/queries/leads", () => ({
  getLead: vi.fn(),
  listLeadStatuses: vi.fn(async () => []),
}))
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import { LeadFormDialog } from "@/app/app/leads/lead-form-dialog"
import { LeadKanban } from "@/app/app/leads/lead-kanban"
import { createLeadAction } from "@/server/actions/leads"
import type { LeadListRow, LeadStatus } from "@/server/queries/leads"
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

const SAMPLE_STATUSES: LeadStatus[] = [
  {
    id: "st-1",
    name: "Qualificação Especial",
    color: "#0062ff",
    position: 0,
    is_default: true,
    is_won: false,
    is_lost: false,
  },
  {
    id: "st-2",
    name: "Proposta Enviada",
    color: "#ffc542",
    position: 1,
    is_default: false,
    is_won: false,
    is_lost: false,
  },
]

function makeLead(id: string, name: string, statusId: string): LeadListRow {
  const st = SAMPLE_STATUSES.find((s) => s.id === statusId) ?? null
  return {
    id,
    name,
    company: "Acme",
    email: "a@acme.com",
    phone: null,
    value: 1200,
    updated_at: "2026-12-05T10:00:00.000Z",
    status: st ? { id: st.id, name: st.name, color: st.color } : null,
    source: { id: "src-1", name: "Website" },
    assignee_name: "Ana",
  } as unknown as LeadListRow
}

describe("leads i18n", () => {
  it("formulário de lead em de-DE: rótulos e botão em alemão", async () => {
    const user = userEvent.setup()
    render(
      wrap(
        "de-DE",
        <LeadFormDialog
          statuses={SAMPLE_STATUSES}
          sources={[]}
          members={[]}
          label="Neuer Lead"
        />,
      ),
    )

    await user.click(screen.getByRole("button", { name: "Neuer Lead" }))

    expect(screen.getByLabelText("Unternehmen")).toBeInTheDocument()
    expect(screen.getByLabelText("Position")).toBeInTheDocument()
    expect(screen.getByLabelText("Quelle")).toBeInTheDocument()
    expect(screen.getByLabelText("Verantwortlich")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Speichern" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Abbrechen" }),
    ).toBeInTheDocument()
  })

  it("erro de validação de nome vazio em de-DE vem em alemão", async () => {
    state.locale = "de-DE"
    const formData = new FormData()
    formData.set("name", "   ")

    const result = await createLeadAction(undefined, formData)
    expect(result?.error).toBe(deDE.validation.required)
  })

  it("quadro mostra contagem com plural correto em en ('1 lead' / '3 leads')", () => {
    const leads: LeadListRow[] = [
      makeLead("l1", "Alice", "st-1"),
      makeLead("l2", "Bob", "st-2"),
      makeLead("l3", "Carol", "st-2"),
      makeLead("l4", "Dan", "st-2"),
    ]

    render(wrap("en", <LeadKanban statuses={SAMPLE_STATUSES} leads={leads} />))

    expect(screen.getByText("1 lead")).toBeInTheDocument()
    expect(screen.getByText("3 leads")).toBeInTheDocument()
    expect(screen.getByText("No status")).toBeInTheDocument()
  })

  it("nome de etapa (dado do usuário) aparece como gravado", () => {
    render(
      wrap(
        "de-DE",
        <LeadKanban
          statuses={SAMPLE_STATUSES}
          leads={[makeLead("l1", "Alice", "st-1")]}
        />,
      ),
    )

    expect(screen.getByText("Qualificação Especial")).toBeInTheDocument()
    expect(screen.getByText("Proposta Enviada")).toBeInTheDocument()
    expect(screen.getByText("Ohne Status")).toBeInTheDocument()
  })
})
