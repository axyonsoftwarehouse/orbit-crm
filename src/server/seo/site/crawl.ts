import {
  ROBOTS_AGENT,
  SeoFetchError,
  fetchOnce,
  fetchText,
  type FetchStep,
} from "@/server/seo/fetch-page"
import { analyzePage, failedPage } from "./analyze-page"
import {
  isSameSite,
  normalizeUrl,
  portKey,
  parseRobots,
  parseSitemap,
} from "./discovery"
import type { CrawledPage } from "./types"

const DEFAULT_MAX_PAGES = 50
const DEFAULT_CONCURRENCY = 4
const MAX_START_REDIRECTS = 5
const MAX_CHILD_SITEMAPS = 3
const FETCH_TIMEOUT_MS = 8_000
const MAX_SITEMAP_URLS = 1000

export type CrawlOptions = {
  maxPages?: number // padrão 50
  concurrency?: number // padrão 4
  deadline: number // Date.now() limite; ao passar, para e marca partial
  fetcher?: (url: string) => Promise<FetchStep> // padrão fetchOnce (injetável nos testes)
  /**
   * Lê robots.txt e sitemap.xml (corpo de texto; `null` = ausente). Padrão
   * `fetchText`, com a mesma proteção de endereço e limite de `fetchOnce`.
   */
  textFetcher?: (url: string) => Promise<string | null>
}

export type CrawlResult = {
  startUrl: string
  siteHost: string // host final da página inicial, após redirecionamentos
  pages: CrawledPage[]
  sitemapUrls: string[] // normalizadas, do mesmo site, no máximo 1000
  /** O prazo acabou com páginas ainda na fila (resultado cortado pelo tempo). */
  partial: boolean
  /**
   * As filas de links e do sitemap foram esgotadas: nenhuma parada por
   * `maxPages` nem pelo prazo. Só assim "nenhum link chega aqui" é confiável.
   */
  complete: boolean
}

type QueueItem = { url: string; depth: number }

function errorMessage(error: unknown): string {
  return error instanceof SeoFetchError
    ? error.message
    : "Não foi possível acessar a URL."
}

function pathOf(url: string): string {
  const u = new URL(url)
  return u.pathname + u.search
}

