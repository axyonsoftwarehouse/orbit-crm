import type { SupabaseClient } from "@supabase/supabase-js"
import { after } from "next/server"
import { translatorFor, type Locale } from "@/i18n/config"
import { logger } from "@/lib/logger"
import { createAdminClient } from "@/lib/supabase/admin"
import { deliverDuePush } from "@/server/push/deliver"
import { getRecipientLocale } from "@/server/recipient-locale"

export type NotificationMessage = {
  key: string
  params?: Record<string, string | number>
}

export type CreateNotificationInput = {
  tenantId: string
  userId: string
  message: NotificationMessage
  /** Se já foi lido pelo chamador, evita outra ida a `profiles`. */
  locale?: Locale
  url?: string | null
  type?: string
}

/**
 * Cria a notificação no idioma do destinatário; devolve `false` (e loga) se o
 * insert falhar. Com sucesso, agenda o envio imediato do push daquele usuário.
 */
export async function createNotification(
  supabase: SupabaseClient,
  input: CreateNotificationInput,
): Promise<boolean> {
  const locale =
    input.locale ?? (await getRecipientLocale(supabase, input.userId))
  const t = await translatorFor(locale, "notifications")
  const params = input.message.params ?? {}
  const titleKey = `${input.message.key}.title`
  const bodyKey = `${input.message.key}.body`

  const title = t(titleKey as never, params as never)
  const rawBody = t.has(bodyKey as never)
    ? t(bodyKey as never, params as never)
    : ""
  const body = rawBody.trim() ? rawBody : null

  const { error } = await supabase.from("notifications").insert({
    tenant_id: input.tenantId,
    user_id: input.userId,
    title,
    body,
    url: input.url ?? null,
    type: input.type ?? "info",
  })

  if (error) {
    logger.error("notifications.insert_failed", {
      type: input.type ?? "info",
      error: error.message,
    })
    return false
  }

  schedulePush(input.userId)
  return true
}

/**
 * Envio imediato do push depois da resposta. Fora de um request (cron,
 * scripts) o `after` lança: ignora e deixa o cron de 10 minutos entregar.
 */
function schedulePush(userId: string) {
  try {
    after(async () => {
      try {
        await deliverDuePush(createAdminClient(), { userId })
      } catch (err) {
        logger.warn("push.immediate_failed", {
          error: err instanceof Error ? err.message : "unknown",
        })
      }
    })
  } catch {
    // Sem request scope: o cron entrega.
  }
}
