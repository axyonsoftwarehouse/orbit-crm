import { NextResponse } from "next/server"
import { z } from "zod"
import { getUser } from "@/lib/auth"
import { httpsEndpoint, pushKeys } from "@/lib/push/schema"
import { dbError } from "@/lib/db-error"
import { createAdminClient } from "@/lib/supabase/admin"

// Corpo enviado por `public/sw.js`: `{ old, new }` (toJSON das inscrições).
const bodySchema = z
  .object({
    old: z.object({ endpoint: httpsEndpoint }),
    new: z.object({ endpoint: httpsEndpoint, keys: pushKeys }),
  })
  .transform((b) => ({ oldEndpoint: b.old.endpoint, next: b.new }))

/**
 * `pushsubscriptionchange`: troca a inscrição antiga da própria pessoa pela
 * nova. Só toca a linha do usuário da sessão (cookie).
 */
export async function POST(request: Request) {
  const user = await getUser()
  if (!user)
    return NextResponse.json({ error: "unauthorized" }, { status: 401 })

  let json: unknown
  try {
    json = await request.json()
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 })
  }
  const parsed = bodySchema.safeParse(json)
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 })
  }

  const { oldEndpoint, next } = parsed.data
  const admin = createAdminClient()

  const { data: existing, error: selectError } = await admin
    .from("push_subscriptions")
    .select("id, user_agent")
    .eq("endpoint", oldEndpoint)
    .eq("user_id", user.id)
    .maybeSingle()
  if (selectError) {
    dbError("push.resubscribe_select", selectError)
    return NextResponse.json({ error: "server_error" }, { status: 500 })
  }
  // Sem inscrição antiga dele, não há o que trocar (nada de tocar em linha
  // alheia nem de criar inscrição sem passar pela action).
  if (!existing) return NextResponse.json({ ok: true })

  if (next.endpoint === oldEndpoint) {
    const { error } = await admin
      .from("push_subscriptions")
      .update({
        p256dh: next.keys.p256dh,
        auth: next.keys.auth,
        failure_count: 0,
      })
      .eq("id", existing.id)
    if (error) {
      dbError("push.resubscribe_update", error)
      return NextResponse.json({ error: "server_error" }, { status: 500 })
    }
    return NextResponse.json({ ok: true })
  }

  // Não atômico (upsert e depois delete): se o delete falhar sobra a linha antiga, que o serviço de push responde 410 e é limpa no próximo envio.
  // Endpoint novo: a linha nova (reatribuída a este usuário) substitui a antiga.
  const { error: upsertError } = await admin.from("push_subscriptions").upsert(
    {
      endpoint: next.endpoint,
      p256dh: next.keys.p256dh,
      auth: next.keys.auth,
      user_agent: existing.user_agent,
      user_id: user.id,
      failure_count: 0,
    },
    { onConflict: "endpoint" },
  )
  if (upsertError) {
    dbError("push.resubscribe_upsert", upsertError)
    return NextResponse.json({ error: "server_error" }, { status: 500 })
  }
  const { error: deleteError } = await admin
    .from("push_subscriptions")
    .delete()
    .eq("id", existing.id)
  if (deleteError) dbError("push.resubscribe_delete", deleteError)
  return NextResponse.json({ ok: true })
}
