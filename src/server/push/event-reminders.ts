import type { SupabaseClient } from "@supabase/supabase-js"
import { toDateKey } from "@/lib/format"
import { logger } from "@/lib/logger"
import { formatTimeInZone } from "@/lib/timezone"
import { DEFAULT_PREFS, isValidTimeZone, type Locale } from "@/lib/user-prefs"
import { createNotification } from "@/server/notifications"

/** Janela do lembrete: `now < start_at <= now + 20 min`. */
const WINDOW_MS = 20 * 60_000
const BATCH_LIMIT = 200

type EventRow = {
  id: string
  tenant_id: string
  title: string
  start_at: string
  created_by: string | null
}

type ProfileRow = {
  id: string
  time_zone: string | null
  locale: string | null
}

function eventMinutes(start: Date, now: Date): number {
  return Math.ceil((start.getTime() - now.getTime()) / 60_000)
}

/** Logs só com campos seguros: nunca título ou corpo. */
function logFailure(eventId: string, error: unknown) {
  logger.error("push.event_reminder_failed", {
    eventId,
    error: error instanceof Error ? error.message : "unknown",
  })
}

/**
 * Lembra (no sininho, que também dispara o push) quem criou um compromisso que
 * começa em até 20 minutos. O `reminded_at` é reivindicado antes de notificar,
 * então duas execuções simultâneas lembram uma vez só; remarcar o evento zera
 * o campo (trigger) e o lembrete volta a valer.
 */
export async function runEventReminders(
  admin: SupabaseClient,
  now: Date = new Date(),
): Promise<{ reminded: number }> {
  const result = { reminded: 0 }

  const { data, error } = await admin
    .from("calendar_events")
    .select("id, tenant_id, title, start_at, created_by")
    .is("deleted_at", null)
    .is("reminded_at", null)
    .not("created_by", "is", null)
    .gt("start_at", now.toISOString())
    .lte("start_at", new Date(now.getTime() + WINDOW_MS).toISOString())
    .order("start_at")
    .limit(BATCH_LIMIT)

  if (error) {
    logger.error("push.event_reminders_list_failed", {
      code: (error as { code?: string }).code ?? null,
      error: error.message,
    })
    return result
  }

  const events = (data ?? []) as EventRow[]
  if (events.length === 0) return result

  const userIds = [...new Set(events.map((e) => e.created_by as string))]
  const profiles = new Map<string, ProfileRow>()
  const { data: profileRows, error: profileError } = await admin
    .from("profiles")
    .select("id, time_zone, locale")
    .in("id", userIds)
  if (profileError) {
    logger.error("push.event_reminders_profiles_failed", {
      error: profileError.message,
    })
  }
  for (const row of (profileRows ?? []) as ProfileRow[]) {
    profiles.set(row.id, row)
  }

  const claimValue = now.toISOString()

  /** Devolve a reivindicação se o aviso falhou, para a próxima execução tentar. */
  async function releaseClaim(eventId: string) {
    try {
      const { error: releaseError } = await admin
        .from("calendar_events")
        .update({ reminded_at: null })
        .eq("id", eventId)
        .eq("reminded_at", claimValue)
      if (releaseError) logFailure(eventId, releaseError)
    } catch (err) {
      logFailure(eventId, err)
    }
  }

  for (const event of events) {
    let claimedByUs = false
    try {
      const { data: claimed, error: claimError } = await admin
        .from("calendar_events")
        .update({ reminded_at: claimValue })
        .eq("id", event.id)
        .is("reminded_at", null)
        .select("id")
      if (claimError) {
        logFailure(event.id, claimError)
        continue
      }
      // Outra execução já lembrou este evento.
      if (!claimed || claimed.length === 0) continue
      claimedByUs = true

      const profile = profiles.get(event.created_by as string)
      const timeZone =
        profile?.time_zone && isValidTimeZone(profile.time_zone)
          ? profile.time_zone
          : DEFAULT_PREFS.timeZone
      const locale = (profile?.locale ?? DEFAULT_PREFS.locale) as Locale
      const start = new Date(event.start_at)
      const minutes = eventMinutes(start, now)
      const time = formatTimeInZone(event.start_at, timeZone, locale)

      const created = await createNotification(admin, {
        tenantId: event.tenant_id,
        userId: event.created_by as string,
        type: "event_soon",
        locale,
        message:
          minutes <= 1
            ? { key: "eventSoonNow", params: { title: event.title, time } }
            : {
                key: "eventSoonMinutes",
                params: { title: event.title, minutes, time },
              },
        url: `/app/calendario?month=${toDateKey(event.start_at, timeZone).slice(0, 7)}`,
      })
      if (created !== false) {
        result.reminded++
      } else {
        await releaseClaim(event.id)
      }
    } catch (err) {
      logFailure(event.id, err)
      if (claimedByUs) await releaseClaim(event.id)
    }
  }

  return result
}
