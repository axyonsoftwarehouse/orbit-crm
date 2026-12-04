import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { dbError } from "@/lib/db-error"

export type CalendarEventValues = {
  title: string
  description: string | null
  /** Instante em UTC (ISO). */
  startAt: string
  endAt: string | null
  companyId: string | null
  projectId: string | null
}

/** Insere um compromisso já validado (ids conferidos por quem chama). */
export async function insertCalendarEvent(
  supabase: SupabaseClient<Database>,
  tenantId: string,
  userId: string | null,
  values: CalendarEventValues,
): Promise<{ id: string } | { error: string }> {
  const { data, error } = await supabase
    .from("calendar_events")
    .insert({
      tenant_id: tenantId,
      created_by: userId,
      title: values.title,
      description: values.description,
      start_at: values.startAt,
      end_at: values.endAt,
      company_id: values.companyId,
      project_id: values.projectId,
    })
    .select("id")
    .single()
  if (error || !data) return dbError("calendar", error)
  return { id: data.id }
}
