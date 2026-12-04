import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { dbError } from "@/lib/db-error"
import type { LeadActivityType, NextStepValues } from "@/lib/lead-activity"

/**
 * Registra uma atividade no lead (já conferido no tenant). Um próximo passo
 * novo substitui o que estava em aberto.
 */
export async function insertLeadActivity(
  supabase: SupabaseClient<Database>,
  input: {
    tenantId: string
    leadId: string
    authorId: string | null
    type: LeadActivityType
    description: string
    nextStep: NextStepValues
  },
): Promise<{ ok: true } | { error: string }> {
  if (input.nextStep.next_step_at) {
    const { error: closeError } = await supabase
      .from("lead_activities")
      .update({ next_step_done_at: new Date().toISOString() })
      .eq("tenant_id", input.tenantId)
      .eq("lead_id", input.leadId)
      .not("next_step_at", "is", null)
      .is("next_step_done_at", null)
    if (closeError) return dbError("lead_activity.close_next_step", closeError)
  }

  const { error } = await supabase.from("lead_activities").insert({
    tenant_id: input.tenantId,
    lead_id: input.leadId,
    author_id: input.authorId,
    type: input.type,
    description: input.description,
    ...input.nextStep,
  })
  if (error) return dbError("lead_activity.insert", error)
  return { ok: true }
}
