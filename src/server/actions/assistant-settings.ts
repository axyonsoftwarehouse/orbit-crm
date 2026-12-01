"use server"

import { dbError } from "@/lib/db-error"

import { revalidatePath } from "next/cache"
import { getUser } from "@/lib/auth"
import { getActiveMembership } from "@/lib/tenant"
import { createClient } from "@/lib/supabase/server"

export type AssistantSettingsState =
  { error?: string; success?: string } | undefined

export async function updateAssistantEnabledAction(
  _prevState: AssistantSettingsState,
  formData: FormData,
): Promise<AssistantSettingsState> {
  const active = await getActiveMembership()
  if (!active) return { error: "Nenhuma empresa ativa." }
  if (!["owner", "admin"].includes(active.role)) {
    return { error: "Você não tem permissão para alterar o assistente." }
  }

  const enabled = formData.get("enabled") === "on"
  const user = await getUser()

  const supabase = await createClient()
  const { error } = await supabase.from("assistant_settings").upsert(
    {
      tenant_id: active.tenantId,
      enabled,
      updated_by: user?.id ?? null,
    },
    { onConflict: "tenant_id" },
  )

  if (error) return dbError("assistant.settings", error)

  revalidatePath("/app", "layout")
  revalidatePath("/app/configuracoes")
  return { success: enabled ? "Assistente ativado." : "Assistente desativado." }
}
