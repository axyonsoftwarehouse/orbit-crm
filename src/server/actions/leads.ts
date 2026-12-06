"use server"

import { dbError } from "@/lib/db-error"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import { createClient } from "@/lib/supabase/server"
import { getUser } from "@/lib/auth"
import { getActiveMembership } from "@/lib/tenant"
import type { Locale } from "@/i18n/config"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import {
  leadActivitySchema,
  leadSchema,
  leadSourceSchema,
  leadStatusSchema,
} from "@/lib/validations/leads"
import { getLead, listLeadStatuses } from "@/server/queries/leads"
import { isLeadActivityType, parseNextStepInput } from "@/lib/lead-activity"
import { saveCustomFieldValues } from "@/server/custom-fields"
import { checkPlanLimit } from "@/server/plan-limits"
import { isManager } from "@/server/permissions"
import { insertLead } from "@/server/leads/insert-lead"
import { insertLeadActivity } from "@/server/leads/insert-activity"
import { setLeadStatus } from "@/server/leads/set-status"

export type LeadFormState = { error?: string; success?: string } | undefined

function parseLead(formData: FormData, locale: Locale) {
  return leadSchema.safeParse(
    {
      name: formData.get("name"),
      company: formData.get("company") || undefined,
      title: formData.get("title") || undefined,
      email: formData.get("email") || "",
      phone: formData.get("phone") || undefined,
      website: formData.get("website") || undefined,
      description: formData.get("description") || undefined,
      status_id: formData.get("status_id") || undefined,
      source_id: formData.get("source_id") || undefined,
      value: formData.get("value"),
      assignee_id: formData.get("assignee_id") || undefined,
      city: formData.get("city") || undefined,
      state: formData.get("state") || undefined,
      country: formData.get("country") || undefined,
    },
    { error: zodErrorMap(locale) },
  )
}

export async function createLeadAction(
  _prevState: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  const [t, localeName] = await Promise.all([
    getTranslations("leads.actions"),
    getLocale(),
  ])
  const locale = localeName as Locale
  const active = await getActiveMembership()
  if (!active) return { error: t("noTenant") }

  const limit = await checkPlanLimit(active.tenantId, "leads")
  if (!limit.ok) return { error: limit.message ?? t("planLimit") }

  const parsed = parseLead(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const user = await getUser()
  const supabase = await createClient()
  const created = await insertLead(
    supabase,
    active.tenantId,
    user?.id ?? null,
    parsed.data,
  )
  if ("error" in created) return created

  await saveCustomFieldValues(
    supabase,
    active.tenantId,
    "lead",
    created.id,
    formData,
  )

  revalidatePath("/app/leads")
  return { success: t("created") }
}

export async function updateLeadAction(
  _prevState: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  const [t, localeName] = await Promise.all([
    getTranslations("leads.actions"),
    getLocale(),
  ])
  const locale = localeName as Locale
  const active = await getActiveMembership()
  if (!active) return { error: t("noTenant") }

  const id = String(formData.get("id") ?? "")
  if (!id) return { error: t("invalidLead") }

  const parsed = parseLead(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from("leads")
    .update({ ...parsed.data, value: parsed.data.value ?? null })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)
  if (error) return dbError("leads", error)

  await saveCustomFieldValues(supabase, active.tenantId, "lead", id, formData)

  revalidatePath("/app/leads")
  revalidatePath(`/app/leads/${id}`)
  return { success: t("updated") }
}

export async function updateLeadStatusAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) return

  const id = String(formData.get("id") ?? "")
  const statusId = String(formData.get("status_id") ?? "") || null
  if (!id) return

  const supabase = await createClient()
  await supabase
    .from("leads")
    .update({ status_id: statusId })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  revalidatePath("/app/leads")
  revalidatePath(`/app/leads/${id}`)
}

