"use server"

import { dbError } from "@/lib/db-error"

import { revalidatePath } from "next/cache"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { TENANT_COOKIE } from "@/lib/constants"
import { getMemberships } from "@/lib/auth"
import { getActiveMembership } from "@/lib/tenant"
import { createClient } from "@/lib/supabase/server"
import { getActionI18n } from "@/lib/i18n/server-action"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import { tenantSettingsSchema } from "@/lib/validations/tenant"

export async function setActiveTenantAction(tenantId: string) {
  const memberships = await getMemberships()
  const allowed = memberships.some(
    (membership) => membership.tenant.id === tenantId,
  )

  if (!allowed) {
    const { t } = await getActionI18n()
    throw new Error(t("tenant.noAccess"))
  }

  const store = await cookies()
  store.set(TENANT_COOKIE, tenantId, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30,
  })

  redirect("/app")
}

export type TenantSettingsState =
  { error?: string; success?: string } | undefined

export async function updateWebToLeadAction(
  _prevState: TenantSettingsState,
  formData: FormData,
): Promise<TenantSettingsState> {
  const { t } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }
  if (!["owner", "admin"].includes(active.role)) {
    return { error: t("tenant.noPermission") }
  }

  const enabled = formData.get("web_to_lead_enabled") === "on"
  const sourceId = String(formData.get("web_to_lead_source_id") ?? "") || null

  const supabase = await createClient()
  const { error } = await supabase
    .from("tenants")
    .update({
      web_to_lead_enabled: enabled,
      web_to_lead_source_id: sourceId,
    })
    .eq("id", active.tenantId)

  if (error) return dbError("tenant", error, t("operationFailed"))

  revalidatePath("/app/configuracoes")
  return { success: t("tenant.settingsSaved") }
}

const MAX_LOGO_BYTES = 2 * 1024 * 1024

export async function updateTenantSettingsAction(
  _prevState: TenantSettingsState,
  formData: FormData,
): Promise<TenantSettingsState> {
  const { t, locale } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }
  if (!["owner", "admin"].includes(active.role)) {
    return { error: t("tenant.noPermission") }
  }

  const parsed = tenantSettingsSchema.safeParse(
    {
      name: formData.get("name"),
      primary_color: formData.get("primary_color") || undefined,
      currency: formData.get("currency") || undefined,
      invoice_prefix: formData.get("invoice_prefix") || undefined,
      estimate_prefix: formData.get("estimate_prefix") || undefined,
      ticket_prefix: formData.get("ticket_prefix") || undefined,
    },
    { error: zodErrorMap(locale) },
  )
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const supabase = await createClient()
  let logoUrl: string | undefined

  const logo = formData.get("logo")
  if (logo instanceof File && logo.size > 0) {
    if (logo.size > MAX_LOGO_BYTES) {
      return { error: t("tenant.logoTooLarge") }
    }
    if (!logo.type.startsWith("image/")) {
      return { error: t("tenant.imageFileRequired") }
    }

    const ext =
      (logo.name.split(".").pop() ?? "png")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "") || "png"
    const path = `${active.tenantId}/logo-${crypto.randomUUID()}.${ext}`

    const { error: uploadError } = await supabase.storage
      .from("branding")
      .upload(path, logo, { upsert: true, contentType: logo.type })

    if (uploadError)
      return dbError(
        "tenant.branding.upload",
        uploadError,
        t("tenant.logoUploadFailed"),
      )

    const { data } = supabase.storage.from("branding").getPublicUrl(path)
    logoUrl = data.publicUrl
  }

  const { error } = await supabase
    .from("tenants")
    .update({
      name: parsed.data.name,
      primary_color: parsed.data.primary_color,
      currency: parsed.data.currency,
      invoice_prefix: parsed.data.invoice_prefix,
      estimate_prefix: parsed.data.estimate_prefix,
      ticket_prefix: parsed.data.ticket_prefix,
      ...(logoUrl ? { logo_url: logoUrl } : {}),
    })
    .eq("id", active.tenantId)

  if (error) return dbError("tenant", error, t("operationFailed"))

  revalidatePath("/app", "layout")
  return { success: t("tenant.updated") }
}
