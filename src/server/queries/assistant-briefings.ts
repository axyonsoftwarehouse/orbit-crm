import type { SupabaseClient } from "@supabase/supabase-js"
import {
  todayBriefingSchema,
  type TodayBriefing,
  type TodayBriefingResponse,
  type TodayBriefingSource,
} from "@/lib/ai/today"
import { ROLES, type Role } from "@/lib/constants"
import type { Database, Json } from "@/lib/database.types"
import { logger } from "@/lib/logger"
import { createClient } from "@/lib/supabase/server"
import type { Locale } from "@/lib/user-prefs"

export type BriefingFeedbackAction =
  "viewed" | "clicked" | "dismissed" | "regenerated" | "accepted" | "declined"

export type AssistantBriefingRow = {
  id: string
  payload: TodayBriefing
  role: Role
  source: TodayBriefingSource
  generatedAt: string
}

type AssistantBriefingDbRow = {
  id: string
  payload: Json
  role?: string
  source: string
  generated_at: string
}

/** Papel desconhecido cai em member: um cache antigo não pode expor finanças. */
function toRole(value: string | undefined): Role {
  return ROLES.includes(value as Role) ? (value as Role) : "member"
}

/** Valida o payload guardado: cache antigo ou corrompido não derruba o cartão. */
function toBriefingRow(
  row: AssistantBriefingDbRow,
): AssistantBriefingRow | null {
  const payload = todayBriefingSchema.safeParse(row.payload)
  if (!payload.success) {
    logger.warn("assistant.briefing_invalid_payload", { briefing_id: row.id })
    return null
  }

  return {
    id: row.id,
    payload: payload.data,
    role: toRole(row.role),
    source: row.source === "fallback" ? "fallback" : "ai",
    generatedAt: row.generated_at,
  }
}

/** Trocar de idioma invalida o resumo salvo; sem idioma gravado, é português. */
export function isBriefingInLocale(
  row: AssistantBriefingRow,
  locale: Locale,
): boolean {
  return (row.payload.locale ?? "pt-BR") === locale
}

export async function getCachedBriefing(input: {
  tenantId: string
  userId: string
  date: string
  client?: SupabaseClient<Database>
}): Promise<AssistantBriefingRow | null> {
  const supabase = input.client ?? (await createClient())
  const { data, error } = await supabase
    .from("assistant_briefings")
    .select("id, payload, role, source, generated_at")
    .eq("tenant_id", input.tenantId)
    .eq("user_id", input.userId)
    .eq("briefing_date", input.date)
    .maybeSingle()

  if (error || !data) return null
  return toBriefingRow(data)
}

export async function upsertBriefing(input: {
  tenantId: string
  userId: string
  date: string
  payload: TodayBriefing
  role: Role
  source: TodayBriefingSource
  model: string | null
  inputTokens: number
  outputTokens: number
  client?: SupabaseClient<Database>
}): Promise<AssistantBriefingRow | null> {
  const supabase = input.client ?? (await createClient())
  const { data, error } = await supabase
    .from("assistant_briefings")
    .upsert(
      {
        tenant_id: input.tenantId,
        user_id: input.userId,
        briefing_date: input.date,
        payload: input.payload,
        role: input.role,
        source: input.source,
        model: input.model,
        input_tokens: input.inputTokens,
        output_tokens: input.outputTokens,
        generated_at: new Date().toISOString(),
      },
      { onConflict: "tenant_id,user_id,briefing_date" },
    )
    .select("id, payload, role, source, generated_at")
    .single()

  if (error || !data) {
    logger.error("assistant.briefing_cache_failed", {
      tenant_id: input.tenantId,
      user_id: input.userId,
      error: error?.message ?? "sem dados",
    })
    return null
  }

  return toBriefingRow(data)
}

export async function listDismissedItemKeys(input: {
  tenantId: string
  userId: string
  briefingId: string
  client?: SupabaseClient<Database>
}): Promise<string[]> {
  const supabase = input.client ?? (await createClient())
  const { data, error } = await supabase
    .from("assistant_feedback")
    .select("item_key")
    .eq("tenant_id", input.tenantId)
    .eq("user_id", input.userId)
    .eq("briefing_id", input.briefingId)
    .eq("action", "dismissed")

  if (error || !data) return []

  return [
    ...new Set(
      data
        .map((row) => row.item_key)
        .filter((key): key is string => typeof key === "string"),
    ),
  ]
}

export async function recordBriefingFeedback(input: {
  tenantId: string
  userId: string
  briefingId: string | null
  itemKey: string | null
  action: BriefingFeedbackAction
  metadata?: Record<string, unknown>
  client?: SupabaseClient<Database>
}): Promise<void> {
  try {
    const supabase = input.client ?? (await createClient())
    const { error } = await supabase.from("assistant_feedback").insert({
      tenant_id: input.tenantId,
      user_id: input.userId,
      briefing_id: input.briefingId,
      item_key: input.itemKey,
      action: input.action,
      metadata: (input.metadata ?? null) as Json | null,
    })

    if (error) {
      logger.error("assistant.briefing_feedback_failed", {
        tenant_id: input.tenantId,
        user_id: input.userId,
        error: error.message,
      })
    }
  } catch (error) {
    logger.error("assistant.briefing_feedback_failed", {
      tenant_id: input.tenantId,
      user_id: input.userId,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

export function filterDismissed(
  briefing: TodayBriefing,
  keys: string[],
): TodayBriefing {
  return {
    ...briefing,
    items: briefing.items.filter((item) => !keys.includes(item.signalId)),
  }
}

export function toBriefingResponse(
  row: AssistantBriefingRow | null,
  dismissed: string[],
): TodayBriefingResponse | null {
  if (!row) return null
  return {
    briefingId: row.id,
    ...filterDismissed(row.payload, dismissed),
    source: row.source,
    generatedAt: row.generatedAt,
  }
}
