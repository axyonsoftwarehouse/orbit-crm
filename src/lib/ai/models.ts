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
