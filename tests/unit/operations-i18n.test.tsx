import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import deMessages from "@/messages/de-DE.json"
import enMessages from "@/messages/en.json"
import { TimerWidget } from "@/app/app/timesheet/timer-widget"
import { ManualEntryDialog } from "@/app/app/timesheet/manual-entry-dialog"
import { InvoiceTimeButton } from "@/app/app/projetos/[id]/invoice-time-button"
import { ImportItemsDialog } from "@/app/app/itens/import-items-dialog"
import { DeleteGroupDialog } from "@/app/app/itens/grupos/delete-group-dialog"

vi.mock("@/server/actions/time", () => ({
  startTimerAction: vi.fn(),
  stopTimerAction: vi.fn(),
  addManualEntryAction: vi.fn(),
}))

vi.mock("@/server/actions/invoices", () => ({
  invoiceBillableTimeAction: vi.fn(),
}))

vi.mock("@/server/actions/items", () => ({
  importItemsAction: vi.fn(),
  deleteItemGroupAction: vi.fn(),
}))

describe("módulos operacionais i18n (de-DE e en)", () => {
  it("TimerWidget e ManualEntryDialog traduzem rótulos em de-DE e en", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <TimerWidget running={null} projects={[]} tasks={[]} />
        <ManualEntryDialog projects={[]} tasks={[]} />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Starten")).toBeInTheDocument()
    expect(screen.getByText("Abrechenbar")).toBeInTheDocument()
    expect(screen.getByText("Manueller Eintrag")).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <TimerWidget running={null} projects={[]} tasks={[]} />
        <ManualEntryDialog projects={[]} tasks={[]} />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Start")).toBeInTheDocument()
    expect(screen.getByText("Billable")).toBeInTheDocument()
    expect(screen.getByText("Manual entry")).toBeInTheDocument()
  })

  it("InvoiceTimeButton, ImportItemsDialog e DeleteGroupDialog traduzem botões em de-DE e en", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <InvoiceTimeButton projectId="p1" />
        <ImportItemsDialog descriptions={[]} groups={[]} />
        <DeleteGroupDialog
          group={{ id: "g1", name: "Design", count: 2 }}
          groups={[]}
        />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Stunden abrechnen")).toBeInTheDocument()
    expect(screen.getByText("CSV importieren")).toBeInTheDocument()
    expect(screen.getByText("Löschen")).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <InvoiceTimeButton projectId="p1" />
        <ImportItemsDialog descriptions={[]} groups={[]} />
        <DeleteGroupDialog
          group={{ id: "g1", name: "Design", count: 2 }}
          groups={[]}
        />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Invoice hours")).toBeInTheDocument()
    expect(screen.getByText("Import CSV")).toBeInTheDocument()
    expect(screen.getByText("Delete")).toBeInTheDocument()
  })
})
