import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import deMessages from "@/messages/de-DE.json"
import enMessages from "@/messages/en.json"
import {
  documentFileName,
  renderDocumentPdf,
} from "@/server/document-sharing/pdf"
import {
  contractFileName,
  renderContractPdf,
} from "@/server/document-sharing/contract-pdf"
import type { DocumentView } from "@/server/document-sharing/load"
import type { ContractView } from "@/server/document-sharing/contract-view"
import { RespondButtons } from "@/app/d/[token]/respond-buttons"
import { SignForm } from "@/app/c/[token]/sign-form"
import { PublicLeadForm } from "@/app/f/[slug]/public-lead-form"

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

const sampleDoc: DocumentView = {
  kind: "estimate",
  id: "e1",
  number: "EST-000042",
  status: 2,
  date: "2026-12-06",
  dueOrExpiry: "2026-12-20",
  currency: "EUR",
  subtotal: 1200,
  discountTotal: 0,
  totalTax: 228,
  adjustment: 0,
  total: 1428,
  paid: 0,
  clientNote: "Vielen Dank für Ihr Vertrauen — Straße 10.",
  terms: "Zahlbar innerhalb von 14 Tagen.",
  items: [
    {
      id: "i1",
      description: "Beratung & Umsetzung (Köln)",
      qty: 1,
      rate: 1200,
      unit: null,
      item_id: null,
      tax_name: "MwSt",
      tax_rate: 19,
      position: 0,
    },
  ],
  company: {
    name: "Müller GmbH",
    vat: "DE123456789",
    address: "Domstraße 1",
    city: "Köln",
    state: "NRW",
    zip: "50668",
    country: "Deutschland",
    locale: "de-DE",
  },
  tenant: { name: "Easy Prospect", logoUrl: null, primaryColor: "#0062FF" },
}

const sampleContract: ContractView = {
  id: "c1",
  title: "Dienstleistungsvertrag",
  body: "Vertragsinhalt für Müller GmbH.",
  value: 2500,
  startDate: "2026-12-06",
  endDate: "2027-12-06",
  status: 1,
  signedAt: null,
  signatureUrl: null,
  acceptance: null,
  company: {
    name: "Müller GmbH",
    vat: "DE123456789",
    address: "Domstraße 1",
    city: "Köln",
    state: "NRW",
    zip: "50668",
    country: "Deutschland",
    locale: "de-DE",
  },
  tenant: {
    name: "Easy Prospect",
    logoUrl: null,
    primaryColor: "#0062FF",
    legalText: null,
  },
}

function pdfHeader(bytes: Uint8Array) {
  return new TextDecoder().decode(bytes.slice(0, 5))
}

describe("PDFs traduzidos (de-DE e en)", () => {
  it("documentFileName respeita o idioma do cliente ou override", () => {
    expect(documentFileName(sampleDoc)).toBe("Angebot-EST-000042.pdf")
    expect(
      documentFileName({ ...sampleDoc, kind: "invoice", number: "INV-9" }),
    ).toBe("Rechnung-INV-9.pdf")
    expect(documentFileName(sampleDoc, "en")).toBe("Estimate-EST-000042.pdf")
    expect(
      documentFileName(
        { ...sampleDoc, kind: "invoice", number: "INV-9" },
        "en",
      ),
    ).toBe("Invoice-INV-9.pdf")
  })

  it("renderDocumentPdf gera PDF válido em de-DE e en", async () => {
    const deBytes = await renderDocumentPdf(sampleDoc)
    const enBytes = await renderDocumentPdf(sampleDoc, "en")
    expect(pdfHeader(deBytes)).toBe("%PDF-")
    expect(pdfHeader(enBytes)).toBe("%PDF-")
  })

  it("contractFileName e renderContractPdf respeitam de-DE e en", async () => {
    expect(contractFileName(sampleContract)).toBe(
      "Vertrag-Dienstleistungsvertrag.pdf",
    )
    expect(contractFileName(sampleContract, "en")).toBe(
      "Contract-Dienstleistungsvertrag.pdf",
    )
    const deBytes = await renderContractPdf(sampleContract)
    const enBytes = await renderContractPdf(sampleContract, "en")
    expect(pdfHeader(deBytes)).toBe("%PDF-")
    expect(pdfHeader(enBytes)).toBe("%PDF-")
  })
})

describe("componentes públicos traduzidos", () => {
  it("RespondButtons renderiza em de-DE e en", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <RespondButtons token="tok-1" />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Angebot annehmen")).toBeInTheDocument()
    expect(screen.getByText("Ablehnen")).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <RespondButtons token="tok-1" />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Accept estimate")).toBeInTheDocument()
    expect(screen.getByText("Decline")).toBeInTheDocument()
  })

  it("SignForm renderiza em de-DE e en", () => {
    const action = vi.fn(async () => ({ ok: true as const }))
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <SignForm token="tok-1" legalText={null} action={action} />
      </NextIntlClientProvider>,
    )
    expect(screen.getByLabelText("Vorname")).toBeInTheDocument()
    expect(screen.getByText("Vertrag unterschreiben")).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SignForm token="tok-1" legalText={null} action={action} />
      </NextIntlClientProvider>,
    )
    expect(screen.getByLabelText("First name")).toBeInTheDocument()
    expect(screen.getByText("Sign contract")).toBeInTheDocument()
  })

  it("PublicLeadForm renderiza em de-DE e en", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <PublicLeadForm slug="acme" />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Absenden")).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <PublicLeadForm slug="acme" />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Submit")).toBeInTheDocument()
  })
})
