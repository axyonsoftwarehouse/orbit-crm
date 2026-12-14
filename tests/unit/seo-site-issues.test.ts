import { describe, expect, it } from "vitest"
import {
  buildSiteAudit,
  crossPageIssues,
  pageIssues,
} from "@/server/seo/site/issues"
import type { CrawlResult } from "@/server/seo/site/crawl"
import type { CrawledPage } from "@/server/seo/site/types"

function page(over: Partial<CrawledPage> = {}): CrawledPage {
  return {
    url: "https://ex.com/",
    depth: 0,
    status: 200,
    fetchError: null,
    redirectUrl: null,
    responseTimeMs: 100,
    isHtml: true,
    title: "Um título de página bom",
    metaDescription: "d".repeat(100),
    h1Count: 1,
    headingOrder: [1, 2],
    wordCount: 400,
    imagesTotal: 0,
    imagesMissingAlt: 0,
    canonicalUrl: null,
    headerCanonicalUrl: null,
    isIndexable: true,
    javascriptShell: false,
    contentHash: null,
    links: [],
    ...over,
  }
}

function crawl(pages: CrawledPage[], over: Partial<CrawlResult> = {}) {
  return {
    startUrl: "https://ex.com/",
    siteHost: "ex.com",
    pages,
    sitemapUrls: [],
    partial: false,
    complete: true,
    ...over,
  } satisfies CrawlResult
}

const types = (p: Partial<CrawledPage>) =>
  pageIssues(page(p)).map((i) => i.type)

describe("pageIssues", () => {
  it("página saudável não tem problemas", () => {
    expect(pageIssues(page())).toEqual([])
  })

  it("limiares de título", () => {
    expect(types({ title: "a".repeat(9) })).toContain("title-too-short")
    expect(types({ title: "a".repeat(61) })).toContain("title-too-long")
    expect(types({ title: "a".repeat(10) })).toEqual([])
    expect(types({ title: "a".repeat(60) })).toEqual([])
    expect(types({ title: null })).toContain("missing-title")
  })

  it("limiares de descrição", () => {
    expect(types({ metaDescription: "a".repeat(69) })).toContain(
      "meta-description-too-short",
    )
    expect(types({ metaDescription: "a".repeat(161) })).toContain(
      "meta-description-too-long",
    )
    expect(types({ metaDescription: "a".repeat(70) })).toEqual([])
    expect(types({ metaDescription: "a".repeat(160) })).toEqual([])
    expect(types({ metaDescription: null })).toContain(
      "missing-meta-description",
    )
  })

  it("texto no detalhe é cortado em 100 caracteres", () => {
    const [issue] = pageIssues(page({ title: "a".repeat(200) }))
    expect(String(issue.details?.title).length).toBeLessThanOrEqual(100)
  })

  it("conteúdo fino só em indexável", () => {
    expect(types({ wordCount: 149 })).toContain("thin-content")
    expect(types({ wordCount: 150 })).not.toContain("thin-content")
    expect(types({ wordCount: 149, isIndexable: false })).not.toContain(
      "thin-content",
    )
    expect(types({ isIndexable: false })).toContain("noindex-page")
  })

  it("tempo de resposta e profundidade", () => {
    expect(types({ responseTimeMs: 1501 })).toContain("slow-response")
    expect(types({ responseTimeMs: 1500 })).not.toContain("slow-response")
    expect(types({ depth: 5 })).toContain("deep-page")
    expect(types({ depth: 4 })).not.toContain("deep-page")
    expect(types({ depth: -1 })).not.toContain("deep-page")
  })

  it("títulos H1 e ordem de cabeçalhos", () => {
    expect(types({ h1Count: 0 })).toContain("missing-h1")
    expect(types({ h1Count: 2 })).toContain("multiple-h1")
    expect(types({ headingOrder: [1, 3] })).toContain("heading-order-skip")
    expect(types({ headingOrder: [1, 2, 3, 2, 3] })).toEqual([])
  })

  it("imagens sem alt", () => {
    const [issue] = pageIssues(page({ imagesTotal: 3, imagesMissingAlt: 2 }))
    expect(issue.type).toBe("images-missing-alt")
    expect(issue.details?.count).toBe(2)
  })

  it("canonical", () => {
    expect(
      types({
        canonicalUrl: "https://ex.com/a",
        headerCanonicalUrl: "https://ex.com/b",
      }),
    ).toContain("canonical-conflict")
    expect(types({ canonicalUrl: "https://ex.com/outra" })).toContain(
      "canonicalized-page",
    )
    expect(types({ canonicalUrl: "https://ex.com/" })).toEqual([])
  })

  it("casca de app: só javascript-rendering-suspected", () => {
    const t = types({
      javascriptShell: true,
      title: null,
      h1Count: 0,
      wordCount: 3,
    })
    expect(t).toContain("javascript-rendering-suspected")
    expect(t).toContain("missing-title")
    expect(t).not.toContain("thin-content")
    expect(t).not.toContain("missing-h1")
  })

  it("4xx vira broken-page, 5xx vira server-error, falha de rede vira fetch-failed, sem outras checagens", () => {
    const bare = { title: null, h1Count: 0, wordCount: 0, isHtml: false }
    expect(types({ ...bare, status: 404 })).toEqual(["broken-page"])
    expect(types({ ...bare, status: 503 })).toEqual(["server-error"])
    expect(types({ ...bare, status: null, fetchError: "timeout" })).toEqual([
      "fetch-failed",
    ])
  })
})

