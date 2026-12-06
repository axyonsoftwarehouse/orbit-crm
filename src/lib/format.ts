import type { Locale } from "@/lib/user-prefs"

export const SUPPORTED_CURRENCIES = ["BRL", "EUR", "USD"] as const
export type Currency = (typeof SUPPORTED_CURRENCIES)[number]
export const DEFAULT_CURRENCY: Currency = "BRL"

export const CURRENCY_LABELS: Record<Currency, string> = {
  BRL: "BRL — R$",
  EUR: "EUR — €",
  USD: "USD — $",
}

export function normalizeCurrency(value: string | null | undefined): Currency {
  const upper = (value ?? "").trim().toUpperCase()
  if ((SUPPORTED_CURRENCIES as readonly string[]).includes(upper)) {
    return upper as Currency
  }
  return DEFAULT_CURRENCY
}

export function formatMoney(
  value: number | null | undefined,
  currency: string = DEFAULT_CURRENCY,
  locale: Locale = "pt-BR",
) {
  if (value === null || value === undefined) return "—"
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
    }).format(Number(value))
  } catch {
    return `${currency} ${Number(value).toFixed(2)}`
  }
}

/**
 * Fuso usado para exibir datas e calcular "hoje". Fixo no Brasil para que
 * servidor (UTC na Vercel) e navegador mostrem o mesmo dia e horário.
 */
export const APP_TIME_ZONE = "America/Sao_Paulo"

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * Data para exibição (dd/mm/aaaa em pt-BR; 05.12.2026 em de-DE; 12/5/2026 em en). Data pura (`YYYY-MM-DD`, colunas `date`)
 * sai como foi gravada, sem conversão de fuso; timestamps são convertidos
 * para `timeZone` (padrão: Brasil).
 */
export function formatDate(
  value: string | null | undefined,
  timeZone: string = APP_TIME_ZONE,
  locale: Locale = "pt-BR",
) {
  if (!value) return "—"
  const dateOnly = DATE_ONLY.exec(value)
  if (dateOnly) {
    const [, year, month, day] = dateOnly
    if (locale === "pt-BR") return `${day}/${month}/${year}`
    // Data pura não passa por fuso: formata em UTC o mesmo dia gravado.
    return new Date(
      Date.UTC(Number(year), Number(month) - 1, Number(day)),
    ).toLocaleDateString(locale, {
      timeZone: "UTC",
      ...(locale === "de-DE"
        ? { day: "2-digit", month: "2-digit", year: "numeric" }
        : {}),
    })
  }
  return new Date(value).toLocaleDateString(locale, {
    timeZone,
    ...(locale === "de-DE"
      ? { day: "2-digit", month: "2-digit", year: "numeric" }
      : {}),
  })
}

/** Data e hora para exibição, no fuso do Brasil por padrão. */
export function formatDateTime(
  value: string | null | undefined,
  options: Intl.DateTimeFormatOptions = {
    dateStyle: "short",
    timeStyle: "short",
  },
  timeZone: string = APP_TIME_ZONE,
  locale: Locale = "pt-BR",
) {
  if (!value) return "—"
  return new Date(value).toLocaleString(locale, { ...options, timeZone })
}

/** Dia de hoje (`YYYY-MM-DD`) no fuso informado, para defaults e comparações. */
export function todayIso(
  now: Date = new Date(),
  timeZone: string = APP_TIME_ZONE,
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now)
  const read = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? ""
  return `${read("year")}-${read("month")}-${read("day")}`
}

/**
 * Chave de dia (`YYYY-MM-DD`) para agrupar: data pura passa direto e
 * timestamp vira o dia no fuso informado.
 */
export function toDateKey(
  value: string,
  timeZone: string = APP_TIME_ZONE,
): string {
  if (DATE_ONLY.test(value)) return value
  return todayIso(new Date(value), timeZone)
}

/** Soma `days` a uma data pura (`YYYY-MM-DD`), sem passar por fuso. */
export function addDaysIso(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + days))
  return date.toISOString().slice(0, 10)
}
