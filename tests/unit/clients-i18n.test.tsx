import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import type { ReactNode } from "react"

const state = vi.hoisted(() => ({
  locale: "en" as "pt-BR" | "de-DE" | "en",
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  redirect: vi.fn(),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl")
  return {
    getLocale: async () => state.locale,
    getTimeZone: async () => "Europe/Berlin",
    getTranslations: async (namespace?: string) =>
      createTranslator({
        locale: state.locale,
        messages: MESSAGES[state.locale],
        namespace: namespace as never,
      }),
  }
})
vi.mock("@/lib/tenant", () => ({
  getActiveMembership: async () => ({
    tenantId: "t1",
    role: "owner",
    tenant: { id: "t1", name: "Acme" },
  }),
}))
vi.mock("@/lib/auth", () => ({
  getUser: async () => ({ id: "u1" }),
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({}),
}))
vi.mock("@/server/email", () => ({ sendTenantEmail: vi.fn() }))
vi.mock("@/server/base-url", () => ({ getBaseUrl: async () => "http://test" }))
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import {
  InvoicesSection,
  ProjectsSection,
} from "@/app/app/clientes/[id]/client-360-sections"
import { createContactAction } from "@/server/actions/contacts"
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

describe("clients i18n", () => {
  it("ficha do cliente em de-DE: títulos dos painéis de faturas/projetos em alemão", () => {
    render(
      wrap(
        "de-DE",
        <>
          <ProjectsSection projects={[]} />
          <InvoicesSection invoices={[]} />
        </>,
      ),
    )

    expect(screen.getByText("Projekte")).toBeInTheDocument()
    expect(screen.getByText("Rechnungen")).toBeInTheDocument()
    expect(
      screen.getByText("Keine Projekte für diesen Kunden."),
    ).toBeInTheDocument()
    expect(
      screen.getByText("Keine Rechnungen für diesen Kunden."),
    ).toBeInTheDocument()
  })

  it("valor em BRL formatado em de-DE", () => {
    render(
      wrap(
        "de-DE",
        <InvoicesSection
          invoices={[
            {
              id: "inv-1",
              formatted_number: "FAT-0001",
              status: 1,
              date: "2026-12-01",
              due_date: "2026-12-20",
              expiry_date: null,
              total: 1234.56,
              currency: "BRL",
            },
          ]}
        />,
      ),
    )

    expect(screen.getByText(/1\.234,56/)).toBeInTheDocument()
    expect(screen.getByText("01.12.2026")).toBeInTheDocument()
  })

  it("erro de e-mail inválido em en em inglês", async () => {
    state.locale = "en"
    const formData = new FormData()
    formData.set("company_id", "co-1")
    formData.set("first_name", "Jane")
    formData.set("email", "not-an-email")

    const result = await createContactAction(undefined, formData)
    expect(result?.error).toBe(en.validation.invalidEmail)
  })
})
