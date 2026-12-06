import Link from "next/link"
import { getLocale } from "next-intl/server"
import { NextIntlClientProvider } from "next-intl"
import { createAdminClient } from "@/lib/supabase/admin"
import { getUser } from "@/lib/auth"
import { getMessagesFor, translatorFor, type Locale } from "@/i18n/config"
import { AuthCorner } from "@/components/auth/language-switcher"
import { getInviteLocale } from "@/server/invite-locale"
import { AcceptInvitationForm } from "./accept-invitation-form"

type InvitationRow = {
  email: string
  role: string
  locale: string | null
  accepted_at: string | null
  expires_at: string
  tenant: { name: string } | null
}

export default async function ConvitePage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const admin = createAdminClient()
  const { data } = await admin
    .from("invitations")
    .select(
      "email, role, locale, accepted_at, expires_at, tenant:tenants(name)",
    )
    .eq("token", token)
    .maybeSingle()

  const invitation = data as unknown as InvitationRow | null
  const user = await getUser()

  // Sem sessão, a tela usa o idioma do convite (a menos que a pessoa tenha
  // escolhido outro no seletor); convite inexistente segue o idioma da requisição.
  const locale: Locale = invitation
    ? await getInviteLocale(invitation.locale)
    : ((await getLocale()) as Locale)
  const [messages, t] = await Promise.all([
    getMessagesFor(locale),
    translatorFor(locale, "auth"),
  ])

  let message: string | null = null
  if (!invitation) message = t("errors.inviteInvalid")
  else if (invitation.accepted_at) message = t("errors.inviteUsed")
  else if (new Date(invitation.expires_at) < new Date())
    message = t("errors.inviteExpired")

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <AuthCorner />
      {!invitation || message ? (
        <div className="w-full max-w-sm space-y-3 text-center">
          <h1 className="font-heading text-xl font-semibold">
            {t("invite.title")}
          </h1>
          <p className="text-muted-foreground text-sm">{message}</p>
          <Link href="/login" className="text-primary text-sm hover:underline">
            {t("invite.goLogin")}
          </Link>
        </div>
      ) : (
        <AcceptInvitationForm
          token={token}
          email={invitation.email}
          tenantName={invitation.tenant?.name ?? null}
          loggedEmail={user?.email ?? null}
        />
      )}
    </NextIntlClientProvider>
  )
}
