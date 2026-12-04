import { checkAiRateLimit } from "@/server/rate-limit"

/** Texto puro: o `useChat` mostra o corpo da resposta como mensagem de erro. */
export function fail(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  })
}

/**
 * Lê o corpo como JSON limitando o tamanho (custo por requisição). Corpo
 * grande → 413; JSON inválido vira `null` (o schema do chamador recusa).
 */
export async function readJsonBody(
  request: Request,
  maxChars: number,
): Promise<{ body: unknown } | { response: Response }> {
  const raw = await request.text().catch(() => "")
  if (raw.length > maxChars) {
    return { response: fail(413, "Mensagem muito longa.") }
  }
  try {
    return { body: JSON.parse(raw) }
  } catch {
    return { body: null }
  }
}

/** Rate limit de IA por usuário; devolve a resposta de erro ou null. */
export async function rateLimitResponse(
  userId: string,
): Promise<Response | null> {
  const rateLimit = await checkAiRateLimit(userId)
  if (rateLimit === "unavailable") {
    return fail(503, "Assistente temporariamente indisponível.")
  }
  if (rateLimit === "limited") {
    return fail(429, "Muitas mensagens. Tente novamente em alguns minutos.")
  }
  return null
}
