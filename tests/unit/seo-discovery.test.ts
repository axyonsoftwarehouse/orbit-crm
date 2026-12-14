import { describe, expect, it } from "vitest"
import {
  isSameSite,
  normalizeUrl,
  parseRobots,
  parseSitemap,
} from "@/server/seo/site/discovery"

describe("discovery", () => {
  it("www e sem www, http e https são o mesmo site", () => {
    expect(isSameSite("http://www.ex.com/a", "ex.com")).toBe(true)
    expect(isSameSite("https://ex.com/a", "www.ex.com")).toBe(true)
    expect(isSameSite("https://blog.ex.com/", "ex.com")).toBe(false)
  })

  it("normaliza e descarta o que não é página", () => {
    const base = "https://ex.com/a/"
    expect(normalizeUrl("#topo", base)).toBe("https://ex.com/a/")
    expect(normalizeUrl("b?utm_source=x&id=2#c", base)).toBe(
      "https://ex.com/a/b?id=2",
    )
    expect(normalizeUrl("mailto:x@ex.com", base)).toBeNull()
    expect(normalizeUrl("tel:123", base)).toBeNull()
    expect(normalizeUrl("javascript:void(0)", base)).toBeNull()
    expect(normalizeUrl("/doc.pdf", base)).toBeNull()
    expect(normalizeUrl("/foto.JPG", base)).toBeNull()
    expect(normalizeUrl("/x.zip", base)).toBeNull()
    expect(normalizeUrl("HTTPS://EX.com:443/c", base)).toBe("https://ex.com/c")
  })

  it("lê sitemap de URLs e índice de sitemaps", () => {
    expect(
      parseSitemap("<urlset><url><loc>https://ex.com/a</loc></url></urlset>"),
    ).toEqual({ urls: ["https://ex.com/a"], sitemaps: [] })
    expect(
      parseSitemap(
        "<sitemapindex><sitemap><loc>https://ex.com/s2.xml</loc></sitemap></sitemapindex>",
      ),
    ).toEqual({ urls: [], sitemaps: ["https://ex.com/s2.xml"] })
  })

  it("robots: grupo específico vence o genérico; Allow mais longo vence Disallow", () => {
    const generic = parseRobots(
      "User-agent: *\nDisallow: /privado\nAllow: /privado/aberto",
      "OrbitCRM-SEO",
    )
    expect(generic("/privado/x")).toBe(false)
    expect(generic("/privado/aberto/y")).toBe(true)
    expect(generic("/")).toBe(true)

    const specific = parseRobots(
      "User-agent: *\nAllow: /\n\nuser-agent: orbitcrm-seo\nDisallow: /",
      "OrbitCRM-SEO",
    )
    expect(specific("/")).toBe(false)
    expect(specific("/qualquer")).toBe(false)
  })
})
