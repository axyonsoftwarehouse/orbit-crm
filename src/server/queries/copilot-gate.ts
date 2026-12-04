import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { assistantGlobalEnabled } from "@/lib/env"
import { getAssistantSettings } from "@/server/queries/assistant-settings"

/**
 * Copiloto ligado para o tenant: flag global (env) e, nas configurações do
 * tenant, o assistente (`enabled`) e o chat (`chat_enabled`).
 */
export async function isCopilotEnabled(
  tenantId: string,
  client?: SupabaseClient<Database>,
): Promise<boolean> {
  if (!assistantGlobalEnabled()) return false
  const settings = await getAssistantSettings(tenantId, client)
  return settings?.enabled === true && settings.chatEnabled === true
}
