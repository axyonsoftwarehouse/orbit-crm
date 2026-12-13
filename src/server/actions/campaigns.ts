"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { getUser } from "@/lib/auth"
import { buildCampaignEmailHtml, signUnsubscribeToken } from "@/lib/campaigns"
import { isCampaignSending, isSendableRecipient } from "@/lib/campaign-status"
import { renderCampaignText } from "@/lib/campaign-text"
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
import { getTenantSender } from "@/server/tenant-sender"

/** Intervalo entre envios, para respeitar o limite por segundo do Resend. */
const SEND_INTERVAL_MS = 500

/**
 * Quais destes e-mails se descadastraram. Filtra pelos destinatários (no máximo
 * 50) em vez de ler a lista toda, que a API corta em 1000 linhas. Quem chama
 * precisa parar se vier `error`: sem a lista, ninguém pode receber (LGPD).
 */
async function findUnsubscribed(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tenantId: string,
  emails: string[],
) {
  const { data, error } = await supabase
    .from("email_unsubscribes")
    .select("email")
    .eq("tenant_id", tenantId)
    .in("email", emails)
  return {
    error,
    emails: new Set((data ?? []).map((u) => u.email.trim().toLowerCase())),
  }
}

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

  const { data: leads, error: leadsError } = await supabase
    .from("leads")
    .select("id, name, company, email")
    .eq("tenant_id", active.tenantId)
    .is("deleted_at", null)
    .in("id", parsed.data.lead_ids)

  if (leadsError) return dbError("leads", leadsError, t("operationFailed"))

  const unsubscribed = await findUnsubscribed(
    supabase,
    active.tenantId,
    (leads ?? []).flatMap((l) => l.email?.trim().toLowerCase() || []),
  )
  if (unsubscribed.error) {
    return dbError(
      "email_unsubscribes",
      unsubscribed.error,
      t("operationFailed"),
    )
  }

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
    const isUnsub = unsubscribed.emails.has(email)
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
    .select("id, name, subject, body, status, updated_at")
    .eq("tenant_id", active.tenantId)
    .eq("id", campaignId)
    .maybeSingle()

  if (campErr) return dbError("email_campaigns", campErr, t("operationFailed"))
  if (!campaign) return { error: t("campaigns.notFound") }
  if (isCampaignSending(campaign)) {
    return { error: t("campaigns.stillSending") }
  }
  if (!env().RESEND_API_KEY) {
    return { error: t("campaigns.emailNotConfigured") }
  }

  const { data: allRecipients, error: recErr } = await supabase
    .from("email_campaign_recipients")
    .select("id, lead_id, email, name, company, status, error")
    .eq("tenant_id", active.tenantId)
    .eq("campaign_id", campaignId)
  if (recErr) {
    return dbError("email_campaign_recipients", recErr, t("operationFailed"))
  }

  const recipients = (allRecipients ?? []).filter(isSendableRecipient)
  // Um envio interrompido no fim pode não ter mais ninguém: só falta fechá-lo.
  if (recipients.length === 0 && campaign.status !== "sending") {
    return { error: t("campaigns.alreadySent") }
  }

  // Reserva atômica (versão lida acima) contra disparo duplicado: o trigger
  // muda updated_at a cada gravação, então só um clique consegue reservar.
  const { data: locked } = await supabase
    .from("email_campaigns")
    .update({ status: "sending" })
    .eq("tenant_id", active.tenantId)
    .eq("id", campaignId)
    .eq("status", campaign.status)
    .eq("updated_at", campaign.updated_at)
    .select("id")

  if (!locked?.length) {
    return { error: t("campaigns.stillSending") }
  }

  const unsubscribed = await findUnsubscribed(
    supabase,
    active.tenantId,
    recipients.map((r) => r.email.trim().toLowerCase()),
  )
  if (unsubscribed.error) {
    await supabase
      .from("email_campaigns")
      .update({ status: campaign.status === "sent" ? "sent" : "draft" })
      .eq("tenant_id", active.tenantId)
      .eq("id", campaignId)
    return dbError(
      "email_unsubscribes",
      unsubscribed.error,
      t("operationFailed"),
    )
  }
  const siteUrl = env().NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")
  const from = await getTenantSender(supabase, active.tenantId)

  let sent = 0
  let failed = 0
  let skipped = 0

  for (const r of recipients) {
    const email = r.email.trim().toLowerCase()
    if (unsubscribed.emails.has(email)) {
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

    if (sent + failed > 0) {
      await new Promise((resolve) => setTimeout(resolve, SEND_INTERVAL_MS))
    }
    const result = await sendEmail({
      to: email,
      subject: renderedSubject,
      html,
      from,
      // Ao retomar um envio interrompido, o Resend não entrega de novo.
      idempotencyKey: `campaign-${r.id}`,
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

  const anySent =
    sent > 0 || (allRecipients ?? []).some((r) => r.status === "sent")
  await supabase
    .from("email_campaigns")
    .update(
      failed > 0 && !anySent
        ? { status: "draft" }
        : { status: "sent", sent_at: new Date().toISOString() },
    )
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
