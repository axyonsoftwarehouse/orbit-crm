import { createHmac, timingSafeEqual } from "node:crypto"

/**
 * Assinatura dos eventos que chegam de integrações (hoje, a Easy Prospect).
 *
 * Cabeçalho `X-Orbit-Signature: t=<unix>,v1=<hex>`, onde v1 é
 * HMAC-SHA256(segredo, `${t}.${corpo}`). O timestamp entra na assinatura para
 * que um corpo capturado não possa ser reenviado depois da janela de tolerância.
 * Quem envia assina de novo a cada tentativa, então o reenvio legítimo de um
 * evento antigo continua passando.
 */

export const SIGNATURE_HEADER = "x-orbit-signature"
export const SIGNATURE_TOLERANCE_SECONDS = 300

export function signPayload(
  secret: string,
  timestamp: number,
  body: string,
): string {
  return createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest("hex")
}

export function buildSignatureHeader(
  secret: string,
  timestamp: number,
  body: string,
): string {
  return `t=${timestamp},v1=${signPayload(secret, timestamp, body)}`
}

function parseHeader(header: string): { t: number; v1: string } | null {
  const parts = Object.fromEntries(
    header.split(",").map((part) => {
      const index = part.indexOf("=")
      return index < 0
        ? [part.trim(), ""]
        : [part.slice(0, index).trim(), part.slice(index + 1).trim()]
    }),
  )
  const t = Number(parts.t)
  const v1 = parts.v1
  if (!Number.isInteger(t) || t <= 0 || typeof v1 !== "string") return null
  if (!/^[0-9a-f]{64}$/.test(v1)) return null
  return { t, v1 }
}

export function verifySignature(input: {
  secret: string
  header: string | null
  body: string
  nowSeconds?: number
}): boolean {
  if (!input.header) return false
  const parsed = parseHeader(input.header)
  if (!parsed) return false

  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000)
  if (Math.abs(now - parsed.t) > SIGNATURE_TOLERANCE_SECONDS) return false

  const expected = Buffer.from(
    signPayload(input.secret, parsed.t, input.body),
    "hex",
  )
  const received = Buffer.from(parsed.v1, "hex")
  return (
    expected.length === received.length && timingSafeEqual(expected, received)
  )
}
