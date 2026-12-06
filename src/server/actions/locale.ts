"use server"

import { cookies } from "next/headers"
import { LOCALE_COOKIE } from "@/i18n/config"
import { LOCALES, type Locale } from "@/lib/user-prefs"

const ONE_YEAR = 60 * 60 * 24 * 365

/** Guarda o idioma escolhido por quem ainda não tem sessão (telas de entrada). */
export async function setGuestLocaleAction(locale: Locale): Promise<void> {
  if (!(LOCALES as readonly string[]).includes(locale)) return
  const store = await cookies()
  store.set(LOCALE_COOKIE, locale, {
    maxAge: ONE_YEAR,
    path: "/",
    sameSite: "lax",
  })
}
