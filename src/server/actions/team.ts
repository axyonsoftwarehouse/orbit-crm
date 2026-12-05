"use server"

import { dbError } from "@/lib/db-error"
import { logger } from "@/lib/logger"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { getLocale, getTranslations } from "next-intl/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { getUser } from "@/lib/auth"
import { getActiveMembership } from "@/lib/tenant"
import {
  acceptInvitationSchema,
  inviteMemberSchema,
} from "@/lib/validations/team"
import { sendTenantEmail } from "@/server/email"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import { translatorFor, type Locale } from "@/i18n/config"
import { getInviteLocale, invitationLocale } from "@/server/invite-locale"
import { isManager } from "@/server/permissions"
import { getBaseUrl } from "@/server/base-url"

export type TeamFormState =
  { error?: string; success?: string; inviteLink?: string } | undefined

async function countOwners(tenantId: string) {
  const supabase = await createClient()
  const { count } = await supabase
    .from("memberships")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .eq("role", "owner")
    .eq("status", "active")
  return count ?? 0
}

export async function inviteMemberAction(
  _prevState: TeamFormState,
  formData: FormData,
): Promise<TeamFormState> {
  const t = await getTranslations("settings.team")
  const active = await getActiveMembership()
  if (!active) return { error: t("errors.noTenant") }
  if (!isManager(active.role)) {
    return { error: t("errors.noPermission") }
  }

  const activeLocale = (await getLocale()) as Locale
  const parsed = inviteMemberSchema.safeParse(
    {
      email: formData.get("email"),
      role: formData.get("role") ?? "member",
    },
    { error: zodErrorMap(activeLocale) },
  )
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return {
      // O schema tem mensagem própria (pt-BR) para o e-mail: traduzida aqui.
      error:
        issue?.path[0] === "email"
          ? t("errors.invalidEmail")
          : (issue?.message ?? t("errors.invalidData")),
    }
  }
  // Idioma do convite (e-mail e tela de aceite); ausente ou inválido: pt-BR.
  const locale = invitationLocale(formData.get("locale"))

  const supabase = await createClient()
  const admin = createAdminClient()

  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id")
    .eq("email", parsed.data.email)
    .maybeSingle()
  const existingUserId = existingProfile?.id ?? null

  if (existingUserId) {
    const { data: membership } = await supabase
      .from("memberships")
      .select("user_id")
      .eq("tenant_id", active.tenantId)
      .eq("user_id", existingUserId)
      .maybeSingle()
    if (membership) return { error: t("errors.alreadyMember") }
  }

  const { data: pending } = await supabase
    .from("invitations")
    .select("id")
    .eq("tenant_id", active.tenantId)
    .eq("email", parsed.data.email)
    .is("accepted_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle()
  if (pending) {
    return { error: t("errors.pendingExists") }
  }

  const user = await getUser()
  const { data: invitation, error } = await supabase
    .from("invitations")
    .insert({
      tenant_id: active.tenantId,
      email: parsed.data.email,
      role: parsed.data.role,
      invited_by: user?.id ?? null,
      locale,
    })
    .select("token")
    .single()

  if (error) return dbError("team", error)

  const link = `${await getBaseUrl()}/convite/${invitation.token}`
  const result = await sendTenantEmail(supabase, {
    tenantId: active.tenantId,
    templateKey: "member_invite",
    to: parsed.data.email,
    vars: { tenant: active.tenant.name, link },
    locale,
  })

  revalidatePath("/app/configuracoes")
  return {
    success: result.sent ? t("sent") : t("createdCopyLink"),
    inviteLink: link,
  }
}

export async function updateMemberRoleAction(input: {
  userId: string
  role: string
}) {
  const active = await getActiveMembership()
  if (!active) return
  if (!isManager(active.role)) return
  if (!["owner", "admin", "member"].includes(input.role)) return

  const isOwner = active.role === "owner"

  const supabase = await createClient()
  const { data: current } = await supabase
    .from("memberships")
    .select("role")
    .eq("tenant_id", active.tenantId)
    .eq("user_id", input.userId)
    .maybeSingle()
  if (!current) return

  // Apenas um owner concede ou revoga o papel de owner.
  if ((current.role === "owner" || input.role === "owner") && !isOwner) return

  if (current.role === "owner" && input.role !== "owner") {
    if ((await countOwners(active.tenantId)) <= 1) return
  }

  await supabase
    .from("memberships")
    .update({ role: input.role })
    .eq("tenant_id", active.tenantId)
    .eq("user_id", input.userId)

  revalidatePath("/app/configuracoes")
}

