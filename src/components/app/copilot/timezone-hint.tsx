"use client"

import { useState, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { updateUserPrefsAction } from "@/server/actions/profile"

const KEY = "orbit:tz-hint-dismissed"
const noopSubscribe = () => () => {}

export function TimezoneHint({ timeZone }: { timeZone: string }) {
  const t = useTranslations("copilot.timezoneHint")
  const router = useRouter()
  const browserZone = useSyncExternalStore(
    noopSubscribe,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => null,
  )
  const dismissedBefore = useSyncExternalStore(
    noopSubscribe,
    () => {
      try {
        return window.sessionStorage.getItem(KEY) === "1"
      } catch {
        return false
      }
    },
    () => true,
  )
  const [closed, setClosed] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!browserZone || browserZone === timeZone || dismissedBefore || closed) {
    return null
  }

  function dismiss() {
    try {
      window.sessionStorage.setItem(KEY, "1")
    } catch {
      // Sem sessionStorage: some só nesta tela.
    }
    setClosed(true)
  }

  async function adopt() {
    const result = await updateUserPrefsAction({
      timeZone: browserZone!,
    }).catch(() => ({ ok: false as const, error: t("saveFailed") }))
    if (result.ok) {
      setClosed(true)
      router.refresh()
    } else {
      setError("error" in result ? result.error : t("saveFailed"))
    }
  }

  return (
    <div
      role="status"
      className="bg-muted flex flex-wrap items-center gap-2 rounded-md px-3 py-2 text-sm"
    >
      <span>{t("message", { zone: browserZone })}</span>
      <Button
        type="button"
        size="sm"
        onClick={adopt}
        className="h-auto min-h-8 text-[0.9em]"
      >
        {t("use")}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={dismiss}
        className="h-auto min-h-8 text-[0.9em]"
      >
        {t("notNow")}
      </Button>
      {error && (
        <span role="alert" className="text-destructive">
          {error}
        </span>
      )}
    </div>
  )
}
