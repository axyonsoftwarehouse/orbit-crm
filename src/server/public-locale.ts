import { cookies } from "next/headers"
import { getLocale } from "next-intl/server"
import { DEFAULT_LOCALE, LOCALE_COOKIE, type Locale } from "@/i18n/config"
import { isSupportedLocale } from "@/lib/i18n/client-locale"

/**
 * Resolve o idioma para páginas/rotas públicas associadas a uma empresa
 * (`/d/[token]`, `/c/[token]` e seus PDFs):
 * 1. Cookie `orbit_locale` (quando o cliente troca o idioma no seletor da página)
 * 2. Idioma da empresa (`companies.locale`)
 * 3. Idioma da requisição (Accept-Language) ou `pt-BR` fora de requisição
 */
export async function resolvePublicLocale(
  companyLocale?: string | null,
): Promise<Locale> {
  try {
    const cookieValue = (await cookies()).get(LOCALE_COOKIE)?.value
    if (isSupportedLocale(cookieValue)) return cookieValue
  } catch {
    // Fora de um request store (ex.: testes unitários)
  }

  if (isSupportedLocale(companyLocale)) return companyLocale

  try {
    const reqLocale = await getLocale()
    if (isSupportedLocale(reqLocale)) return reqLocale
  } catch {
    // Fora de um request store
  }

  return DEFAULT_LOCALE
}
