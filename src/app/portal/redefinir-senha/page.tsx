import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { PortalAuthCard } from "@/components/auth/portal-auth-card"
import { ResetPasswordForm } from "@/components/auth/reset-password-form"

export const metadata: Metadata = {
  title: "New password · Client portal",
}

export default async function PortalRedefinirSenhaPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const [{ token }, t] = await Promise.all([
    searchParams,
    getTranslations("portal.auth"),
  ])
  return (
    <PortalAuthCard title={t("resetTitle")} description={t("resetDescription")}>
      <ResetPasswordForm area="portal" token={token ?? ""} />
    </PortalAuthCard>
  )
}
