"use server"

import { dbError } from "@/lib/db-error"

import { revalidatePath } from "next/cache"
import { getLocale, getTranslations } from "next-intl/server"
import { createClient } from "@/lib/supabase/server"
import { getUser } from "@/lib/auth"
import { getActiveMembership } from "@/lib/tenant"
import type { Locale } from "@/i18n/config"
import {
  isSupportedLocale,
  resolveClientLocale,
} from "@/lib/i18n/client-locale"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import { contactSchema } from "@/lib/validations/clients"
import { sendTenantEmail } from "@/server/email"
import { getBaseUrl } from "@/server/base-url"

export type ContactFormState = { error?: string; success?: string } | undefined

function parseContact(formData: FormData, locale: Locale) {
  return contactSchema.safeParse(
    {
      first_name: formData.get("first_name"),
      last_name: formData.get("last_name") || undefined,
      email: formData.get("email") || "",
      phone: formData.get("phone") || undefined,
      title: formData.get("title") || undefined,
      locale: formData.get("locale") ?? "",
      is_primary: formData.get("is_primary") === "on",
    },
    { error: zodErrorMap(locale) },
  )
}

export async function createContactAction(
  _prevState: ContactFormState,
  formData: FormData,
): Promise<ContactFormState> {
  const [t, localeName] = await Promise.all([
    getTranslations("clients.actions"),
    getLocale(),
  ])
  const locale = localeName as Locale
  const active = await getActiveMembership()
  if (!active) return { error: t("noTenant") }

  const companyId = String(formData.get("company_id") ?? "")
  if (!companyId) return { error: t("invalidClient") }

  const parsed = parseContact(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const user = await getUser()
  const supabase = await createClient()
  const { error } = await supabase.from("contacts").insert({
    tenant_id: active.tenantId,
    company_id: companyId,
    created_by: user?.id,
    ...parsed.data,
  })

  if (error) return dbError("contacts", error)

  revalidatePath(`/app/clientes/${companyId}`)
  return { success: t("contactCreated") }
}

export async function updateContactAction(
  _prevState: ContactFormState,
  formData: FormData,
): Promise<ContactFormState> {
  const [t, localeName] = await Promise.all([
    getTranslations("clients.actions"),
    getLocale(),
  ])
  const locale = localeName as Locale
  const active = await getActiveMembership()
  if (!active) return { error: t("noTenant") }

  const id = String(formData.get("id") ?? "")
  const companyId = String(formData.get("company_id") ?? "")
  if (!id || !companyId) return { error: t("invalidContact") }

  const parsed = parseContact(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from("contacts")
    .update(parsed.data)
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  if (error) return dbError("contacts", error)

  revalidatePath(`/app/clientes/${companyId}`)
  return { success: t("contactUpdated") }
}

export async function deleteContactAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) return

  const id = String(formData.get("id") ?? "")
  const companyId = String(formData.get("company_id") ?? "")

  const supabase = await createClient()
  await supabase
    .from("contacts")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  if (companyId) revalidatePath(`/app/clientes/${companyId}`)
}

export type InviteContactState =
  { error?: string; success?: string; inviteLink?: string } | undefined

/**
 * Convida o contato para o portal: cria um convite de uso único e manda o
 * link por e-mail. O cliente define a própria senha ao aceitar
 * (`/portal/convite/<token>`). Um convite novo substitui o pendente.
 */
export async function inviteContactToPortalAction(
  _prevState: InviteContactState,
  formData: FormData,
): Promise<InviteContactState> {
  const t = await getTranslations("clients.actions")
  const active = await getActiveMembership()
  if (!active) return { error: t("noTenant") }
  if (!["owner", "admin"].includes(active.role)) {
    return { error: t("noPortalPermission") }
  }

  const contactId = String(formData.get("contact_id") ?? "")
  const companyId = String(formData.get("company_id") ?? "")
  if (!contactId) return { error: t("contactNotFound") }

  const supabase = await createClient()
  const { data: contact } = await supabase
    .from("contacts")
    .select(
      "id, email, first_name, last_name, user_id, locale, company:companies(locale)",
    )
    .eq("id", contactId)
    .eq("tenant_id", active.tenantId)
    .is("deleted_at", null)
    .maybeSingle()

  if (!contact) return { error: t("contactNotFound") }
  if (!contact.email) {
    return { error: t("contactNoEmail") }
  }
  if (contact.user_id) {
    return { error: t("contactHasAccess") }
  }

  const companyRow = Array.isArray(contact.company)
    ? contact.company[0]
    : contact.company
  const requestedLocale = formData.get("locale")
  const inviteLocale: Locale = isSupportedLocale(requestedLocale)
    ? requestedLocale
    : resolveClientLocale({
        contactLocale: contact.locale,
        companyLocale: companyRow?.locale,
      })

  const { error: revokeError } = await supabase
    .from("portal_invitations")
    .delete()
    .eq("tenant_id", active.tenantId)
    .eq("contact_id", contact.id)
    .is("accepted_at", null)
  if (revokeError) return dbError("contacts.portal_invite.revoke", revokeError)

  const user = await getUser()
  const email = contact.email.trim().toLowerCase()
  const { data: invitation, error } = await supabase
    .from("portal_invitations")
    .insert({
      tenant_id: active.tenantId,
      contact_id: contact.id,
      email,
      locale: inviteLocale,
      invited_by: user?.id ?? null,
    })
    .select("token")
    .single()

  if (error || !invitation) {
    return dbError("contacts.portal_invite", error, t("portalInviteFailed"))
  }

  const link = `${await getBaseUrl()}/portal/convite/${invitation.token}`
  const result = await sendTenantEmail(supabase, {
    tenantId: active.tenantId,
    templateKey: "portal_invite",
    to: email,
    locale: inviteLocale,
    vars: {
      tenant: active.tenant.name,
      name: contact.first_name,
      link,
    },
  })

  if (companyId) revalidatePath(`/app/clientes/${companyId}`)
  return {
    success: result.sent
      ? t("portalInviteSent", { email })
      : t("portalInviteCreated"),
    inviteLink: link,
  }
}
