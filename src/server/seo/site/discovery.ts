const FILE_EXTENSIONS = new Set([
  "pdf",
  "jpg",
  "jpeg",
  "png",
  "gif",
  "webp",
  "svg",
  "zip",
  "mp4",
  "mp3",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
])

const TRACKING_PARAMS = new Set(["fbclid", "gclid", "msclkid"])
const MAX_URL_LENGTH = 2048

/** Host em minúsculo e sem "www." — chave de comparação do site. */
export function siteKey(host: string): string {
  return host
    .trim()
    .toLowerCase()
    .replace(/^www\./, "")
}

export function isSameSite(url: string, siteHost: string): boolean {
  try {
    return siteKey(new URL(url).hostname) === siteKey(siteHost)
  } catch {
    return false
  }
}

/**
 * Porta efetiva de comparação: "" quando é a padrão do esquema (80/443),
 * senão a porta explícita. http e https sem porta contam como a mesma.
 */
export function portKey(url: string): string | null {
  try {
    return new URL(url).port
  } catch {
    return null
  }
}

/**
 * Resolve `href` contra `base`, tira fragmento e parâmetros de rastreamento e
 * descarta o que não é página http(s) (mailto, arquivos etc.) e URLs com
 * mais de 2048 caracteres.
 */
export function normalizeUrl(href: string, base: string): string | null {
  let url: URL
  try {
    url = new URL(href.trim(), base)
  } catch {
    return null
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null

  const ext = /\.([a-z0-9]+)$/i.exec(url.pathname)?.[1]?.toLowerCase()
  if (ext && FILE_EXTENSIONS.has(ext)) return null

  url.hash = ""
  for (const key of [...url.searchParams.keys()]) {
    const k = key.toLowerCase()
    if (k.startsWith("utm_") || TRACKING_PARAMS.has(k)) {
      url.searchParams.delete(key)
    }
  }
  const out = url.toString()
  return out.length > MAX_URL_LENGTH ? null : out
}

function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .trim()
}

function locs(xml: string, tag: "url" | "sitemap"): string[] {
  const out: string[] = []
  const block = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "gi")
  for (const m of xml.matchAll(block)) {
    const loc = /<loc\b[^>]*>([\s\S]*?)<\/loc>/i.exec(m[1])
    const value = loc ? decodeXml(loc[1]) : ""
    if (value) out.push(value)
  }
  return out
}

export function parseSitemap(xml: string): {
  urls: string[]
  sitemaps: string[]
} {
  return { urls: locs(xml, "url"), sitemaps: locs(xml, "sitemap") }
}

type Rule = { allow: boolean; pattern: string }

function ruleMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$")
  const body = anchored ? pattern.slice(0, -1) : pattern
  const parts = body.split("*")
  // Primeiro trecho ancorado no início do caminho.
  if (!path.startsWith(parts[0])) return false
  let pos = parts[0].length
  if (parts.length === 1) return anchored ? pos === path.length : true
  const last = parts[parts.length - 1]
  // Trechos do meio: busca gulosa (da esquerda para a direita), linear.
  for (let i = 1; i < parts.length - 1; i++) {
    if (!parts[i]) continue
    const at = path.indexOf(parts[i], pos)
    if (at < 0) return false
    pos = at + parts[i].length
  }
  if (!anchored) {
    return last === "" || path.indexOf(last, pos) >= 0
  }
  // Com "$", o último trecho precisa terminar o caminho.
  return path.length - last.length >= pos && path.endsWith(last)
}

/** Devolve `permitido(path)` para o agente informado (cai no grupo `*`). */
export function parseRobots(
  txt: string,
  userAgent: string,
): (path: string) => boolean {
  const agent = userAgent.toLowerCase()
  const groups: { agents: string[]; rules: Rule[] }[] = []
  let current: { agents: string[]; rules: Rule[] } | null = null
  let lastWasAgent = false

  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim()
    const idx = line.indexOf(":")
    if (idx < 0) continue
    const field = line.slice(0, idx).trim().toLowerCase()
    const value = line.slice(idx + 1).trim()

    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] }
        groups.push(current)
      }
      current.agents.push(value.toLowerCase())
      lastWasAgent = true
    } else if (field === "allow" || field === "disallow") {
      lastWasAgent = false
      if (current && value) {
        current.rules.push({ allow: field === "allow", pattern: value })
      }
    } else {
      lastWasAgent = false
    }
  }

  const specific = groups.filter((g) => g.agents.includes(agent))
  const chosen = specific.length
    ? specific
    : groups.filter((g) => g.agents.includes("*"))
  const rules = chosen.flatMap((g) => g.rules)

  return (path: string) => {
    let best: Rule | null = null
    for (const rule of rules) {
      if (!ruleMatches(rule.pattern, path)) continue
      if (
        !best ||
        rule.pattern.length > best.pattern.length ||
        (rule.pattern.length === best.pattern.length && rule.allow)
      ) {
        best = rule
      }
    }
    return best ? best.allow : true
  }
}
