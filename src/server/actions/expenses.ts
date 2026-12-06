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
import { expenseSchema } from "@/lib/validations/expenses"

export type ExpenseFormState = { error?: string; success?: string } | undefined

function parseExpense(formData: FormData, locale: Locale) {
  return expenseSchema.safeParse(
    {
      title: formData.get("title"),
      category: formData.get("category") || undefined,
      amount: formData.get("amount"),
      date: formData.get("date"),
      project_id: formData.get("project_id") || undefined,
      company_id: formData.get("company_id") || undefined,
      billable: formData.get("billable") === "on",
      note: formData.get("note") || undefined,
    },
    { error: zodErrorMap(locale) },
  )
}

export async function createExpenseAction(
  _prevState: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const { t, locale } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  const parsed = parseExpense(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const user = await getUser()
  const supabase = await createClient()
  const { error } = await supabase.from("expenses").insert({
    tenant_id: active.tenantId,
    created_by: user?.id ?? null,
    ...parsed.data,
  })

  if (error) return dbError("expenses", error, t("operationFailed"))

  revalidatePath("/app/despesas")
  return { success: t("expenses.created") }
}

export async function updateExpenseAction(
  _prevState: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const { t, locale } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  const id = String(formData.get("id") ?? "")
  if (!id) return { error: t("expenses.invalid") }

  const parsed = parseExpense(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from("expenses")
    .update(parsed.data)
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  if (error) return dbError("expenses", error, t("operationFailed"))

  revalidatePath("/app/despesas")
  return { success: t("expenses.updated") }
}

export async function deleteExpenseAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) redirect("/app")

  const id = String(formData.get("id") ?? "")
  const supabase = await createClient()
  await supabase
    .from("expenses")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  revalidatePath("/app/despesas")
}
