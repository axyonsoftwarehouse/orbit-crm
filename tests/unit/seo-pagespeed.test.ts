import { afterEach, describe, expect, it, vi } from "vitest"
import { fetchPageSpeed, pickPageSpeedUrls } from "@/server/seo/pagespeed"
import type { SitePageSummary } from "@/server/seo/site/types"

const SAMPLE = {
  lighthouseResult: {
    categories: { performance: { score: 0.87 } },
    audits: {
      "largest-contentful-paint": { numericValue: 2400 },
      "cumulative-layout-shift": { numericValue: 0.05 },
      "server-response-time": { numericValue: 180 },
    },
  },
  loadingExperience: {
    overall_category: "FAST",
    metrics: {
      LARGEST_CONTENTFUL_PAINT_MS: { percentile: 2100 },
      CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 8 },
      INTERACTION_TO_NEXT_PAINT: { percentile: 150 },
      EXPERIMENTAL_TIME_TO_FIRST_BYTE: { percentile: 500 },
    },
  },
}

function mockFetch(impl: (url: string) => Promise<Response> | Response) {
  const fn = vi.fn((input: unknown) => Promise.resolve(impl(String(input))))
  vi.stubGlobal("fetch", fn)
  return fn
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status })
}

afterEach(() => vi.unstubAllGlobals())

describe("fetchPageSpeed", () => {
  it("lê nota, laboratório e campo", async () => {
    mockFetch(() => json(SAMPLE))
    const r = await fetchPageSpeed("https://example.com/")
    expect(r).toEqual({
      url: "https://example.com/",
      performanceScore: 87,
      lab: { lcpMs: 2400, cls: 0.05, ttfbMs: 180 },
      field: {
        lcpMs: 2100,
        cls: 0.08,
        inpMs: 150,
        ttfbMs: 500,
        category: "FAST",
      },
      error: null,
    })
  })

  it("sem loadingExperience → field null", async () => {
    mockFetch(() => json({ lighthouseResult: SAMPLE.lighthouseResult }))
    const r = await fetchPageSpeed("https://example.com/")
    expect(r.field).toBeNull()
    expect(r.performanceScore).toBe(87)
    expect(r.error).toBeNull()
  })

  it("429 → quota, 500 → failed, timeout → timeout, nunca lança", async () => {
    mockFetch(() => json({}, 429))
    expect((await fetchPageSpeed("https://a.com/")).error).toBe("quota")
    mockFetch(() => json({}, 500))
    expect((await fetchPageSpeed("https://a.com/")).error).toBe("failed")
    mockFetch(() => Promise.reject(new Error("boom")))
    expect((await fetchPageSpeed("https://a.com/")).error).toBe("failed")
    mockFetch(() => {
      const e = new Error("t")
      e.name = "TimeoutError"
      return Promise.reject(e)
    })
    const t = await fetchPageSpeed("https://a.com/")
    expect(t.error).toBe("timeout")
    expect(t.performanceScore).toBeNull()
    expect(t.field).toBeNull()
  })

  it("manda key só quando houver", async () => {
    const fn = mockFetch(() => json(SAMPLE))
    await fetchPageSpeed("https://example.com/")
    const without = new URL(String(fn.mock.calls[0][0]))
    expect(without.searchParams.has("key")).toBe(false)
    expect(without.searchParams.get("strategy")).toBe("mobile")
    expect(without.searchParams.get("category")).toBe("performance")
    expect(without.searchParams.get("url")).toBe("https://example.com/")

    await fetchPageSpeed("https://example.com/", { apiKey: "K123" })
    const withKey = new URL(String(fn.mock.calls[1][0]))
    expect(withKey.searchParams.get("key")).toBe("K123")
  })

  it("não vaza a chave em logs", async () => {
    mockFetch(() => Promise.reject(new Error("https://x?key=SECRET failed")))
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    await fetchPageSpeed("https://a.com/", { apiKey: "SECRET" })
    const logged = JSON.stringify([...spy.mock.calls, ...warn.mock.calls])
    expect(logged).not.toContain("SECRET")
    spy.mockRestore()
    warn.mockRestore()
  })

  it("200 sem lighthouseResult vira falha", async () => {
    mockFetch(() => json({ loadingExperience: SAMPLE.loadingExperience }))
    const r = await fetchPageSpeed("https://example.com/")
    expect(r.error).toBe("failed")
    expect(r.performanceScore).toBeNull()
    expect(r.field).toBeNull()
  })
})

function page(over: Partial<SitePageSummary>): SitePageSummary {
  return {
    url: "https://example.com/x",
    depth: 1,
    status: 200,
    title: "t",
    wordCount: 100,
    responseTimeMs: 100,
    redirectUrl: null,
    isIndexable: true,
    fetchError: null,
    ...over,
  }
}

describe("pickPageSpeedUrls", () => {
  const home = "https://example.com/"

  it("escolhe a inicial e as 2 páginas 2xx mais rasas, sem repetir e sem redirecionamentos", () => {
    const pages = [
      page({ url: home, depth: 0 }),
      page({ url: "https://example.com/deep", depth: 3 }),
      page({ url: "https://example.com/a", depth: 1 }),
      page({
        url: "https://example.com/redir",
        depth: 1,
        redirectUrl: "https://example.com/a",
      }),
      page({ url: "https://example.com/err", depth: 1, status: 404 }),
      page({ url: "https://example.com/b", depth: 2 }),
      page({ url: "https://example.com/sitemap-only", depth: -1 }),
    ]
    expect(pickPageSpeedUrls(home, pages)).toEqual([
      home,
      "https://example.com/a",
      "https://example.com/b",
    ])
  })

  it("devolve só a inicial quando não há outras", () => {
    expect(
      pickPageSpeedUrls(home, [
        page({ url: home, depth: 0 }),
        page({ url: "https://example.com/s", depth: -1 }),
      ]),
    ).toEqual([home])
    expect(pickPageSpeedUrls(home, [])).toEqual([home])
  })
})
