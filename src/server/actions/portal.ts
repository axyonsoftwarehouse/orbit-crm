"use server"

import { dbError } from "@/lib/db-error"
import { logger } from "@/lib/logger"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { translatorFor } from "@/i18n/config"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { getPortalContact } from "@/server/queries/portal"
import { checkPlanLimitWith } from "@/server/plan-limits"
import { resolvePublicLocale } from "@/server/public-locale"
import { isLoginRateLimited } from "@/server/rate-limit"
import { signInSchema } from "@/lib/validations/auth"
import {
  notifyStaffEstimateResponse,
  notifyStaffTicketOpened,
  notifyStaffTicketReply,
} from "@/server/portal-notifications"

export type PortalAuthState = { error?: string } | undefined

export async function portalSignInAction(
  _prevState: PortalAuthState,
  formData: FormData,
): Promise<PortalAuthState> {
  const t = await translatorFor(await resolvePublicLocale(), "portal.actions")
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  })

  if (!parsed.success) {
    return { error: t("invalidCredentialsInput") }
  }

  if (await isLoginRateLimited(parsed.data.email)) {
    return { error: t("tooManyAttempts") }
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword(parsed.data)

  if (error) return { error: t("invalidCredentials") }

  redirect("/portal")
}

export async function portalSignOutAction() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect("/portal/login")
}

export async function respondEstimateAction(formData: FormData) {
  const id = String(formData.get("id") ?? "")
  const accept = String(formData.get("accept") ?? "") === "1"
  if (!id) return

  const supabase = await createClient()
  const { error } = await supabase.rpc("client_respond_estimate", {
    p_estimate: id,
    p_accept: accept,
  })
  if (error) return

  await notifyStaffEstimateResponse({ estimateId: id, accepted: accept })

  revalidatePath("/portal/orcamentos")
  revalidatePath(`/portal/orcamentos/${id}`)
}

export type PortalTicketState = { error?: string } | undefined

export async function createPortalTicketAction(
  _prevState: PortalTicketState,
  formData: FormData,
): Promise<PortalTicketState> {
  const t = await translatorFor(await resolvePublicLocale(), "portal.actions")
  const contact = await getPortalContact()
  if (!contact) return { error: t("noPortalAccess") }

  const subject = String(formData.get("subject") ?? "").trim()
  const details = String(formData.get("details") ?? "").trim() || null
  const priority = Number(formData.get("priority") ?? 2)
  const type = Number(formData.get("type") ?? 3)

  if (subject.length < 3) return { error: t("subjectRequired") }

  const admin = createAdminClient()
  const limit = await checkPlanLimitWith(admin, contact.tenant_id, "tickets")
  if (!limit.ok) {
    // O cliente do portal não precisa saber do plano da agência.
    logger.warn("portal.ticket_plan_limit", { tenantId: contact.tenant_id })
    return { error: t("ticketLimitError") }
  }

  const supabase = await createClient()
  const { data: number, error: numberError } = await supabase.rpc(
    "next_document_number",
    { p_tenant: contact.tenant_id, p_kind: "ticket" },
  )
  if (numberError || number === null) {
    return dbError("portal.ticket.number", numberError, t("ticketNumberFailed"))
  }

  const { data: tenant } = await supabase
    .from("tenants")
    .select("ticket_prefix")
    .eq("id", contact.tenant_id)
    .maybeSingle()
  const prefix = tenant?.ticket_prefix ?? "TCK-"

  const { data: ticket, error } = await supabase
    .from("tickets")
    .insert({
      tenant_id: contact.tenant_id,
      number,
      formatted_number: `${prefix}${String(number).padStart(6, "0")}`,
      subject,
      details,
      status: 1,
      priority,
      type,
      company_id: contact.company_id,
      contact_id: contact.id,
      source: "portal",
    })
    .select("id")
    .single()

  if (error || !ticket) {
    return dbError("portal.ticket.create", error, t("ticketCreateFailed"))
  }

  if (contact.company_id) {
    await notifyStaffTicketOpened({
      tenantId: contact.tenant_id,
      companyId: contact.company_id,
      ticketId: ticket.id,
      details,
    })
  }

  revalidatePath("/portal/tickets")
  redirect(`/portal/tickets/${ticket.id}`)
}

export async function addPortalTicketReplyAction(formData: FormData) {
  const contact = await getPortalContact()
  if (!contact) return

  const ticketId = String(formData.get("ticket_id") ?? "")
  const body = String(formData.get("body") ?? "").trim()
  if (!ticketId || body.length < 1) return

  const supabase = await createClient()
  const { error } = await supabase.from("ticket_replies").insert({
    tenant_id: contact.tenant_id,
    ticket_id: ticketId,
    contact_id: contact.id,
    body,
    is_internal: false,
  })
  if (error) return

  if (contact.company_id) {
    await notifyStaffTicketReply({
      tenantId: contact.tenant_id,
      companyId: contact.company_id,
      ticketId,
      body,
    })
  }

  revalidatePath(`/portal/tickets/${ticketId}`)
}