export async function removeMemberAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) return
  if (!isManager(active.role)) return

  const isOwner = active.role === "owner"
  const userId = String(formData.get("user_id") ?? "")
  if (!userId) return

  const supabase = await createClient()
  const { data: current } = await supabase
    .from("memberships")
    .select("role")
    .eq("tenant_id", active.tenantId)
    .eq("user_id", userId)
    .maybeSingle()
  if (!current) return

  // Apenas um owner remove outro owner.
  if (current.role === "owner" && !isOwner) return

  if (current.role === "owner" && (await countOwners(active.tenantId)) <= 1) {
    return
  }

  await supabase
    .from("memberships")
    .delete()
    .eq("tenant_id", active.tenantId)
    .eq("user_id", userId)

  revalidatePath("/app/configuracoes")
}

export async function revokeInvitationAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) return
  if (!isManager(active.role)) return

  const id = String(formData.get("id") ?? "")
  if (!id) return

  const supabase = await createClient()
  await supabase
    .from("invitations")
    .delete()
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  revalidatePath("/app/configuracoes")
}

export async function acceptInvitationAction(
  _prevState: TeamFormState,
  formData: FormData,
): Promise<TeamFormState> {
  const token = String(formData.get("token") ?? "")
  if (!token)
    return { error: (await getTranslations("auth.errors"))("inviteInvalid") }

  const admin = createAdminClient()
  const { data: invitation } = await admin
    .from("invitations")
    .select("id, tenant_id, email, role, locale, accepted_at, expires_at")
    .eq("token", token)
    .maybeSingle()

  const locale = await getInviteLocale(invitation?.locale)
  // Erros no idioma da tela de convite (mesmo critério da página).
  const t = await translatorFor(locale, "auth.errors")

  if (!invitation) return { error: t("inviteInvalid") }
  if (invitation.accepted_at) {
    return { error: t("inviteUsed") }
  }
  if (new Date(invitation.expires_at) < new Date()) {
    return { error: t("inviteExpired") }
  }

  const parsed = acceptInvitationSchema.safeParse(
    {
      full_name: formData.get("full_name"),
      password: formData.get("password"),
    },
    { error: zodErrorMap(locale) },
  )
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    // Os schemas têm mensagens próprias (pt-BR): traduzidas por campo.
    if (issue?.code === "too_small" && issue.path[0] === "full_name") {
      return { error: t("nameRequired") }
    }
    if (issue?.code === "too_small" && issue.path[0] === "password") {
      return { error: t("passwordMin") }
    }
    return { error: issue?.message ?? t("invalidData") }
  }

  const email = invitation.email.toLowerCase()
  const supabase = await createClient()

  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id")
    .eq("email", email)
    .maybeSingle()
  let userId: string | null = existingProfile?.id ?? null

  if (userId) {
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password: parsed.data.password,
    })
    if (signInError) {
      return {
        error: t("accountExists"),
      }
    }
  } else {
    const { data: created, error: createError } =
      await admin.auth.admin.createUser({
        email,
        password: parsed.data.password,
        email_confirm: true,
        user_metadata: { full_name: parsed.data.full_name },
      })
    if (createError || !created.user) {
      return dbError("team.accept.create_user", createError, t("createFailed"))
    }
    userId = created.user.id

    // Perfil novo: começa no idioma do convite.
    // (upsert só do idioma: não depende de o trigger já ter criado a linha.)
    const { error: localeError } = await admin
      .from("profiles")
      .upsert(
        { id: userId, locale: invitationLocale(invitation.locale) },
        { onConflict: "id" },
      )
    if (localeError) {
      logger.warn("team.accept.profile_locale", { code: localeError.code })
    }

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password: parsed.data.password,
    })
    if (signInError)
      return dbError("team.accept.sign_in", signInError, t("signInFailed"))
  }

  await admin.from("memberships").upsert(
    {
      tenant_id: invitation.tenant_id,
      user_id: userId,
      role: invitation.role,
      status: "active",
    },
    { onConflict: "tenant_id,user_id" },
  )

  await admin
    .from("invitations")
    .update({ accepted_at: new Date().toISOString() })
    .eq("id", invitation.id)

  redirect("/app")
}

export async function acceptInvitationAsCurrentUserAction(formData: FormData) {
  const token = String(formData.get("token") ?? "")
  if (!token) return

  const user = await getUser()
  if (!user?.email) redirect("/login")

  const admin = createAdminClient()
  const { data: invitation } = await admin
    .from("invitations")
    .select("id, tenant_id, email, role, accepted_at, expires_at")
    .eq("token", token)
    .maybeSingle()

  if (!invitation || invitation.accepted_at) return
  if (new Date(invitation.expires_at) < new Date()) return
  if (invitation.email.toLowerCase() !== user.email.toLowerCase()) return

  await admin.from("memberships").upsert(
    {
      tenant_id: invitation.tenant_id,
      user_id: user.id,
      role: invitation.role,
      status: "active",
    },
    { onConflict: "tenant_id,user_id" },
  )

  await admin
    .from("invitations")
    .update({ accepted_at: new Date().toISOString() })
    .eq("id", invitation.id)

  redirect("/app")
}
