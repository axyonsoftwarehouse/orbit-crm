import type { Metadata } from "next"
import Link from "next/link"
import { NextIntlClientProvider } from "next-intl"
import { getMessagesFor, translatorFor } from "@/i18n/config"
import { createAdminClient } from "@/lib/supabase/admin"
import { PortalAuthCard } from "@/components/auth/portal-auth-card"
import { lookupPortalInvitation } from "@/server/portal-invitations"
import { resolvePublicLocale } from "@/server/public-locale"
import { AcceptPortalInviteForm } from "./accept-portal-invite-form"

export const metadata: Metadata = {
  title: "Portal invitation",
}

export default async function PortalConvitePage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const guestLocale = await resolvePublicLocale()
  const lookup = await lookupPortalInvitation(
    createAdminClient(),
    token,
    guestLocale,
  )

  if (!lookup.ok) {
    const [messages, t] = await Promise.all([
      getMessagesFor(guestLocale),
      translatorFor(guestLocale, "portal.auth"),
    ])
    return (
      <NextIntlClientProvider locale={guestLocale} messages={messages}>
        <PortalAuthCard title={t("inviteTitle")}>
          <div className="space-y-3 text-sm">
            <p>{lookup.message}</p>
            <Link href="/portal/login" className="text-primary hover:underline">
              {t("goToLogin")}
            </Link>
          </div>
        </PortalAuthCard>
      </NextIntlClientProvider>
    )
  }

  const { invitation } = lookup
  const locale = await resolvePublicLocale(invitation.locale)
  const [messages, t] = await Promise.all([
    getMessagesFor(locale),
    translatorFor(locale, "portal.auth"),
  ])

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <PortalAuthCard
        title={t("inviteGreeting", { name: invitation.contactName })}
        description={t.rich("inviteDescription", {
          tenant: invitation.tenantName,
          b: (chunks) => <strong>{chunks}</strong>,
        })}
      >
        <AcceptPortalInviteForm token={token} email={invitation.email} />
      </PortalAuthCard>
    </NextIntlClientProvider>
  )
}
