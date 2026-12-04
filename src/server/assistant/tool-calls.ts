import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database, Json } from "@/lib/database.types"
import { dbError } from "@/lib/db-error"
import {
  cardOutputSchema,
  type CardOutput,
  isCardToolName,
  type CardToolName,
} from "@/lib/ai/copilot-schemas"

export type ClaimResult =
  | { kind: "claimed" }
  | { kind: "done"; result: CardOutput }
  | { kind: "busy" }
  | { kind: "not_found" }

type ToolPart = {
  type: string
  toolCallId: string
  state: string
  output?: unknown
  errorText?: string
  [key: string]: unknown
}

/** Estados em que o cartão já está completo e pode ser confirmado. */
const CLAIMABLE_STATES = ["input-available", "output-available", "output-error"]

function isToolPart(value: unknown): value is ToolPart {
  if (!value || typeof value !== "object") return false
  const part = value as Record<string, unknown>
  return (
    typeof part.type === "string" &&
    part.type.startsWith("tool-") &&
    typeof part.toolCallId === "string" &&
    typeof part.state === "string"
  )
}

/**
 * Reserva a execução de um cartão. A mensagem é lida sob RLS (só threads do
 * próprio usuário) e precisa ter a parte `tool-<tool>` com esse
 * `toolCallId`. A PK de `assistant_tool_calls` serializa cliques
 * concorrentes: só quem insere a linha `pending` executa. Uma linha `error`
 * pode ser retomada (update condicional); nada é apagado.
 */
export async function claimToolCall(
  supabase: SupabaseClient<Database>,
  input: {
    tenantId: string
    userId: string
    threadId: string
    messageId: string
    toolCallId: string
    tool: CardToolName
  },
): Promise<ClaimResult> {
  const { data: message, error } = await supabase
    .from("assistant_messages")
    .select("id, parts")
    .eq("id", input.messageId)
    .eq("thread_id", input.threadId)
    .eq("tenant_id", input.tenantId)
    .maybeSingle()
  if (error) {
    dbError("assistant_tool_calls.message", error)
    return { kind: "not_found" }
  }
  if (!message || !Array.isArray(message.parts)) return { kind: "not_found" }

  const part = (message.parts as unknown[])
    .filter(isToolPart)
    .find(
      (p) =>
        p.type === `tool-${input.tool}` && p.toolCallId === input.toolCallId,
    )
  if (!part || !CLAIMABLE_STATES.includes(part.state)) {
    return { kind: "not_found" }
  }

  if (part.state === "output-available") {
    const saved = cardOutputSchema.safeParse(part.output)
    if (saved.success) return { kind: "done", result: saved.data }
  }

  const { error: insertError } = await supabase
    .from("assistant_tool_calls")
    .insert({
      message_id: input.messageId,
      tool_call_id: input.toolCallId,
      tenant_id: input.tenantId,
      user_id: input.userId,
      tool: input.tool,
      status: "pending",
    })
  if (!insertError) return { kind: "claimed" }
  if (insertError.code !== "23505") {
    dbError("assistant_tool_calls.claim", insertError)
    return { kind: "not_found" }
  }

  const { data: row } = await supabase
    .from("assistant_tool_calls")
    .select("status, result")
    .eq("message_id", input.messageId)
    .eq("tool_call_id", input.toolCallId)
    .maybeSingle()
  if (!row) return { kind: "busy" }

  if (row.status === "done" || row.status === "discarded") {
    const saved = cardOutputSchema.safeParse(row.result)
    return saved.success
      ? { kind: "done", result: saved.data }
      : { kind: "busy" }
  }

  if (row.status === "error") {
    const { data: reclaimed } = await supabase
      .from("assistant_tool_calls")
      .update({ status: "pending", result: null })
      .eq("message_id", input.messageId)
      .eq("tool_call_id", input.toolCallId)
      .eq("status", "error")
      .select("tool_call_id")
    return reclaimed && reclaimed.length > 0
      ? { kind: "claimed" }
      : { kind: "busy" }
  }

  return { kind: "busy" }
}

