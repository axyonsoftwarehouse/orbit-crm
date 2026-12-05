import type { SupabaseClient } from "@supabase/supabase-js"
import { after } from "next/server"
import { logger } from "@/lib/logger"
import { createAdminClient } from "@/lib/supabase/admin"
import { deliverDuePush } from "@/server/push/deliver"

export type CreateNotificationInput = {
  tenantId: string
  userId: string
  title: string
  body?: string | null
  url?: string | null
  type?: string
}

/**
 * Cria a notificação; devolve `false` (e loga) se o insert falhar. Com
 * sucesso, agenda o envio imediato do push daquele usuário.
 */
export async function createNotification(
  supabase: SupabaseClient,
  input: CreateNotificationInput,
): Promise<boolean> {
  const { error } = await supabase.from("notifications").insert({
    tenant_id: input.tenantId,
    user_id: input.userId,
    title: input.title,
    body: input.body ?? null,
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
