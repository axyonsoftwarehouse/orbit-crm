import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { PortalAuthCard } from "@/components/auth/portal-auth-card"
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form"

export const metadata: Metadata = {
  title: "Forgot password · Client portal",
}

export default async function PortalEsqueciSenhaPage() {
  const t = await getTranslations("portal.auth")
  return (
    <PortalAuthCard
      title={t("forgotTitle")}
      description={t("forgotDescription")}
    >
      <ForgotPasswordForm area="portal" />
    </PortalAuthCard>
  )
}
