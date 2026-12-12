"use client"

import { useState, useTransition } from "react"
import { useTranslations } from "next-intl"
import { resolveAutomationSuggestion } from "@/server/actions/automations"

export type SuggestionView = {
  id: string
  action: string
  title: string
  url: string
}

export function PendingSuggestions({
  suggestions,
}: {
  suggestions: SuggestionView[]
}) {
  const t = useTranslations("automacoes")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  if (suggestions.length === 0) return null

  function resolve(id: string, decision: "accepted" | "dismissed") {
    startTransition(async () => {
      const result = await resolveAutomationSuggestion({ id, decision })
      setError(result.ok ? null : t("resolveFailed"))
    })
  }

  return (
    <section className="bg-card space-y-3 rounded-lg border p-4">
      <h2 className="text-base font-medium">{t("pendingTitle")}</h2>
      <ul className="space-y-2">
        {suggestions.map((suggestion) => (
          <li
            key={suggestion.id}
            className="flex flex-wrap items-center justify-between gap-2 text-sm"
          >
            <a className="underline" href={suggestion.url}>
              {suggestion.title}
            </a>
            <div className="flex gap-2">
              <button
                type="button"
                className="bg-primary text-primary-foreground rounded-md px-2.5 py-1 text-xs"
                onClick={() => resolve(suggestion.id, "accepted")}
                disabled={pending}
              >
                {t("accept")}
              </button>
              <button
                type="button"
                className="rounded-md border px-2.5 py-1 text-xs"
                onClick={() => resolve(suggestion.id, "dismissed")}
                disabled={pending}
              >
                {t("dismiss")}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {error ? <p className="text-destructive text-sm">{error}</p> : null}
    </section>
  )
}
