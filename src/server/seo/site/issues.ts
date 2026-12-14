import type { CrawlResult } from "./crawl"
import { isSameSite, normalizeUrl } from "./discovery"
import {
  SITE_ISSUE_SEVERITY,
  type CrawledPage,
  type SiteAuditResult,
  type SiteIssue,
  type SiteIssueType,
} from "./types"

const TITLE_MIN = 10
const TITLE_MAX = 60
const DESCRIPTION_MIN = 70
const DESCRIPTION_MAX = 160
const THIN_WORDS = 150
const SLOW_MS = 1500
const DEEP_DEPTH = 5
const DETAIL_TEXT_MAX = 100
const MAX_REDIRECT_HOPS = 10
const MAX_OTHER_URLS = 5

const clip = (text: string) =>
  text.length > DETAIL_TEXT_MAX ? text.slice(0, DETAIL_TEXT_MAX) : text

const STORED_TEXT_MAX = 200
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g
const LONE_SURROGATE =
  /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g

/**
 * Texto vindo do site, pronto para o jsonb: sem caracteres de controle (o
 * Postgres recusa `\u0000`), sem surrogate solto e com no máximo 200
 * caracteres (sem partir um emoji no corte).
 */
export function storedText(text: string): string {
  let out = text.replace(CONTROL_CHARS, "").replace(LONE_SURROGATE, "")
  if (out.length > STORED_TEXT_MAX) {
    const cut = /[\ud800-\udbff]/.test(out[STORED_TEXT_MAX - 1])
      ? STORED_TEXT_MAX - 1
      : STORED_TEXT_MAX
    out = out.slice(0, cut)
  }
  return out
}

const storedOrNull = (text: string | null) =>
  text === null ? null : storedText(text)

function storedDetails(details: SiteIssue["details"]): SiteIssue["details"] {
  if (!details) return details
  const out: NonNullable<SiteIssue["details"]> = {}
  for (const [key, value] of Object.entries(details)) {
    out[key] =
      typeof value === "string"
        ? storedText(value)
        : Array.isArray(value)
          ? value.map(storedText)
          : value
  }
  return out
}

const is2xx = (page: CrawledPage) =>
  page.status !== null && page.status >= 200 && page.status < 300
const is3xx = (page: CrawledPage) =>
  page.status !== null && page.status >= 300 && page.status < 400
const isAnalyzed = (page: CrawledPage) => page.isHtml && is2xx(page)

export function pageIssues(page: CrawledPage): SiteIssue[] {
  const issues: SiteIssue[] = []
  const add = (type: SiteIssueType, details?: SiteIssue["details"]) =>
    issues.push(
      details ? { type, url: page.url, details } : { type, url: page.url },
    )

  if (page.status === null) {
    add(
      "fetch-failed",
      page.fetchError ? { error: page.fetchError } : undefined,
    )
    return issues
  }
  if (page.status >= 500) {
    add("server-error", { status: page.status })
    return issues
  }
  if (page.status >= 400) {
    add("broken-page", { status: page.status })
    return issues
  }
  if (!isAnalyzed(page)) return issues

  if (page.responseTimeMs !== null && page.responseTimeMs > SLOW_MS) {
    add("slow-response", { responseTimeMs: page.responseTimeMs })
  }
  if (!page.isIndexable) add("noindex-page")
  if (
    page.canonicalUrl &&
    page.headerCanonicalUrl &&
    normalizeUrl(page.canonicalUrl, page.url) !==
      normalizeUrl(page.headerCanonicalUrl, page.url)
  ) {
    add("canonical-conflict", {
      html: page.canonicalUrl,
      header: page.headerCanonicalUrl,
    })
  }
  if (isCanonicalized(page)) {
    add("canonicalized-page", { canonical: page.canonicalUrl as string })
  }
  if (page.depth >= DEEP_DEPTH) add("deep-page", { depth: page.depth })
  if (page.javascriptShell) add("javascript-rendering-suspected")

  if (!page.title) {
    add("missing-title")
  } else if (page.title.length < TITLE_MIN) {
    add("title-too-short", {
      length: page.title.length,
      title: clip(page.title),
    })
  } else if (page.title.length > TITLE_MAX) {
    add("title-too-long", {
      length: page.title.length,
      title: clip(page.title),
    })
  }

  if (!page.metaDescription) {
    add("missing-meta-description")
  } else if (page.metaDescription.length < DESCRIPTION_MIN) {
    add("meta-description-too-short", {
      length: page.metaDescription.length,
      description: clip(page.metaDescription),
    })
  } else if (page.metaDescription.length > DESCRIPTION_MAX) {
    add("meta-description-too-long", {
      length: page.metaDescription.length,
      description: clip(page.metaDescription),
    })
  }

  // Casca de app: o HTML inicial está vazio, então H1, conteúdo e imagens
  // não dizem nada sobre a página renderizada.
  if (!page.javascriptShell) {
    if (page.h1Count === 0) add("missing-h1")
    else if (page.h1Count > 1) add("multiple-h1", { count: page.h1Count })
    if (
      page.headingOrder.some(
        (l, i) => i > 0 && l - page.headingOrder[i - 1] > 1,
      )
    ) {
      add("heading-order-skip")
    }
    if (page.isIndexable && page.wordCount < THIN_WORDS) {
      add("thin-content", { wordCount: page.wordCount })
    }
    if (page.imagesMissingAlt > 0) {
      add("images-missing-alt", {
        count: page.imagesMissingAlt,
        total: page.imagesTotal,
      })
    }
  }
  return issues
}

