"use server"

import { redirect } from "next/navigation"
import { translatorFor } from "@/i18n/config"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import { logger } from "@/lib/logger"
import { newPasswordSchema } from "@/lib/validations/auth"
import { lookupPortalInvitation } from "@/server/portal-invitations"
import { resolvePublicLocale } from "@/server/public-locale"
import { isLoginRateLimited } from "@/server/rate-limit"

export type AcceptPortalInviteState = { error?: string } | undefined

/**
 * Aceita o convite do portal: cria a conta com a senha escolhida pelo
 * cliente (ou, se o e-mail já tiver conta, confere a senha dela), vincula o
 * contato, marca o convite como usado e entra no portal.
 */
export async function acceptPortalInvitationAction(
  _prevState: AcceptPortalInviteState,
  formData: FormData,
): Promise<AcceptPortalInviteState> {
  const locale = await resolvePublicLocale()
  const [t, tActions, tAuthErr] = await Promise.all([
    translatorFor(locale, "portal.auth"),
    translatorFor(locale, "portal.actions"),
    translatorFor(locale, "auth.errors"),
  ])
  const token = String(formData.get("token") ?? "")
  const parsed = newPasswordSchema.safeParse(
    {
      password: formData.get("password"),
      confirm: formData.get("confirm"),
    },
    { error: zodErrorMap(locale) },
  )
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    if (issue?.path[0] === "password" && issue.code === "too_small") {
      return { error: tAuthErr("passwordMin") }
    }
    if (issue?.path[0] === "password" && issue.code === "too_big") {
      return { error: tAuthErr("passwordMax") }
    }
    if (issue?.path[0] === "confirm") return { error: tAuthErr("mismatch") }
    return { error: issue?.message ?? tAuthErr("invalidData") }
  }

  const admin = createAdminClient()
  const lookup = await lookupPortalInvitation(admin, token, locale)
  if (!lookup.ok) return { error: lookup.message }
  const { invitation } = lookup
  const password = parsed.data.password

  const supabase = await createClient()
  const { data: existing } = await admin
    .from("profiles")
    .select("id")
    .eq("email", invitation.email)
    .maybeSingle()
  let userId = (existing as { id: string } | null)?.id ?? null

  if (userId) {
    if (await isLoginRateLimited(invitation.email)) {
      return { error: tActions("tooManyAttempts") }
    }
    const { error } = await supabase.auth.signInWithPassword({
      email: invitation.email,
      password,
    })
    if (error) {
      return { error: t("inviteExistingAccountWrongPassword") }
    }
  } else {
    const { data: created, error: createError } =
      await admin.auth.admin.createUser({
        email: invitation.email,
        password,
        email_confirm: true,
        user_metadata: { full_name: invitation.contactName },
      })
    if (createError || !created.user) {
      logger.error("portal.invite.create_user_failed", {
        error: createError?.message ?? "sem usuário",
      })
      return { error: t("inviteCreateFailed") }
    }
    userId = created.user.id

    await admin
      .from("profiles")
      .update({ locale: invitation.locale })
      .eq("id", userId)

    const { error } = await supabase.auth.signInWithPassword({
      email: invitation.email,
      password,
    })
    if (error) {
      logger.error("portal.invite.sign_in_failed", { error: error.message })
      return { error: t("inviteSignInFailed") }
    }
  }

  const { data: linked, error: linkError } = await admin
    .from("contacts")
    .update({ user_id: userId })
    .eq("id", invitation.contact_id)
    .eq("tenant_id", invitation.tenant_id)
    .is("user_id", null)
    .select("id")
    .maybeSingle()
  if (linkError || !linked) {
    logger.error("portal.invite.link_failed", {
      error: linkError?.message ?? "contato já vinculado",
    })
    await supabase.auth.signOut()
    return { error: t("inviteLinkFailed") }
  }

  await admin
    .from("portal_invitations")
    .update({ accepted_at: new Date().toISOString() })
    .eq("id", invitation.id)

  redirect("/portal")
}
