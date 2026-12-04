"use server"

import { z } from "zod"
import { getUser } from "@/lib/auth"
import { dbError } from "@/lib/db-error"
import { buildPushPayload } from "@/lib/push/payload"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { getActiveMembership } from "@/lib/tenant"
import { getVapidConfig } from "@/server/push/config"
import { sendPushToUser } from "@/server/push/deliver"
import { allowPushTest } from "@/server/push/test-limit"

type Result = { ok: true } | { error: string }

const base64url = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9_-]+={0,2}$/)

const subscribeSchema = z.object({
  endpoint: z
    .string()
    .max(1000)
    .refine((value) => {
      try {
        return new URL(value).protocol === "https:"
      } catch {
        return false
      }
    }),
  keys: z.object({ p256dh: base64url, auth: base64url }),
  userAgent: z
    .string()
    .optional()
    .transform((value) => value?.slice(0, 200)),
})

export type PushSubscriptionInput = z.input<typeof subscribeSchema>

export async function subscribePushAction(
  input: PushSubscriptionInput,
): Promise<Result> {
  const parsed = subscribeSchema.safeParse(input)
  if (!parsed.success) return { error: "Inscrição inválida." }

  const user = await getUser()
  const active = user ? await getActiveMembership() : null
  if (!user || !active) return { error: "Sessão expirada. Entre novamente." }

  const { endpoint, keys, userAgent } = parsed.data
  // Upsert por endpoint com o cliente admin: se outra conta já usou este
  // navegador, a inscrição passa a ser de quem ativou por último.
  const admin = createAdminClient()
  const { error } = await admin.from("push_subscriptions").upsert(
    {
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      user_agent: userAgent ?? null,
      user_id: user.id,
      failure_count: 0,
    },
    { onConflict: "endpoint" },
  )
  if (error) return dbError("push.subscribe", error)
  return { ok: true }
}

export async function unsubscribePushAction(input: {
  endpoint: string
}): Promise<Result> {
  if (typeof input?.endpoint !== "string" || !input.endpoint) {
    return { error: "Inscrição inválida." }
  }
  const user = await getUser()
  if (!user) return { error: "Sessão expirada. Entre novamente." }

  const supabase = await createClient()
  const { error } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", input.endpoint)
    .eq("user_id", user.id)
  if (error) return dbError("push.unsubscribe", error)
  return { ok: true }
}

export async function removeDeviceAction(input: {
  id: string
}): Promise<Result> {
  if (typeof input?.id !== "string" || !input.id) {
    return { error: "Aparelho inválido." }
  }
  const user = await getUser()
  if (!user) return { error: "Sessão expirada. Entre novamente." }

  const supabase = await createClient()
  const { error } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("id", input.id)
    .eq("user_id", user.id)
  if (error) return dbError("push.remove_device", error)
  return { ok: true }
}

export async function sendTestPushAction(): Promise<
  { ok: true; sent: number } | { error: string }
> {
  const user = await getUser()
  if (!user) return { error: "Sessão expirada. Entre novamente." }
  if (!getVapidConfig())
    return { error: "Notificações indisponíveis no momento." }

  if (!allowPushTest(user.id)) {
    return { error: "Muitos testes seguidos. Aguarde um minuto." }
  }

  // Ignora o silêncio e a fila; não grava em `notifications`.
  const payload: ReturnType<typeof buildPushPayload> = {
    title: "Orbit: notificação de teste",
    body: "Se você está vendo isto, as notificações estão funcionando neste aparelho.",
    url: "/app/configuracoes?tab=notificacoes",
    tag: "test",
  }
  const { sent } = await sendPushToUser(createAdminClient(), user.id, payload)
  return { ok: true, sent }
}
