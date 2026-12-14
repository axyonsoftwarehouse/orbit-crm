import { createHash } from "node:crypto"
import { parse, NodeType, type HTMLElement, type Node } from "node-html-parser"
import type { FetchStep } from "@/server/seo/fetch-page"
import type { CrawledPage } from "./types"

const SHELL_IDS = ["root", "app", "__next", "__nuxt", "svelte"]
const SKIPPED_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "SVG", "TEMPLATE"])

// Junta os nós de texto com espaço, para HTML minificado não colar palavras.
function visibleText(node: Node): string {
  const parts: string[] = []
  const walk = (current: Node) => {
    for (const child of current.childNodes) {
      if (child.nodeType === NodeType.TEXT_NODE) {
        parts.push(child.text)
      } else if (
        child.nodeType === NodeType.ELEMENT_NODE &&
        !SKIPPED_TAGS.has((child as HTMLElement).tagName.toUpperCase())
      ) {
        walk(child)
      }
    }
  }
  walk(node)
  return parts.join(" ").replace(/\s+/g, " ").trim()
}

function absolute(href: string | undefined, base: string): string | null {
  if (!href || !href.trim()) return null
  try {
    return new URL(href.trim(), base).toString()
  } catch {
    return null
  }
}

function headerCanonical(
  link: string | undefined,
  base: string,
): string | null {
  if (!link) return null
  for (const part of link.split(/,(?=\s*<)/)) {
    const match = part.match(/<([^>]+)>\s*;(.*)/)
    if (match && /rel\s*=\s*"?[^";]*\bcanonical\b/i.test(match[2])) {
      return absolute(match[1], base)
    }
  }
  return null
}

export function failedPage(
  url: string,
  depth: number,
  error: string,
): CrawledPage {
  return {
    url,
    depth,
    status: null,
    fetchError: error,
    redirectUrl: null,
    responseTimeMs: null,
    isHtml: false,
    title: null,
    metaDescription: null,
    h1Count: 0,
    headingOrder: [],
    wordCount: 0,
    imagesTotal: 0,
    imagesMissingAlt: 0,
    canonicalUrl: null,
    headerCanonicalUrl: null,
    isIndexable: true,
    javascriptShell: false,
    contentHash: null,
    links: [],
  }
}

export function analyzePage(step: FetchStep, depth: number): CrawledPage {
  const headerNoindex = /noindex/i.test(step.headers["x-robots-tag"] ?? "")
  const base: CrawledPage = {
    ...failedPage(step.url, depth, ""),
    status: step.status,
    fetchError: null,
    redirectUrl: step.location,
    responseTimeMs: step.responseTimeMs,
    headerCanonicalUrl: headerCanonical(step.headers.link, step.url),
    isIndexable: !headerNoindex,
  }

  if (step.html === null) return base

  const root = parse(step.html)

  const title = root.querySelector("title")?.text.trim() || null
  const metaDescription =
    root
      .querySelector('meta[name="description" i]')
      ?.getAttribute("content")
      ?.trim() || null

  const headings = root
    .querySelectorAll("h1, h2, h3, h4, h5, h6")
    .map((h) => Number(h.tagName.slice(1)))

  const images = root.querySelectorAll("img")
  const imagesMissingAlt = images.filter(
    (img) => img.getAttribute("alt") === undefined,
  ).length

  const robotsMeta = root
    .querySelectorAll('meta[name="robots" i], meta[name="googlebot" i]')
    .some((m) => /noindex/i.test(m.getAttribute("content") ?? ""))

  const canonicalUrl = absolute(
    root.querySelector('link[rel="canonical" i]')?.getAttribute("href"),
    step.url,
  )

  const links = root
    .querySelectorAll("a")
    .map((a) => a.getAttribute("href"))
    .filter((href): href is string => !!href && href.trim() !== "")

  const hasScript = root.querySelector("script") !== null
  const hasNoscript = root.querySelector("noscript") !== null
  const hasShellId = SHELL_IDS.some((id) => root.getElementById(id) !== null)

  const body = root.querySelector("body") ?? root
  const text = visibleText(body)
  const wordCount = text ? text.split(" ").length : 0

  return {
    ...base,
    isHtml: true,
    title,
    metaDescription,
    h1Count: headings.filter((level) => level === 1).length,
    headingOrder: headings,
    wordCount,
    imagesTotal: images.length,
    imagesMissingAlt,
    canonicalUrl,
    isIndexable: !headerNoindex && !robotsMeta,
    javascriptShell: wordCount < 50 && hasScript && (hasShellId || hasNoscript),
    contentHash: createHash("sha256").update(text).digest("hex").slice(0, 16),
    links,
  }
}
