import { createClient } from "@/lib/supabase/server"

export type CampaignListItem = {
  id: string
  name: string
  subject: string
  status: string
  sent_at: string | null
  created_at: string
  total_recipients: number
  sent_count: number
  failed_count: number
  skipped_count: number
}

export type CampaignRecipientRow = {
  id: string
  lead_id: string | null
  email: string
  name: string
  company: string | null
  status: string
  error: string | null
  sent_at: string | null
}

export type CampaignDetail = {
  id: string
  name: string
  subject: string
  body: string
  status: string
  sent_at: string | null
  created_at: string
  created_by: string | null
  recipients: CampaignRecipientRow[]
}

export type LeadForCampaign = {
  id: string
  name: string
  company: string | null
  email: string
  status_id: string | null
  status_name: string | null
  unsubscribed: boolean
}

export async function listCampaigns(
  tenantId: string,
): Promise<CampaignListItem[]> {
  const supabase = await createClient()
  const { data: campaigns } = await supabase
    .from("email_campaigns")
    .select("id, name, subject, status, sent_at, created_at")
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: false })
    .limit(100)

  const list = campaigns ?? []
  if (list.length === 0) return []

  const ids = list.map((c) => c.id)
  const { data: recipients } = await supabase
    .from("email_campaign_recipients")
    .select("campaign_id, status")
    .eq("tenant_id", tenantId)
    .in("campaign_id", ids)

  const stats = new Map<
    string,
    { total: number; sent: number; failed: number; skipped: number }
  >()
  for (const r of recipients ?? []) {
    const s = stats.get(r.campaign_id) ?? {
      total: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
    }
    s.total += 1
    if (r.status === "sent") s.sent += 1
    else if (r.status === "failed") s.failed += 1
    else if (r.status === "skipped") s.skipped += 1
    stats.set(r.campaign_id, s)
  }

  return list.map((c) => {
    const s = stats.get(c.id) ?? {
      total: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
    }
    return {
      ...c,
      total_recipients: s.total,
      sent_count: s.sent,
      failed_count: s.failed,
      skipped_count: s.skipped,
    }
  })
}

export async function getCampaignDetail(
  tenantId: string,
  id: string,
): Promise<CampaignDetail | null> {
  const supabase = await createClient()
  const [{ data: campaign }, { data: recipients }] = await Promise.all([
    supabase
      .from("email_campaigns")
      .select(
        "id, name, subject, body, status, sent_at, created_at, created_by",
      )
      .eq("tenant_id", tenantId)
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("email_campaign_recipients")
      .select("id, lead_id, email, name, company, status, error, sent_at")
      .eq("tenant_id", tenantId)
      .eq("campaign_id", id)
      .order("name", { ascending: true }),
  ])

  if (!campaign) return null
  return {
    ...campaign,
    recipients: recipients ?? [],
  }
}

export async function listLeadsForCampaign(tenantId: string): Promise<{
  leads: LeadForCampaign[]
  statuses: { id: string; name: string }[]
}> {
  const supabase = await createClient()
  const [leadsRes, statusesRes, unsubsRes] = await Promise.all([
    supabase
      .from("leads")
      .select("id, name, company, email, status_id, status:lead_statuses(name)")
      .eq("tenant_id", tenantId)
      .eq("lost", false)
      .is("deleted_at", null)
      .not("email", "is", null)
      .order("created_at", { ascending: false })
      .limit(300),
    supabase
      .from("lead_statuses")
      .select("id, name")
      .eq("tenant_id", tenantId)
      .order("position", { ascending: true }),
    supabase
      .from("email_unsubscribes")
      .select("email")
      .eq("tenant_id", tenantId),
  ])

  const unsubSet = new Set(
    (unsubsRes.data ?? []).map((u) => u.email.trim().toLowerCase()),
  )

  const leads: LeadForCampaign[] = []
  for (const row of leadsRes.data ?? []) {
    const email = row.email?.trim()
    if (!email || !email.includes("@")) continue
    const statusObj = row.status as { name: string } | null
    leads.push({
      id: row.id,
      name: row.name,
      company: row.company,
      email,
      status_id: row.status_id,
      status_name: statusObj?.name ?? null,
      unsubscribed: unsubSet.has(email.toLowerCase()),
    })
  }

  return {
    leads,
    statuses: statusesRes.data ?? [],
  }
}
