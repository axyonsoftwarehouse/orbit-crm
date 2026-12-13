"use server"

import { dbError } from "@/lib/db-error"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { getProfile, getUser } from "@/lib/auth"
import {
  DEFAULT_DEPARTMENTS,
  DEFAULT_LEAD_SOURCES,
  DEFAULT_LEAD_STATUSES,
} from "@/lib/leads-defaults"
import type { Locale } from "@/i18n/config"
import { getActionI18n } from "@/lib/i18n/server-action"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import { createTenantSchema, tenantSenderSchema } from "@/lib/validations/auth"
import { planSchema } from "@/lib/validations/plan"
import { PLAN_LIMIT_FIELDS } from "@/lib/constants"

export type CreateTenantState = { error?: string; success?: string } | undefined
export type UpdateTenantState = { error?: string; success?: string } | undefined

export async function updateTenantAction(
  _prevState: UpdateTenantState,
  formData: FormData,
): Promise<UpdateTenantState> {
  const { t, locale } = await getActionI18n()
  const profile = await getProfile()
  if (!profile?.is_super_admin) {
    return { error: t("platform.onlySuperAdminEdit") }
  }

  const id = String(formData.get("id") ?? "")
  if (!id) return { error: t("platform.invalidTenant") }

  const parsed = createTenantSchema.safeParse(
    {
      name: formData.get("name"),
      slug: formData.get("slug") || undefined,
    },
    { error: zodErrorMap(locale) },
  )
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const sender = tenantSenderSchema.safeParse(
    {
      emailFromName: formData.get("email_from_name") ?? "",
      emailFromAddress: formData.get("email_from_address") ?? "",
    },
    { error: zodErrorMap(locale) },
  )
  if (!sender.success) {
    return { error: sender.error.issues[0]?.message ?? t("invalidData") }
  }

  const slug = parsed.data.slug ?? slugify(parsed.data.name)
  const supabase = await createClient()
  const { error } = await supabase
    .from("tenants")
    .update({
      name: parsed.data.name,
      slug,
      email_from_name: sender.data.emailFromName,
      email_from_address: sender.data.emailFromAddress?.toLowerCase() ?? null,
    })
    .eq("id", id)

  if (error) {
    if (error.code === "23505") {
      return { error: t("platform.slugInUse") }
    }
    return dbError(
      "platform.update_tenant",
      error,
      t("platform.updateTenantFailed"),
    )
  }

  revalidatePath("/plataforma")
  revalidatePath("/app", "layout")
  return { success: t("platform.tenantUpdated") }
}

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
}

export async function createTenantAction(
  _prevState: CreateTenantState,
  formData: FormData,
): Promise<CreateTenantState> {
  const { t, locale } = await getActionI18n()
  const profile = await getProfile()
  if (!profile?.is_super_admin) {
    return { error: t("platform.onlySuperAdminCreate") }
  }

  const parsed = createTenantSchema.safeParse(
    {
      name: formData.get("name"),
      slug: formData.get("slug") || undefined,
    },
    { error: zodErrorMap(locale) },
  )

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const slug = parsed.data.slug ?? slugify(parsed.data.name)
  const supabase = await createClient()

  const { data: tenant, error } = await supabase
    .from("tenants")
    .insert({ name: parsed.data.name, slug })
    .select("id")
    .single()

  if (error || !tenant) {
    return dbError(
      "platform.create_tenant",
      error,
      t("platform.createTenantFailed"),
    )
  }

  const user = await getUser()
  if (user) {
    const { error: memberError } = await supabase.from("memberships").insert({
      tenant_id: tenant.id,
      user_id: user.id,
      role: "owner",
      status: "active",
    })

    if (memberError) {
      return dbError(
        "platform.create_tenant.membership",
        memberError,
        t("platform.ownerMembershipFailed"),
      )
    }
  }

  await supabase.from("lead_statuses").insert(
    DEFAULT_LEAD_STATUSES.map((status) => ({
      tenant_id: tenant.id,
      name: status.name,
      color: status.color,
      position: status.position,
      is_default: status.is_default,
      is_won: status.is_won,
      is_lost: status.is_lost,
    })),
  )
  await supabase.from("lead_sources").insert(
    DEFAULT_LEAD_SOURCES.map((name) => ({
      tenant_id: tenant.id,
      name,
    })),
  )
  await supabase
    .from("departments")
    .insert(DEFAULT_DEPARTMENTS.map((name) => ({ tenant_id: tenant.id, name })))

  revalidatePath("/plataforma")
  return { success: t("platform.tenantCreated", { name: parsed.data.name }) }
}

