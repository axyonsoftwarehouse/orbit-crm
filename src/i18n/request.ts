import { cookies, headers } from "next/headers"
import { unstable_rethrow } from "next/navigation"
import { getRequestConfig } from "next-intl/server"
import {
  DEFAULT_TIME_ZONE,
  LOCALE_COOKIE,
  getMessagesFor,
  logIntlError,
  messageFallback,
  type Locale,
} from "@/i18n/config"
import { resolveLocale } from "@/i18n/resolve-locale"
import { getUser } from "@/lib/auth"
import { logger } from "@/lib/logger"
import { getCurrentUserPrefs } from "@/server/queries/user-prefs"

async function sessionPrefs(): Promise<{
  locale: Locale
  timeZone: string
} | null> {
  try {
    const user = await getUser()
    if (!user) return null
    const prefs = await getCurrentUserPrefs(user.id)
    return { locale: prefs.locale, timeZone: prefs.timeZone }
  } catch (error) {
    // Repassa o sinal de uso dinâmico do Next (prerender) em vez de engolir.
    unstable_rethrow(error)
    // Supabase fora do ar: segue como visitante.
    logger.warn("i18n.prefs_unavailable", {
      reason: error instanceof Error ? error.name : "unknown",
    })
    return null
  }
}

export default getRequestConfig(async () => {
  const prefs = await sessionPrefs()

  let locale: Locale
  if (prefs) {
    locale = prefs.locale
  } else {
    const [cookieStore, headerStore] = await Promise.all([cookies(), headers()])
    locale = resolveLocale({
      cookie: cookieStore.get(LOCALE_COOKIE)?.value,
      acceptLanguage: headerStore.get("accept-language"),
    })
  }

  const [messages, pt] = await Promise.all([
    getMessagesFor(locale),
    getMessagesFor("pt-BR"),
  ])

  return {
    locale,
    messages,
    timeZone: prefs?.timeZone ?? DEFAULT_TIME_ZONE,
    now: new Date(),
    getMessageFallback: (info) => messageFallback(info, pt),
    onError: (error) => logIntlError(error, locale),
  }
})
