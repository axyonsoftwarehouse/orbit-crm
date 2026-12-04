import { isCardToolName } from "@/lib/ai/copilot-schemas"

type Part = Record<string, unknown>

const TRUNCATED_OUTPUT = {
  truncated: true,
  note: "Resultado resumido para caber no histórico da conversa.",
}
const TEXT_NOTE = "\n\n[… texto cortado para caber no histórico da conversa]"

function bytes(parts: unknown[]): number {
  return new TextEncoder().encode(JSON.stringify(parts)).length
}

function asPart(value: unknown): Part | null {
  return value && typeof value === "object" ? (value as Part) : null
}

function toolName(part: Part): string | null {
  const type = part.type
  return typeof type === "string" && type.startsWith("tool-")
    ? type.slice(5)
    : null
}

/** Cartões (propose*) e rascunho de e-mail nunca são encolhidos. */
function isProtectedTool(name: string): boolean {
  return isCardToolName(name) || name === "draftEmail"
}

/**
 * Encolhe as partes de uma resposta do assistente para caberem em `maxBytes`,
 * sem nunca perder o turno:
 *  1. descarta `reasoning` e ferramentas ainda em `input-streaming` (um fluxo
 *     cortado não deve gravar um cartão preso em "Preparando o cartão…");
 *  2. troca a saída das ferramentas de leitura por um resumo, da mais antiga
 *     para a mais nova;
 *  3. por último corta o texto (o mais longo primeiro), com aviso visível.
 * Cartões e rascunhos de e-mail ficam intactos.
 */
export function compactAssistantParts(
  parts: unknown[],
  maxBytes: number,
): unknown[] {
  let result = parts.filter((value) => {
    const part = asPart(value)
    if (!part) return true
    if (part.type === "reasoning") return false
    return !(toolName(part) !== null && part.state === "input-streaming")
  })
  if (bytes(result) <= maxBytes) return result

  for (let i = 0; i < result.length && bytes(result) > maxBytes; i++) {
    const part = asPart(result[i])
    const name = part ? toolName(part) : null
    if (!part || !name || isProtectedTool(name)) continue
    if (part.state !== "output-available" || part.output === undefined) continue
    result = result.map((item, index) =>
      index === i ? { ...part, output: TRUNCATED_OUTPUT } : item,
    )
  }

  for (let attempt = 0; attempt < 20; attempt++) {
    const size = bytes(result)
    if (size <= maxBytes) break
    let longest = -1
    let longestLength = 0
    result.forEach((item, index) => {
      const part = asPart(item)
      if (part?.type === "text" && typeof part.text === "string") {
        if (part.text.length > longestLength) {
          longest = index
          longestLength = part.text.length
        }
      }
    })
    const minLength = TEXT_NOTE.length
    if (longest === -1 || longestLength <= minLength) break
    const part = result[longest] as Part
    const text = part.text as string
    // Cada caractere removido libera pelo menos um byte.
    const keep = Math.max(0, text.length - (size - maxBytes) - TEXT_NOTE.length)
    result = result.map((item, index) =>
      index === longest
        ? { ...part, text: text.slice(0, keep) + TEXT_NOTE }
        : item,
    )
  }
  return result
}

export function partsSize(parts: unknown[]): number {
  return bytes(parts)
}