describe("crossPageIssues", () => {
  const dup = (url: string, over: Partial<CrawledPage> = {}) =>
    page({ url, title: "Mesmo título aqui", ...over })

  it("duplicados ignoram noindex e canonicalizadas", () => {
    const a = dup("https://ex.com/a")
    const b = dup("https://ex.com/b")
    const issues = crossPageIssues(crawl([a, b])).filter(
      (i) => i.type === "duplicate-title",
    )
    expect(issues.map((i) => i.url).sort()).toEqual([a.url, b.url])
    expect(issues.find((i) => i.url === a.url)?.details?.otherUrls).toEqual([
      b.url,
    ])
    expect(
      crossPageIssues(
        crawl([a, dup("https://ex.com/b", { isIndexable: false })]),
      ),
    ).toEqual([])
    expect(
      crossPageIssues(
        crawl([
          a,
          dup("https://ex.com/b", { canonicalUrl: "https://ex.com/a" }),
        ]),
      ),
    ).toEqual([])
  })

  it("descrição e conteúdo duplicados", () => {
    const a = page({
      url: "https://ex.com/a",
      metaDescription: "x".repeat(80),
      contentHash: "abc",
    })
    const b = { ...a, url: "https://ex.com/b" }
    const t = crossPageIssues(crawl([a, b])).map((i) => i.type)
    expect(t).toContain("duplicate-meta-description")
    expect(t).toContain("duplicate-content")
  })

  it("link interno quebrado", () => {
    const a = page({ url: "https://ex.com/a", links: ["/sumiu"] })
    const gone = page({ url: "https://ex.com/sumiu", status: 404 })
    const issues = crossPageIssues(crawl([a, gone]))
    expect(issues).toContainEqual({
      type: "broken-internal-link",
      url: "https://ex.com/a",
      details: { target: "https://ex.com/sumiu" },
    })
  })

  it("redirecionamento da inicial http→https não é cadeia nem quebrado", () => {
    const http = page({
      url: "http://ex.com/",
      status: 301,
      redirectUrl: "https://ex.com/",
      isHtml: false,
    })
    const https = page({ url: "https://ex.com/" })
    const issues = crossPageIssues(
      crawl([http, https], { startUrl: "http://ex.com/" }),
    )
    expect(issues).toEqual([])
  })

  it("cadeia e loop", () => {
    const r = (url: string, to: string) =>
      page({ url, status: 301, redirectUrl: to, isHtml: false })
    const chain = crossPageIssues(
      crawl([
        r("https://ex.com/x", "https://ex.com/y"),
        r("https://ex.com/y", "https://ex.com/z"),
        page({ url: "https://ex.com/z" }),
      ]),
    ).filter((i) => i.type === "redirect-chain")
    expect(chain).toHaveLength(1)
    expect(chain[0].url).toBe("https://ex.com/x")
    expect(chain[0].details?.hops).toEqual([
      "https://ex.com/x",
      "https://ex.com/y",
      "https://ex.com/z",
    ])

    const loop = crossPageIssues(
      crawl([
        r("https://ex.com/p", "https://ex.com/q"),
        r("https://ex.com/q", "https://ex.com/p"),
      ]),
    ).filter((i) => i.type === "redirect-loop")
    expect(loop).toHaveLength(1)
  })

  it("órfã só com rastreamento completo", () => {
    const home = page({ links: [] })
    const orphan = page({ url: "https://ex.com/orfa", depth: -1 })
    const base = { sitemapUrls: ["https://ex.com/", "https://ex.com/orfa"] }
    const orphans = (over: Partial<CrawlResult>) =>
      crossPageIssues(crawl([home, orphan], { ...base, ...over })).filter(
        (i) => i.type === "orphan-page",
      )
    expect(orphans({}).map((i) => i.url)).toEqual(["https://ex.com/orfa"])
    expect(orphans({ partial: true, complete: false })).toEqual([])
    expect(orphans({ complete: false })).toEqual([])
    const linked = page({ links: ["/orfa"] })
    expect(
      crossPageIssues(crawl([linked, orphan], base)).filter(
        (i) => i.type === "orphan-page",
      ),
    ).toEqual([])
  })

  it("duplicados limitam otherUrls a 5 e informam count", () => {
    const pages = Array.from({ length: 8 }, (_, i) =>
      page({ url: `https://ex.com/p${i}`, title: "Mesmo título aqui" }),
    )
    const issues = crossPageIssues(crawl(pages)).filter(
      (i) => i.type === "duplicate-title",
    )
    expect(issues).toHaveLength(8)
    for (const i of issues) {
      expect(i.details?.otherUrls).toHaveLength(5)
      expect(i.details?.count).toBe(7)
    }
  })

  it("URL do sitemap nunca rastreada não vira órfã", () => {
    const orphans = crossPageIssues(
      crawl([page()], {
        sitemapUrls: ["https://ex.com/", "https://ex.com/bloqueada"],
      }),
    ).filter((i) => i.type === "orphan-page")
    expect(orphans).toEqual([])
  })

  it("utm e âncora apontam para a mesma página quebrada: um só problema", () => {
    const a = page({
      url: "https://ex.com/a",
      links: ["/ok?utm_source=x", "/ok#a", "/ok", "https://www.ex.com/ok"],
    })
    const broken = crossPageIssues(
      crawl([a, page({ url: "https://ex.com/ok", status: 404 })]),
    ).filter((i) => i.type === "broken-internal-link")
    expect(broken).toEqual([
      {
        type: "broken-internal-link",
        url: "https://ex.com/a",
        details: { target: "https://ex.com/ok" },
      },
    ])
  })

  it("mailto, tel, âncora e externos não viram link quebrado", () => {
    const a = page({
      url: "https://ex.com/a",
      links: ["mailto:x@ex.com", "tel:123", "#topo", "https://outro.com/ok"],
    })
    const traps = [
      "https://ex.com/mailto:x@ex.com",
      "https://ex.com/tel:123",
      "https://ex.com/ok",
    ].map((url) => page({ url, status: 404 }))
    const broken = crossPageIssues(crawl([a, ...traps])).filter(
      (i) => i.type === "broken-internal-link",
    )
    expect(broken).toEqual([])
  })

  it("www e sem www para a mesma página quebrada contam uma vez", () => {
    const a = page({
      url: "https://ex.com/a",
      links: ["https://www.ex.com/x", "https://ex.com/x"],
    })
    const broken = crossPageIssues(
      crawl([a, page({ url: "https://ex.com/x", status: 404 })]),
    ).filter((i) => i.type === "broken-internal-link")
    expect(broken).toHaveLength(1)
  })

  it("dois links que só diferem por âncora contam uma vez", () => {
    const a = page({ url: "https://ex.com/a", links: ["/x#1", "/x#2", "/x"] })
    const x = page({ url: "https://ex.com/x", status: 404 })
    const broken = crossPageIssues(crawl([a, x])).filter(
      (i) => i.type === "broken-internal-link",
    )
    expect(broken).toHaveLength(1)
  })

  it("link www para página quebrada do site sem www é detectado", () => {
    const a = page({ url: "https://ex.com/a", links: ["https://www.ex.com/x"] })
    const x = page({ url: "https://ex.com/x", status: 404 })
    const broken = crossPageIssues(crawl([a, x])).filter(
      (i) => i.type === "broken-internal-link",
    )
    expect(broken).toHaveLength(1)
  })
})