export type PlanFormState = { error?: string; success?: string } | undefined

function parsePlan(formData: FormData, locale: Locale) {
  return planSchema.safeParse(
    {
      name: formData.get("name"),
      description: formData.get("description") || undefined,
      price: formData.get("price") ?? 0,
      interval: formData.get("interval") || "monthly",
      trial_days: formData.get("trial_days") ?? 0,
      most_popular: formData.get("most_popular") === "on",
      limits: Object.fromEntries(
        PLAN_LIMIT_FIELDS.map((field) => [
          field.key,
          formData.get(`limits_${field.key}`),
        ]),
      ),
    },
    { error: zodErrorMap(locale) },
  )
}

async function requireSuperAdminOrError() {
  const profile = await getProfile()
  return profile?.is_super_admin ?? false
}

export async function createPlanAction(
  _prevState: PlanFormState,
  formData: FormData,
): Promise<PlanFormState> {
  const { t, locale } = await getActionI18n()
  if (!(await requireSuperAdminOrError())) {
    return { error: t("platform.onlySuperAdminPlans") }
  }

  const parsed = parsePlan(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const supabase = await createClient()
  const { error } = await supabase.from("plans").insert({
    name: parsed.data.name,
    description: parsed.data.description ?? null,
    price: parsed.data.price,
    interval: parsed.data.interval,
    trial_days: parsed.data.trial_days,
    most_popular: parsed.data.most_popular,
    limits: parsed.data.limits,
  })
  if (error) return dbError("platform", error, t("operationFailed"))

  revalidatePath("/plataforma")
  return { success: t("platform.planCreated") }
}

export async function updatePlanAction(
  _prevState: PlanFormState,
  formData: FormData,
): Promise<PlanFormState> {
  const { t, locale } = await getActionI18n()
  if (!(await requireSuperAdminOrError())) {
    return { error: t("platform.onlySuperAdminPlans") }
  }

  const id = String(formData.get("id") ?? "")
  if (!id) return { error: t("platform.invalidPlan") }

  const parsed = parsePlan(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from("plans")
    .update({
      name: parsed.data.name,
      description: parsed.data.description ?? null,
      price: parsed.data.price,
      interval: parsed.data.interval,
      trial_days: parsed.data.trial_days,
      most_popular: parsed.data.most_popular,
      limits: parsed.data.limits,
    })
    .eq("id", id)
  if (error) return dbError("platform", error, t("operationFailed"))

  revalidatePath("/plataforma")
  return { success: t("platform.planUpdated") }
}

export async function deletePlanAction(formData: FormData) {
  if (!(await requireSuperAdminOrError())) return
  const id = String(formData.get("id") ?? "")
  const supabase = await createClient()
  await supabase.from("plans").delete().eq("id", id)
  revalidatePath("/plataforma")
}

export async function setTenantPlanAction(formData: FormData) {
  if (!(await requireSuperAdminOrError())) return

  const tenantId = String(formData.get("tenant_id") ?? "")
  const planId = String(formData.get("plan_id") ?? "") || null
  if (!tenantId) return

  const supabase = await createClient()
  await supabase.from("tenants").update({ plan_id: planId }).eq("id", tenantId)
  revalidatePath("/plataforma")
}

export async function deleteTenantAction(
  formData: FormData,
): Promise<{ error?: string } | undefined> {
  if (!(await requireSuperAdminOrError())) return
  const id = String(formData.get("id") ?? "")
  const supabase = await createClient()
  const { error } = await supabase.from("tenants").delete().eq("id", id)
  if (error) return dbError("tenants", error)
  revalidatePath("/plataforma")
}
