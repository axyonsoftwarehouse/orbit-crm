"use client"

import { useActionState, useEffect } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  updateAssistantEnabledAction,
  type AssistantSettingsState,
} from "@/server/actions/assistant-settings"

export function AssistantSettingsForm({
  enabled,
  canManage,
  globalEnabled,
}: {
  enabled: boolean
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

      <Button type="submit" disabled={isPending}>
        {isPending ? "Salvando..." : "Salvar"}
      </Button>
    </form>
  )
}
