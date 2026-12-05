import type { SupabaseClient } from "@supabase/supabase-js"
import { WebPushError, sendNotification } from "web-push"
import type { Database } from "@/lib/database.types"
import { logger } from "@/lib/logger"
import { buildPushPayload } from "@/lib/push/payload"
import { nextSendTime } from "@/lib/push/quiet-hours"
import { getVapidConfig, type VapidConfig } from "@/server/push/config"

type Admin = SupabaseClient<Database>

export type PushSender = (
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
) => Promise<{ statusCode: number }>

export type DeliverResult = {
  sent: number
  deferred: number
  failed: number
  dropped: number
  removedSubscriptions: number
}

/** Depois de 5 tentativas o item sai da fila (o aviso fica no sininho). */
const MAX_ATTEMPTS = 5
/** Inscrição com 10 falhas seguidas é apagada. */
const MAX_SUBSCRIPTION_FAILURES = 10
/** Recuo: `send_after = now + 10 min × attempts`. */
const BACKOFF_MS = 10 * 60_000
const CLAIM_LIMIT = 100
const PUSH_TTL_SECONDS = 86400

type DbError = { code?: string; message?: string } | null

/** Só campos seguros: nunca título, corpo ou endpoint. */
function logDb(context: string, error: DbError) {
  logger.error(`push.${context}`, {
    code: error?.code ?? null,
    error: error?.message ?? "unknown",
  })
}

/** Host do serviço de push (o endpoint completo identifica o aparelho). */
function endpointHost(endpoint: string): string {
  try {
    return new URL(endpoint).host
  } catch {
    return "invalid"
  }
}

/** Sender padrão: `web-push` com VAPID; erro HTTP vira `{ statusCode }`. */
export function createWebPushSender(config: VapidConfig): PushSender {
  return async (sub, payload) => {
    try {
      const response = await sendNotification(sub, payload, {
        TTL: PUSH_TTL_SECONDS,
        timeout: 10_000,
        vapidDetails: {
          subject: config.subject,
          publicKey: config.publicKey,
          privateKey: config.privateKey,
        },
      })
      return { statusCode: response.statusCode }
    } catch (error) {
      if (error instanceof WebPushError) return { statusCode: error.statusCode }
      throw error
    }
  }
}

type SendOutcome = {
  ok: boolean
  sent: number
  removed: number
  remaining: number
  lastStatus: number | null
}

/** Envia a todas as inscrições do usuário e mantém a saúde de cada uma. */
async function sendToSubscriptions(
  admin: Admin,
  userId: string,
  payload: string,
  sender: PushSender,
  now: Date,
): Promise<SendOutcome> {
  const { data: subs, error } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth, failure_count")
    .eq("user_id", userId)

  if (error) {
    logDb("subscriptions_select_failed", error)
    return { ok: false, sent: 0, removed: 0, remaining: 0, lastStatus: null }
  }

  let sent = 0
  let removed = 0
  let lastStatus: number | null = null

  for (const sub of subs ?? []) {
    const host = endpointHost(sub.endpoint)
    let statusCode = 0
    try {
      ;({ statusCode } = await sender(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        payload,
      ))
    } catch (err) {
      // Falha de rede/configuração: conta como falha, sem logar a mensagem
      // (pode conter o endpoint).
      logger.warn("push.send_threw", {
        host,
        error: err instanceof Error ? err.name : "unknown",
      })
    }

    if (statusCode >= 200 && statusCode < 300) {
      sent++
      const { error: updateError } = await admin
        .from("push_subscriptions")
        .update({ last_success_at: now.toISOString(), failure_count: 0 })
        .eq("id", sub.id)
      if (updateError) logDb("subscription_update_failed", updateError)
      continue
    }

    lastStatus = statusCode
    const failures = sub.failure_count + 1
    const gone = statusCode === 404 || statusCode === 410
    logger.warn("push.send_failed", { host, statusCode })

    if (gone || failures >= MAX_SUBSCRIPTION_FAILURES) {
      const { error: deleteError } = await admin
        .from("push_subscriptions")
        .delete()
        .eq("id", sub.id)
      if (deleteError) logDb("subscription_delete_failed", deleteError)
      else removed++
    } else {
      const { error: updateError } = await admin
        .from("push_subscriptions")
        .update({ failure_count: failures })
        .eq("id", sub.id)
      if (updateError) logDb("subscription_update_failed", updateError)
    }
  }

  return {
    ok: true,
    sent,
    removed,
    remaining: (subs?.length ?? 0) - removed,
    lastStatus,
  }
}

async function deleteItem(admin: Admin, id: string) {
  const { error } = await admin.from("push_queue").delete().eq("id", id)
  if (error) logDb("queue_delete_failed", error)
}

/**
 * Tentativa que não entregou: com `attempts >= 5` descarta; senão reagenda
 * com recuo e solta a reivindicação. Devolve qual contador somar.
 */
