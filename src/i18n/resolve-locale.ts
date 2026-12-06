import { DEFAULT_LOCALE, LOCALES, type Locale } from "@/i18n/config"

function asLocale(value: string | null | undefined): Locale | null {
  return value && (LOCALES as readonly string[]).includes(value)
    ? (value as Locale)
    : null
}

/** Primeiro idioma do `Accept-Language` (por ordem de aparição): de* -> de-DE, pt* -> pt-BR, resto -> en. */
function fromAcceptLanguage(header: string | null | undefined): Locale | null {
  if (!header) return null
  const first = header.split(",")[0]?.split(";")[0]?.trim().toLowerCase()
  if (!first || first === "*") return null
  if (first.startsWith("de")) return "de-DE"
  if (first.startsWith("pt")) return "pt-BR"
  return "en"
}

/**
 * Ordem: perfil, cookie `orbit_locale`, `Accept-Language`, pt-BR.
 * Valores inválidos são ignorados e passam para o próximo critério.
 */
export function resolveLocale(input: {
  profileLocale?: string | null
  cookie?: string | null
  acceptLanguage?: string | null
}): Locale {
  return (
    asLocale(input.profileLocale) ??
    asLocale(input.cookie) ??
    fromAcceptLanguage(input.acceptLanguage) ??
    DEFAULT_LOCALE
  )
}
