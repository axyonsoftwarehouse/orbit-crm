"use server"

import { revalidatePath } from "next/cache"
import { cookies } from "next/headers"
import { LOCALE_COOKIE } from "@/i18n/config"
import { getUser } from "@/lib/auth"
import { createClient } from "@/lib/supabase/server"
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

/** Atualiza o idioma do usuário logado (ex.: seletor no cabeçalho do portal). */
export async function setUserLocaleAction(locale: Locale): Promise<void> {
  if (!(LOCALES as readonly string[]).includes(locale)) return
  const store = await cookies()
  store.set(LOCALE_COOKIE, locale, {
    maxAge: ONE_YEAR,
    path: "/",
    sameSite: "lax",
  })
  const user = await getUser()
  if (!user) return

  const supabase = await createClient()
  await supabase.from("profiles").update({ locale }).eq("id", user.id)
  revalidatePath("/portal", "layout")
}
