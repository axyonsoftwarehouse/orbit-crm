import { cookies } from "next/headers"
import { getLocale } from "next-intl/server"
import { DEFAULT_LOCALE, LOCALE_COOKIE } from "@/i18n/config"
import { getUser } from "@/lib/auth"
import { LOCALES, type Locale } from "@/lib/user-prefs"

function asLocale(value: unknown): Locale | null {
  return typeof value === "string" &&
    (LOCALES as readonly string[]).includes(value)
    ? (value as Locale)
    : null
}

/** Idioma do convite gravado no banco; valor ausente ou inválido vira pt-BR. */
export function invitationLocale(value: unknown): Locale {
  return asLocale(value) ?? DEFAULT_LOCALE
}

/**
 * Idioma das telas de convite: com sessão, o do perfil; sem sessão, a escolha
 * feita no seletor (cookie) e, na falta dela, o idioma do convite.
 */
export async function getInviteLocale(value: unknown): Promise<Locale> {
  if (await getUser()) return (await getLocale()) as Locale
  const cookie = asLocale((await cookies()).get(LOCALE_COOKIE)?.value)
  return cookie ?? invitationLocale(value)
}
