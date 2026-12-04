export const ASSISTANT_MODELS = [
  { id: "deepseek/deepseek-v4.1-flash-1017", label: "DeepSeek V4.1 Flash" },
  { id: "anthropic/claude-sonnet-5.5", label: "Claude Sonnet 5.5" },
  { id: "anthropic/claude-opus-5.5", label: "Claude Opus 5.5" },
] as const

export type AssistantModelId = (typeof ASSISTANT_MODELS)[number]["id"]

export const ASSISTANT_MODEL_IDS = ASSISTANT_MODELS.map(
  (model) => model.id,
) as [AssistantModelId, ...AssistantModelId[]]

export const DEFAULT_ASSISTANT_MODEL: AssistantModelId =
  "anthropic/claude-opus-5.5"
export const DEFAULT_BRIEFING_MODEL = "deepseek/deepseek-v4.1-flash-1017"

export function isAssistantModelId(
  value: string | undefined,
): value is AssistantModelId {
  return (
    Boolean(value) &&
    (ASSISTANT_MODEL_IDS as readonly string[]).includes(value!)
  )
}

/**
 * Preços de lista em US$ por milhão de tokens, usados só para estimar o custo
 * quando o OpenRouter não devolve o valor real. Preços de referência em
 * 2026-12-03; conferir em openrouter.ai/models.
 */
export const MODEL_PRICES_USD_PER_MTOK: Record<
  string,
  { input: number; output: number }
> = {
  "deepseek/deepseek-v4.1-flash-1017": { input: 0.3, output: 1.2 },
  "anthropic/claude-sonnet-5.5": { input: 3, output: 15 },
  "anthropic/claude-opus-5.5": { input: 15, output: 75 },
  "anthropic/claude-haiku-5.5": { input: 1, output: 5 },
}
