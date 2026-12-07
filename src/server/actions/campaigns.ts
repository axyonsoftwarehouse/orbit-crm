"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { getUser } from "@/lib/auth"
import {
  buildCampaignEmailHtml,
  renderCampaignText,
  signUnsubscribeToken,
} from "@/lib/campaigns"
import { dbError } from "@/lib/db-error"
import { sendEmail } from "@/lib/email"
import { env } from "@/lib/env"
import { getActionI18n } from "@/lib/i18n/server-action"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import { createClient } from "@/lib/supabase/server"
import { getActiveMembership } from "@/lib/tenant"
import { createCampaignSchema } from "@/lib/validations/campaigns"
import { insertLeadActivity } from "@/server/leads/insert-activity"
import { isManager } from "@/server/permissions"

export type CampaignFormState = {
  error?: string
  success?: string
  campaignId?: string
}

export async function createCampaignAction(
  _prev: CampaignFormState | undefined,
  formData: FormData,
): Promise<CampaignFormState> {
  const { t, locale } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  const leadIds = formData.getAll("lead_ids").map(String).filter(Boolean)

  const parsed = createCampaignSchema.safeParse(
    {
      name: formData.get("name"),
      subject: formData.get("subject"),
      body: formData.get("body"),
      lead_ids: leadIds,
    },
    { error: zodErrorMap(locale) },
  )

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const supabase = await createClient()
  const user = await getUser()

  const [{ data: leads, error: leadsError }, { data: unsubs }] =
    await Promise.all([
      supabase
        .from("leads")
        .select("id, name, company, email")
        .eq("tenant_id", active.tenantId)
        .is("deleted_at", null)
        .in("id", parsed.data.lead_ids),
      supabase
        .from("email_unsubscribes")
        .select("email")
        .eq("tenant_id", active.tenantId),
    ])

  if (leadsError) return dbError("leads", leadsError, t("operationFailed"))

  const unsubSet = new Set(
    (unsubs ?? []).map((u) => u.email.trim().toLowerCase()),
  )

  // Deduplica por e-mail normalizado
  const seen = new Set<string>()
  const recipients: {
    lead_id: string
    email: string
    name: string
    company: string | null
    status: "pending" | "skipped"
    error: string | null
  }[] = []

  for (const lead of leads ?? []) {
    const email = lead.email?.trim().toLowerCase()
    if (!email || !email.includes("@") || seen.has(email)) continue
    seen.add(email)
    const isUnsub = unsubSet.has(email)
    recipients.push({
      lead_id: lead.id,
      email,
      name: lead.name,
      company: lead.company,
      status: isUnsub ? "skipped" : "pending",
      error: isUnsub ? "unsubscribed" : null,
    })
  }

  if (recipients.length === 0) {
    return { error: t("campaigns.noValidRecipients") }
  }

  const { data: campaign, error: insertError } = await supabase
    .from("email_campaigns")
    .insert({
      tenant_id: active.tenantId,
      name: parsed.data.name,
      subject: parsed.data.subject,
      body: parsed.data.body,
      status: "draft",
      created_by: user?.id ?? null,
    })
    .select("id")
    .single()

  if (insertError || !campaign) {
    return dbError("email_campaigns", insertError, t("operationFailed"))
  }

  const { error: recError } = await supabase
    .from("email_campaign_recipients")
    .insert(
      recipients.map((r) => ({
        tenant_id: active.tenantId,
        campaign_id: campaign.id,
        lead_id: r.lead_id,
        email: r.email,
        name: r.name,
        company: r.company,
        status: r.status,
        error: r.error,
      })),
    )

  if (recError) {
    return dbError("email_campaign_recipients", recError, t("operationFailed"))
  }

  revalidatePath("/app/campanhas")
  redirect(`/app/campanhas/${campaign.id}`)
}

