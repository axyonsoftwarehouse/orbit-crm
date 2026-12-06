import { z } from "zod"

export const LOCALES = ["pt-BR", "de-DE", "en"] as const
export type Locale = (typeof LOCALES)[number]

// Nomes nativos: cada pessoa reconhece o seu idioma em qualquer tela.
export const LOCALE_LABELS: Record<Locale, string> = {
  "pt-BR": "Português (Brasil)",
  "de-DE": "Deutsch",
  en: "English",
}

export const TEXT_SCALES = [100, 125, 150] as const
export type TextScale = (typeof TEXT_SCALES)[number]

export type UserPrefs = {
  locale: Locale
  timeZone: string
  textScale: TextScale
}

export const DEFAULT_PREFS: UserPrefs = {
  locale: "pt-BR",
  timeZone: "America/Sao_Paulo",
  textScale: 100,
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: tz })
    return true
  } catch {
    return false
  }
}

export const userPrefsSchema = z
  .object({
    locale: z.enum(LOCALES),
    timeZone: z.string().refine(isValidTimeZone, "Fuso horário inválido."),
    textScale: z.union([z.literal(100), z.literal(125), z.literal(150)]),
  })
  .partial()
  .strict()
