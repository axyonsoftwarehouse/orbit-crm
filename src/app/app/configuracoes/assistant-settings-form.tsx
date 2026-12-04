"use client"

import { useActionState, useEffect } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  updateAssistantEnabledAction,
  type AssistantSettingsState,
} from "@/server/actions/assistant-settings"

function usd(value: number) {
  return `US$ ${value.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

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
        <h2 className="font-heading text-sm font-semibold">Assistente</h2>
        <p className="text-muted-foreground text-sm">
          Assistente indisponível neste ambiente.
        </p>
      </div>
    )
  }

  if (!canManage) {
    return (
      <div className="space-y-2 rounded-2xl border p-5">
        <h2 className="font-heading text-sm font-semibold">Assistente</h2>
        <p className="text-sm">
          Status: <strong>{enabled ? "Ativado" : "Desativado"}</strong>
        </p>
        <p className="text-muted-foreground text-xs">
          Somente owner ou admin pode alterar esta configuração.
        </p>
      </div>
    )
  }

  return (
    <form action={formAction} className="space-y-4 rounded-2xl border p-5">
      <div>
        <h2 className="font-heading text-sm font-semibold">Assistente</h2>
        <p className="text-muted-foreground text-xs">
          O assistente resume tarefas, projetos, faturas, contratos, leads e
          tickets do tenant.
        </p>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="enabled"
          defaultChecked={enabled}
          className="accent-primary size-4"
        />
        Ativar assistente
      </label>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="chat_enabled"
          defaultChecked={chatEnabled}
          className="accent-primary size-4"
        />
        Chat do assistente
      </label>

      <div className="space-y-1">
        <label htmlFor="monthly_budget_usd" className="text-sm">
          Teto mensal (US$)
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
            Gasto deste mês: {usd(spentUsd)} de {usd(monthlyBudgetUsd)}
          </p>
        ) : null}
      </div>

      <Button type="submit" disabled={isPending}>
        {isPending ? "Salvando..." : "Salvar"}
      </Button>
    </form>
  )
}
