import type { Locale } from "@/lib/user-prefs"

export function zonedTimeToUtc(value: string, timeZone: string): Date | null {
  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/,
  )
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = Number(match[6] ?? 0)
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    !Number.isFinite(hour) ||
    !Number.isFinite(minute) ||
    !Number.isFinite(second)
  ) {
    return null
  }

  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second)

  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
    /** Diferença (local − UTC) em ms no instante `instant`. */
    const offsetAt = (instant: number) => {
      const parts = formatter.formatToParts(new Date(instant))
      const read = (type: string) => {
        const part = parts.find((item) => item.type === type)
        return part ? Number(part.value) : 0
      }
      const hourValue = read("hour")
      const asUtc = Date.UTC(
        read("year"),
        read("month") - 1,
        read("day"),
        hourValue === 24 ? 0 : hourValue,
        read("minute"),
        read("second"),
      )
      return asUtc - instant
    }
    // Duas passagens: o deslocamento medido no palpite pode ser o do outro
    // lado de uma troca de horário; recalcula-o no primeiro resultado.
    // Hora inexistente (salto da primavera) avança pelo tamanho do salto;
    // hora repetida (volta do outono) vale a segunda ocorrência.
    const first = utcGuess - offsetAt(utcGuess)
    return new Date(utcGuess - offsetAt(first))
  } catch {
    return null
  }
}

/** Data (YYYY-MM-DD) de hoje no fuso informado. */
export function todayInZone(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
}

/** Instante UTC da meia-noite local de `dateIso` (YYYY-MM-DD) no fuso. */
export function startOfDayUtc(dateIso: string, timeZone: string): Date {
  const date = zonedTimeToUtc(`${dateIso}T00:00`, timeZone)
  if (!date) throw new Error(`Data ou fuso inválido: ${dateIso} ${timeZone}`)
  return date
}

/** Soma `days` (pode ser negativo) a uma data YYYY-MM-DD. */
export function addDaysIso(dateIso: string, days: number): string {
  const [year, month, day] = dateIso.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10)
}

/** Data e hora curtas de um instante ISO, no fuso e idioma da pessoa. */
export function formatInZone(
  iso: string,
  timeZone: string,
  locale: Locale,
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(iso))
}

/** Só a hora curta (ex.: "15:30") de um instante ISO, no fuso e idioma da pessoa. */
export function formatTimeInZone(
  iso: string,
  timeZone: string,
  locale: Locale,
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso))
}
