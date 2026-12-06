"use server"

import { dbError } from "@/lib/db-error"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { getActiveMembership } from "@/lib/tenant"
import { isManager } from "@/server/permissions"
import type { Locale } from "@/i18n/config"
import { getActionI18n } from "@/lib/i18n/server-action"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import { customFieldDefinitionSchema } from "@/lib/validations/custom-fields"
import { checkPlanLimit } from "@/server/plan-limits"

export type CustomFieldFormState =
  { error?: string; success?: string } | undefined

function parseDefinition(formData: FormData, locale: Locale) {
  const rawOptions = String(formData.get("options") ?? "")
  const options = rawOptions
    .split(/\r?\n|,/)
    .map((value) => value.trim())
    .filter(Boolean)

  return customFieldDefinitionSchema.safeParse(
    {
      entity_type: formData.get("entity_type"),
      label: formData.get("label"),
      key: formData.get("key"),
      field_type: formData.get("field_type"),
      required: formData.get("required") === "on",
      position: formData.get("position") ?? 0,
      options,
    },
    { error: zodErrorMap(locale) },
  )
}

export async function createCustomFieldAction(
  _prevState: CustomFieldFormState,
  formData: FormData,
): Promise<CustomFieldFormState> {
  const { t, locale } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  const parsed = parseDefinition(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const limit = await checkPlanLimit(active.tenantId, "custom_fields")
  if (!limit.ok) return { error: limit.message ?? t("planLimitReached") }

  const supabase = await createClient()
  const { error } = await supabase
    .from("custom_field_definitions")
    .insert({ tenant_id: active.tenantId, ...parsed.data })

  if (error) {
    if (error.code === "23505") {
      return { error: t("customFields.duplicateKey") }
    }
    return dbError("custom-fields", error, t("operationFailed"))
  }

  revalidatePath("/app/configuracoes")
  return { success: t("customFields.created") }
}

export async function updateCustomFieldAction(
  _prevState: CustomFieldFormState,
  formData: FormData,
): Promise<CustomFieldFormState> {
  const { t, locale } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  const id = String(formData.get("id") ?? "")
  if (!id) return { error: t("customFields.invalid") }

  const parsed = parseDefinition(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from("custom_field_definitions")
    .update(parsed.data)
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  if (error) {
    if (error.code === "23505") {
      return { error: t("customFields.duplicateKey") }
    }
    return dbError("custom-fields", error, t("operationFailed"))
  }

  revalidatePath("/app/configuracoes")
  return { success: t("customFields.updated") }
}

export async function deleteCustomFieldAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) return
  if (!isManager(active.role)) return

  const id = String(formData.get("id") ?? "")
  if (!id) return

  const supabase = await createClient()
  await supabase
    .from("custom_field_definitions")
    .delete()
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  revalidatePath("/app/configuracoes")
}