function isCanonicalized(page: CrawledPage): boolean {
  if (!page.canonicalUrl) return false
  const canonical = normalizeUrl(page.canonicalUrl, page.url)
  return canonical !== null && canonical !== normalizeUrl(page.url, page.url)
}

function duplicateGroups(
  pages: CrawledPage[],
  type: SiteIssueType,
  key: (page: CrawledPage) => string | null,
  label: string,
): SiteIssue[] {
  const groups = new Map<string, CrawledPage[]>()
  for (const page of pages) {
    const k = key(page)
    if (!k) continue
    const group = groups.get(k)
    if (group) group.push(page)
    else groups.set(k, [page])
  }
  const issues: SiteIssue[] = []
  for (const group of groups.values()) {
    if (group.length < 2) continue
    for (const page of group) {
      const others = group.filter((p) => p !== page).map((p) => p.url)
      const otherUrls = others.slice(0, MAX_OTHER_URLS)
      const count = others.length
      const text = key(page) as string
      issues.push({
        type,
        url: page.url,
        details: label
          ? { [label]: clip(text), otherUrls, count }
          : { otherUrls, count },
      })
    }
  }
  return issues
}

export function crossPageIssues(crawl: CrawlResult): SiteIssue[] {
  const issues: SiteIssue[] = []
  const byUrl = new Map(crawl.pages.map((p) => [p.url, p]))
  // Chave sem "www." para casar links www/não-www da mesma página.
  const wk = (url: string) => url.replace(/^(https?:\/\/)www\./i, "$1")
  const byKey = new Map(crawl.pages.map((p) => [wk(p.url), p]))

  // Duplicados: só páginas indexáveis e que não apontam para outra canônica.
  const comparable = crawl.pages.filter(
    (p) => isAnalyzed(p) && p.isIndexable && !isCanonicalized(p),
  )
  issues.push(
    ...duplicateGroups(
      comparable,
      "duplicate-title",
      (p) => p.title?.trim() || null,
      "title",
    ),
    ...duplicateGroups(
      comparable,
      "duplicate-meta-description",
      (p) => p.metaDescription?.trim() || null,
      "description",
    ),
    ...duplicateGroups(
      comparable.filter((p) => !p.javascriptShell),
      "duplicate-content",
      (p) => p.contentHash,
      "",
    ),
  )

  // Links internos quebrados e entradas de links (para páginas órfãs).
  const linked = new Set<string>()
  for (const page of crawl.pages) {
    const seenTargets = new Set<string>()
    for (const href of page.links) {
      const target = normalizeUrl(href, page.url)
      if (!target || !isSameSite(target, crawl.siteHost)) continue
      if (wk(target) === wk(page.url)) continue
      linked.add(wk(target))
      if (seenTargets.has(wk(target))) continue
      seenTargets.add(wk(target))
      const dest = byUrl.get(target) ?? byKey.get(wk(target))
      if (dest && dest.status !== null && dest.status >= 400) {
        issues.push({
          type: "broken-internal-link",
          url: page.url,
          details: { target },
        })
      }
    }
  }

  // Redirecionamentos: cadeias (2+ saltos antes do conteúdo) e laços.
  const redirectTo = (page: CrawledPage) =>
    is3xx(page) && page.redirectUrl
      ? normalizeUrl(page.redirectUrl, page.url)
      : null
  const redirectTargets = new Set<string>()
  for (const page of crawl.pages) {
    const to = redirectTo(page)
    if (to) {
      redirectTargets.add(to)
      linked.add(wk(to))
    }
  }
  const loopReported = new Set<string>()
  for (const page of crawl.pages) {
    if (!redirectTo(page)) continue
    const hops = [page.url]
    let current: string | null = redirectTo(page)
    let loop = false
    while (current && hops.length <= MAX_REDIRECT_HOPS) {
      if (hops.includes(current)) {
        loop = true
        break
      }
      hops.push(current)
      const next = byUrl.get(current)
      current = next ? redirectTo(next) : null
    }
    if (loop) {
      if (hops.some((u) => loopReported.has(u))) continue
      hops.forEach((u) => loopReported.add(u))
      issues.push({ type: "redirect-loop", url: page.url, details: { hops } })
    } else if (hops.length >= 3 && !redirectTargets.has(page.url)) {
      issues.push({ type: "redirect-chain", url: page.url, details: { hops } })
    }
  }

  // Órfãs: só com rastreamento completo (senão "ninguém linka" não é confiável).
  if (crawl.complete && !crawl.partial) {
    const home = new Set<string>([crawl.startUrl])
    let cur: string | null = crawl.startUrl
    for (let i = 0; cur && i <= MAX_REDIRECT_HOPS; i++) {
      const p = byUrl.get(cur)
      const next: string | null = p ? redirectTo(p) : null
      if (next) home.add(next)
      cur = next && !home.has(next) ? next : null
    }
    for (const url of crawl.sitemapUrls) {
      if (home.has(url) || linked.has(wk(url))) continue
      const p = byUrl.get(url)
      if (!p || !isAnalyzed(p)) continue
      issues.push({ type: "orphan-page", url })
    }
  }

  return issues
}

