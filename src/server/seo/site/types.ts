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
