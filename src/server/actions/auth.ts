"use server"

import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { createClient } from "@/lib/supabase/server"
import { signInSchema } from "@/lib/validations/auth"
import { isLoginRateLimited } from "@/server/rate-limit"

export type AuthState = { error?: string } | undefined

export async function signInAction(
  _prevState: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const t = await getTranslations("auth.errors")
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  })

  if (!parsed.success) {
    return { error: t("signInInvalid") }
  }

  if (await isLoginRateLimited(parsed.data.email)) {
    return { error: t("tooManyAttempts") }
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword(parsed.data)

  if (error) {
    return { error: t("badCredentials") }
  }

  redirect("/app")
}

export async function signOutAction() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect("/login")
}
