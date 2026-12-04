"use client"

import { useEffect, useState } from "react"
import {
  getCardLabelsAction,
  type CardLabels,
} from "@/server/actions/copilot-labels"

/** `undefined` enquanto carrega; `null` quando não encontrado. */
export function useCardLabels(input: {
  leadId?: string
  statusId?: string
  /** `false` para cartões já resolvidos: não busca rótulos à toa. */
  enabled?: boolean
}) {
  const [labels, setLabels] = useState<CardLabels | undefined>()
  const { leadId, statusId, enabled = true } = input
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    getCardLabelsAction({ leadId, statusId })
      .then((result) => !cancelled && setLabels(result))
      .catch(
        () => !cancelled && setLabels({ leadName: null, statusName: null }),
      )
    return () => {
      cancelled = true
    }
  }, [leadId, statusId, enabled])
  return labels
}

export function labelText(value: string | null | undefined): string {
  if (value === undefined) return "…"
  return value ?? "não encontrado"
}
