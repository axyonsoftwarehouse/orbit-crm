import { NextResponse } from "next/server"
import { getLocale, getTimeZone } from "next-intl/server"
import { todayRouteBodySchema, type TodayBriefingSource } from "@/lib/ai/today"
import type { Locale } from "@/lib/user-prefs"
import { getProfile, getUser } from "@/lib/auth"
import { todayIso } from "@/lib/format"
import { logger } from "@/lib/logger"
import { createClient } from "@/lib/supabase/server"
import { getActiveMembership } from "@/lib/tenant"
import {
  buildFallbackBriefing,
  generateAiBriefing,
  limitBriefingForRole,
} from "@/server/ai/assistant/tenant/briefing"
import {
  collectTodaySignals,
  type TodaySignal,
} from "@/server/ai/assistant/tenant/signals"
import { isAiConfigured } from "@/server/ai/model"
import {
  filterDismissed,
  getCachedBriefing,
  isBriefingInLocale,
  listDismissedItemKeys,
  recordBriefingFeedback,
  toBriefingResponse,
  upsertBriefing,
  type AssistantBriefingRow,
} from "@/server/queries/assistant-briefings"
import { isAssistantEnabled } from "@/server/queries/assistant-settings"
import { checkBriefingRateLimit } from "@/server/rate-limit"
import {
  BUDGET_BLOCKED_MESSAGE,
  checkAiBudget,
  recordAiUsage,
} from "@/server/ai/usage"

export const maxDuration = 30

const MAX_BODY_CHARS = 2_000
const FALLBACK_STALE_MS = 15 * 60 * 1000

function fail(status: number, message: string) {
  return new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  })
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Briefing do dia do usuário. O cache é a primeira fonte: enquanto o fallback
 * não está stale, o cartão sai sem consumir cota nem chamar a IA. A IA nunca é
 * o único caminho: erro na geração cai no fallback determinístico.
 */
