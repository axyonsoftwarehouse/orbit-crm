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

export type SocialPostCardLabels = {
  companyName: string | null
  accountNames: string[]
  assetName: string | null
}

export async function getSocialPostCardLabelsAction(input: {
  companyId?: string
  targetIds?: string[]
  brandAssetId?: string
}): Promise<SocialPostCardLabels> {
  const empty: SocialPostCardLabels = {
    companyName: null,
    accountNames: [],
    assetName: null,
  }
  const companyId = idSchema.safeParse(input?.companyId)
  const assetId = idSchema.safeParse(input?.brandAssetId)
  const targetIds = (input?.targetIds ?? []).filter(
    (id) => idSchema.safeParse(id).success,
  )
  if (!companyId.success && !assetId.success && targetIds.length === 0) {
    return empty
  }

  const active = await getActiveMembership()
  const user = active ? await getUser() : null
  if (!active || !user) return empty

  const supabase = await createClient()

  const [companyRes, accountsRes, assetRes] = await Promise.all([
    companyId.success
      ? supabase
          .from("companies")
          .select("name")
          .eq("id", companyId.data)
          .eq("tenant_id", active.tenantId)
          .is("deleted_at", null)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    targetIds.length > 0
      ? supabase
          .from("social_accounts")
          .select("display_name, provider")
          .eq("tenant_id", active.tenantId)
          .is("deleted_at", null)
          .in("id", targetIds)
      : Promise.resolve({ data: [], error: null }),
    assetId.success
      ? supabase
          .from("company_brand_assets")
          .select("file_name")
          .eq("id", assetId.data)
          .eq("tenant_id", active.tenantId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])

  return {
    companyName: companyRes.data?.name ?? null,
    accountNames: (accountsRes.data ?? []).map(
      (a) => `${a.display_name} (${a.provider})`,
    ),
    assetName: assetRes.data?.file_name ?? null,
  }
}
