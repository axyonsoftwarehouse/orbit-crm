import { describe, expect, it } from "vitest"
import type { FetchStep } from "@/server/seo/fetch-page"
import { analyzePage, failedPage } from "@/server/seo/site/analyze-page"

function step(html: string | null, over: Partial<FetchStep> = {}): FetchStep {
  return {
    url: "https://ex.com/",
    status: 200,
    location: null,
    headers: {},
    html,
    contentType: "text/html",
    responseTimeMs: 120,
    pageSizeBytes: html?.length ?? 0,
    ...over,
  }
}

const words = (n: number) =>
  Array.from({ length: n }, (_, i) => `palavra${i}`).join(" ")

describe("analyzePage", () => {
  it("extrai título, descrição, H1 e ordem dos títulos", () => {
    const page = analyzePage(
      step(
        `<html><head><title> Olá </title><meta name="description" content="Desc"></head><body><h1>A</h1><h3>B</h3></body></html>`,
      ),
      2,
    )
    expect(page.title).toBe("Olá")
    expect(page.metaDescription).toBe("Desc")
    expect(page.h1Count).toBe(1)
    expect(page.headingOrder).toEqual([1, 3])
    expect(page.depth).toBe(2)
    expect(page.isHtml).toBe(true)
  })

  it("conta imagens sem alt", () => {
    const page = analyzePage(
      step(
        `<body><img src="a" alt="x"><img src="b" alt=""><img src="c"></body>`,
      ),
      0,
    )
    expect(page.imagesTotal).toBe(3)
    expect(page.imagesMissingAlt).toBe(1)
  })

  it("noindex por meta e por cabeçalho", () => {
    expect(
      analyzePage(
        step(`<head><meta name="robots" content="noindex"></head>`),
        0,
      ).isIndexable,
    ).toBe(false)
    expect(
      analyzePage(
        step(`<body>x</body>`, { headers: { "x-robots-tag": "noindex" } }),
        0,
      ).isIndexable,
    ).toBe(false)
    expect(analyzePage(step(`<body>x</body>`), 0).isIndexable).toBe(true)
  })

  it("canonical do HTML e do cabeçalho", () => {
    const page = analyzePage(
      step(`<head><link rel="canonical" href="/a"></head>`, {
        headers: { link: '<https://ex.com/b>; rel="canonical"' },
      }),
      0,
    )
    expect(page.canonicalUrl).toBe("https://ex.com/a")
    expect(page.headerCanonicalUrl).toBe("https://ex.com/b")
  })

  it("detecta casca de app em JavaScript", () => {
    const page = analyzePage(
      step(`<body><div id="root"></div><script src="/app.js"></script></body>`),
      0,
    )
    expect(page.javascriptShell).toBe(true)
    expect(page.wordCount).toBeLessThan(50)
  })

  it("página normal não é casca", () => {
    const page = analyzePage(
      step(`<body><p>${words(200)}</p><script>var a=1</script></body>`),
      0,
    )
    expect(page.javascriptShell).toBe(false)
    expect(page.wordCount).toBe(200)
  })

  it("mesmo texto gera o mesmo contentHash; texto diferente gera outro", () => {
    const a = analyzePage(step(`<body><p>Olá   mundo</p></body>`), 0)
    const b = analyzePage(
      step(`<body><div>Olá mundo</div><script>x</script></body>`),
      0,
    )
    const c = analyzePage(step(`<body><p>Outro texto</p></body>`), 0)
    expect(a.contentHash).toMatch(/^[0-9a-f]{16}$/)
    expect(a.contentHash).toBe(b.contentHash)
    expect(a.contentHash).not.toBe(c.contentHash)
  })

  it("3xx guarda redirectUrl e isHtml false", () => {
    const page = analyzePage(
      step(null, { status: 301, location: "https://ex.com/novo" }),
      1,
    )
    expect(page.redirectUrl).toBe("https://ex.com/novo")
    expect(page.isHtml).toBe(false)
    expect(page.status).toBe(301)
  })

  it("mantém a descrição completa e coleta links", () => {
    const long = "d".repeat(300)
    const page = analyzePage(
      step(
        `<head><meta name="description" content="${long}"></head><body><a href="/x">x</a><a>sem</a></body>`,
      ),
      0,
    )
    expect(page.metaDescription).toHaveLength(300)
    expect(page.links).toEqual(["/x"])
  })
})

describe("texto visível", () => {
  it("separa elementos adjacentes ao contar palavras", () => {
    const page = analyzePage(step("<body><h1>A</h1><p>b c</p></body>"), 0)
    expect(page.wordCount).toBe(3)
  })

  it("minificado e formatado geram o mesmo contentHash", () => {
    const min = analyzePage(
      step(
        "<body><h1>Ola</h1><p>mundo bom</p><ul><li>um</li><li>dois</li></ul></body>",
      ),
      0,
    )
    const pretty = analyzePage(
      step(
        "<body>\n <h1>Ola</h1>\n <p>mundo   bom</p>\n <ul>\n<li>um</li>\n<li>dois</li>\n</ul>\n</body>",
      ),
      0,
    )
    expect(min.wordCount).toBe(5)
    expect(min.contentHash).toBe(pretty.contentHash)
  })
})

describe("failedPage", () => {
  it("cria página de falha", () => {
    const page = failedPage("https://ex.com/", 3, "timeout")
    expect(page.status).toBeNull()
    expect(page.fetchError).toBe("timeout")
    expect(page.depth).toBe(3)
    expect(page.isHtml).toBe(false)
  })
})
