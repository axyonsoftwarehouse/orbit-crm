"use server"

import { dbError } from "@/lib/db-error"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { getUser } from "@/lib/auth"
import { userPrefsSchema, type UserPrefs } from "@/lib/user-prefs"

export type NotificationPrefsState =
  { error?: string; success?: string } | undefined

export async function updateNotificationPrefsAction(
  _prevState: NotificationPrefsState,
  formData: FormData,
): Promise<NotificationPrefsState> {
  const user = await getUser()
  if (!user) return { error: "Não autenticado." }

  const notifyEmail = formData.get("notify_email") === "on"

  const supabase = await createClient()
  const { error } = await supabase
    .from("profiles")
    .update({ notify_email: notifyEmail })
    .eq("id", user.id)

  if (error) return dbError("profile", error)

  revalidatePath("/app/configuracoes")
  return { success: "Preferências atualizadas." }
}

export async function updateUserPrefsAction(
  input: Partial<UserPrefs>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getUser()
  if (!user) return { ok: false, error: "Não autenticado." }

  const parsed = userPrefsSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Preferências inválidas.",
    }
  }

  const { locale, timeZone, textScale } = parsed.data
  const update: {
    locale?: string
    time_zone?: string
    assistant_text_scale?: number
  } = {}
  if (locale !== undefined) update.locale = locale
  if (timeZone !== undefined) update.time_zone = timeZone
  if (textScale !== undefined) update.assistant_text_scale = textScale
  if (Object.keys(update).length === 0) {
    return { ok: false, error: "Nenhuma preferência informada." }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from("profiles")
    .update(update)
    .eq("id", user.id)

  if (error) {
    const result = dbError("profile", error)
    return { ok: false, error: result.error ?? "Erro ao salvar." }
  }

  revalidatePath("/app/configuracoes")
  return { ok: true }
}