function resolvePart(
  part: ToolPart,
  status: "done" | "discarded" | "error",
  result: CardOutput,
): ToolPart {
  const { output: _output, errorText: _errorText, ...rest } = part
  void _output
  void _errorText
  if (status === "error") {
    return {
      ...rest,
      state: "output-error",
      errorText:
        result.status === "error"
          ? result.message
          : "Não foi possível concluir.",
    }
  }
  return { ...rest, state: "output-available", output: result }
}

/**
 * Grava o resultado do cartão: primeiro a linha (fonte da idempotência),
 * depois a parte da mensagem, para o modelo ver o resultado no próximo turno.
 * Em `error` a linha fica `error` e pode ser retomada por `claimToolCall`.
 */
export async function finishToolCall(
  supabase: SupabaseClient<Database>,
  input: {
    messageId: string
    toolCallId: string
    status: "done" | "discarded" | "error"
    result: CardOutput
  },
): Promise<void> {
  const { error } = await supabase
    .from("assistant_tool_calls")
    .update({ status: input.status, result: input.result as Json })
    .eq("message_id", input.messageId)
    .eq("tool_call_id", input.toolCallId)
  if (error) dbError("assistant_tool_calls.finish", error)

  const { data: message, error: readError } = await supabase
    .from("assistant_messages")
    .select("parts")
    .eq("id", input.messageId)
    .maybeSingle()
  if (readError) {
    dbError("assistant_tool_calls.finish_read", readError)
    return
  }
  if (!message || !Array.isArray(message.parts)) return

  const parts = (message.parts as unknown[]).map((part) =>
    isToolPart(part) && part.toolCallId === input.toolCallId
      ? resolvePart(part, input.status, input.result)
      : part,
  )
  const { error: updateError } = await supabase
    .from("assistant_messages")
    .update({ parts: parts as Json })
    .eq("id", input.messageId)
  if (updateError) dbError("assistant_tool_calls.finish_part", updateError)
}

export type ToolCallResultRow = {
  message_id: string
  tool_call_id: string
  status: string
  result: unknown
}

/**
 * Resultados gravados em `assistant_tool_calls` (a fonte da verdade dos
 * cartões) para as mensagens informadas. Só linhas resolvidas; `pending`
 * fica de fora. Falha de leitura vira lista vazia (é logada).
 */
export async function loadToolCallResults(
  supabase: SupabaseClient<Database>,
  messageIds: string[],
): Promise<ToolCallResultRow[]> {
  if (messageIds.length === 0) return []
  const { data, error } = await supabase
    .from("assistant_tool_calls")
    .select("message_id, tool_call_id, status, result")
    .in("message_id", messageIds)
  if (error) {
    dbError("assistant_tool_calls.load", error)
    return []
  }
  return (data ?? []) as ToolCallResultRow[]
}

/**
 * Sobrepõe às partes de cartão de uma mensagem o resultado de
 * `assistant_tool_calls`. Impede que um upsert com a parte antiga (ou dois
 * cartões irmãos confirmados ao mesmo tempo) apague um resultado já gravado.
 */
export function overlayToolCallResults(
  messageId: string,
  parts: unknown[],
  rows: ToolCallResultRow[],
): unknown[] {
  const byCall = new Map<string, ToolCallResultRow>()
  for (const row of rows) {
    if (row.message_id === messageId) byCall.set(row.tool_call_id, row)
  }
  if (byCall.size === 0) return parts

  return parts.map((part) => {
    if (!isToolPart(part) || !isCardToolName(part.type.slice(5))) return part
    const row = byCall.get(part.toolCallId)
    if (
      !row ||
      (row.status !== "done" &&
        row.status !== "discarded" &&
        row.status !== "error")
    ) {
      return part
    }
    const result = cardOutputSchema.safeParse(row.result)
    if (row.status === "error") {
      return resolvePart(
        part,
        "error",
        result.success
          ? result.data
          : { status: "error", message: "Não foi possível concluir." },
      )
    }
    return result.success ? resolvePart(part, row.status, result.data) : part
  })
}
