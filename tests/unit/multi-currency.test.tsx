import { render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import { describe, expect, it, vi } from "vitest"
import deDE from "@/messages/de-DE.json"
import en from "@/messages/en.json"
import {
  CURRENCY_LABELS,
  DEFAULT_CURRENCY,
  formatMoney,
  normalizeCurrency,
  SUPPORTED_CURRENCIES,
} from "@/lib/format"
import { tenantSettingsSchema } from "@/lib/validations/tenant"

vi.mock("@/server/actions/tenant", () => ({
  updateTenantSettingsAction: vi.fn(),
}))

import { CompanySettingsForm } from "@/app/app/configuracoes/company-settings-form"

describe("multimoeda (BRL, EUR, USD)", () => {
  it("normaliza moedas suportadas e faz fallback para BRL", () => {
    expect(SUPPORTED_CURRENCIES).toEqual(["BRL", "EUR", "USD"])
    expect(normalizeCurrency("eur")).toBe("EUR")
    expect(normalizeCurrency(" USD ")).toBe("USD")
    expect(normalizeCurrency("BRL")).toBe("BRL")
    expect(normalizeCurrency("JPY")).toBe(DEFAULT_CURRENCY)
    expect(normalizeCurrency(null)).toBe(DEFAULT_CURRENCY)
  })

  it("formata BRL, EUR e USD corretamente nos três idiomas", () => {
    expect(formatMoney(1234.5, "EUR", "de-DE")).toContain("€")
    expect(formatMoney(1234.5, "EUR", "de-DE")).toContain("1.234,50")
    expect(formatMoney(1234.5, "USD", "en")).toContain("$1,234.50")
    expect(formatMoney(1234.5, "BRL", "pt-BR")).toContain("1.234,50")
    expect(formatMoney(null, "EUR", "de-DE")).toBe("—")
  })

  it("valida currency no tenantSettingsSchema", () => {
    const ok = tenantSettingsSchema.safeParse({
      name: "Acme GmbH",
      primary_color: "#0062FF",
      currency: "EUR",
    })
    expect(ok.success).toBe(true)
    if (ok.success) expect(ok.data.currency).toBe("EUR")

    const bad = tenantSettingsSchema.safeParse({
      name: "Acme GmbH",
      primary_color: "#0062FF",
      currency: "XYZ",
    })
    expect(bad.success).toBe(false)
  })

  it("CompanySettingsForm exibe o seletor de moeda em de-DE e en", () => {
    const { unmount } = render(
      <NextIntlClientProvider locale="de-DE" messages={deDE}>
        <CompanySettingsForm
          name="Acme GmbH"
          primaryColor="#0062FF"
          logoUrl={null}
          currency="EUR"
          canEdit
        />
      </NextIntlClientProvider>,
    )
    const selectDe = screen.getByLabelText(
      "Standardwährung",
    ) as HTMLSelectElement
    expect(selectDe.value).toBe("EUR")
    expect(screen.getByText(CURRENCY_LABELS.EUR)).toBeInTheDocument()
    unmount()

    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <CompanySettingsForm
          name="Acme Inc"
          primaryColor="#0062FF"
          logoUrl={null}
          currency="USD"
          canEdit={false}
        />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Default currency")).toBeInTheDocument()
    expect(screen.getByText(CURRENCY_LABELS.USD)).toBeInTheDocument()
  })
})
