"use server"

import { dbError } from "@/lib/db-error"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { getUser } from "@/lib/auth"
import { getActiveMembership } from "@/lib/tenant"
import type { Locale } from "@/i18n/config"
import { getActionI18n } from "@/lib/i18n/server-action"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import { milestoneSchema } from "@/lib/validations/milestones"
import { checkPlanLimit } from "@/server/plan-limits"

export type MilestoneFormState =
  { error?: string; success?: string } | undefined

function parseMilestone(formData: FormData, locale: Locale) {
  return milestoneSchema.safeParse(
    {
      project_id: formData.get("project_id"),
      name: formData.get("name"),
      description: formData.get("description") || undefined,
      status: formData.get("status") ?? 1,
      color: formData.get("color") || undefined,
      start_date: formData.get("start_date") || undefined,
      due_date: formData.get("due_date") || undefined,
    },
    { error: zodErrorMap(locale) },
  )
}

export async function createMilestoneAction(
  _prevState: MilestoneFormState,
  formData: FormData,
): Promise<MilestoneFormState> {
  const { t, locale } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  const parsed = parseMilestone(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const limit = await checkPlanLimit(active.tenantId, "milestones")
  if (!limit.ok) return { error: limit.message ?? t("planLimitReached") }

  const user = await getUser()
  const supabase = await createClient()

  const { count } = await supabase
    .from("milestones")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", active.tenantId)
    .eq("project_id", parsed.data.project_id)
    .is("deleted_at", null)

  const { error } = await supabase.from("milestones").insert({
    tenant_id: active.tenantId,
    created_by: user?.id,
    position: count ?? 0,
    ...parsed.data,
    date_finished: parsed.data.status === 3 ? new Date().toISOString() : null,
  })

  if (error) return dbError("milestones", error, t("operationFailed"))

  revalidatePath(`/app/projetos/${parsed.data.project_id}`)
  return { success: t("milestones.created") }
}

export async function updateMilestoneAction(
  _prevState: MilestoneFormState,
  formData: FormData,
): Promise<MilestoneFormState> {
  const { t, locale } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  const id = String(formData.get("id") ?? "")
  if (!id) return { error: t("milestones.invalid") }

  const parsed = parseMilestone(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from("milestones")
    .update({
      ...parsed.data,
      date_finished: parsed.data.status === 3 ? new Date().toISOString() : null,
    })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  if (error) return dbError("milestones", error, t("operationFailed"))

  revalidatePath(`/app/projetos/${parsed.data.project_id}`)
  return { success: t("milestones.updated") }
}

export async function deleteMilestoneAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) redirect("/app")

  const id = String(formData.get("id") ?? "")
  const projectId = String(formData.get("project_id") ?? "")
  const supabase = await createClient()

  await supabase
    .from("tasks")
    .update({ milestone_id: null })
    .eq("milestone_id", id)
    .eq("tenant_id", active.tenantId)

  await supabase
    .from("milestones")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  if (projectId) revalidatePath(`/app/projetos/${projectId}`)
}
