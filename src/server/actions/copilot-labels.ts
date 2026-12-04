"use server"

import { z } from "zod"
import { getUser } from "@/lib/auth"
import { dbError } from "@/lib/db-error"
import { createClient } from "@/lib/supabase/server"
import { getActiveMembership } from "@/lib/tenant"

export type CardLabels = {
  leadName: string | null
  statusName: string | null
}

const idSchema = z.string().uuid()

/**
 * Nomes que os cartões mostram (lead e etapa). Vêm do banco, com o client da
 * pessoa e o tenant ativo, nunca do modelo. Qualquer falha vira `null`.
 */
export async function getCardLabelsAction(input: {
  leadId?: string
  statusId?: string
}): Promise<CardLabels> {
  const empty: CardLabels = { leadName: null, statusName: null }
  const leadId = idSchema.safeParse(input?.leadId)
  const statusId = idSchema.safeParse(input?.statusId)
  if (!leadId.success && !statusId.success) return empty

  const active = await getActiveMembership()
  const user = active ? await getUser() : null
  if (!active || !user) return empty

  const supabase = await createClient()

  async function nameOf(
    table: "leads" | "lead_statuses",
    id: string,
  ): Promise<string | null> {
    let query = supabase
      .from(table)
      .select("name")
      .eq("id", id)
      .eq("tenant_id", active!.tenantId)
    if (table === "leads") query = query.is("deleted_at", null)
    const { data, error } = await query.maybeSingle()
    if (error) {
      dbError(`copilot.labels.${table}`, error)
      return null
    }
    return data?.name ?? null
  }

  const [leadName, statusName] = await Promise.all([
    leadId.success ? nameOf("leads", leadId.data) : null,
    statusId.success ? nameOf("lead_statuses", statusId.data) : null,
  ])
  return { leadName, statusName }
}
