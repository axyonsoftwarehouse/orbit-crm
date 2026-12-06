"use server"

import { redirect } from "next/navigation"
import { getLocale, getTranslations } from "next-intl/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { sendEmail } from "@/lib/email"
import { escapeHtml } from "@/lib/email-templates"
import { logger } from "@/lib/logger"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import type { Locale } from "@/i18n/config"
import {
  emailSchema,
  newPasswordSchema,
  parseArea,
  type AuthArea,
} from "@/lib/validations/auth"
import { getBaseUrl } from "@/server/base-url"
import { getClientIp, hashIdentifier, isRateLimited } from "@/server/rate-limit"

export type PasswordFormState =
  { error?: string; success?: string; needsNewLink?: boolean } | undefined

function areaPrefix(area: AuthArea) {
  return area === "portal" ? "/portal" : ""
}

const RESET_EMAIL_COPY: Record<
  Locale,
  {
    subjectApp: string
    subjectPortal: string
    whereApp: string
    wherePortal: string
    intro: (where: string) => string
    cta: string
    footer: string
  }
> = {
  "pt-BR": {
    subjectApp: "Redefinir sua senha do Orbit CRM",
    subjectPortal: "Redefinir sua senha do portal do cliente",
    whereApp: "do Orbit CRM",
    wherePortal: "do portal do cliente",
    intro: (where) => `Recebemos um pedido para redefinir a senha ${where}.`,
    cta: "Criar uma nova senha",
    footer:
      "O link vale por 1 hora e só pode ser usado uma vez. Se você não pediu, ignore este e-mail: sua senha continua a mesma.",
  },
  "de-DE": {
    subjectApp: "Passwort für Orbit CRM zurücksetzen",
    subjectPortal: "Passwort für das Kundenportal zurücksetzen",
    whereApp: "für Orbit CRM",
    wherePortal: "für das Kundenportal",
    intro: (where) =>
      `Wir haben eine Anfrage erhalten, Ihr Passwort ${where} zurückzusetzen.`,
    cta: "Neues Passwort festlegen",
    footer:
      "Der Link ist 1 Stunde gültig und einmalig verwendbar. Falls Sie dies nicht angefordert haben, können Sie diese E-Mail ignorieren.",
  },
  en: {
    subjectApp: "Reset your Orbit CRM password",
    subjectPortal: "Reset your client portal password",
    whereApp: "for Orbit CRM",
    wherePortal: "for the client portal",
    intro: (where) => `We received a request to reset your password ${where}.`,
    cta: "Set a new password",
    footer:
      "This link is valid for 1 hour and can only be used once. If you did not request this, you can safely ignore this email.",
  },
}

function resetEmailContent(link: string, area: AuthArea, locale: Locale) {
  const copy = RESET_EMAIL_COPY[locale] ?? RESET_EMAIL_COPY["pt-BR"]
  const where = area === "portal" ? copy.wherePortal : copy.whereApp
  const safe = escapeHtml(link)
  return {
    subject: area === "portal" ? copy.subjectPortal : copy.subjectApp,
    html: `<p>${copy.intro(where)}</p><p><a href="${safe}">${copy.cta}</a></p><p>${copy.footer}</p>`,
  }
}

/**
 * "Esqueci minha senha": gera um link de recuperação do Supabase (token de
 * uso único) e manda pelo nosso e-mail. A resposta é sempre a mesma, exista
 * ou não a conta, para não revelar quais e-mails estão cadastrados.
 */
export async function requestPasswordResetAction(
  _prevState: PasswordFormState,
  formData: FormData,
): Promise<PasswordFormState> {
  const [t, localeName] = await Promise.all([
    getTranslations("auth.errors"),
    getLocale(),
  ])
  const locale = localeName as Locale
  const area = parseArea(formData.get("area"))
  const parsed = emailSchema.safeParse(formData.get("email"))
  if (!parsed.success) return { error: t("invalidEmail") }
  const email = parsed.data

  const ip = await getClientIp()
  if (
    (await isRateLimited(`reset:ip:${ip}`, 10, 3600)) ||
    (await isRateLimited(`reset:email:${hashIdentifier(email)}`, 3, 3600))
  ) {
    return { error: t("tooManyRequests") }
  }

  try {
    const admin = createAdminClient()
    const { data, error } = await admin.auth.admin.generateLink({
      type: "recovery",
      email,
    })
    const tokenHash = data?.properties?.hashed_token
    if (error || !tokenHash) {
      // E-mail sem conta (ou falha do Auth): mesma resposta para quem pediu.
      logger.info("auth.password_reset.no_link", {
        error: error?.message ?? "sem token",
      })
      return { success: t("genericSent") }
    }

    const link = `${await getBaseUrl()}${areaPrefix(area)}/redefinir-senha?token=${encodeURIComponent(tokenHash)}`
    const content = resetEmailContent(link, area, locale)
    const result = await sendEmail({
      to: email,
      subject: content.subject,
      html: content.html,
    })
    if (result.skipped && process.env.NODE_ENV !== "production") {
      // Sem Resend no ambiente local: o link aparece no console do servidor.
      console.log(`[email] link de redefinição de senha: ${link}`)
    }
    if (result.error) {
      logger.error("auth.password_reset.send_failed", { error: result.error })
    }
  } catch (error) {
    logger.error("auth.password_reset.failed", {
      error: error instanceof Error ? error.message : String(error),
    })
  }

  return { success: t("genericSent") }
}

/**
 * Define a nova senha a partir do link. O token só é consumido aqui (no
 * envio do formulário), e não ao abrir a página, para que leitores de link
 * de antivírus/e-mail não o invalidem antes do usuário.
 */
export async function resetPasswordAction(
  _prevState: PasswordFormState,
  formData: FormData,
): Promise<PasswordFormState> {
  const [t, localeName] = await Promise.all([
    getTranslations("auth.errors"),
    getLocale(),
  ])
  const locale = localeName as Locale
  const area = parseArea(formData.get("area"))
  const token = String(formData.get("token") ?? "")
  if (!token) {
    return { error: t("invalidLink"), needsNewLink: true }
  }

  const parsed = newPasswordSchema.safeParse(
    {
      password: formData.get("password"),
      confirm: formData.get("confirm"),
    },
    { error: zodErrorMap(locale) },
  )
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    // O schema tem mensagens próprias (pt-BR): traduzidas por campo.
    if (issue?.path[0] === "password" && issue.code === "too_small") {
      return { error: t("passwordMin") }
    }
    if (issue?.path[0] === "password" && issue.code === "too_big") {
      return { error: t("passwordMax") }
    }
    if (issue?.path[0] === "confirm") return { error: t("mismatch") }
    return { error: issue?.message ?? t("invalidData") }
  }

  const supabase = await createClient()
  const { error: verifyError } = await supabase.auth.verifyOtp({
    type: "recovery",
    token_hash: token,
  })
  if (verifyError) {
    return {
      error: t("expiredLink"),
      needsNewLink: true,
    }
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  })
  if (error) {
    logger.warn("auth.password_reset.update_failed", {
      code: error.code ?? null,
      error: error.message,
    })
    return {
      error:
        error.code === "same_password" ? t("samePassword") : t("saveFailed"),
      needsNewLink: true,
    }
  }

  redirect(area === "portal" ? "/portal" : "/app")
}
