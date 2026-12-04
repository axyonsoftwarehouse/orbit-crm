import type { UIMessage } from "ai"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database, Json } from "@/lib/database.types"
import { dbError } from "@/lib/db-error"
import { logger } from "@/lib/logger"
import {
  compactAssistantParts,
  partsSize,
} from "@/server/assistant/compact-parts"
import {
  loadToolCallResults,
  overlayToolCallResults,
} from "@/server/assistant/tool-calls"

type Client = SupabaseClient<Database>

const TITLE_MAX = 60
const LIST_LIMIT = 20
/**
 * A coluna `assistant_messages.parts` aceita até 64 KB (check da migration
 * 0073, medido no texto do jsonb, que tem espaços a mais): margem de folga.
 */
const MAX_PARTS_BYTES = 60_000

export type AssistantThread = {
  id: string
  tenant_id: string
  user_id: string
  title: string | null
  archived_at: string | null
  created_at: string
  updated_at: string
}

export type AssistantThreadSummary = Pick<
  AssistantThread,
  "id" | "title" | "archived_at" | "created_at" | "updated_at"
>

/** Título da conversa: primeiros 60 caracteres da mensagem, sem IA. */
export function titleFromText(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim()
  if (clean.length <= TITLE_MAX) return clean
  return `${clean.slice(0, TITLE_MAX - 1).trimEnd()}…`
}

export async function createThread(
  supabase: Client,
  input: { tenantId: string; userId: string; title: string },
): Promise<{ id: string }> {
  const { data, error } = await supabase
    .from("assistant_threads")
    .insert({
      tenant_id: input.tenantId,
      user_id: input.userId,
      title: input.title,
    })
    .select("id")
    .single()
  if (error || !data) {
    dbError("assistant_threads.create", error)
    throw new Error("Não foi possível criar a conversa.")
  }
  return { id: data.id }
}

/** Carrega a thread sob RLS (só as do próprio usuário); null se não achar. */
export async function getThread(
  supabase: Client,
  threadId: string,
): Promise<AssistantThread | null> {
  const { data, error } = await supabase
    .from("assistant_threads")
    .select(
      "id, tenant_id, user_id, title, archived_at, created_at, updated_at",
    )
    .eq("id", threadId)
    .maybeSingle()
  if (error) {
    dbError("assistant_threads.get", error)
    return null
  }
  return data
}

/**
 * Conversas do usuário no tenant, mais recentes primeiro. Paginação por
 * `updated_at` (`cursor` = `updated_at` do último item da página anterior).
 */
export async function listThreads(
  supabase: Client,
  input: {
    tenantId: string
    archived: boolean
    cursor?: string
    limit?: number
  },
): Promise<{ items: AssistantThreadSummary[]; nextCursor: string | null }> {
  const limit = input.limit ?? LIST_LIMIT
  let query = supabase
    .from("assistant_threads")
    .select("id, title, archived_at, created_at, updated_at")
    .eq("tenant_id", input.tenantId)
  query = input.archived
    ? query.not("archived_at", "is", null)
    : query.is("archived_at", null)
  if (input.cursor) query = query.lt("updated_at", input.cursor)

  const { data, error } = await query
    .order("updated_at", { ascending: false })
    .limit(limit + 1)
  if (error) {
    dbError("assistant_threads.list", error)
    return { items: [], nextCursor: null }
  }
  const rows = data ?? []
  const items = rows.slice(0, limit)
  const nextCursor =
    rows.length > limit ? (items[items.length - 1]?.updated_at ?? null) : null
  return { items, nextCursor }
}

/**
 * Últimas `limit` mensagens da thread, em ordem cronológica, com o resultado
 * dos cartões vindo de `assistant_tool_calls` (fonte da verdade).
 */
export async function loadMessages(
  supabase: Client,
  threadId: string,
  limit: number,
): Promise<UIMessage[]> {
  const { data, error } = await supabase
    .from("assistant_messages")
    .select("id, role, parts")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: false })
    .limit(limit)
  if (error) {
    dbError("assistant_messages.load", error)
    throw new Error("Não foi possível carregar a conversa.")
  }

  const rows = (data ?? []).slice().reverse()
  const assistantIds = rows
    .filter((row) => row.role === "assistant")
    .map((row) => row.id)
  const results = await loadToolCallResults(supabase, assistantIds)

  return rows.map((row) => {
    const parts = Array.isArray(row.parts) ? (row.parts as unknown[]) : []
    return {
      id: row.id,
      role: row.role as UIMessage["role"],
      parts: (row.role === "assistant"
        ? overlayToolCallResults(row.id, parts, results)
        : parts) as UIMessage["parts"],
    }
  })
}

/** Papel da mensagem com esse id nesta thread (null se não existir). */
export async function findMessageRole(
  supabase: Client,
  threadId: string,
  messageId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("assistant_messages")
    .select("role")
    .eq("thread_id", threadId)
    .eq("id", messageId)
    .maybeSingle()
  if (error) {
    dbError("assistant_messages.find", error)
    return null
  }
  return data?.role ?? null
}

export async function insertUserMessage(
  supabase: Client,
  input: { id: string; threadId: string; tenantId: string; parts: unknown[] },
): Promise<void> {
  const { error } = await supabase.from("assistant_messages").insert({
    id: input.id,
    thread_id: input.threadId,
    tenant_id: input.tenantId,
    role: "user",
    parts: input.parts as Json,
  })
  if (error) {
    dbError("assistant_messages.insert_user", error)
    throw new Error("Não foi possível salvar a mensagem.")
  }
}

/**
 * Grava a resposta do assistente por id: a continuação depois de um cartão
 * estende a mesma mensagem. Antes do upsert, o resultado dos cartões vem de
 * `assistant_tool_calls`, para nunca regredir um resultado já gravado.
 * As partes são compactadas para caber no limite (ver `compactAssistantParts`).
 * Devolve false se mesmo assim não gravou (tamanho ou erro do banco).
 */
export async function upsertAssistantMessage(
  supabase: Client,
  input: {
    id: string
    threadId: string
    tenantId: string
    parts: unknown[]
    model: string
  },
): Promise<boolean> {
  const results = await loadToolCallResults(supabase, [input.id])
  const overlaid = overlayToolCallResults(input.id, input.parts, results)
  // Nunca perde o turno por tamanho: encolhe leituras e texto antes de gravar.
  const parts = compactAssistantParts(overlaid, MAX_PARTS_BYTES)
  const size = partsSize(parts)
  if (size > MAX_PARTS_BYTES) {
    logger.error("assistant_messages.too_large", {
      thread_id: input.threadId,
      message_id: input.id,
      bytes: size,
    })
    return false
  }

  const { error } = await supabase.from("assistant_messages").upsert(
    {
      id: input.id,
      thread_id: input.threadId,
      tenant_id: input.tenantId,
      role: "assistant",
      parts: parts as Json,
      model: input.model,
    },
    { onConflict: "id" },
  )
  if (error) {
    // Só campos seguros: nunca o conteúdo da mensagem.
    logger.error("assistant_messages.upsert_failed", {
      thread_id: input.threadId,
      message_id: input.id,
      tenant_id: input.tenantId,
      code: error.code,
      parts: parts.length,
      bytes: size,
    })
    return false
  }
  return true
}

export async function touchThread(
  supabase: Client,
  threadId: string,
): Promise<void> {
  const { error } = await supabase
    .from("assistant_threads")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", threadId)
  if (error) dbError("assistant_threads.touch", error)
}