describe("buildSiteAudit", () => {
  it("siteScore: 4 páginas, 1 com problema major → 75", () => {
    const uniq = (n: string, over: Partial<CrawledPage> = {}) =>
      page({
        url: `https://ex.com/${n}`,
        title: `Título único da página ${n}`,
        metaDescription: `Descrição única ${n} `.padEnd(90, "x"),
        ...over,
      })
    const pages = [
      uniq("", { url: "https://ex.com/" }),
      uniq("a"),
      uniq("b"),
      uniq("c", { title: null }),
    ]
    const audit = buildSiteAudit(crawl(pages))
    expect(audit.pagesAnalyzed).toBe(4)
    expect(audit.siteScore).toBe(75)
    expect(audit.issueCounts.major).toBe(1)
    expect(audit.pages).toHaveLength(4)
    expect(audit.pages[0]).not.toHaveProperty("links")
  })
})

describe("buildSiteAudit: texto do site seguro para jsonb", () => {
  it("tira caracteres de controle (NUL) do título e dos detalhes", () => {
    const audit = buildSiteAudit(
      crawl([page({ title: "Ti\u0000tu\u0007lo\u001f" })]),
    )
    expect(audit.pages[0]?.title).toBe("Titulo")
    const issue = audit.issues.find((i) => i.type === "title-too-short")
    expect(issue?.details?.title).toBe("Titulo")
  })

  it("corta título enorme em 200 caracteres", () => {
    const audit = buildSiteAudit(crawl([page({ title: "a".repeat(10_000) })]))
    expect(audit.pages[0]?.title).toHaveLength(200)
  })

  it("corta canônica, erro e destino de redirecionamento", () => {
    const long = "https://ex.com/" + "c".repeat(1000)
    const audit = buildSiteAudit(
      crawl([
        page({ canonicalUrl: long }),
        page({
          url: "https://ex.com/f",
          status: null,
          fetchError: "x\u0000" + "e".repeat(500),
        }),
        page({
          url: "https://ex.com/r",
          status: 301,
          isHtml: false,
          redirectUrl: long,
        }),
      ]),
    )
    const canon = audit.issues.find((i) => i.type === "canonicalized-page")
    expect(String(canon?.details?.canonical)).toHaveLength(200)
    const failed = audit.pages.find((p) => p.url === "https://ex.com/f")
    expect(failed?.fetchError).toHaveLength(200)
    expect(failed?.fetchError).not.toContain("\u0000")
    const fetchIssue = audit.issues.find((i) => i.type === "fetch-failed")
    expect(String(fetchIssue?.details?.error)).toHaveLength(200)
    const redirect = audit.pages.find((p) => p.url === "https://ex.com/r")
    expect(redirect?.redirectUrl).toHaveLength(200)
  })

  it("não deixa surrogate solto no corte", () => {
    const audit = buildSiteAudit(
      crawl([page({ title: "a".repeat(199) + "😀" + "b".repeat(50) })]),
    )
    const title = audit.pages[0]?.title ?? ""
    expect(title).toBe("a".repeat(199))
    expect(JSON.stringify(title)).not.toMatch(/\\ud[89ab]/i)
  })

  it("guarda se o rastreamento esgotou as filas (complete)", () => {
    expect(buildSiteAudit(crawl([page()])).complete).toBe(true)
    expect(buildSiteAudit(crawl([page()], { complete: false })).complete).toBe(
      false,
    )
  })
})
