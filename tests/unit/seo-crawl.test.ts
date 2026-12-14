import { describe, expect, it, vi } from "vitest"
import { SeoFetchError, type FetchStep } from "@/server/seo/fetch-page"
import { crawlSite } from "@/server/seo/site/crawl"

type Fake =
  | { html: string; status?: number }
  | { redirect: string; status?: number }
  | { error: string }

function html(links: string[], body = "Conteúdo da página"): string {
  return `<html><head><title>T</title></head><body><p>${body}</p>${links
    .map((href) => `<a href="${href}">l</a>`)
    .join("")}</body></html>`
}

function site(pages: Record<string, Fake>, texts: Record<string, string> = {}) {
  const fetched: string[] = []
  const fetcher = vi.fn(async (url: string): Promise<FetchStep> => {
    fetched.push(url)
    const entry = pages[url]
    const base = {
      url,
      headers: {},
      contentType: "text/html",
      responseTimeMs: 10,
      pageSizeBytes: 100,
    }
    if (!entry) {
      return { ...base, status: 404, location: null, html: "<p>404</p>" }
    }
    if ("error" in entry) throw new SeoFetchError(entry.error)
    if ("redirect" in entry) {
      return {
        ...base,
        status: entry.status ?? 301,
        location: entry.redirect,
        html: null,
      }
    }
    return {
      ...base,
      status: entry.status ?? 200,
      location: null,
      html: entry.html,
    }
  })
  const textFetcher = vi.fn(async (url: string) => texts[url] ?? null)
  return { fetcher, textFetcher, fetched }
}

const future = () => Date.now() + 60_000

