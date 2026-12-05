"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { updateUserPrefsAction } from "@/server/actions/profile"
import {
  LOCALES,
  TEXT_SCALES,
  type Locale,
  type TextScale,
  type UserPrefs,
} from "@/lib/user-prefs"

const LOCALE_LABELS: Record<Locale, string> = {
  "pt-BR": "Português (Brasil)",
  "de-DE": "Deutsch (Deutschland)",
  en: "English",
}

const SELECT_CLASS =
  "border-input bg-background h-9 w-full rounded-lg border px-3 text-sm"

export function AssistantPrefsForm({
  prefs,
  timeZones,
}: {
  prefs: UserPrefs
  timeZones: string[]
}) {
  const [locale, setLocale] = useState<Locale>(prefs.locale)
  const [timeZone, setTimeZone] = useState(prefs.timeZone)
  const [textScale, setTextScale] = useState<TextScale>(prefs.textScale)
  const [isPending, startTransition] = useTransition()

  const zones = timeZones.includes(timeZone)
    ? timeZones
    : [timeZone, ...timeZones]

  function save(event: React.FormEvent) {
    event.preventDefault()
    startTransition(async () => {
      const result = await updateUserPrefsAction({
        locale,
        timeZone,
        textScale,
      })
      if (result.ok) toast.success("Preferências atualizadas.")
      else toast.error(result.error)
    })
  }

  return (
    <form onSubmit={save} className="space-y-4 rounded-2xl border p-5">
      <div>
        <h2 className="font-heading text-sm font-semibold">
          Assistente — preferências pessoais
        </h2>
        <p className="text-muted-foreground text-xs">
          Valem só para você: idioma das respostas, fuso horário das datas e
          tamanho do texto.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <label className="space-y-1 text-sm">
          <span className="font-medium">Idioma</span>
          <select
            className={SELECT_CLASS}
            value={locale}
            onChange={(e) => setLocale(e.target.value as Locale)}
          >
            {LOCALES.map((value) => (
              <option key={value} value={value}>
                {LOCALE_LABELS[value]}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-sm">
          <span className="font-medium">Fuso horário</span>
          <select
            className={SELECT_CLASS}
            value={timeZone}
            onChange={(e) => setTimeZone(e.target.value)}
          >
            {zones.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-sm">
          <span className="font-medium">Tamanho do texto</span>
          <select
            className={SELECT_CLASS}
            value={textScale}
            onChange={(e) => setTextScale(Number(e.target.value) as TextScale)}
          >
            {TEXT_SCALES.map((value) => (
              <option key={value} value={value}>
                {value}%
              </option>
            ))}
          </select>
        </label>
      </div>

      <Button type="submit" disabled={isPending}>
        {isPending ? "Salvando..." : "Salvar"}
      </Button>
    </form>
  )
}
