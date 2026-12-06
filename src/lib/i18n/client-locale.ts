import { LOCALES, type Locale } from "@/i18n/config"

export const DEFAULT_CLIENT_LOCALE: Locale = "en"

export function isSupportedLocale(value: unknown): value is Locale {
  return (
    typeof value === "string" && (LOCALES as readonly string[]).includes(value)
  )
}

/**
 * Resolve o idioma de comunicação externa com um cliente/contato:
 * 1. Idioma explícito do contato (se válido)
 * 2. Idioma da empresa/cliente (se válido)
 * 3. Padrão externo: inglês ("en")
 */
export function resolveClientLocale(input?: {
  contactLocale?: string | null
  companyLocale?: string | null
}): Locale {
  if (isSupportedLocale(input?.contactLocale)) return input.contactLocale
  if (isSupportedLocale(input?.companyLocale)) return input.companyLocale
  return DEFAULT_CLIENT_LOCALE
}
