"use server"

import { dbError } from "@/lib/db-error"

import { revalidatePath } from "next/cache"
import { getUser } from "@/lib/auth"
import { getActiveMembership } from "@/lib/tenant"
import { createClient } from "@/lib/supabase/server"
import { getActionI18n } from "@/lib/i18n/server-action"

export type AssistantSettingsState =
  { error?: string; success?: string } | undefined

export async function updateAssistantEnabledAction(
  _prevState: AssistantSettingsState,
  formData: FormData,
): Promise<AssistantSettingsState> {
  const { t } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }
  if (!["owner", "admin"].includes(active.role)) {
    return { error: t("assistant.noPermission") }
  }

  const enabled = formData.get("enabled") === "on"
  const chatEnabled = formData.get("chat_enabled") === "on"

  // Teto vazio mantém o valor atual; preenchido precisa caber em numeric(10,2).
  const rawBudget = String(formData.get("monthly_budget_usd") ?? "")
    .trim()
    .replace(",", ".")
  let monthlyBudget: number | undefined
  if (rawBudget !== "") {
    monthlyBudget = Number(rawBudget)
    const valid =
      Number.isFinite(monthlyBudget) &&
      monthlyBudget >= 0 &&
      monthlyBudget < 100_000_000 &&
      Math.round(monthlyBudget * 100) / 100 === monthlyBudget
    if (!valid) {
      return { error: t("assistant.invalidBudget") }
    }
  }

  const user = await getUser()

  const supabase = await createClient()
  const { error } = await supabase.from("assistant_settings").upsert(
    {
      tenant_id: active.tenantId,
      enabled,
      chat_enabled: chatEnabled,
      ...(monthlyBudget === undefined
        ? {}
        : { monthly_budget_usd: monthlyBudget }),
      updated_by: user?.id ?? null,
    },
    { onConflict: "tenant_id" },
  )

  if (error) return dbError("assistant.settings", error, t("operationFailed"))

  revalidatePath("/app", "layout")
  revalidatePath("/app/configuracoes")
  return {
    success: enabled ? t("assistant.enabled") : t("assistant.disabled"),
  }
}
