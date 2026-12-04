import { createHash, randomBytes } from "node:crypto"

/**
 * Tokens de API de integração. O banco guarda só o SHA-256; o valor em claro
 * existe uma vez, na saída do script que cria o token. Como o token tem 256
 * bits aleatórios, um hash simples basta (não há senha fraca para proteger com
 * bcrypt) e a busca é direta pelo hash.
 */

export const TOKEN_PREFIX = "orb_"

export type IntegrationScope = "read" | "write"

export function generateIntegrationToken(): string {
  return `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`
}

export function hashIntegrationToken(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}

/** Extrai o token de `Authorization: Bearer orb_...`; null se não houver. */
export function parseBearerToken(header: string | null): string | null {
  if (!header) return null
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim())
  if (!match) return null
  const token = match[1]
  if (!token.startsWith(TOKEN_PREFIX) || token.length > 200) return null
  return token
}

/**
 * Escopos separados de propósito: escrita não implica leitura. Quem precisa
 * dos dois cria o token com `read` e `write`.
 */
export function hasScope(
  scopes: readonly string[],
  needed: IntegrationScope,
): boolean {
  return scopes.includes(needed)
}