export async function POST(request: Request): Promise<Response> {
  const startedAt = Date.now()

  const user = await getUser()
  if (!user) return fail(401, "Não autenticado.")
  const userId = user.id

  const active = await getActiveMembership()
  if (!active) return fail(403, "Nenhuma empresa ativa.")
  const tenantId = active.tenantId
  const role = active.role

  const supabase = await createClient()
  if (!(await isAssistantEnabled(tenantId, supabase))) {
    return fail(404, "Assistente indisponível.")
  }

  const raw = await request.text().catch(() => "")
  if (raw.length > MAX_BODY_CHARS) return fail(413, "Requisição muito longa.")

  let body: unknown = null
  try {
    body = JSON.parse(raw || "{}")
  } catch {
    body = null
  }
  const parsed = todayRouteBodySchema.safeParse(body)
  if (!parsed.success) return fail(400, "Requisição inválida.")
  const regenerate = parsed.data.regenerate === true

  // Mesmo idioma e fuso do cartão: os dois precisam achar o mesmo registro.
  const [rawLocale, timeZone] = await Promise.all([getLocale(), getTimeZone()])
  const locale = rawLocale as Locale
  const today = todayIso(new Date(), timeZone)
  const cached = await getCachedBriefing({
    tenantId,
    userId,
    date: today,
    client: supabase,
  })

  async function cachedResponse(row: AssistantBriefingRow) {
    const dismissed = await listDismissedItemKeys({
      tenantId,
      userId,
      briefingId: row.id,
      client: supabase,
    })
    const response = toBriefingResponse(row, dismissed)
    return response
      ? NextResponse.json(limitBriefingForRole(response, role, locale))
      : null
  }

  const aiConfigured = isAiConfigured()
  const fallbackIsStale =
    cached?.source === "fallback" &&
    aiConfigured &&
    Date.now() - Date.parse(cached.generatedAt) > FALLBACK_STALE_MS
  const cacheMatchesRole = cached?.role === role
  const cacheMatchesLocale =
    cached !== null && isBriefingInLocale(cached, locale)

  if (
    cached &&
    cacheMatchesRole &&
    cacheMatchesLocale &&
    !regenerate &&
    !fallbackIsStale
  ) {
    const response = await cachedResponse(cached)
    if (response) return response
  }

  const rateLimit = await checkBriefingRateLimit(userId)
  if (rateLimit !== "allowed") {
    if (cached) {
      const response = await cachedResponse(cached)
      if (response) return response
    }
    return rateLimit === "limited"
      ? fail(429, "Limite de atualizações do dia atingido.")
      : fail(503, "Assistente temporariamente indisponível.")
  }

  // Sem chave, um briefing de IA já existente não deve ser sobrescrito pelo
  // fallback: o card de IA do dia continua sendo a melhor versão.
  if (!aiConfigured && cached?.source === "ai" && cacheMatchesLocale) {
    const response = await cachedResponse(cached)
    if (response) return response
  }

  const profile = await getProfile()

  let signals: TodaySignal[] = []
  try {
    signals = await collectTodaySignals({
      supabase,
      tenantId,
      userId,
      role,
      today,
      locale,
      timeZone,
    })
  } catch (error) {
    logger.error("assistant.briefing_failed", {
      tenant_id: tenantId,
      user_id: userId,
      error: errorMessage(error),
    })
  }

  let briefing = buildFallbackBriefing(signals, locale)
  let source: TodayBriefingSource = "fallback"
  let model: string | null = null
  let inputTokens = 0
  let outputTokens = 0

  if (signals.length > 0 && aiConfigured) {
    try {
      // Teto mensal atingido segue o mesmo caminho de "IA falhou".
      const budget = await checkAiBudget(tenantId, supabase)
      if (budget.state === "blocked") {
        throw new Error(BUDGET_BLOCKED_MESSAGE)
      }
      const generated = await generateAiBriefing({
        signals,
        userName: profile?.full_name ?? null,
        today,
        locale,
      })
      briefing = generated.briefing
      source = "ai"
      model = generated.model
      inputTokens = generated.inputTokens
      outputTokens = generated.outputTokens
      await recordAiUsage({
        supabase,
        tenantId,
        userId,
        purpose: "briefing",
        model: generated.model,
        inputTokens: generated.inputTokens,
        outputTokens: generated.outputTokens,
        providerMetadata: generated.providerMetadata,
      })
    } catch (error) {
      logger.error("assistant.briefing_failed", {
        tenant_id: tenantId,
        user_id: userId,
        error: errorMessage(error),
      })
      // Uma regeneração que falha não derruba o card de IA já exibido.
      if (cached?.source === "ai" && cacheMatchesLocale) {
        const response = await cachedResponse(cached)
        if (response) return response
      }
      briefing = buildFallbackBriefing(signals, locale)
      source = "fallback"
    }
  }

  // Os sinais já vêm recortados por papel, mas a resposta e o cache passam
  // pelo mesmo filtro: um member nunca vê finanças, nem por engano de geração.
  briefing = limitBriefingForRole(briefing, role, locale)

  let row: AssistantBriefingRow | null = null
  try {
    row = await upsertBriefing({
      tenantId,
      userId,
      date: today,
      payload: { ...briefing, locale },
      role,
      source,
      model,
      inputTokens,
      outputTokens,
      client: supabase,
    })
  } catch (error) {
    logger.error("assistant.briefing_failed", {
      tenant_id: tenantId,
      user_id: userId,
      error: errorMessage(error),
    })
  }

  const briefingId = row?.id ?? cached?.id ?? null
  const generatedAt = row?.generatedAt ?? new Date().toISOString()

  logger.info("assistant.briefing_generated", {
    tenant_id: tenantId,
    user_id: userId,
    briefing_id: briefingId,
    source,
    model,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    duration_ms: Date.now() - startedAt,
  })

  if (regenerate && row?.id) {
    await recordBriefingFeedback({
      tenantId,
      userId,
      briefingId,
      itemKey: null,
      action: "regenerated",
      client: supabase,
    })
  }

  const dismissed = briefingId
    ? await listDismissedItemKeys({
        tenantId,
        userId,
        briefingId,
        client: supabase,
      })
    : []

  return NextResponse.json({
    briefingId,
    ...limitBriefingForRole(filterDismissed(briefing, dismissed), role, locale),
    source,
    generatedAt,
  })
}
