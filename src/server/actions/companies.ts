"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { getLocale, getTranslations } from "next-intl/server"
import { createClient } from "@/lib/supabase/server"
import { getUser } from "@/lib/auth"
import { getActiveMembership } from "@/lib/tenant"
import type { Locale } from "@/i18n/config"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import { companySchema } from "@/lib/validations/clients"
import { saveCustomFieldValues } from "@/server/custom-fields"
import { checkPlanLimit } from "@/server/plan-limits"
import { isManager } from "@/server/permissions"
import { dbError } from "@/lib/db-error"

export type CompanyFormState = { error?: string; success?: string } | undefined

function parseCompany(formData: FormData, locale: Locale) {
  return companySchema.safeParse(
    {
      name: formData.get("name"),
      vat: formData.get("vat") || undefined,
      phone: formData.get("phone") || undefined,
      website: formData.get("website") || undefined,
      address: formData.get("address") || undefined,
      city: formData.get("city") || undefined,
      state: formData.get("state") || undefined,
      zip: formData.get("zip") || undefined,
      country: formData.get("country") || undefined,
      locale: formData.get("locale") || undefined,
      notes: formData.get("notes") || undefined,
    },
    { error: zodErrorMap(locale) },
  )
}

export async function createCompanyAction(
  _prevState: CompanyFormState,
  formData: FormData,
): Promise<CompanyFormState> {
  const [t, localeName] = await Promise.all([
    getTranslations("clients.actions"),
    getLocale(),
  ])
  const locale = localeName as Locale
  const active = await getActiveMembership()
  if (!active) return { error: t("noTenant") }

  const limit = await checkPlanLimit(active.tenantId, "clients")
  if (!limit.ok) return { error: limit.message ?? t("planLimit") }

  const parsed = parseCompany(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const user = await getUser()
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("companies")
    .insert({
      tenant_id: active.tenantId,
      created_by: user?.id,
      ...parsed.data,
    })
    .select("id")
    .single()

  if (error) return dbError("companies", error)

  await saveCustomFieldValues(
    supabase,
    active.tenantId,
    "company",
    data.id,
    formData,
  )

  revalidatePath("/app/clientes")
  return { success: t("created") }
}

export async function updateCompanyAction(
  _prevState: CompanyFormState,
  formData: FormData,
): Promise<CompanyFormState> {
  const [t, localeName] = await Promise.all([
    getTranslations("clients.actions"),
    getLocale(),
  ])
  const locale = localeName as Locale
  const active = await getActiveMembership()
  if (!active) return { error: t("noTenant") }

  const id = String(formData.get("id") ?? "")
  if (!id) return { error: t("invalidClient") }

  const parsed = parseCompany(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from("companies")
    .update(parsed.data)
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  if (error) return dbError("companies", error)

  await saveCustomFieldValues(
    supabase,
    active.tenantId,
    "company",
    id,
    formData,
  )

  revalidatePath("/app/clientes")
  revalidatePath(`/app/clientes/${id}`)
  return { success: t("updated") }
}

export async function deleteCompanyAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) redirect("/app")
  if (!isManager(active.role)) redirect("/app/clientes")

  const id = String(formData.get("id") ?? "")
  const supabase = await createClient()
  await supabase
    .from("companies")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  revalidatePath("/app/clientes")
  redirect("/app/clientes")
}
