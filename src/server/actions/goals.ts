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
import { goalSchema } from "@/lib/validations/goals"

export type GoalFormState = { error?: string; success?: string } | undefined

function parseGoal(formData: FormData, locale: Locale) {
  return goalSchema.safeParse(
    {
      title: formData.get("title") || undefined,
      metric: formData.get("metric"),
      period_start: formData.get("period_start"),
      period_end: formData.get("period_end"),
      target: formData.get("target"),
    },
    { error: zodErrorMap(locale) },
  )
}

export async function createGoalAction(
  _prevState: GoalFormState,
  formData: FormData,
): Promise<GoalFormState> {
  const { t, locale } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  const parsed = parseGoal(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const user = await getUser()
  const supabase = await createClient()
  const { error } = await supabase.from("goals").insert({
    tenant_id: active.tenantId,
    created_by: user?.id ?? null,
    ...parsed.data,
  })

  if (error) return dbError("goals", error, t("operationFailed"))

  revalidatePath("/app/metas")
  return { success: t("goals.created") }
}

export async function updateGoalAction(
  _prevState: GoalFormState,
  formData: FormData,
): Promise<GoalFormState> {
  const { t, locale } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  const id = String(formData.get("id") ?? "")
  if (!id) return { error: t("goals.invalid") }

  const parsed = parseGoal(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from("goals")
    .update(parsed.data)
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  if (error) return dbError("goals", error, t("operationFailed"))

  revalidatePath("/app/metas")
  return { success: t("goals.updated") }
}

export async function deleteGoalAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) redirect("/app")

  const id = String(formData.get("id") ?? "")
  const supabase = await createClient()
  await supabase
    .from("goals")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  revalidatePath("/app/metas")
}
