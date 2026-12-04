import { addDaysIso, todayInZone, zonedTimeToUtc } from "@/lib/timezone"
import { DEFAULT_PREFS, isValidTimeZone } from "@/lib/user-prefs"

/** Horário de silêncio fixo, na hora local da pessoa (22h às 7h). */
export const QUIET_HOURS = { start: 22, end: 7 } as const

function localHour(now: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now)
  return Number(parts.find((part) => part.type === "hour")?.value ?? 0)
}

const FALLBACK_DELAY_MS = 60 * 60_000

/**
 * `null` se agora pode enviar; senão, o instante UTC das 7h locais seguintes.
 * Fuso nulo ou inválido usa o padrão (America/Sao_Paulo). Se a conversão das
 * 7h falhar, adia 1 hora: `null` nunca significa "falhou", só "pode enviar".
 */
export function nextSendTime(
  now: Date,
  timeZone: string | null | undefined,
): Date | null {
  const zone =
    timeZone && isValidTimeZone(timeZone) ? timeZone : DEFAULT_PREFS.timeZone
  const hour = localHour(now, zone)
  const inQuiet = hour >= QUIET_HOURS.start || hour < QUIET_HOURS.end
  if (!inQuiet) return null

  const today = todayInZone(zone, now)
  const day = hour >= QUIET_HOURS.start ? addDaysIso(today, 1) : today
  const end = String(QUIET_HOURS.end).padStart(2, "0")
  return (
    zonedTimeToUtc(`${day}T${end}:00`, zone) ??
    new Date(now.getTime() + FALLBACK_DELAY_MS)
  )
}
