"use client"

import { useState, useTransition } from "react"
import { useTranslations } from "next-intl"
import { setAutomationsEnabled } from "@/server/actions/automations"

export function AutomationStatus({
  enabled,
  canManage,
}: {
  enabled: boolean
  canManage: boolean
}) {
  const t = useTranslations("automacoes")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  if (!canManage) {
    return (
      <p className="bg-muted/40 text-muted-foreground rounded-lg border p-4 text-sm">
        {enabled ? t("enabledNote") : t("disabledNote")}
      </p>
    )
  }

  function toggle() {
    startTransition(async () => {
      const out = await setAutomationsEnabled({ enabled: !enabled })
      setError(out.ok ? null : t("actionFailed"))
    })
  }

  return (
    <div className="bg-card space-y-2 rounded-lg border p-4">
      <p className="text-muted-foreground text-sm">
        {enabled ? t("enabledNote") : t("disabledNote")}
      </p>
      <button
        type="button"
        className="bg-primary text-primary-foreground rounded-md px-3 py-1.5 text-sm"
        onClick={toggle}
        disabled={pending}
      >
        {enabled ? t("disable") : t("enable")}
      </button>
      {error ? <p className="text-destructive text-sm">{error}</p> : null}
    </div>
  )
}
