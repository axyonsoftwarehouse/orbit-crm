import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { dbError } from "@/lib/db-error"
import type { LeadInput } from "@/lib/validations/leads"

/**
 * Insere um lead já validado. O limite do plano e os campos personalizados
 * ficam a cargo de quem chama (a ordem das checagens é da tela).
 */
export async function insertLead(
  supabase: SupabaseClient<Database>,
  tenantId: string,
  userId: string | null,
  input: LeadInput,
): Promise<{ id: string } | { error: string }> {
  const { data, error } = await supabase
    .from("leads")
    .insert({
      tenant_id: tenantId,
      created_by: userId,
      ...input,
      value: input.value ?? null,
    })
    .select("id")
    .single()
  if (error || !data) return dbError("leads", error)
  return { id: data.id }
}
