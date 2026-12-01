const NUMBER_PATTERN = /\d[\d.,]*/g

/**
 * Converte um token numérico no formato pt-BR (`.` como milhar e `,` como
 * decimal) para `number`. Tokens inválidos viram `null`.
 */
function toNumber(token: string): number | null {
  const normalized = token
    .replace(/[.,]+$/, "")
    .replace(/\./g, "")
    .replace(",", ".")
  if (!normalized) return null

  const value = Number(normalized)
  return Number.isFinite(value) ? value : null
}

function numbersIn(text: string): number[] {
  return (text.match(NUMBER_PATTERN) ?? [])
    .map(toNumber)
    .filter((value): value is number => value !== null)
}

/**
 * Guarda de números do briefing: acusa quando `text` cita um número que não
 * aparece em nenhum dos textos canônicos (`allowedTexts`). Texto sem números
 * nunca acusa.
 */
export function hasNewNumbers(text: string, allowedTexts: string[]): boolean {
  const cited = numbersIn(text)
  if (cited.length === 0) return false

  const allowed = new Set(numbersIn(allowedTexts.join(" ")))
  return cited.some((value) => !allowed.has(value))
}
