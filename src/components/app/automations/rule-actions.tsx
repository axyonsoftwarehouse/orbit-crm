"use client"

import { useState, useTransition } from "react"
import { useTranslations } from "next-intl"
import type { SimulationResult } from "@/server/automations/simulate"
import {
  setAutomationMode,
  setAutomationStatus,
} from "@/server/actions/automations"
import { SimulationPanel } from "./simulation-panel"

export type RuleActionView = {
  id: string
  status: "active" | "paused"
  mode: "suggest" | "act"
}

export function RuleActions({
  rule,
  canManage,
}: {
  rule: RuleActionView
  canManage: boolean
}) {
  const t = useTranslations("automacoes")
  const [result, setResult] = useState<SimulationResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  async function simulate() {
    setError(null)
    const response = await fetch(`/api/ai/automacoes/${rule.id}/simular`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ days: 30 }),
    })
    if (!response.ok) {
      setError(t("simulateFailed"))
      return
    }
    setResult((await response.json()) as SimulationResult)
  }

  function toggleStatus() {
    startTransition(async () => {
      const next = rule.status === "active" ? "paused" : "active"
      const out = await setAutomationStatus({ id: rule.id, status: next })
      setError(out.ok ? null : t("actionFailed"))
    })
  }

  function toggleMode() {
    startTransition(async () => {
      const next = rule.mode === "act" ? "suggest" : "act"
      const out = await setAutomationMode({ id: rule.id, mode: next })
      setError(out.ok ? null : t("actionFailed"))
    })
  }

  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="rounded-md border px-2.5 py-1 text-xs"
          onClick={simulate}
        >
          {t("simulate")}
        </button>
        <button
          type="button"
          className="rounded-md border px-2.5 py-1 text-xs"
          onClick={toggleStatus}
          disabled={pending}
        >
          {rule.status === "active" ? t("pause") : t("resume")}
        </button>
        {canManage ? (
          <button
            type="button"
            className="rounded-md border px-2.5 py-1 text-xs"
            onClick={toggleMode}
            disabled={pending}
          >
            {rule.mode === "act" ? t("modeSuggest") : t("modeAct")}
          </button>
        ) : null}
      </div>
      {result ? (
        <SimulationPanel
          result={result}
          texts={{
            scanned: t("simScanned"),
            matched: t("simMatched"),
            truncated: t("simTruncated"),
            days: t("simDays"),
            empty: t("simEmpty"),
          }}
        />
      ) : null}
      {error ? <p className="text-destructive text-xs">{error}</p> : null}
    </div>
  )
}
