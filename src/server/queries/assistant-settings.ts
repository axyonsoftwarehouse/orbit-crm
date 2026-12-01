import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { assistantGlobalEnabled } from "@/lib/env"
import { createClient } from "@/lib/supabase/server"

export type AssistantSettings = {
  tenantId: string
  enabled: boolean
  briefingEnabled: boolean
  chatEnabled: boolean
  autonomyEnabled: boolean
}

type AssistantSettingsRow = {
  tenant_id: string
  enabled: boolean
  briefing_enabled: boolean
  chat_enabled: boolean
  autonomy_enabled: boolean
}

export async function getAssistantSettings(
  tenantId: string,
  client?: SupabaseClient<Database>,
): Promise<AssistantSettings | null> {
  const supabase = client ?? (await createClient())
  const { data, error } = await supabase
    .from("assistant_settings")
    .select(
      "tenant_id, enabled, briefing_enabled, chat_enabled, autonomy_enabled",
    )
    .eq("tenant_id", tenantId)
    .maybeSingle()

  if (error || !data) return null

  const row = data as AssistantSettingsRow
  return {
    tenantId: row.tenant_id,
    enabled: row.enabled,
    briefingEnabled: row.briefing_enabled,
    chatEnabled: row.chat_enabled,
    autonomyEnabled: row.autonomy_enabled,
  }
}

export async function isAssistantEnabled(
  tenantId: string,
  client?: SupabaseClient<Database>,
): Promise<boolean> {
  if (!assistantGlobalEnabled()) return false
  return (await getAssistantSettings(tenantId, client))?.enabled === true
}