export async function crawlSite(
  startUrl: string,
  options: CrawlOptions,
): Promise<CrawlResult> {
  const maxPages = Math.max(1, options.maxPages ?? DEFAULT_MAX_PAGES)
  const concurrency = Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY)
  const { deadline } = options
  // Cada busca padrão respeita o que resta do prazo (máx. 8 s).
  const timeLeft = () =>
    Math.max(1, Math.min(FETCH_TIMEOUT_MS, deadline - Date.now()))
  const fetcher =
    options.fetcher ?? ((url: string) => fetchOnce(url, timeLeft()))
  const textFetcher =
    options.textFetcher ?? ((url: string) => fetchText(url, timeLeft()))

  const pages: CrawledPage[] = []
  const byUrl = new Map<string, CrawledPage>()
  const seen = new Set<string>()
  // Menor profundidade de link conhecida por URL (buscada, em voo ou não).
  const linkDepth = new Map<string, number>()
  const applyLinkDepth = (page: CrawledPage) => {
    const best = linkDepth.get(page.url)
    if (best !== undefined && (page.depth < 0 || best < page.depth)) {
      page.depth = best
    }
  }

  const fetchPage = async (url: string, depth: number) => {
    let page: CrawledPage
    try {
      page = analyzePage(await fetcher(url), depth)
    } catch (error) {
      page = failedPage(url, depth, errorMessage(error))
    }
    // Um link mais raso pode ter chegado enquanto a página estava em voo.
    applyLinkDepth(page)
    pages.push(page)
    byUrl.set(url, page)
    return page
  }

  // 1. Página inicial (sempre buscada, mesmo com robots bloqueando) e seus
  //    redirecionamentos dentro do mesmo site; o último host define o site.
  const first = normalizeUrl(startUrl, startUrl) ?? startUrl
  let siteHost = new URL(first).hostname
  // Só a porta efetiva da URL inicial (padrão do esquema ou a explícita).
  const startPort = portKey(first)
  const inSite = (url: string) =>
    isSameSite(url, siteHost) && portKey(url) === startPort
  let current: string | null = first
  let startPage: CrawledPage | null = null
  for (
    let hop = 0;
    current && hop <= MAX_START_REDIRECTS && pages.length < maxPages;
    hop++
  ) {
    seen.add(current)
    siteHost = new URL(current).hostname
    const page = await fetchPage(current, 0)
    startPage = page
    const next = page.redirectUrl
      ? normalizeUrl(page.redirectUrl, page.url)
      : null
    current = next && inSite(next) && !seen.has(next) ? next : null
  }
  const origin = new URL(startPage?.url ?? first).origin

  // 2. robots.txt e sitemap.xml (falhas são ignoradas).
  let allowed: (path: string) => boolean = () => true
  try {
    const robots = await textFetcher(`${origin}/robots.txt`)
    if (robots) allowed = parseRobots(robots, ROBOTS_AGENT)
  } catch {
    // sem robots.txt legível: tudo permitido
  }

  const sitemapUrls: string[] = []
  const sitemapSeen = new Set<string>()
  const addSitemapUrls = (urls: string[]) => {
    for (const raw of urls) {
      if (sitemapUrls.length >= MAX_SITEMAP_URLS) return
      const url = normalizeUrl(raw, origin)
      if (!url || !inSite(url) || sitemapSeen.has(url)) continue
      sitemapSeen.add(url)
      sitemapUrls.push(url)
    }
  }
  try {
    const xml = await textFetcher(`${origin}/sitemap.xml`)
    if (xml) {
      const root = parseSitemap(xml)
      addSitemapUrls(root.urls)
      const children = root.sitemaps
        .map((s) => normalizeUrl(s, origin))
        .filter((s): s is string => !!s && inSite(s))
        .slice(0, MAX_CHILD_SITEMAPS)
      for (const child of children) {
        try {
          const childXml = await textFetcher(child)
          if (childXml) addSitemapUrls(parseSitemap(childXml).urls)
        } catch {
          // sitemap filho ilegível: segue com os demais
        }
      }
    }
  } catch {
    // sem sitemap legível
  }

  // 3. Fila em largura: links primeiro; URLs do sitemap só quando a fila de
  //    links esvazia, com profundidade desconhecida (-1).
  const queue: QueueItem[] = []
  const sitemapQueue = [...sitemapUrls]

  const discover = (href: string, base: string, depth: number) => {
    const url = normalizeUrl(href, base)
    if (!url || !inSite(url)) return
    if (depth >= 0) {
      const best = linkDepth.get(url)
      if (best === undefined || depth < best) linkDepth.set(url, depth)
    }
    if (seen.has(url)) {
      // Já buscada (ex.: veio do sitemap com -1): ganha a profundidade do link.
      const known = byUrl.get(url)
      if (known) applyLinkDepth(known)
      return
    }
    if (!allowed(pathOf(url))) return
    seen.add(url)
    queue.push({ url, depth })
  }

  const enqueueFrom = (page: CrawledPage) => {
    const childDepth = page.depth < 0 ? -1 : page.depth + 1
    for (const href of page.links) discover(href, page.url, childDepth)
    // Redirecionamento interno: mesmo nível (não é um clique).
    if (page.redirectUrl) discover(page.redirectUrl, page.url, page.depth)
  }

  if (startPage) enqueueFrom(startPage)

  const sitemapPending = (url: string) => !seen.has(url) && allowed(pathOf(url))

  const take = (): QueueItem | null => {
    const fromLinks = queue.shift()
    if (fromLinks) return fromLinks
    while (sitemapQueue.length) {
      const url = sitemapQueue.shift() as string
      if (!sitemapPending(url)) continue
      seen.add(url)
      return { url, depth: -1 }
    }
    return null
  }

  const running = new Set<Promise<void>>()
  for (;;) {
    while (
      running.size < concurrency &&
      pages.length + running.size < maxPages
    ) {
      if (Date.now() >= deadline) break
      const item = take()
      if (!item) break
      const task: Promise<void> = fetchPage(item.url, item.depth)
        .then(enqueueFrom)
        .finally(() => running.delete(task))
      running.add(task)
    }
    if (running.size === 0) break
    await Promise.race(running)
  }

  const workLeft = queue.length > 0 || sitemapQueue.some(sitemapPending)
  // Parcial = o prazo acabou com páginas ainda por buscar (não o maxPages).
  const partial = Date.now() >= deadline && pages.length < maxPages && workLeft
  const complete = !workLeft

  return { startUrl: first, siteHost, pages, sitemapUrls, partial, complete }
}
