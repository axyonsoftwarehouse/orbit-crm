"use client"

import { useActionState, useEffect } from "react"
import { useLocale, useTranslations } from "next-intl"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  updateAssistantEnabledAction,
  type AssistantSettingsState,
} from "@/server/actions/assistant-settings"

export function AssistantSettingsForm({
  enabled,
  chatEnabled,
  monthlyBudgetUsd,
  spentUsd,
  canManage,
  globalEnabled,
}: {
  enabled: boolean
  chatEnabled: boolean
  monthlyBudgetUsd: number
  spentUsd: number | null
  canManage: boolean
  globalEnabled: boolean
}) {
  const t = useTranslations("settings.assistantForm")
  const locale = useLocale()
  const amount = (value: number) =>
    value.toLocaleString(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  const [state, formAction, isPending] = useActionState<
    AssistantSettingsState,
    FormData
  >(updateAssistantEnabledAction, undefined)

  useEffect(() => {
    if (state?.success) toast.success(state.success)
    else if (state?.error) toast.error(state.error)
  }, [state])

  if (!globalEnabled) {
    return (
      <div className="space-y-2 rounded-2xl border p-5">
        <h2 className="font-heading text-sm font-semibold">{t("title")}</h2>
        <p className="text-muted-foreground text-sm">{t("unavailable")}</p>
      </div>
    )
  }

  if (!canManage) {
    return (
      <div className="space-y-2 rounded-2xl border p-5">
        <h2 className="font-heading text-sm font-semibold">{t("title")}</h2>
        <p className="text-sm">
          {t("status")} <strong>{enabled ? t("on") : t("off")}</strong>
        </p>
        <p className="text-muted-foreground text-xs">{t("onlyManagers")}</p>
      </div>
    )
  }

  return (
    <form action={formAction} className="space-y-4 rounded-2xl border p-5">
      <div>
        <h2 className="font-heading text-sm font-semibold">{t("title")}</h2>
        <p className="text-muted-foreground text-xs">{t("description")}</p>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="enabled"
          defaultChecked={enabled}
          className="accent-primary size-4"
        />
        {t("enable")}
      </label>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="chat_enabled"
          defaultChecked={chatEnabled}
          className="accent-primary size-4"
        />
        {t("chat")}
      </label>

      <div className="space-y-1">
        <label htmlFor="monthly_budget_usd" className="text-sm">
          {t("budget")}
        </label>
        <input
          id="monthly_budget_usd"
          name="monthly_budget_usd"
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          defaultValue={monthlyBudgetUsd.toFixed(2)}
          className="border-input bg-background block h-9 w-40 rounded-md border px-3 text-sm"
        />
        {spentUsd !== null ? (
          <p className="text-muted-foreground text-xs">
            {t("spent", {
              spent: amount(spentUsd),
              budget: amount(monthlyBudgetUsd),
            })}
          </p>
        ) : null}
      </div>

      <Button type="submit" disabled={isPending}>
        {isPending ? t("saving") : t("save")}
      </Button>
    </form>
  )
}