export async function setLeadStatusAction(input: {
  id: string
  statusId: string | null
}) {
  const active = await getActiveMembership()
  if (!active || !input.id) return

  const supabase = await createClient()
  await setLeadStatus(supabase, active.tenantId, input.id, input.statusId)

  revalidatePath("/app/leads")
  revalidatePath(`/app/leads/${input.id}`)
}

export async function deleteLeadAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) redirect("/app")

  const id = String(formData.get("id") ?? "")
  const supabase = await createClient()
  await supabase
    .from("leads")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  revalidatePath("/app/leads")
  redirect("/app/leads")
}

export type LeadActivityFormState =
  { error?: string; success?: string; key?: number } | undefined

export async function addLeadActivityAction(
  _prev: LeadActivityFormState,
  formData: FormData,
): Promise<LeadActivityFormState> {
  const [t, localeName, timeZone] = await Promise.all([
    getTranslations("leads.actions"),
    getLocale(),
    getTimeZone(),
  ])
  const locale = localeName as Locale
  const active = await getActiveMembership()
  if (!active) return { error: t("sessionExpired") }

  const leadId = String(formData.get("lead_id") ?? "")
  const parsed = leadActivitySchema.safeParse(
    {
      description: formData.get("description"),
    },
    { error: zodErrorMap(locale) },
  )
  if (!leadId) return { error: t("notFound") }
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const rawType = formData.get("type")
  const type = isLeadActivityType(rawType) ? rawType : "note"
  const nextStep = parseNextStepInput(
    {
      at: formData.get("next_step_at"),
      note: formData.get("next_step_note"),
    },
    timeZone,
    {
      invalidDate: t("invalidNextStepDate"),
      noteTooLong: t("nextStepNoteTooLong"),
    },
  )
  if ("error" in nextStep) return { error: nextStep.error }

  const lead = await getLead(active.tenantId, leadId)
  if (!lead) return { error: t("notFound") }

  const user = await getUser()
  const supabase = await createClient()

  const saved = await insertLeadActivity(supabase, {
    tenantId: active.tenantId,
    leadId: lead.id,
    authorId: user?.id ?? null,
    type,
    description: parsed.data.description,
    nextStep: nextStep.values,
  })
  if ("error" in saved) return saved

  revalidatePath(`/app/leads/${lead.id}`)
  revalidatePath("/app")
  return {
    success: nextStep.values.next_step_at
      ? t("activityWithNextStep")
      : t("activityCreated"),
    key: Date.now(),
  }
}

/** Marca o próximo passo como feito (sai do painel, calendário e lembrete). */
export async function completeLeadNextStepAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) return

  const id = String(formData.get("id") ?? "")
  const leadId = String(formData.get("lead_id") ?? "")
  if (!id) return

  const supabase = await createClient()
  const { error } = await supabase
    .from("lead_activities")
    .update({ next_step_done_at: new Date().toISOString() })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)
    .is("next_step_done_at", null)
  if (error) {
    dbError("lead_activity.complete_next_step", error)
    return
  }

  if (leadId) revalidatePath(`/app/leads/${leadId}`)
  revalidatePath("/app")
}

export type ConvertLeadState = { error?: string } | undefined