async function failItem(
  admin: Admin,
  item: { id: string; attempts: number },
  now: Date,
  lastError: string,
): Promise<"failed" | "dropped"> {
  if (item.attempts >= MAX_ATTEMPTS) {
    await deleteItem(admin, item.id)
    return "dropped"
  }
  const { error } = await admin
    .from("push_queue")
    .update({
      send_after: new Date(
        now.getTime() + BACKOFF_MS * item.attempts,
      ).toISOString(),
      claimed_at: null,
      last_error: lastError,
    })
    .eq("id", item.id)
  if (error) logDb("queue_update_failed", error)
  return "failed"
}

/**
 * Entrega os itens vencidos da fila. A reivindicação é sempre pela RPC
 * `claim_push_queue` (`for update skip locked`), então o `after()` e o cron
 * podem rodar ao mesmo tempo sem mandar o mesmo item duas vezes.
 */
export async function deliverDuePush(
  admin: Admin,
  opts: { userId?: string; now?: Date; sender?: PushSender } = {},
): Promise<DeliverResult> {
  const result: DeliverResult = {
    sent: 0,
    deferred: 0,
    failed: 0,
    dropped: 0,
    removedSubscriptions: 0,
  }

  // Sem VAPID nada é reivindicado: os itens ficam livres na fila, sem gastar
  // tentativa, até as chaves existirem.
  const config = getVapidConfig()
  if (!config) return result

  const sender = opts.sender ?? createWebPushSender(config)
  const now = opts.now ?? new Date()

  const { data: items, error: claimError } = await admin.rpc(
    "claim_push_queue",
    { p_user_id: opts.userId, p_limit: CLAIM_LIMIT },
  )
  if (claimError) {
    logDb("queue_claim_failed", claimError)
    return result
  }

  const zones = new Map<string, string | null>()

  for (const item of items ?? []) {
    try {
      const { data: notification, error: notificationError } = await admin
        .from("notifications")
        .select("id, title, body, url")
        .eq("id", item.notification_id)
        .maybeSingle()

      if (notificationError) {
        logDb("notification_select_failed", notificationError)
        result[await failItem(admin, item, now, "db")]++
        continue
      }
      if (!notification) {
        await deleteItem(admin, item.id)
        result.dropped++
        continue
      }

      if (!zones.has(item.user_id)) {
        const { data: profile, error: profileError } = await admin
          .from("profiles")
          .select("time_zone")
          .eq("id", item.user_id)
          .maybeSingle()
        // Sem perfil/fuso: nextSendTime usa America/Sao_Paulo.
        if (profileError) logDb("profile_select_failed", profileError)
        zones.set(item.user_id, profile?.time_zone ?? null)
      }

      // A regra vale no momento do envio, não no da criação do aviso.
      const later = nextSendTime(now, zones.get(item.user_id))
      if (later) {
        const { error } = await admin
          .from("push_queue")
          .update({
            send_after: later.toISOString(),
            claimed_at: null,
            attempts: item.attempts - 1,
          })
          .eq("id", item.id)
        if (error) logDb("queue_defer_failed", error)
        result.deferred++
        continue
      }

      const payload = JSON.stringify(buildPushPayload(notification))
      const outcome = await sendToSubscriptions(
        admin,
        item.user_id,
        payload,
        sender,
        now,
      )
      result.removedSubscriptions += outcome.removed

      if (!outcome.ok) {
        result[await failItem(admin, item, now, "db")]++
      } else if (outcome.sent > 0) {
        await deleteItem(admin, item.id)
        result.sent++
      } else if (outcome.remaining === 0) {
        await deleteItem(admin, item.id)
        result.dropped++
      } else {
        result[
          await failItem(admin, item, now, String(outcome.lastStatus ?? 0))
        ]++
      }
    } catch (err) {
      // Nunca derruba o lote; a reivindicação expira em 5 min e o cron tenta.
      logger.error("push.item_failed", {
        error: err instanceof Error ? err.name : "unknown",
      })
      result.failed++
    }
  }

  return result
}

/**
 * Envia um payload já montado a todas as inscrições do usuário (teste
 * manual). Ignora a fila e o horário de silêncio.
 */
export async function sendPushToUser(
  admin: Admin,
  userId: string,
  payload: ReturnType<typeof buildPushPayload>,
  opts: { now?: Date; sender?: PushSender } = {},
): Promise<{ sent: number; removed: number }> {
  const config = getVapidConfig()
  if (!config) return { sent: 0, removed: 0 }
  const outcome = await sendToSubscriptions(
    admin,
    userId,
    JSON.stringify(payload),
    opts.sender ?? createWebPushSender(config),
    opts.now ?? new Date(),
  )
  return { sent: outcome.sent, removed: outcome.removed }
}
