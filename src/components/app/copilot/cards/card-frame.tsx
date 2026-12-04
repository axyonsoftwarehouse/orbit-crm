"use client"

import { useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import type { CardOutput, CardToolName } from "@/lib/ai/copilot-schemas"
import { discardCardAction } from "@/server/actions/copilot-cards"

export type CardState =
  | "input-streaming"
  | "input-available"
  | "output-available"
  | "output-error"
  // Estados de aprovação do SDK: não usados aqui; tratados como cartão aberto.
  | "approval-requested"
  | "approval-responded"
  | "output-denied"

/** O que cada cartão recebe do chat para saber onde gravar o resultado. */
export type CardBaseProps = {
  tool: CardToolName
  threadId: string | null
  messageId: string
  toolCallId: string
  state: CardState
  output?: CardOutput
  errorText?: string
  /** Chamado só com `done`/`discarded`; vira o resultado da ferramenta. */
  onResolved: (output: CardOutput) => void
}

const GENERIC_ERROR = "Não foi possível concluir. Tente novamente."

export const fieldClass =
  "border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 min-h-8 w-full rounded-lg border px-2.5 py-1 text-sm outline-none focus-visible:ring-3 disabled:opacity-50"

/** Remove campos vazios antes de mandar à action. */
export function compact<T extends Record<string, unknown>>(fields: T): T {
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([, value]) => value !== "" && value !== undefined && value !== null,
    ),
  ) as T
}

/**
 * Moldura comum: título, campos (children), Confirmar/Descartar, erro e o
 * estado final (Feito — abrir / Descartado).
 */
export function CardFrame({
  title,
  base,
  buildFields,
  confirm,
  children,
}: {
  title: string
  base: CardBaseProps
  buildFields: () => unknown
  confirm: (input: {
    threadId: string
    messageId: string
    toolCallId: string
    fields: unknown
  }) => Promise<CardOutput>
  children: React.ReactNode
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { state, output } = base

  if (state === "output-available" && output?.status === "done") {
    return (
      <div className="bg-background rounded-lg border p-3 text-sm">
        <p className="text-muted-foreground mb-1 text-xs font-medium">
          {title}
        </p>
        {output.url.startsWith("/app/") ? (
          <Link href={output.url} className="text-primary underline">
            Feito — abrir
          </Link>
        ) : (
          <p>Feito</p>
        )}
      </div>
    )
  }
  if (state === "output-available" && output?.status === "discarded") {
    return (
      <div className="bg-background text-muted-foreground rounded-lg border p-3 text-sm">
        <p className="mb-1 text-xs font-medium">{title}</p>
        <p>Descartado</p>
      </div>
    )
  }
  if (state === "input-streaming") {
    return (
      <div className="bg-background text-muted-foreground rounded-lg border p-3 text-sm">
        Preparando o cartão…
      </div>
    )
  }

  const shownError =
    error ??
    (output?.status === "error" ? output.message : null) ??
    (state === "output-error" ? (base.errorText ?? GENERIC_ERROR) : null)

  async function run(action: () => Promise<CardOutput>) {
    if (!base.threadId) {
      setError("Aguarde a conversa ser criada e tente de novo.")
      return
    }
    setPending(true)
    setError(null)
    try {
      const result = await action()
      if (result.status === "error") {
        setError(result.message)
        return
      }
      base.onResolved(result)
    } catch {
      setError(GENERIC_ERROR)
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="bg-background space-y-3 rounded-lg border p-3 text-sm">
      <p className="text-muted-foreground text-xs font-medium">{title}</p>
      {children}
      {shownError && (
        <p role="alert" className="text-destructive">
          {shownError}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          className="h-auto min-h-8 py-1 text-[0.9em]"
          disabled={pending}
          onClick={() =>
            run(() =>
              confirm({
                threadId: base.threadId!,
                messageId: base.messageId,
                toolCallId: base.toolCallId,
                fields: buildFields(),
              }),
            )
          }
        >
          Confirmar
        </Button>
        <Button
          type="button"
          size="sm"
          className="h-auto min-h-8 py-1 text-[0.9em]"
          variant="outline"
          disabled={pending}
          onClick={() =>
            run(() =>
              discardCardAction({
                threadId: base.threadId!,
                messageId: base.messageId,
                toolCallId: base.toolCallId,
                tool: base.tool,
              }),
            )
          }
        >
          Descartar
        </Button>
      </div>
    </div>
  )
}
