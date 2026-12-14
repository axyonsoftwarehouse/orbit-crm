import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import ptMessages from "@/messages/pt-BR.json"
import deMessages from "@/messages/de-DE.json"
import enMessages from "@/messages/en.json"
import { SITE_ISSUE_SEVERITY } from "@/server/seo/site/types"
import type { SiteAuditResult } from "@/server/seo/site/types"
import type { PageSpeedResult } from "@/server/seo/pagespeed"
import {
  SiteCrawlNotice,
  SiteIssuesList,
} from "@/app/app/seo/[id]/site-issues-list"
import { SitePagesTable } from "@/app/app/seo/[id]/site-pages-table"
import { PageSpeedPanel } from "@/app/app/seo/[id]/pagespeed-panel"

function page(url: string, title: string | null, wordCount = 300) {
  return {
    url,
    depth: 1,
    status: 200,
    title,
    wordCount,
    responseTimeMs: 120,
    redirectUrl: null,
    isIndexable: true,
    fetchError: null,
  }
}

const site: SiteAuditResult = {
  siteHost: "example.com",
  partial: false,
  pagesAnalyzed: 3,
  siteScore: 33,
  issueCounts: { major: 2, moderate: 0, minor: 1 },
  pages: [
    page("https://example.com/", "Início do site"),
    page("https://example.com/a", null),
    page("https://example.com/b", null),
    page("https://example.com/c", "Página C com título"),
  ],
  issues: [
    { type: "missing-title", url: "https://example.com/a" },
    { type: "missing-title", url: "https://example.com/b" },
    { type: "title-too-long", url: "https://example.com/c" },
  ],
}

describe("SEO do site: abas e componentes i18n (de-DE e en)", () => {
  it("SiteIssuesList traduz tipo e mostra quantas páginas", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <SiteIssuesList site={site} />
      </NextIntlClientProvider>,
    )
    expect(
      screen.getByText(deMessages.supportSeo.seo.issues["missing-title"].title),
    ).toBeInTheDocument()
    expect(screen.getByText("2")).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SiteIssuesList site={site} />
      </NextIntlClientProvider>,
    )
    expect(
      screen.getByText(enMessages.supportSeo.seo.issues["missing-title"].title),
    ).toBeInTheDocument()
    expect(screen.getByText("2")).toBeInTheDocument()
  })

  it("SiteIssuesList ordena por gravidade (major antes de minor)", () => {
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SiteIssuesList site={site} />
      </NextIntlClientProvider>,
    )
    const major = screen.getByText(
      enMessages.supportSeo.seo.issues["missing-title"].title,
    )
    const minor = screen.getByText(
      enMessages.supportSeo.seo.issues["title-too-long"].title,
    )
    expect(
      major.compareDocumentPosition(minor) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it("SitePagesTable filtra por tipo", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <SitePagesTable site={site} filter="missing-title" />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("https://example.com/a")).toBeInTheDocument()
    expect(screen.getByText("https://example.com/b")).toBeInTheDocument()
    expect(screen.queryByText("https://example.com/c")).not.toBeInTheDocument()
    expect(screen.queryByText("https://example.com/")).not.toBeInTheDocument()
    expect(
      screen.getByText(deMessages.supportSeo.seo.pages.colUrl),
    ).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SitePagesTable site={site} />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("https://example.com/")).toBeInTheDocument()
    expect(screen.getByText("https://example.com/c")).toBeInTheDocument()
    expect(
      screen.getAllByText(enMessages.supportSeo.seo.pages.filterAll).length,
    ).toBeGreaterThan(0)
  })

  it('PageSpeedPanel mostra erro de cota traduzido e "sem dados de campo"', () => {
    const results: PageSpeedResult[] = [
      {
        url: "https://example.com/",
        performanceScore: 72,
        lab: { lcpMs: 2500, cls: 0.05, ttfbMs: 300 },
        field: null,
        error: null,
      },
      {
        url: "https://example.com/a",
        performanceScore: null,
        lab: { lcpMs: null, cls: null, ttfbMs: null },
        field: null,
        error: "quota",
      },
    ]
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <PageSpeedPanel results={results} />
      </NextIntlClientProvider>,
    )
    expect(
      screen.getByText(deMessages.supportSeo.seo.speed.error.quota),
    ).toBeInTheDocument()
    expect(
      screen.getByText(deMessages.supportSeo.seo.speed.noField),
    ).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <PageSpeedPanel results={results} />
      </NextIntlClientProvider>,
    )
    expect(
      screen.getByText(enMessages.supportSeo.seo.speed.error.quota),
    ).toBeInTheDocument()
    expect(
      screen.getByText(enMessages.supportSeo.seo.speed.noField),
    ).toBeInTheDocument()
  })

  it("todo SiteIssueType tem title e help nos três idiomas", () => {
    for (const messages of [ptMessages, deMessages, enMessages]) {
      const issues = (
        messages.supportSeo.seo as unknown as {
          issues?: Record<string, { title?: string; help?: string }>
        }
      ).issues
      for (const type of Object.keys(SITE_ISSUE_SEVERITY)) {
        expect(issues?.[type]?.title, type).toBeTruthy()
        expect(issues?.[type]?.help, type).toBeTruthy()
      }
    }
  })

  it("SiteCrawlNotice separa limite de tempo e limite de páginas", () => {
    const { rerender, container } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <SiteCrawlNotice site={{ ...site, partial: true, complete: false }} />
      </NextIntlClientProvider>,
    )
    expect(
      screen.getByText(deMessages.supportSeo.seo.site.partial),
    ).toBeInTheDocument()
    expect(
      screen.queryByText(deMessages.supportSeo.seo.site.pageLimit),
    ).not.toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SiteCrawlNotice site={{ ...site, partial: false, complete: false }} />
      </NextIntlClientProvider>,
    )
    expect(
      screen.getByText(enMessages.supportSeo.seo.site.pageLimit),
    ).toBeInTheDocument()
    expect(
      screen.queryByText(enMessages.supportSeo.seo.site.partial),
    ).not.toBeInTheDocument()

    // Dados antigos sem "complete" e rastreamento completo: nenhum aviso.
    rerender(
      <NextIntlClientProvider locale="pt-BR" messages={ptMessages}>
        <SiteCrawlNotice site={site} />
      </NextIntlClientProvider>,
    )
    expect(container.textContent).toBe("")
    for (const m of [ptMessages, deMessages, enMessages]) {
      expect(m.supportSeo.seo.site.partial).not.toMatch(
        /limite de páginas|Seitenlimit|page limit/i,
      )
    }
  })
})
