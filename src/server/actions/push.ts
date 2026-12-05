"use server"

import { revalidatePath } from "next/cache"
import { getTranslations } from "next-intl/server"
import { z } from "zod"
import { getUser } from "@/lib/auth"
import { dbError } from "@/lib/db-error"
import { httpsEndpoint, pushKeys } from "@/lib/push/schema"
import { buildPushPayload } from "@/lib/push/payload"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { getActiveMembership } from "@/lib/tenant"
import { getVapidConfig } from "@/server/push/config"
import { sendPushToUser } from "@/server/push/deliver"
import { allowPushTest } from "@/server/push/test-limit"

type Result = { ok: true } | { error: string }

const subscribeSchema = z.object({
  endpoint: httpsEndpoint,
  keys: pushKeys,
  userAgent: z
    .string()
    .optional()
    .transform((value) => value?.slice(0, 200)),
})

export type PushSubscriptionInput = z.input<typeof subscribeSchema>

export async function subscribePushAction(
  input: PushSubscriptionInput,
): Promise<Result> {
  const t = await getTranslations("settings.push.errors")
  const parsed = subscribeSchema.safeParse(input)
  if (!parsed.success) return { error: t("invalidSubscription") }

  const user = await getUser()
  const active = user ? await getActiveMembership() : null
  if (!user || !active) return { error: t("sessionExpired") }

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
  revalidatePath("/app/configuracoes")
  return { ok: true }
}

export async function unsubscribePushAction(input: {
  endpoint: string
}): Promise<Result> {
  const t = await getTranslations("settings.push.errors")
  if (typeof input?.endpoint !== "string" || !input.endpoint) {
    return { error: t("invalidSubscription") }
  }
  const user = await getUser()
  if (!user) return { error: t("sessionExpired") }

  const supabase = await createClient()
  const { error } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", input.endpoint)
    .eq("user_id", user.id)
  if (error) return dbError("push.unsubscribe", error)
  revalidatePath("/app/configuracoes")
  return { ok: true }
}

export async function removeDeviceAction(input: {
  id: string
}): Promise<Result> {
  const t = await getTranslations("settings.push.errors")
  if (typeof input?.id !== "string" || !input.id) {
    return { error: t("invalidDevice") }
  }
  const user = await getUser()
  if (!user) return { error: t("sessionExpired") }

  const supabase = await createClient()
  const { error } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("id", input.id)
    .eq("user_id", user.id)
  if (error) return dbError("push.remove_device", error)
  revalidatePath("/app/configuracoes")
  return { ok: true }
}

export async function sendTestPushAction(): Promise<
  { ok: true; sent: number } | { error: string }
> {
  const t = await getTranslations("settings.push.errors")
  const tp = await getTranslations("settings.push")
  const user = await getUser()
  if (!user) return { error: t("sessionExpired") }
  if (!getVapidConfig()) return { error: tp("status.unavailable") }

  if (!allowPushTest(user.id)) {
    return { error: t("tooManyTests") }
  }

  // Ignora o silêncio e a fila; não grava em `notifications`.
  const payload: ReturnType<typeof buildPushPayload> = {
    title: t("testTitle"),
    body: t("testBody"),
    url: "/app/configuracoes?tab=notificacoes",
    tag: "test",
  }
  const { sent } = await sendPushToUser(createAdminClient(), user.id, payload)
  return { ok: true, sent }
}
