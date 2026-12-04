"use client"

import { useState, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { updateUserPrefsAction } from "@/server/actions/profile"

const KEY = "orbit:tz-hint-dismissed"
const noopSubscribe = () => () => {}

export function TimezoneHint({ timeZone }: { timeZone: string }) {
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
    }).catch(() => ({ ok: false as const, error: "Não foi possível salvar." }))
    if (result.ok) {
      setClosed(true)
      router.refresh()
    } else {
      setError("error" in result ? result.error : "Não foi possível salvar.")
    }
  }

  return (
    <div
      role="status"
      className="bg-muted flex flex-wrap items-center gap-2 rounded-md px-3 py-2 text-sm"
    >
      <span>{`Seu fuso parece ser ${browserZone} — usar este?`}</span>
      <Button
        type="button"
        size="sm"
        onClick={adopt}
        className="h-auto min-h-8 text-[0.9em]"
      >
        Usar
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={dismiss}
        className="h-auto min-h-8 text-[0.9em]"
      >
        Agora não
      </Button>
      {error && (
        <span role="alert" className="text-destructive">
          {error}
        </span>
      )}
    </div>
  )
}
