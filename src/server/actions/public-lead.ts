"use server"

import { translatorFor } from "@/i18n/config"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import { createAdminClient } from "@/lib/supabase/admin"
import { publicLeadSchema } from "@/lib/validations/public-lead"
import { checkPlanLimitWith } from "@/server/plan-limits"
import { resolvePublicLocale } from "@/server/public-locale"
import { getClientIp, isRateLimited } from "@/server/rate-limit"
import { logger } from "@/lib/logger"

export type PublicLeadState = { error?: string; success?: string } | undefined

const RATE_LIMIT = 5
const RATE_WINDOW_SECONDS = 60

export async function submitPublicLeadAction(
  _prevState: PublicLeadState,
  formData: FormData,
): Promise<PublicLeadState> {
  const locale = await resolvePublicLocale()
  const [tCommon, t] = await Promise.all([
    translatorFor(locale, "publicDocs.common"),
    translatorFor(locale, "publicDocs.webToLead"),
  ])

  const slug = String(formData.get("slug") ?? "").trim()
  if (!slug) return { error: t("invalidForm") }

  const ip = await getClientIp()
  if (await isRateLimited(`web-lead:${ip}`, RATE_LIMIT, RATE_WINDOW_SECONDS)) {
    return { error: tCommon("tooManyAttempts") }
  }

  // Honeypot: se preenchido, é bot — finge sucesso.
  const honeypot = String(formData.get("company_website") ?? "")
  if (honeypot.length > 0) {
    return { success: t("honeypotSuccess") }
  }

  const parsed = publicLeadSchema.safeParse(
    {
      name: formData.get("name"),
      email: String(formData.get("email") ?? "").trim() || undefined,
      phone: String(formData.get("phone") ?? "").trim() || undefined,
      message: String(formData.get("message") ?? "").trim() || undefined,
    },
    { error: zodErrorMap(locale) },
  )
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? tCommon("invalidData") }
  }

  const admin = createAdminClient()
  const { data: tenant } = await admin
    .from("tenants")
    .select("id, web_to_lead_enabled, web_to_lead_source_id")
    .eq("slug", slug)
    .maybeSingle()

  if (!tenant || !tenant.web_to_lead_enabled) {
    return { error: t("unavailable") }
  }

  const limit = await checkPlanLimitWith(admin, tenant.id, "leads")
  if (!limit.ok) {
    logger.warn("public-lead.plan_limit", { tenantId: tenant.id })
    return { error: t("unavailableNow") }
  }

  const { error } = await admin.from("leads").insert({
    tenant_id: tenant.id,
    name: parsed.data.name,
    email: parsed.data.email || null,
    phone: parsed.data.phone || null,
    description: parsed.data.message || null,
    source_id: tenant.web_to_lead_source_id ?? null,
  })

  if (error) {
    logger.error("public-lead.insert_failed", { error: error.message })
    return { error: t("sendError") }
  }

  return { success: t("success") }
}
