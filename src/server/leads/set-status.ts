import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { dbError } from "@/lib/db-error"

/** Muda a etapa do lead no tenant (`null` tira a etapa). */
export async function setLeadStatus(
  supabase: SupabaseClient<Database>,
  tenantId: string,
  leadId: string,
  statusId: string | null,
): Promise<{ ok: true } | { error: string }> {
  const { error } = await supabase
    .from("leads")
    .update({ status_id: statusId })
    .eq("id", leadId)
    .eq("tenant_id", tenantId)
  if (error) return dbError("leads.set_status", error)
  return { ok: true }
}