export async function convertLeadToCustomerAction(
  _prev: ConvertLeadState,
  formData: FormData,
): Promise<ConvertLeadState> {
  const active = await getActiveMembership()
  if (!active) redirect("/app")

  const t = await getTranslations("leads.actions")
  const id = String(formData.get("id") ?? "")
  const lead = await getLead(active.tenantId, id)
  if (!lead) return { error: t("notFound") }
  if (lead.converted_company_id) {
    redirect(`/app/clientes/${lead.converted_company_id}`)
  }

  const limit = await checkPlanLimit(active.tenantId, "clients")
  if (!limit.ok) return { error: limit.message ?? t("planLimit") }

  const user = await getUser()
  const supabase = await createClient()

  const { data: company, error: companyError } = await supabase
    .from("companies")
    .insert({
      tenant_id: active.tenantId,
      name: lead.company || lead.name,
      phone: lead.phone,
      website: lead.website,
      city: lead.city,
      state: lead.state,
      country: lead.country,
      created_by: user?.id ?? null,
    })
    .select("id")
    .single()
  if (companyError || !company) {
    return dbError("leads.convert", companyError, t("convertFailed"))
  }

  const parts = lead.name.trim().split(/\s+/)
  await supabase.from("contacts").insert({
    tenant_id: active.tenantId,
    company_id: company.id,
    first_name: parts[0] ?? lead.name,
    last_name: parts.slice(1).join(" ") || null,
    email: lead.email,
    phone: lead.phone,
    title: lead.title,
    is_primary: true,
    created_by: user?.id ?? null,
  })

  const statuses = await listLeadStatuses(active.tenantId)
  const wonStatus = statuses.find((s) => s.is_won)

  await supabase
    .from("leads")
    .update({
      converted_company_id: company.id,
      converted_at: new Date().toISOString(),
      lost: false,
      status_id: wonStatus?.id ?? lead.status_id,
    })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  await supabase.from("lead_activities").insert({
    tenant_id: active.tenantId,
    lead_id: id,
    author_id: user?.id ?? null,
    description: t("convertedActivity", { name: lead.company || lead.name }),
  })

  revalidatePath("/app/leads")
  redirect(`/app/clientes/${company.id}`)
}

export async function createLeadStatusAction(
  _prevState: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  const [t, localeName] = await Promise.all([
    getTranslations("leads.actions"),
    getLocale(),
  ])
  const locale = localeName as Locale
  const active = await getActiveMembership()
  if (!active) return { error: t("noTenant") }

  const parsed = leadStatusSchema.safeParse(
    {
      name: formData.get("name"),
      color: formData.get("color") || undefined,
      is_won: formData.get("is_won") === "on",
      is_lost: formData.get("is_lost") === "on",
    },
    { error: zodErrorMap(locale) },
  )
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const supabase = await createClient()
  const { count } = await supabase
    .from("lead_statuses")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", active.tenantId)

  const { error } = await supabase.from("lead_statuses").insert({
    tenant_id: active.tenantId,
    name: parsed.data.name,
    color: parsed.data.color ?? "#92929d",
    position: count ?? 0,
    is_won: parsed.data.is_won,
    is_lost: parsed.data.is_lost,
  })
  if (error) return dbError("leads", error)

  revalidatePath("/app/leads")
  return { success: t("statusCreated") }
}

export async function deleteLeadStatusAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) return
  if (!isManager(active.role)) return
  const id = String(formData.get("id") ?? "")
  const supabase = await createClient()
  await supabase
    .from("lead_statuses")
    .delete()
    .eq("id", id)
    .eq("tenant_id", active.tenantId)
  revalidatePath("/app/leads")
}

export async function createLeadSourceAction(
  _prevState: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  const [t, localeName] = await Promise.all([
    getTranslations("leads.actions"),
    getLocale(),
  ])
  const locale = localeName as Locale
  const active = await getActiveMembership()
  if (!active) return { error: t("noTenant") }

  const parsed = leadSourceSchema.safeParse(
    { name: formData.get("name") },
    { error: zodErrorMap(locale) },
  )
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const supabase = await createClient()
  const { error } = await supabase.from("lead_sources").insert({
    tenant_id: active.tenantId,
    name: parsed.data.name,
  })
  if (error) return dbError("leads", error)

  revalidatePath("/app/leads")
  return { success: t("sourceCreated") }
}

export async function deleteLeadSourceAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) return
  if (!isManager(active.role)) return
  const id = String(formData.get("id") ?? "")
  const supabase = await createClient()
  await supabase
    .from("lead_sources")
    .delete()
    .eq("id", id)
    .eq("tenant_id", active.tenantId)
  revalidatePath("/app/leads")
}
