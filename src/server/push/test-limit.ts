const LIMIT = 3
const WINDOW_MS = 60_000

// Limite aproximado: a memória é por instância, então em ambiente serverless
// (várias instâncias) o teto real pode ser maior. Basta para evitar abuso.
const hits = new Map<string, number[]>()

/** 3 testes por minuto (janela deslizante) por usuário. */
export function allowPushTest(userId: string, now = Date.now()): boolean {
  const recent = (hits.get(userId) ?? []).filter((at) => now - at < WINDOW_MS)
  if (recent.length >= LIMIT) {
    hits.set(userId, recent)
    return false
  }
  hits.set(userId, [...recent, now])
  return true
}

/** Só para testes. */
export function resetPushTestLimit() {
  hits.clear()
}