export function buildSiteAudit(crawl: CrawlResult): SiteAuditResult {
  const issues = [...crawl.pages.flatMap(pageIssues), ...crossPageIssues(crawl)]
  const analyzed = crawl.pages.filter(isAnalyzed)
  const issueCounts = { major: 0, moderate: 0, minor: 0 }
  const withProblem = new Set<string>()
  for (const issue of issues) {
    const severity = SITE_ISSUE_SEVERITY[issue.type]
    issueCounts[severity]++
    if (severity !== "minor") withProblem.add(issue.url)
  }
  const clean = analyzed.filter((p) => !withProblem.has(p.url)).length
  return {
    siteHost: crawl.siteHost,
    partial: crawl.partial,
    complete: crawl.complete,
    pagesAnalyzed: analyzed.length,
    siteScore: analyzed.length
      ? Math.round((clean / analyzed.length) * 100)
      : 0,
    issueCounts,
    pages: crawl.pages.map((p) => ({
      url: p.url,
      depth: p.depth,
      status: p.status,
      title: storedOrNull(p.title),
      wordCount: p.wordCount,
      responseTimeMs: p.responseTimeMs,
      redirectUrl: storedOrNull(p.redirectUrl),
      isIndexable: p.isIndexable,
      fetchError: storedOrNull(p.fetchError),
    })),
    issues: issues.map((issue) =>
      issue.details
        ? { ...issue, details: storedDetails(issue.details) }
        : issue,
    ),
  }
}