export async function sendCampaignAction(campaignId: string): Promise<{
  error?: string
  sent?: number
  failed?: number
  skipped?: number
}> {
  const { t } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  const supabase = await createClient()
  const user = await getUser()

  const { data: campaign, error: campErr } = await supabase
    .from("email_campaigns")
    .select("id, name, subject, body, status")
    .eq("tenant_id", active.tenantId)
    .eq("id", campaignId)
    .maybeSingle()

  if (campErr) return dbError("email_campaigns", campErr, t("operationFailed"))
  if (!campaign) return { error: t("campaigns.notFound") }
  if (campaign.status === "sent") return { error: t("campaigns.alreadySent") }

  // Reserva atômica para evitar disparo duplicado por clique duplo
  const { data: locked } = await supabase
    .from("email_campaigns")
    .update({ status: "sending" })
    .eq("tenant_id", active.tenantId)
    .eq("id", campaignId)
    .eq("status", "draft")
    .select("id")

  if (!locked?.length) {
    return { error: t("campaigns.alreadySent") }
  }

  const [{ data: recipients }, { data: unsubs }] = await Promise.all([
    supabase
      .from("email_campaign_recipients")
      .select("id, lead_id, email, name, company, status")
      .eq("tenant_id", active.tenantId)
      .eq("campaign_id", campaignId)
      .eq("status", "pending"),
    supabase
      .from("email_unsubscribes")
      .select("email")
      .eq("tenant_id", active.tenantId),
  ])

  const unsubSet = new Set(
    (unsubs ?? []).map((u) => u.email.trim().toLowerCase()),
  )
  const siteUrl = env().NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")

  let sent = 0
  let failed = 0
  let skipped = 0

  for (const r of recipients ?? []) {
    const email = r.email.trim().toLowerCase()
    if (unsubSet.has(email)) {
      await supabase
        .from("email_campaign_recipients")
        .update({ status: "skipped", error: "unsubscribed" })
        .eq("id", r.id)
        .eq("tenant_id", active.tenantId)
      skipped += 1
      continue
    }

    const vars = { nome: r.name, empresa: r.company }
    const renderedSubject = renderCampaignText(campaign.subject, vars)
    const token = signUnsubscribeToken(active.tenantId, email)
    const unsubscribeUrl = `${siteUrl}/api/campaigns/unsubscribe?t=${encodeURIComponent(token)}`
    const html = buildCampaignEmailHtml(
      campaign.body,
      vars,
      unsubscribeUrl,
      t("campaigns.unsubscribeLink"),
    )

    const result = await sendEmail({
      to: email,
      subject: renderedSubject,
      html,
    })

    const status = result.sent ? "sent" : result.skipped ? "skipped" : "failed"

    await supabase.from("email_log").insert({
      tenant_id: active.tenantId,
      to_email: email,
      subject: renderedSubject,
      template_key: "campaign_cold_mail",
      status: result.sent ? "sent" : result.skipped ? "skipped" : "error",
      error: result.error ?? null,
    })

    await supabase
      .from("email_campaign_recipients")
      .update({
        status,
        error: result.error ?? (result.skipped ? "email_not_configured" : null),
        sent_at: result.sent ? new Date().toISOString() : null,
      })
      .eq("id", r.id)
      .eq("tenant_id", active.tenantId)

    if (result.sent) {
      sent += 1
      if (r.lead_id && user) {
        await insertLeadActivity(supabase, {
          tenantId: active.tenantId,
          leadId: r.lead_id,
          authorId: user.id,
          type: "email",
          description: `${campaign.name}: ${renderedSubject}`,
          nextStep: { next_step_at: null, next_step_note: null },
        })
      }
    } else if (result.skipped) {
      skipped += 1
    } else {
      failed += 1
    }
  }

  await supabase
    .from("email_campaigns")
    .update({ status: "sent", sent_at: new Date().toISOString() })
    .eq("tenant_id", active.tenantId)
    .eq("id", campaignId)

  revalidatePath("/app/campanhas")
  revalidatePath(`/app/campanhas/${campaignId}`)
  return { sent, failed, skipped }
}

export async function deleteCampaignAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) redirect("/app/campanhas")

  const id = String(formData.get("id") ?? "")
  if (!id) redirect("/app/campanhas")

  const supabase = await createClient()
  const user = await getUser()

  const { data: campaign } = await supabase
    .from("email_campaigns")
    .select("id, status, created_by")
    .eq("tenant_id", active.tenantId)
    .eq("id", id)
    .maybeSingle()

  if (!campaign) redirect("/app/campanhas")
  if (!isManager(active.role) && campaign.created_by !== user?.id) {
    redirect(`/app/campanhas/${id}`)
  }

  await supabase
    .from("email_campaigns")
    .delete()
    .eq("tenant_id", active.tenantId)
    .eq("id", id)

  revalidatePath("/app/campanhas")
  redirect("/app/campanhas")
}
