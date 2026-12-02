"use server"

import { getUser } from "@/lib/auth"
import { logger } from "@/lib/logger"
import { createClient } from "@/lib/supabase/server"
import { getActiveMembership } from "@/lib/tenant"
import { recordBriefingFeedback } from "@/server/queries/assistant-briefings"

const FEEDBACK_ACTIONS = [
  "viewed",
  "clicked",
  "dismissed",
  "regenerated",
] as const

type FeedbackAction = (typeof FEEDBACK_ACTIONS)[number]

function isFeedbackAction(value: unknown): value is FeedbackAction {
  return (
    typeof value === "string" &&
    (FEEDBACK_ACTIONS as readonly string[]).includes(value)
  )
}

/**
 * Registra o feedback do cartão Hoje. Nada vindo do cliente é confiável: a
 * sessão e o tenant ativo são relidos aqui, e qualquer entrada inválida é
 * ignorada. Nunca lança para o cliente — o feedback é acessório e não pode
 * quebrar o cartão.
 */
export async function recordBriefingFeedbackAction(input: {
  briefingId: string | null
  itemKey?: string
  action: FeedbackAction
}): Promise<void> {
  try {
    if (!input || typeof input !== "object") return
    if (!isFeedbackAction(input.action)) return

    const action = input.action
    const briefingId = input.briefingId
    if (briefingId !== null && typeof briefingId !== "string") return

    const rawItemKey =
      typeof input.itemKey === "string" ? input.itemKey.trim() : ""
    const needsItem = action === "clicked" || action === "dismissed"
    if (needsItem && !rawItemKey) return

    const user = await getUser()
    if (!user) return

    const active = await getActiveMembership()
    if (!active) return

    const supabase = await createClient()
    await recordBriefingFeedback({
      tenantId: active.tenantId,
      userId: user.id,
      briefingId,
      itemKey: needsItem ? rawItemKey : null,
      action,
      client: supabase,
    })
  } catch (error) {
    logger.warn("assistant.feedback_action_failed", {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
