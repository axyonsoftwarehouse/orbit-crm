"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { getUser } from "@/lib/auth"
import { dbError } from "@/lib/db-error"
import { createClient } from "@/lib/supabase/server"
import { getActiveMembership } from "@/lib/tenant"
import { isCopilotEnabled } from "@/server/queries/copilot-gate"

export type ThreadActionResult = { ok: true } | { ok: false; error: string }

const TITLE_MAX = 120
const idSchema = z.string().uuid()
const titleSchema = z
  .string()
  .trim()
  .min(1, "Informe um título.")
  .max(TITLE_MAX, `O título aceita até ${TITLE_MAX} caracteres.`)

const FAILED = "Não foi possível concluir a operação. Tente novamente."
const NOT_FOUND = "Conversa não encontrada."

const fail = (error: string): ThreadActionResult => ({ ok: false, error })

/**
 * Sessão, tenant ativo e gate do Copiloto, relidos a cada chamada. A
 * operação em si roda sob RLS (só as conversas do próprio usuário).
 */
type ThreadContext =
  | { ok: false; error: string }
  | {
      ok: true
      supabase: Awaited<ReturnType<typeof createClient>>
      tenantId: string
    }

async function threadContext(threadId: unknown): Promise<ThreadContext> {
  if (!idSchema.safeParse(threadId).success)
    return { ok: false, error: NOT_FOUND }
  const user = await getUser()
  if (!user) return { ok: false, error: "Sessão expirada. Entre novamente." }
  const membership = await getActiveMembership()
  if (!membership) return { ok: false, error: "Nenhuma empresa ativa." }
  const supabase = await createClient()
  if (!(await isCopilotEnabled(membership.tenantId, supabase))) {
    return { ok: false, error: "O assistente não está disponível." }
  }
  return { ok: true, supabase, tenantId: membership.tenantId }
}

type Mutation = {
  data: { id: string }[] | null
  error: { message: string } | null
}

function finish(context: string, result: Mutation): ThreadActionResult {
  if (result.error) return fail(dbError(context, result.error, FAILED).error)
  // RLS filtra em silêncio: zero linhas = não existe ou não é do usuário.
  if (!result.data || result.data.length === 0) return fail(NOT_FOUND)
  revalidatePath("/app/assistente", "layout")
  return { ok: true }
}

export async function renameThreadAction(
  threadId: string,
  title: string,
): Promise<ThreadActionResult> {
  const parsed = titleSchema.safeParse(title)
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Título inválido.")
  }
  const ctx = await threadContext(threadId)
  if (!ctx.ok) return fail(ctx.error)

  const result = await ctx.supabase
    .from("assistant_threads")
    .update({ title: parsed.data })
    .eq("id", threadId)
    .eq("tenant_id", ctx.tenantId)
    .select("id")
  return finish("assistant_threads.rename", result)
}

export async function archiveThreadAction(
  threadId: string,
  archived: boolean,
): Promise<ThreadActionResult> {
  const ctx = await threadContext(threadId)
  if (!ctx.ok) return fail(ctx.error)

  const result = await ctx.supabase
    .from("assistant_threads")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", threadId)
    .eq("tenant_id", ctx.tenantId)
    .select("id")
  return finish("assistant_threads.archive", result)
}

export async function deleteThreadAction(
  threadId: string,
): Promise<ThreadActionResult> {
  const ctx = await threadContext(threadId)
  if (!ctx.ok) return fail(ctx.error)

  const result = await ctx.supabase
    .from("assistant_threads")
    .delete()
    .eq("id", threadId)
    .eq("tenant_id", ctx.tenantId)
    .select("id")
  return finish("assistant_threads.delete", result)
}
