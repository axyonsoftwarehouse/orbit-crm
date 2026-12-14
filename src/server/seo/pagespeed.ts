import type { SitePageSummary } from "@/server/seo/site/types"

export type PageSpeedResult = {
  url: string
  performanceScore: number | null // 0–100
  lab: { lcpMs: number | null; cls: number | null; ttfbMs: number | null }
  field: {
    lcpMs: number | null
    cls: number | null
    inpMs: number | null
    ttfbMs: number | null
    category: string | null
  } | null
  error: "quota" | "timeout" | "failed" | null
}

const ENDPOINT = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed"
const DEFAULT_TIMEOUT_MS = 60_000

type Json = Record<string, unknown>

function obj(value: unknown): Json | null {
  return value && typeof value === "object" ? (value as Json) : null
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function empty(url: string, error: PageSpeedResult["error"]): PageSpeedResult {
  return {
    url,
    performanceScore: null,
    lab: { lcpMs: null, cls: null, ttfbMs: null },
    field: null,
    error,
  }
}

/** Nunca lança e nunca registra a URL da requisição (ela leva `key=`). */
export async function fetchPageSpeed(
  url: string,
  options: { apiKey?: string; timeoutMs?: number } = {},
): Promise<PageSpeedResult> {
  try {
    const params = new URLSearchParams({
      url,
      strategy: "mobile",
      category: "performance",
    })
    if (options.apiKey) params.set("key", options.apiKey)

    const res = await fetch(`${ENDPOINT}?${params.toString()}`, {
      signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    })
    if (res.status === 429) return empty(url, "quota")
    if (!res.ok) return empty(url, "failed")

    const body = obj(await res.json())
    const lighthouse = obj(body?.lighthouseResult)
    // 200 sem resultado do Lighthouse: a medição não aconteceu.
    if (!lighthouse) return empty(url, "failed")
    const audits = obj(lighthouse.audits)
    const audit = (id: string) => num(obj(audits?.[id])?.numericValue)
    const score = num(obj(obj(lighthouse.categories)?.performance)?.score)

    const experience = obj(body?.loadingExperience)
    const metrics = obj(experience?.metrics)
    let field: PageSpeedResult["field"] = null
    if (metrics) {
      const p = (id: string) => num(obj(metrics[id])?.percentile)
      const cls = p("CUMULATIVE_LAYOUT_SHIFT_SCORE")
      field = {
        lcpMs: p("LARGEST_CONTENTFUL_PAINT_MS"),
        cls: cls === null ? null : cls / 100,
        inpMs: p("INTERACTION_TO_NEXT_PAINT"),
        ttfbMs: p("EXPERIMENTAL_TIME_TO_FIRST_BYTE"),
        category:
          typeof experience?.overall_category === "string"
            ? experience.overall_category
            : null,
      }
    }

    return {
      url,
      performanceScore: score === null ? null : Math.round(score * 100),
      lab: {
        lcpMs: audit("largest-contentful-paint"),
        cls: audit("cumulative-layout-shift"),
        ttfbMs: audit("server-response-time"),
      },
      field,
      error: null,
    }
  } catch (err) {
    const name = err instanceof Error ? err.name : ""
    return empty(
      url,
      name === "TimeoutError" || name === "AbortError" ? "timeout" : "failed",
    )
  }
}

/** A página inicial + até 2 páginas 2xx mais rasas (sem redirecionamento nem só-sitemap). */
export function pickPageSpeedUrls(
  homeUrl: string,
  pages: SitePageSummary[],
): string[] {
  const picked = [homeUrl]
  const seen = new Set([homeUrl])
  const candidates = pages
    .map((p, index) => ({ p, index }))
    .filter(
      ({ p }) =>
        p.depth >= 0 &&
        p.status !== null &&
        p.status >= 200 &&
        p.status < 300 &&
        !p.redirectUrl,
    )
    .sort((a, b) => a.p.depth - b.p.depth || a.index - b.index)
  for (const { p } of candidates) {
    if (picked.length >= 3) break
    if (seen.has(p.url)) continue
    seen.add(p.url)
    picked.push(p.url)
  }
  return picked
}
