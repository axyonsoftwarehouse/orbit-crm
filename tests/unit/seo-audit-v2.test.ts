import { beforeEach, describe, expect, it, vi } from "vitest"
import type { FetchedPage } from "@/server/seo/fetch-page"
import type { PageSpeedResult } from "@/server/seo/pagespeed"

const mocks = vi.hoisted(() => ({
  fetchHtml: vi.fn(),
  crawlSite: vi.fn(),
  fetchPageSpeed: vi.fn(),
}))

vi.mock("@/server/seo/fetch-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/seo/fetch-page")>()),
  fetchHtml: mocks.fetchHtml,
}))
vi.mock("@/server/seo/site/crawl", () => ({ crawlSite: mocks.crawlSite }))
vi.mock("@/server/seo/pagespeed", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/seo/pagespeed")>()),
  fetchPageSpeed: mocks.fetchPageSpeed,
}))

import {
  buildChecks,
  isSiteAudit,
  runSeoAudit,
  summarize,
  type SeoAuditResult,
} from "@/server/seo/audit"
import { SeoFetchError } from "@/server/seo/fetch-page"

const home: FetchedPage = {
  finalUrl: "https://example.com/inicio",
  status: 200,
  headers: {},
  contentType: "text/html",
  html: "<!doctype html><html lang='pt'><head><title>Oi</title></head><body><h1>Oi</h1></body></html>",
  responseTimeMs: 100,
  pageSizeBytes: 90,
}

function crawlResult() {
  return {
    startUrl: home.finalUrl,
    siteHost: "example.com",
    pages: [
      {
        url: "https://example.com/inicio",
        depth: 0,
        status: 200,
        fetchError: null,
        redirectUrl: null,
        responseTimeMs: 100,
        isHtml: true,
        title: "Oi",
        metaDescription: null,
        h1Count: 1,
        headingOrder: [1],
        wordCount: 1,
        imagesTotal: 0,
        imagesMissingAlt: 0,
        canonicalUrl: null,
        headerCanonicalUrl: null,
        isIndexable: true,
        javascriptShell: false,
        contentHash: "abc",
        links: [],
      },
    ],
    sitemapUrls: [],
    partial: false,
    complete: true,
  }
}

function psi(url: string, error: PageSpeedResult["error"] = null) {
  return {
    url,
    performanceScore: error ? null : 90,
    lab: { lcpMs: null, cls: null, ttfbMs: null },
    field: null,
    error,
  } satisfies PageSpeedResult
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.fetchHtml.mockResolvedValue(home)
  mocks.crawlSite.mockResolvedValue(crawlResult())
  mocks.fetchPageSpeed.mockImplementation(async (url: string) => psi(url))
})

describe("runSeoAudit v2", () => {
  it("mantém os campos da v1 no nível de cima", async () => {
    const result = await runSeoAudit("https://example.com")
    const checks = buildChecks(home)
    expect(result.version).toBe(2)
    expect(result.url).toBe("https://example.com")
    expect(result.finalUrl).toBe(home.finalUrl)
    expect(result.checks).toEqual(checks)
    expect(result.summary.score).toBe(summarize(checks).score)
    expect(result.site).not.toBeNull()
    expect(result.pageSpeed[0]?.url).toBe(home.finalUrl)
    expect(mocks.crawlSite.mock.calls[0]?.[0]).toBe(home.finalUrl)
  })

  it("erro na página inicial continua lançando SeoFetchError", async () => {
    mocks.fetchHtml.mockRejectedValue(new SeoFetchError("fora do ar"))
    await expect(runSeoAudit("https://example.com")).rejects.toBeInstanceOf(
      SeoFetchError,
    )
    expect(mocks.crawlSite).not.toHaveBeenCalled()
  })

  it("rastreamento que lança vira site null e a auditoria termina", async () => {
    mocks.crawlSite.mockRejectedValue(new Error("boom"))
    const result = await runSeoAudit("https://example.com")
    expect(result.site).toBeNull()
    expect(result.checks.length).toBeGreaterThan(0)
    expect(result.pageSpeed.map((p) => p.url)).toEqual([home.finalUrl])
  })

  it("PageSpeed com erro não derruba a auditoria", async () => {
    mocks.fetchPageSpeed.mockImplementation(async (url: string) =>
      psi(url, "quota"),
    )
    const result = await runSeoAudit("https://example.com")
    expect(result.pageSpeed[0]?.error).toBe("quota")
    expect(result.site).not.toBeNull()
  })

  it("usa o prazo informado no rastreamento", async () => {
    await runSeoAudit("https://example.com", { deadline: 12345 })
    expect(mocks.crawlSite.mock.calls[0]?.[1]).toMatchObject({
      deadline: 12345,
    })
  })

  it("isSiteAudit distingue v1 e v2", async () => {
    const v2 = await runSeoAudit("https://example.com")
    const v1: SeoAuditResult = { ...v2, version: 1 } as SeoAuditResult
    expect(isSiteAudit(v2)).toBe(true)
    expect(isSiteAudit(v1)).toBe(false)
  })

  it("o PageSpeed (inclusive da inicial) só começa depois do rastreamento", async () => {
    let crawlDone = false
    mocks.crawlSite.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20))
      crawlDone = true
      return crawlResult()
    })
    const startedAfterCrawl: boolean[] = []
    mocks.fetchPageSpeed.mockImplementation(async (url: string) => {
      startedAfterCrawl.push(crawlDone)
      return psi(url)
    })
    await runSeoAudit("https://example.com")
    expect(startedAfterCrawl.length).toBeGreaterThan(0)
    expect(startedAfterCrawl.every(Boolean)).toBe(true)
  })

  it("guarda complete do rastreamento no resultado do site", async () => {
    mocks.crawlSite.mockResolvedValue({ ...crawlResult(), complete: false })
    const result = await runSeoAudit("https://example.com")
    expect(result.site?.complete).toBe(false)
  })
})
