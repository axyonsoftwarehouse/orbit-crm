import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import deMessages from "@/messages/de-DE.json"
import enMessages from "@/messages/en.json"
import { DocumentItemsEditor } from "@/components/app/document-items-editor"
import { SendDocumentDialog } from "@/components/app/send-document-dialog"
import { ContractSignatureActions } from "@/app/app/contratos/[id]/contract-signature-actions"
import { RecordPaymentDialog } from "@/app/app/faturas/record-payment-dialog"

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

describe("documentos comerciais i18n (de-DE e en)", () => {
  it("DocumentItemsEditor traduz cabeçalhos e botão em de-DE e en", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <DocumentItemsEditor
          items={[{ description: "", qty: 1, rate: 0 }]}
          onChange={vi.fn()}
          catalog={[]}
        />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Position hinzufügen")).toBeInTheDocument()
    expect(screen.getByText("Aus Katalog")).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <DocumentItemsEditor
          items={[{ description: "", qty: 1, rate: 0 }]}
          onChange={vi.fn()}
          catalog={[]}
        />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Add item")).toBeInTheDocument()
    expect(screen.getByText("From catalog")).toBeInTheDocument()
  })

  it("SendDocumentDialog e RecordPaymentDialog traduzem gatilhos em de-DE e en", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <SendDocumentDialog kind="estimate" documentId="e1" contacts={[]} />
        <RecordPaymentDialog invoiceId="i1" amountDue={100} />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("An Kunden senden")).toBeInTheDocument()
    expect(screen.getByText("Zahlung erfassen")).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SendDocumentDialog kind="invoice" documentId="i1" contacts={[]} />
        <RecordPaymentDialog invoiceId="i1" amountDue={100} />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Send to client")).toBeInTheDocument()
    expect(screen.getByText("Record payment")).toBeInTheDocument()
  })

  it("ContractSignatureActions traduz botões em de-DE e en", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <ContractSignatureActions
          contractId="c1"
          signed={true}
          markedAsSigned={false}
        />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Auf Papier unterschrieben")).toBeInTheDocument()
    expect(screen.getByText("Unterschrift entfernen")).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ContractSignatureActions
          contractId="c1"
          signed={true}
          markedAsSigned={false}
        />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Signed on paper")).toBeInTheDocument()
    expect(screen.getByText("Undo signature")).toBeInTheDocument()
  })
})
