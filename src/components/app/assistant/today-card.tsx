import { getLocale, getTimeZone } from "next-intl/server"
import type { TodayBriefingResponse } from "@/lib/ai/today"
import type { Role } from "@/lib/constants"
import { todayIso } from "@/lib/format"
import { logger } from "@/lib/logger"
import { createClient } from "@/lib/supabase/server"
import type { Locale } from "@/lib/user-prefs"
import {
  buildFallbackBriefing,
  limitBriefingForRole,
} from "@/server/ai/assistant/tenant/briefing"
import { collectTodaySignals } from "@/server/ai/assistant/tenant/signals"
import {
  getCachedBriefing,
  isBriefingInLocale,
  listDismissedItemKeys,
  toBriefingResponse,
} from "@/server/queries/assistant-briefings"
import { TodayCardClient } from "./today-card-client"

/**
 * Cartão "Hoje" do dashboard. O cache do dia é a primeira fonte; sem ele, o
 * fallback determinístico já aparece no primeiro paint e o client pede a
 * versão da rota em seguida.
 */
export async function TodayCard({
  tenantId,
  userId,
  role,
}: {
  tenantId: string
  userId: string
  role: Role
}) {
  const [timeZone, rawLocale] = await Promise.all([getTimeZone(), getLocale()])
  const locale = rawLocale as Locale
  const today = todayIso(new Date(), timeZone)
  const supabase = await createClient()
  const key = `${tenantId}:${today}:${role}:${locale}`
  const cached = await getCachedBriefing({
    tenantId,
    userId,
    date: today,
    client: supabase,
  })

  // Papel diferente invalida o cache: ele foi gerado para outro recorte e pode
  // conter finanças que o member atual não pode ver. Idioma diferente também.
  if (cached && cached.role === role && isBriefingInLocale(cached, locale)) {
    const dismissed = await listDismissedItemKeys({
      tenantId,
      userId,
      briefingId: cached.id,
      client: supabase,
    })
    const response = toBriefingResponse(cached, dismissed)
    if (response) {
      return (
        <TodayCardClient
          key={key}
          initial={limitBriefingForRole(response, role, locale)}
        />
      )
    }
  }

  let initial: TodayBriefingResponse | null = null
  try {
    const signals = await collectTodaySignals({
      supabase,
      tenantId,
      userId,
      role,
      today,
      locale,
      timeZone,
    })
    initial = {
      briefingId: null,
      ...buildFallbackBriefing(signals, locale),
      source: "fallback",
      generatedAt: new Date().toISOString(),
    }
  } catch (error) {
    logger.warn("assistant.today_card_fallback_failed", {
      error: String(error),
    })
  }

  return <TodayCardClient key={key} initial={initial} />
}
