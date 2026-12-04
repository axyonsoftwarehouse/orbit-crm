import { createOpenRouter } from "@openrouter/ai-sdk-provider"
import type { LanguageModel } from "ai"
import {
  DEFAULT_ASSISTANT_MODEL,
  DEFAULT_BRIEFING_MODEL,
  isAssistantModelId,
  type AssistantModelId,
} from "@/lib/ai/models"
import { env } from "@/lib/env"

export class AiError extends Error {}

/**
 * Roteamento obrigatório no OpenRouter: só provedores que não retêm nem
 * treinam com os dados enviados (dados de clientes / LGPD). Toda chamada de
 * IA do app deve passar por `getChatModel()` para herdar esta configuração.
 */
export const PRIVACY_ROUTING = {
  data_collection: "deny",
  zdr: true,
} as const

export type ChatPurpose = "assistant" | "briefing" | "seo"

export function isAiConfigured(): boolean {
  return Boolean(env().OPENROUTER_API_KEY)
}

/** Default dos assistentes de entidade, validado contra a allowlist. */
export function getAssistantModelId(): AssistantModelId {
  const configured = env().OPENROUTER_ASSISTANT_MODEL
  return isAssistantModelId(configured) ? configured : DEFAULT_ASSISTANT_MODEL
}

/** Modelo do cartão Hoje. */
export function getBriefingModelId(): string {
  return env().OPENROUTER_BRIEFING_MODEL ?? DEFAULT_BRIEFING_MODEL
}

/** Modelo do resumo de SEO (OPENROUTER_MODEL). */
export function getSeoModelId(): string {
  return env().OPENROUTER_MODEL
}

export function getChatModel(
  purpose: ChatPurpose = "seo",
  model?: string,
): LanguageModel {
  const { OPENROUTER_API_KEY: apiKey } = env()
  if (!apiKey) {
    throw new AiError("OPENROUTER_API_KEY não configurada.")
  }

  const slug =
    purpose === "assistant"
      ? (model ?? getAssistantModelId())
      : purpose === "briefing"
        ? getBriefingModelId()
        : getSeoModelId()

  return createOpenRouter({ apiKey }).chat(slug, {
    provider: PRIVACY_ROUTING,
    usage: { include: true },
  })
}
