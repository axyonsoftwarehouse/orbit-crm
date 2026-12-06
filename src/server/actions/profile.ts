"use server"

import { dbError } from "@/lib/db-error"

import { revalidatePath } from "next/cache"
import { getLocale, getTranslations } from "next-intl/server"
import { createClient } from "@/lib/supabase/server"
import { getUser } from "@/lib/auth"
import { userPrefsSchema, type UserPrefs } from "@/lib/user-prefs"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import type { Locale } from "@/i18n/config"

export type NotificationPrefsState =
  { error?: string; success?: string } | undefined

export async function updateNotificationPrefsAction(
  _prevState: NotificationPrefsState,
  formData: FormData,
): Promise<NotificationPrefsState> {
  const t = await getTranslations("settings")
  const user = await getUser()
  if (!user) return { error: t("errors.unauthenticated") }

  const notifyEmail = formData.get("notify_email") === "on"

  const supabase = await createClient()
  const { error } = await supabase
    .from("profiles")
    .update({ notify_email: notifyEmail })
    .eq("id", user.id)

  if (error) return dbError("profile", error)

  revalidatePath("/app/configuracoes")
  return { success: t("saved") }
}

export async function updateUserPrefsAction(
  input: Partial<UserPrefs>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const t = await getTranslations("settings")
  const user = await getUser()
  if (!user) return { ok: false, error: t("errors.unauthenticated") }

  const activeLocale = (await getLocale()) as Locale
  const parsed = userPrefsSchema.safeParse(input, {
    error: zodErrorMap(activeLocale),
  })
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return {
      ok: false,
      // O fuso inválido vem de um refine (code "custom"), traduzido aqui.
      error:
        issue?.code === "custom" && issue.path[0] === "timeZone"
          ? t("errors.invalidTimeZone")
          : (issue?.message ?? t("errors.invalidPrefs")),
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
    return { ok: false, error: t("errors.noPrefs") }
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
