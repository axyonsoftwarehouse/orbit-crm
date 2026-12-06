import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { PortalAuthCard } from "@/components/auth/portal-auth-card"
import { DemoCredentials } from "@/components/app/demo-credentials"
import { PortalLoginForm } from "./login-form"
import { LegalConsentNote } from "@/components/legal/legal-page"

export const metadata: Metadata = {
  title: "Client portal",
}

export default async function PortalLoginPage() {
  const [t, tLegal] = await Promise.all([
    getTranslations("portal.auth"),
    getTranslations("auth.legal"),
  ])
  const showDemo = process.env.NEXT_PUBLIC_DEMO_LOGIN === "true"
  return (
    <PortalAuthCard title={t("title")} description={t("loginDescription")}>
      <PortalLoginForm />
      {showDemo ? (
        <DemoCredentials
          email="cliente@orbit.demo"
          password="Portal#2026"
          label={t("demoLabel")}
        />
      ) : null}
      <LegalConsentNote action={tLegal("signInAction")} />
    </PortalAuthCard>
  )
}
