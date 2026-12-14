import type { SeoCheckSeverity } from "@/server/seo/audit"

export type CrawledPage = {
  url: string
  depth: number // cliques a partir da inicial (0); -1 = só pelo sitemap, sem link que a alcance
  status: number | null // null = falha de rede/bloqueio
  fetchError: string | null
  redirectUrl: string | null
  responseTimeMs: number | null
  isHtml: boolean
  title: string | null // texto completo (os comprimentos reais alimentam as checagens)
  metaDescription: string | null // texto completo, sem corte
  h1Count: number
  headingOrder: number[] // níveis na ordem do documento
  wordCount: number
  imagesTotal: number
  imagesMissingAlt: number
  canonicalUrl: string | null // do HTML, absoluta
  headerCanonicalUrl: string | null // do cabeçalho Link rel=canonical
  isIndexable: boolean // false com noindex em meta robots ou X-Robots-Tag
  javascriptShell: boolean
  contentHash: string | null // sha256 do texto visível normalizado, 16 hex
  links: string[] // hrefs crus de <a>, resolvidos depois pela Task 3
}

export const SITE_ISSUE_SEVERITY = {
  "broken-page": "major",
  "server-error": "major",
  "fetch-failed": "moderate",
  "slow-response": "moderate",
  "noindex-page": "minor",
  "canonical-conflict": "moderate",
  "canonicalized-page": "minor",
  "deep-page": "minor",
  "javascript-rendering-suspected": "moderate",
  "missing-title": "major",
  "title-too-short": "moderate",
  "title-too-long": "minor",
  "missing-meta-description": "moderate",
  "meta-description-too-short": "minor",
  "meta-description-too-long": "minor",
  "missing-h1": "moderate",
  "multiple-h1": "minor",
  "heading-order-skip": "minor",
  "thin-content": "moderate",
  "images-missing-alt": "moderate",
  "duplicate-title": "moderate",
  "duplicate-meta-description": "minor",
  "duplicate-content": "moderate",
  "broken-internal-link": "major",
  "orphan-page": "moderate",
  "redirect-chain": "moderate",
  "redirect-loop": "major",
} as const satisfies Record<string, SeoCheckSeverity>

export type SiteIssueType = keyof typeof SITE_ISSUE_SEVERITY

export type SiteIssue = {
  type: SiteIssueType
  url: string
  details?: Record<string, string | number | string[]>
}

export type SitePageSummary = Pick<
  CrawledPage,
  | "url"
  | "depth"
  | "status"
  | "title"
  | "wordCount"
  | "responseTimeMs"
  | "redirectUrl"
  | "isIndexable"
  | "fetchError"
>

export type SiteAuditResult = {
  siteHost: string
  partial: boolean // o prazo acabou com páginas na fila
  /**
   * As filas foram esgotadas. `false` sem `partial` = parou no limite de
   * páginas. Ausente em auditorias antigas.
   */
  complete?: boolean
  pagesAnalyzed: number // páginas HTML com 2xx
  siteScore: number // % de páginas analisadas sem problema major/moderate
  issueCounts: { major: number; moderate: number; minor: number }
  pages: SitePageSummary[]
  issues: SiteIssue[]
}
