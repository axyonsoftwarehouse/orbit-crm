import { lookup } from "node:dns/promises"
import { isIP } from "node:net"
import { UserFacingError } from "@/lib/errors"

const MAX_BYTES = 2_000_000
const MAX_REDIRECTS = 5
const TIMEOUT_MS = 8_000
export const USER_AGENT = "OrbitCRM-SEO/0.1 (+https://orbitcrm.app)"
export const ROBOTS_AGENT = "OrbitCRM-SEO"

export class SeoFetchError extends UserFacingError {}

export type FetchedPage = {
  finalUrl: string
  status: number
  headers: Record<string, string>
  html: string
  responseTimeMs: number
  pageSizeBytes: number
  contentType: string
}

function isPrivateIpv4(address: string): boolean {
  const parts = address.split(".").map(Number)
  if (parts.length !== 4 || parts.some((part) => Number.isNaN(part))) {
    return true
  }

  const [a, b, c] = parts

  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  )
}

function isPrivateIpv6(address: string): boolean {
  const normalized = address.toLowerCase()

  if (normalized === "::" || normalized === "::1") return true
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true
  if (
    normalized.startsWith("fe8") ||
    normalized.startsWith("fe9") ||
    normalized.startsWith("fea") ||
    normalized.startsWith("feb")
  ) {
    return true
  }

  if (normalized.startsWith("::ffff:")) {
    return isPrivateIpv4(normalized.slice("::ffff:".length))
  }

  return false
}

export function isPrivateAddress(address: string): boolean {
  const version = isIP(address)
  if (version === 4) return isPrivateIpv4(address)
  if (version === 6) return isPrivateIpv6(address)
  return true
}

async function assertPublicUrl(url: URL): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SeoFetchError("Apenas URLs HTTP e HTTPS são permitidas.")
  }

  const host = url.hostname.toLowerCase()
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    throw new SeoFetchError("Este endereço não pode ser auditado.")
  }

  if (isIP(host)) {
    if (isPrivateAddress(host)) {
      throw new SeoFetchError("Este endereço não pode ser auditado.")
    }
    return
  }

  let addresses: { address: string }[]
  try {
    addresses = await lookup(host, { all: true, verbatim: true })
  } catch {
    throw new SeoFetchError("Não foi possível resolver o domínio.")
  }

  if (addresses.length === 0) {
    throw new SeoFetchError("Não foi possível resolver o domínio.")
  }

  if (addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new SeoFetchError("Este endereço não pode ser auditado.")
  }
}

export type FetchStep = {
  url: string
  status: number
  location: string | null
  headers: Record<string, string>
  html: string | null
  contentType: string
  responseTimeMs: number
  pageSizeBytes: number
}

const REDIRECT_STATUSES = [301, 302, 303, 307, 308]

export async function fetchOnce(
  rawUrl: string,
  timeoutMs: number = TIMEOUT_MS,
): Promise<FetchStep> {
  const startedAt = Date.now()
  let current: URL

  try {
    current = new URL(rawUrl)
  } catch {
    throw new SeoFetchError("URL inválida.")
  }

  await assertPublicUrl(current)

  const remaining = timeoutMs - (Date.now() - startedAt)
  if (remaining <= 0) {
    throw new SeoFetchError("A página demorou demais para responder.")
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), remaining)

  try {
    let response: Response
    try {
      response = await fetch(current, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml",
          "accept-encoding": "gzip, deflate, br",
        },
      })
    } catch {
      throw new SeoFetchError("Não foi possível acessar a URL.")
    }

    const headers: Record<string, string> = {}
    response.headers.forEach((value, key) => {
      headers[key] = value
    })

    const contentType = response.headers.get("content-type") ?? ""
    const base = { url: rawUrl, status: response.status, headers, contentType }

    if (REDIRECT_STATUSES.includes(response.status)) {
      const raw = response.headers.get("location")
      let location: string | null = null
      if (raw) {
        try {
          location = new URL(raw, current).toString()
        } catch {
          location = null
        }
      }
      void response.body?.cancel().catch(() => {})
      return {
        ...base,
        location,
        html: null,
        responseTimeMs: Date.now() - startedAt,
        pageSizeBytes: 0,
      }
    }

    if (!contentType.includes("text/html")) {
      void response.body?.cancel().catch(() => {})
      return {
        ...base,
        location: null,
        html: null,
        responseTimeMs: Date.now() - startedAt,
        pageSizeBytes: 0,
      }
    }

    const contentLength = Number(response.headers.get("content-length") ?? 0)
    if (contentLength > MAX_BYTES) {
      throw new SeoFetchError("A página excede o limite de 2 MB.")
    }

    let html: string
    try {
      html = await response.text()
    } catch {
      throw new SeoFetchError(
        controller.signal.aborted
          ? "A página demorou demais para responder."
          : "Não foi possível ler a página.",
      )
    }

    const pageSizeBytes = Buffer.byteLength(html, "utf8")
    if (pageSizeBytes > MAX_BYTES) {
      throw new SeoFetchError("A página excede o limite de 2 MB.")
    }

    return {
      ...base,
      location: null,
      html,
      responseTimeMs: Date.now() - startedAt,
      pageSizeBytes,
    }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Lê o corpo de texto de uma URL (robots.txt, sitemap.xml) com a mesma
 * proteção de endereço público, tempo e limite de tamanho de `fetchOnce`.
 * Não segue redirecionamento: fora de 2xx devolve `null`.
 */
