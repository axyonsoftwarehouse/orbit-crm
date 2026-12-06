import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import deMessages from "@/messages/de-DE.json"
import enMessages from "@/messages/en.json"
import { TicketTypeBadge } from "@/components/app/ticket-bits"
import {
  SeoAuditStatusBadge,
  SeoCheckStatusBadge,
  SeoScoreBadge,
  SeoSeverityBadge,
} from "@/components/app/seo-bits"
import { CategoryFormDialog } from "@/app/app/base-conhecimento/category-form-dialog"
import { FaqFormDialog } from "@/app/app/base-conhecimento/faq-form-dialog"
import { RunAuditButton } from "@/app/app/seo/run-audit-button"
import { SeoSiteFormDialog } from "@/app/app/seo/seo-site-form-dialog"

vi.mock("@/server/actions/kb", () => ({
  createKbCategoryAction: vi.fn(),
  createFaqAction: vi.fn(),
}))

vi.mock("@/server/actions/seo", () => ({
  runSeoAuditAction: vi.fn(),
  createSeoSiteAction: vi.fn(),
}))

describe("tickets, base de conhecimento e SEO i18n (de-DE e en)", () => {
  it("TicketTypeBadge e badges de SEO traduzem em de-DE e en", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <TicketTypeBadge type={2} />
        <SeoScoreBadge score={null} />
        <SeoAuditStatusBadge status={1} />
        <SeoCheckStatusBadge status="warn" />
        <SeoSeverityBadge severity="major" />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Anfrage")).toBeInTheDocument()
    expect(screen.getByText("Ohne Wertung")).toBeInTheDocument()
    expect(screen.getByText("Läuft")).toBeInTheDocument()
    expect(screen.getByText("Hinweis")).toBeInTheDocument()
    expect(screen.getByText("Kritisch")).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <TicketTypeBadge type={2} />
        <SeoScoreBadge score={null} />
        <SeoAuditStatusBadge status={1} />
        <SeoCheckStatusBadge status="warn" />
        <SeoSeverityBadge severity="major" />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Request")).toBeInTheDocument()
    expect(screen.getByText("No score")).toBeInTheDocument()
    expect(screen.getByText("Running")).toBeInTheDocument()
    expect(screen.getByText("Warning")).toBeInTheDocument()
    expect(screen.getByText("Critical")).toBeInTheDocument()
  })

  it("CategoryFormDialog, FaqFormDialog, RunAuditButton e SeoSiteFormDialog traduzem em de-DE e en", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <CategoryFormDialog />
        <FaqFormDialog />
        <RunAuditButton siteId="s1" />
        <SeoSiteFormDialog companies={[]} />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Neue Kategorie")).toBeInTheDocument()
    expect(screen.getByText("Neue FAQ")).toBeInTheDocument()
    expect(screen.getByText("Jetzt prüfen")).toBeInTheDocument()
    expect(screen.getByText("Neue Website")).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <CategoryFormDialog />
        <FaqFormDialog />
        <RunAuditButton siteId="s1" />
        <SeoSiteFormDialog companies={[]} />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("New category")).toBeInTheDocument()
    expect(screen.getByText("New FAQ")).toBeInTheDocument()
    expect(screen.getByText("Audit now")).toBeInTheDocument()
    expect(screen.getByText("New site")).toBeInTheDocument()
  })
})
