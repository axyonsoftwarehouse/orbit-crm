"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"
import { LOCALES, LOCALE_LABELS, type Locale } from "@/lib/user-prefs"
import { setUserLocaleAction } from "@/server/actions/locale"

const SHORT_LABELS: Record<Locale, string> = {
  "pt-BR": "PT",
  "de-DE": "DE",
  en: "EN",
}

/** Seletor compacto de idioma no cabeçalho do app e do portal (grava em `profiles.locale`). */
export function PortalLanguageSwitcher() {
  const current = useLocale() as Locale
  const t = useTranslations("auth.language")
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  function select(locale: Locale) {
    if (locale === current) return
    startTransition(async () => {
      await setUserLocaleAction(locale)
      router.refresh()
    })
  }

  return (
    <div
      role="group"
      aria-label={t("label")}
      className="flex items-center gap-0.5 rounded-lg border p-0.5 text-xs"
    >
      {LOCALES.map((locale) => {
        const active = locale === current
        return (
          <button
            key={locale}
            type="button"
            disabled={isPending}
            aria-pressed={active}
            title={LOCALE_LABELS[locale]}
            onClick={() => select(locale)}
            className={
              active
                ? "bg-primary text-primary-foreground rounded-md px-2 py-1 font-medium"
                : "text-muted-foreground hover:text-foreground rounded-md px-2 py-1"
            }
          >
            {SHORT_LABELS[locale]}
          </button>
        )
      })}
    </div>
  )
}
