"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"
import { LOCALES, LOCALE_LABELS, type Locale } from "@/lib/user-prefs"
import { setGuestLocaleAction } from "@/server/actions/locale"

/** Seletor de idioma para as telas de entrada (grava o cookie e recarrega). */
export function LanguageSwitcher() {
  const t = useTranslations("auth.language")
  const locale = useLocale()
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  function change(next: Locale) {
    startTransition(async () => {
      await setGuestLocaleAction(next)
      router.refresh()
    })
  }

  return (
    <select
      aria-label={t("label")}
      value={locale}
      disabled={pending}
      onChange={(e) => change(e.target.value as Locale)}
      className="border-input bg-background text-foreground focus-visible:border-ring focus-visible:ring-ring/50 h-8 max-w-40 rounded-lg border px-2 text-xs outline-none focus-visible:ring-3"
    >
      {LOCALES.map((value) => (
        <option key={value} value={value}>
          {LOCALE_LABELS[value]}
        </option>
      ))}
    </select>
  )
}

/** Canto superior direito da coluna do formulário (a coluna precisa ser `relative`). */
export function AuthCorner() {
  return (
    <div className="absolute top-4 right-4">
      <LanguageSwitcher />
    </div>
  )
}