describe("crawlSite", () => {
  it("segue redirecionamento da página inicial http→https e usa o host final", async () => {
    const { fetcher, textFetcher } = site({
      "http://ex.com/": { redirect: "https://www.ex.com/" },
      "https://www.ex.com/": { html: html([]) },
    })

    const result = await crawlSite("http://ex.com/", {
      deadline: future(),
      fetcher,
      textFetcher,
    })

    expect(result.siteHost).toBe("www.ex.com")
    expect(result.pages[0]).toMatchObject({
      url: "http://ex.com/",
      status: 301,
      redirectUrl: "https://www.ex.com/",
    })
    expect(result.pages[1]).toMatchObject({
      url: "https://www.ex.com/",
      status: 200,
      depth: 0,
    })
    expect(textFetcher).toHaveBeenCalledWith("https://www.ex.com/robots.txt")
    expect(textFetcher).toHaveBeenCalledWith("https://www.ex.com/sitemap.xml")
  })

  it("redirecionamento da inicial para outro site é registrado e não seguido", async () => {
    const { fetcher, textFetcher, fetched } = site({
      "https://ex.com/": { redirect: "https://outro.com/" },
    })

    const result = await crawlSite("https://ex.com/", {
      deadline: future(),
      fetcher,
      textFetcher,
    })

    expect(result.siteHost).toBe("ex.com")
    expect(result.pages).toHaveLength(1)
    expect(result.pages[0].redirectUrl).toBe("https://outro.com/")
    expect(fetched).not.toContain("https://outro.com/")
  })

  it("descobre por links e por sitemap, sem sair do site", async () => {
    const { fetcher, textFetcher, fetched } = site(
      {
        "https://ex.com/": { html: html(["/a", "https://outro.com/"]) },
        "https://ex.com/a": { html: html([]) },
        "https://ex.com/so-no-sitemap": { html: html([]) },
      },
      {
        "https://ex.com/sitemap.xml": `<urlset><url><loc>https://ex.com/so-no-sitemap</loc></url><url><loc>https://outro.com/x</loc></url></urlset>`,
      },
    )

    const result = await crawlSite("https://ex.com/", {
      deadline: future(),
      fetcher,
      textFetcher,
    })

    expect(fetched).toContain("https://ex.com/a")
    expect(fetched).toContain("https://ex.com/so-no-sitemap")
    expect(fetched).not.toContain("https://outro.com/")
    expect(fetched).not.toContain("https://outro.com/x")
    expect(result.sitemapUrls).toEqual(["https://ex.com/so-no-sitemap"])
    const fromSitemap = result.pages.find(
      (p) => p.url === "https://ex.com/so-no-sitemap",
    )
    expect(fromSitemap?.depth).toBe(-1)
  })

  it("lê até 3 sitemaps de um índice", async () => {
    const index = `<sitemapindex>${[1, 2, 3, 4]
      .map((n) => `<sitemap><loc>https://ex.com/s${n}.xml</loc></sitemap>`)
      .join("")}</sitemapindex>`
    const { fetcher, textFetcher } = site(
      { "https://ex.com/": { html: html([]) } },
      {
        "https://ex.com/sitemap.xml": index,
        "https://ex.com/s1.xml": `<urlset><url><loc>https://ex.com/p1</loc></url></urlset>`,
        "https://ex.com/s2.xml": `<urlset><url><loc>https://ex.com/p2</loc></url></urlset>`,
        "https://ex.com/s3.xml": `<urlset><url><loc>https://ex.com/p3</loc></url></urlset>`,
        "https://ex.com/s4.xml": `<urlset><url><loc>https://ex.com/p4</loc></url></urlset>`,
      },
    )

    const result = await crawlSite("https://ex.com/", {
      deadline: future(),
      fetcher,
      textFetcher,
    })

    expect(result.sitemapUrls).toEqual([
      "https://ex.com/p1",
      "https://ex.com/p2",
      "https://ex.com/p3",
    ])
    expect(textFetcher).not.toHaveBeenCalledWith("https://ex.com/s4.xml")
  })

  it("URL do sitemap alcançada por link recebe a profundidade do link", async () => {
    const { fetcher, textFetcher } = site(
      {
        "https://ex.com/": { html: html(["/a"]) },
        "https://ex.com/a": { html: html([]) },
      },
      {
        "https://ex.com/sitemap.xml": `<urlset><url><loc>https://ex.com/a</loc></url></urlset>`,
      },
    )

    const result = await crawlSite("https://ex.com/", {
      deadline: future(),
      fetcher,
      textFetcher,
    })

    expect(result.pages.find((p) => p.url === "https://ex.com/a")?.depth).toBe(
      1,
    )
    expect(result.pages).toHaveLength(2)
  })

  it("para em maxPages", async () => {
    const links = Array.from({ length: 80 }, (_, i) => `/p${i}`)
    const pages: Record<string, Fake> = {
      "https://ex.com/": { html: html(links) },
    }
    for (const l of links) pages[`https://ex.com${l}`] = { html: html([]) }
    const { fetcher, textFetcher } = site(pages)

    const result = await crawlSite("https://ex.com/", {
      deadline: future(),
      maxPages: 50,
      fetcher,
      textFetcher,
    })

    expect(result.pages).toHaveLength(50)
    expect(fetcher).toHaveBeenCalledTimes(50)
  })

  it("respeita concurrency", async () => {
    const links = Array.from({ length: 20 }, (_, i) => `/p${i}`)
    let inFlight = 0
    let peak = 0
    const fetcher = vi.fn(async (url: string): Promise<FetchStep> => {
      inFlight++
      peak = Math.max(peak, inFlight)
      await new Promise((r) => setTimeout(r, 5))
      inFlight--
      return {
        url,
        status: 200,
        location: null,
        headers: {},
        html: url === "https://ex.com/" ? html(links) : html([]),
        contentType: "text/html",
        responseTimeMs: 5,
        pageSizeBytes: 10,
      }
    })

    const result = await crawlSite("https://ex.com/", {
      deadline: future(),
      concurrency: 3,
      fetcher,
      textFetcher: async () => null,
    })

    expect(result.pages).toHaveLength(21)
    expect(peak).toBe(3)
  })

  it("respeita robots.txt", async () => {
    const { fetcher, textFetcher, fetched } = site(
      {
        "https://ex.com/": {
          html: html(["/privado", "/privado/x", "/publico"]),
        },
        "https://ex.com/publico": { html: html([]) },
      },
      {
        "https://ex.com/robots.txt": "User-agent: *\nDisallow: /privado",
        "https://ex.com/sitemap.xml": `<urlset><url><loc>https://ex.com/privado/y</loc></url></urlset>`,
      },
    )

    await crawlSite("https://ex.com/", {
      deadline: future(),
      fetcher,
      textFetcher,
    })

    expect(fetched).toContain("https://ex.com/publico")
    expect(
      fetched.some((u) => new URL(u).pathname.startsWith("/privado")),
    ).toBe(false)
  })

  it("busca a página inicial mesmo se o robots a bloquear", async () => {
    const { fetcher, textFetcher, fetched } = site(
      { "https://ex.com/": { html: html(["/a"]) } },
      { "https://ex.com/robots.txt": "User-agent: *\nDisallow: /" },
    )

    const result = await crawlSite("https://ex.com/", {
      deadline: future(),
      fetcher,
      textFetcher,
    })

    expect(fetched).toEqual(["https://ex.com/"])
    expect(result.pages).toHaveLength(1)
  })

  it("falha ao ler robots e sitemap é ignorada", async () => {
    const { fetcher } = site({
      "https://ex.com/": { html: html(["/a"]) },
      "https://ex.com/a": { html: html([]) },
    })

    const result = await crawlSite("https://ex.com/", {
      deadline: future(),
      fetcher,
      textFetcher: async () => {
        throw new SeoFetchError("falhou")
      },
    })

    expect(result.pages).toHaveLength(2)
    expect(result.sitemapUrls).toEqual([])
  })

  it("marca partial quando o prazo acaba", async () => {
    const { fetcher, textFetcher } = site({
      "https://ex.com/": { html: html(["/a", "/b"]) },
    })

    const result = await crawlSite("https://ex.com/", {
      deadline: Date.now() - 1,
      fetcher,
      textFetcher,
    })

    expect(result.pages).toHaveLength(1)
    expect(result.partial).toBe(true)
  })

  it("não marca partial quando termina dentro do prazo", async () => {
    const { fetcher, textFetcher } = site({
      "https://ex.com/": { html: html([]) },
    })

    const result = await crawlSite("https://ex.com/", {
      deadline: future(),
      fetcher,
      textFetcher,
    })

    expect(result.partial).toBe(false)
    expect(result.complete).toBe(true)
  })

  it("site pequeno rastreado por inteiro fica complete", async () => {
    const { fetcher, textFetcher } = site(
      {
        "https://ex.com/": { html: html(["/a"]) },
        "https://ex.com/a": { html: html(["/"]) },
        "https://ex.com/s": { html: html([]) },
      },
      {
        "https://ex.com/sitemap.xml": `<urlset><url><loc>https://ex.com/s</loc></url></urlset>`,
      },
    )

    const result = await crawlSite("https://ex.com/", {
      deadline: future(),
      fetcher,
      textFetcher,
    })

    expect(result.pages).toHaveLength(3)
    expect(result).toMatchObject({ complete: true, partial: false })
  })

  it("parada em maxPages com fila restante: nem complete nem partial", async () => {
    const { fetcher, textFetcher } = site({
      "https://ex.com/": { html: html(["/a", "/b", "/c"]) },
      "https://ex.com/a": { html: html([]) },
    })

    const result = await crawlSite("https://ex.com/", {
      deadline: future(),
      maxPages: 2,
      fetcher,
      textFetcher,
    })

    expect(result.pages).toHaveLength(2)
    expect(result).toMatchObject({ complete: false, partial: false })
  })

  it("parada no prazo: partial e não complete", async () => {
    const { fetcher, textFetcher } = site({
      "https://ex.com/": { html: html(["/a"]) },
    })

    const result = await crawlSite("https://ex.com/", {
      deadline: Date.now() - 1,
      fetcher,
      textFetcher,
    })

    expect(result).toMatchObject({ complete: false, partial: true })
  })

  it("limita sitemapUrls a 1000", async () => {
    const xml = `<urlset>${Array.from(
      { length: 1200 },
      (_, i) => `<url><loc>https://ex.com/p${i}</loc></url>`,
    ).join("")}</urlset>`
    const { fetcher, textFetcher } = site(
      { "https://ex.com/": { html: html([]) } },
      { "https://ex.com/sitemap.xml": xml },
    )

    const result = await crawlSite("https://ex.com/", {
      deadline: future(),
      maxPages: 1,
      fetcher,
      textFetcher,
    })

    expect(result.sitemapUrls).toHaveLength(1000)
    expect(result.sitemapUrls[999]).toBe("https://ex.com/p999")
  })

  it("URL do sitemap em voo alcançada por link fica com a profundidade do link", async () => {
    // /s vem só do sitemap e demora; /a (link da inicial) termina antes e
    // aponta para /s enquanto /s ainda está em voo.
    let releaseS: () => void = () => {}
    const sGate = new Promise<void>((r) => {
      releaseS = r
    })
    let releaseA: () => void = () => {}
    const aGate = new Promise<void>((r) => {
      releaseA = r
    })
    const step = (url: string, body: string): FetchStep => ({
      url,
      status: 200,
      location: null,
      headers: {},
      html: body,
      contentType: "text/html",
      responseTimeMs: 1,
      pageSizeBytes: 1,
    })
    const fetcher = vi.fn(async (url: string): Promise<FetchStep> => {
      if (url === "https://ex.com/") return step(url, html(["/a"]))
      if (url === "https://ex.com/a") {
        await aGate
        const s = step(url, html(["/s"]))
        // libera /s só depois que /a terminar e descobrir o link
        setTimeout(releaseS, 0)
        return s
      }
      if (url === "https://ex.com/s") {
        releaseA()
        await sGate
        return step(url, html([]))
      }
      return step(url, html([]))
    })

    const result = await crawlSite("https://ex.com/", {
      deadline: future(),
      concurrency: 2,
      fetcher,
      textFetcher: async (url) =>
        url.endsWith("/sitemap.xml")
          ? `<urlset><url><loc>https://ex.com/s</loc></url></urlset>`
          : null,
    })

    expect(fetcher.mock.calls.map((c) => c[0])).toEqual([
      "https://ex.com/",
      "https://ex.com/a",
      "https://ex.com/s",
    ])
    expect(result.pages.find((p) => p.url === "https://ex.com/s")?.depth).toBe(
      2,
    )
  })

  it("filho compartilhado fica com a menor profundidade mesmo se a página rasa demorar", async () => {
    // / → /a (lenta) → /x ; / → /b → /c → /x. /x é descoberta primeiro com
    // depth 3 (via /c), mas o link de /a dá depth 2.
    let releaseA: () => void = () => {}
    const aGate = new Promise<void>((r) => {
      releaseA = r
    })
    const step = (url: string, body: string): FetchStep => ({
      url,
      status: 200,
      location: null,
      headers: {},
      html: body,
      contentType: "text/html",
      responseTimeMs: 1,
      pageSizeBytes: 1,
    })
    const bodies: Record<string, string[]> = {
      "https://ex.com/": ["/a", "/b"],
      "https://ex.com/a": ["/x"],
      "https://ex.com/b": ["/c"],
      "https://ex.com/c": ["/x"],
      "https://ex.com/x": [],
    }
    const fetcher = vi.fn(async (url: string): Promise<FetchStep> => {
      if (url === "https://ex.com/a") await aGate
      if (url === "https://ex.com/x") releaseA()
      return step(url, html(bodies[url] ?? []))
    })

    const result = await crawlSite("https://ex.com/", {
      deadline: future(),
      concurrency: 2,
      fetcher,
      textFetcher: async () => null,
    })

    expect(result.pages.find((p) => p.url === "https://ex.com/x")?.depth).toBe(
      2,
    )
  })

  it("não busca a mesma página duas vezes", async () => {
    const { fetcher, textFetcher, fetched } = site({
      "https://ex.com/": { html: html(["/a", "/a#x", "/a?utm_source=y"]) },
      "https://ex.com/a": { html: html(["/", "/a"]) },
    })

    await crawlSite("https://ex.com/", {
      deadline: future(),
      fetcher,
      textFetcher,
    })

    expect(fetched.filter((u) => u === "https://ex.com/a")).toHaveLength(1)
    expect(fetched.filter((u) => u === "https://ex.com/")).toHaveLength(1)
  })

  it("profundidade conta cliques a partir da inicial", async () => {
    const { fetcher, textFetcher } = site({
      "https://ex.com/": { html: html(["/a"]) },
      "https://ex.com/a": { html: html(["/b"]) },
      "https://ex.com/b": { html: html([]) },
    })

    const result = await crawlSite("https://ex.com/", {
      deadline: future(),
      fetcher,
      textFetcher,
    })

    expect(result.pages.map((p) => [p.url, p.depth])).toEqual([
      ["https://ex.com/", 0],
      ["https://ex.com/a", 1],
      ["https://ex.com/b", 2],
    ])
  })

  it("casca de app não derruba o rastreamento", async () => {
    const { fetcher, textFetcher } = site({
      "https://ex.com/": {
        html: `<html><body><div id="root"></div><script src="/app.js"></script></body></html>`,
      },
    })

    const result = await crawlSite("https://ex.com/", {
      deadline: future(),
      fetcher,
      textFetcher,
    })

    expect(result.pages[0].javascriptShell).toBe(true)
    expect(result.pages).toHaveLength(1)
  })

  it("falha de rede vira página com fetchError", async () => {
    const { fetcher, textFetcher } = site({
      "https://ex.com/": { html: html(["/x"]) },
      "https://ex.com/x": { error: "Não foi possível acessar a URL." },
    })

    const result = await crawlSite("https://ex.com/", {
      deadline: future(),
      fetcher,
      textFetcher,
    })

    expect(
      result.pages.find((p) => p.url === "https://ex.com/x"),
    ).toMatchObject({
      status: null,
      fetchError: "Não foi possível acessar a URL.",
      depth: 1,
    })
  })

  it("só segue links na mesma porta da URL inicial", async () => {
    const { fetcher, textFetcher, fetched } = site(
      {
        "https://ex.com/": {
          html: html([
            "https://ex.com:8443/admin",
            "http://ex.com:22/",
            "https://ex.com:443/ok",
            "http://www.ex.com/b",
          ]),
        },
        "https://ex.com/ok": { html: html([]) },
        "http://www.ex.com/b": { html: html([]) },
      },
      {
        "https://ex.com/sitemap.xml":
          "<urlset><url><loc>https://ex.com:9000/s</loc></url></urlset>",
      },
    )

    await crawlSite("https://ex.com/", {
      deadline: future(),
      fetcher,
      textFetcher,
    })

    expect(fetched).toContain("https://ex.com/ok")
    expect(fetched).toContain("http://www.ex.com/b")
    expect(fetched.some((u) => /:(8443|22|9000)\//.test(u))).toBe(false)
  })

  it("com porta explícita na inicial, segue só essa porta", async () => {
    const { fetcher, textFetcher, fetched } = site({
      "https://ex.com:8443/": {
        html: html(["/a", "https://ex.com/b"]),
      },
      "https://ex.com:8443/a": { html: html([]) },
    })

    await crawlSite("https://ex.com:8443/", {
      deadline: future(),
      fetcher,
      textFetcher,
    })

    expect(fetched).toContain("https://ex.com:8443/a")
    expect(fetched).not.toContain("https://ex.com/b")
  })

  it("não segue redirecionamento da inicial para outra porta", async () => {
    const { fetcher, textFetcher, fetched } = site({
      "https://ex.com/": { redirect: "https://ex.com:8080/" },
    })

    await crawlSite("https://ex.com/", {
      deadline: future(),
      fetcher,
      textFetcher,
    })

    expect(fetched).toEqual(["https://ex.com/"])
  })
})
