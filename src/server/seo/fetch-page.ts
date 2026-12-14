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

type GuardedResponse = {
  response: Response
  url: URL
  controller: AbortController
  /** Da requisição (após a checagem de DNS) até chegarem os cabeçalhos. */
  responseTimeMs: number
}

/**
 * Uma requisição, sem seguir redirecionamento, só para endereço público e
 * dentro do tempo. O prazo vale também para a leitura do corpo, feita
 * dentro de `handle`.
 */
async function guardedFetch<T>(
  rawUrl: string,
  timeoutMs: number,
  accept: string,
  handle: (r: GuardedResponse) => Promise<T>,
): Promise<T> {
  const startedAt = Date.now()
  let url: URL

  try {
    url = new URL(rawUrl)
  } catch {
    throw new SeoFetchError("URL inválida.")
  }

  await assertPublicUrl(url)

  const remaining = timeoutMs - (Date.now() - startedAt)
  if (remaining <= 0) {
    throw new SeoFetchError("A página demorou demais para responder.")
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), remaining)
  const requestedAt = Date.now()

  try {
    let response: Response
    try {
      response = await fetch(url, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": USER_AGENT,
          accept,
          "accept-encoding": "gzip, deflate, br",
        },
      })
    } catch {
      throw new SeoFetchError("Não foi possível acessar a URL.")
    }
    const responseTimeMs = Date.now() - requestedAt
    return await handle({ response, url, controller, responseTimeMs })
  } finally {
    clearTimeout(timer)
  }
}

const TOO_LARGE = "A página excede o limite de 2 MB."

/**
 * Lê o corpo como texto em pedaços, contando os bytes; passando de
 * `MAX_BYTES`, cancela a leitura e recusa (sem baixar o resto).
 */
async function readCapped(
  response: Response,
  controller: AbortController,
): Promise<{ text: string; bytes: number }> {
  const contentLength = Number(response.headers.get("content-length") ?? 0)
  if (contentLength > MAX_BYTES) {
    void response.body?.cancel().catch(() => {})
    throw new SeoFetchError(TOO_LARGE)
  }
  if (!response.body) return { text: "", bytes: 0 }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > MAX_BYTES) {
        void reader.cancel().catch(() => {})
        throw new SeoFetchError(TOO_LARGE)
      }
      chunks.push(value)
    }
  } catch (error) {
    if (error instanceof SeoFetchError) throw error
    throw new SeoFetchError(
      controller.signal.aborted
        ? "A página demorou demais para responder."
        : "Não foi possível ler a página.",
    )
  }

  const text = new TextDecoder().decode(Buffer.concat(chunks))
  return { text, bytes }
}

export async function fetchOnce(
  rawUrl: string,
  timeoutMs: number = TIMEOUT_MS,
): Promise<FetchStep> {
  return guardedFetch(
    rawUrl,
    timeoutMs,
    "text/html,application/xhtml+xml",
    async ({ response, url, controller, responseTimeMs }) => {
      const headers: Record<string, string> = {}
      response.headers.forEach((value, key) => {
        headers[key] = value
      })

      const contentType = response.headers.get("content-type") ?? ""
      const base = {
        url: rawUrl,
        status: response.status,
        headers,
        contentType,
      }

      if (REDIRECT_STATUSES.includes(response.status)) {
        const raw = response.headers.get("location")
        let location: string | null = null
        if (raw) {
          try {
            location = new URL(raw, url).toString()
          } catch {
            location = null
          }
        }
        void response.body?.cancel().catch(() => {})
        return {
          ...base,
          location,
          html: null,
          responseTimeMs,
          pageSizeBytes: 0,
        }
      }

      if (!contentType.includes("text/html")) {
        void response.body?.cancel().catch(() => {})
        return {
          ...base,
          location: null,
          html: null,
          responseTimeMs,
          pageSizeBytes: 0,
        }
      }

      const { text, bytes } = await readCapped(response, controller)
      return {
        ...base,
        location: null,
        html: text,
        responseTimeMs,
        pageSizeBytes: bytes,
      }
    },
  )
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
  return guardedFetch(
    rawUrl,
    timeoutMs,
    "text/plain,application/xml,text/xml,*/*;q=0.5",
    async ({ response, controller }) => {
      if (response.status < 200 || response.status >= 300) {
        void response.body?.cancel().catch(() => {})
        return null
      }
      return (await readCapped(response, controller)).text
    },
  )
}

export async function fetchHtml(rawUrl: string): Promise<FetchedPage> {
  const deadline = Date.now() + TIMEOUT_MS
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
    const requestedAt = Date.now()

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

    const responseTimeMs = Date.now() - requestedAt

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      clearTimeout(timer)
      void response.body?.cancel().catch(() => {})
      const location = response.headers.get("location")
      if (!location) throw new SeoFetchError("Redirecionamento sem destino.")
      current = new URL(location, current)
      continue
    }

    try {
      const contentType = response.headers.get("content-type") ?? ""
      if (!contentType.includes("text/html")) {
        void response.body?.cancel().catch(() => {})
        throw new SeoFetchError("A URL não retornou uma página HTML.")
      }

      const { text: html, bytes: pageSizeBytes } = await readCapped(
        response,
        controller,
      )

      const headers: Record<string, string> = {}
      response.headers.forEach((value, key) => {
        headers[key] = value
      })

      return {
        finalUrl: current.toString(),
        status: response.status,
        headers,
        html,
        responseTimeMs,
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