export async function fetchText(
  rawUrl: string,
  timeoutMs: number = TIMEOUT_MS,
): Promise<string | null> {
  const startedAt = Date.now()
  let current: URL

  try {
    current = new URL(rawUrl)
  } catch {
    throw new SeoFetchError("URL inválida.")
  }

  await assertPublicUrl(current)

  const remaining = timeoutMs - (Date.now() - startedAt)
  if (remaining <= 0) {
    throw new SeoFetchError("A página demorou demais para responder.")
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), remaining)

  try {
    let response: Response
    try {
      response = await fetch(current, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/plain,application/xml,text/xml,*/*;q=0.5",
          "accept-encoding": "gzip, deflate, br",
        },
      })
    } catch {
      throw new SeoFetchError("Não foi possível acessar a URL.")
    }

    if (response.status < 200 || response.status >= 300) {
      void response.body?.cancel().catch(() => {})
      return null
    }

    const contentLength = Number(response.headers.get("content-length") ?? 0)
    if (contentLength > MAX_BYTES) {
      void response.body?.cancel().catch(() => {})
      throw new SeoFetchError("A página excede o limite de 2 MB.")
    }

    let text: string
    try {
      text = await response.text()
    } catch {
      throw new SeoFetchError(
        controller.signal.aborted
          ? "A página demorou demais para responder."
          : "Não foi possível ler a página.",
      )
    }

    if (Buffer.byteLength(text, "utf8") > MAX_BYTES) {
      throw new SeoFetchError("A página excede o limite de 2 MB.")
    }
    return text
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchHtml(rawUrl: string): Promise<FetchedPage> {
  const deadline = Date.now() + TIMEOUT_MS
  const startedAt = Date.now()
  let current: URL

  try {
    current = new URL(rawUrl)
  } catch {
    throw new SeoFetchError("URL inválida.")
  }

  for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
    await assertPublicUrl(current)

    const remaining = deadline - Date.now()
    if (remaining <= 0) {
      throw new SeoFetchError("A página demorou demais para responder.")
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), remaining)

    let response: Response
    try {
      response = await fetch(current, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml",
          "accept-encoding": "gzip, deflate, br",
        },
      })
    } catch {
      clearTimeout(timer)
      throw new SeoFetchError("Não foi possível acessar a URL.")
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      clearTimeout(timer)
      const location = response.headers.get("location")
      if (!location) throw new SeoFetchError("Redirecionamento sem destino.")
      current = new URL(location, current)
      continue
    }

    try {
      const contentType = response.headers.get("content-type") ?? ""
      if (!contentType.includes("text/html")) {
        throw new SeoFetchError("A URL não retornou uma página HTML.")
      }

      const contentLength = Number(response.headers.get("content-length") ?? 0)
      if (contentLength > MAX_BYTES) {
        throw new SeoFetchError("A página excede o limite de 2 MB.")
      }

      const html = await response.text()
      const pageSizeBytes = Buffer.byteLength(html, "utf8")
      if (pageSizeBytes > MAX_BYTES) {
        throw new SeoFetchError("A página excede o limite de 2 MB.")
      }

      const headers: Record<string, string> = {}
      response.headers.forEach((value, key) => {
        headers[key] = value
      })

      return {
        finalUrl: current.toString(),
        status: response.status,
        headers,
        html,
        responseTimeMs: Date.now() - startedAt,
        pageSizeBytes,
        contentType,
      }
    } catch (error) {
      if (error instanceof SeoFetchError) throw error
      throw new SeoFetchError("Não foi possível ler a página.")
    } finally {
      clearTimeout(timer)
    }
  }

  throw new SeoFetchError("Muitos redirecionamentos.")
}
