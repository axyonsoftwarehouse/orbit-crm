import { render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import { describe, expect, it, vi } from "vitest"
import deDE from "@/messages/de-DE.json"
import en from "@/messages/en.json"
import { tenantSettingsSchema } from "@/lib/validations/tenant"

vi.mock("@/server/actions/tenant", () => ({
  updateTenantSettingsAction: vi.fn(),
}))

import { CompanySettingsForm } from "@/app/app/configuracoes/company-settings-form"

describe("prefixos de numeração (faturas, orçamentos, tickets)", () => {
  it("valida prefixos válidos e rejeita caracteres inválidos ou longos", () => {
    const ok = tenantSettingsSchema.safeParse({
      name: "Acme GmbH",
      primary_color: "#0062FF",
      currency: "EUR",
      invoice_prefix: "RE-",
      estimate_prefix: "ANG-",
      ticket_prefix: "SUP_",
    })
    expect(ok.success).toBe(true)
    if (ok.success) {
      expect(ok.data.invoice_prefix).toBe("RE-")
      expect(ok.data.estimate_prefix).toBe("ANG-")
      expect(ok.data.ticket_prefix).toBe("SUP_")
    }

    const withSpaces = tenantSettingsSchema.safeParse({
      name: "Acme",
      invoice_prefix: "RE 2026",
    })
    expect(withSpaces.success).toBe(false)

    const tooLong = tenantSettingsSchema.safeParse({
      name: "Acme",
      ticket_prefix: "ABCDEFGHIJKLM",
    })
    expect(tooLong.success).toBe(false)
  })

  it("CompanySettingsForm exibe os campos de prefixos em de-DE e en", () => {
    const { unmount } = render(
      <NextIntlClientProvider locale="de-DE" messages={deDE}>
        <CompanySettingsForm
          name="Acme GmbH"
          primaryColor="#0062FF"
          logoUrl={null}
          currency="EUR"
          invoicePrefix="RE-"
          estimatePrefix="ANG-"
          ticketPrefix="SUP-"
          canEdit
        />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Nummernpräfixe")).toBeInTheDocument()
    expect(
      (screen.getByLabelText("Rechnungen") as HTMLInputElement).value,
    ).toBe("RE-")
    expect((screen.getByLabelText("Angebote") as HTMLInputElement).value).toBe(
      "ANG-",
    )
    expect((screen.getByLabelText("Tickets") as HTMLInputElement).value).toBe(
      "SUP-",
    )
    unmount()

    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <CompanySettingsForm
          name="Acme Inc"
          primaryColor="#0062FF"
          logoUrl={null}
          currency="USD"
          invoicePrefix="INV-"
          estimatePrefix="EST-"
          ticketPrefix="TCK-"
          canEdit={false}
        />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Numbering prefixes")).toBeInTheDocument()
    expect(screen.getByText(/INV-.*EST-.*TCK-/)).toBeInTheDocument()
  })
})
