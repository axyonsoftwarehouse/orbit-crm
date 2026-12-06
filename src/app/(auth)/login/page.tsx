import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { DemoCredentials } from "@/components/app/demo-credentials"
import { APP_NAME } from "@/lib/constants"
import { LegalConsentNote } from "@/components/legal/legal-page"
import { AuthCorner } from "@/components/auth/language-switcher"
import { LoginForm } from "./login-form"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.login")
  return { title: t("metaTitle") }
}

export default async function LoginPage() {
  const t = await getTranslations("auth.login")
  const showDemo = process.env.NEXT_PUBLIC_DEMO_LOGIN === "true"
  return (
    <>
      <AuthCorner />
      <Card className="w-full max-w-sm">
        <CardHeader>
          <div className="bg-primary text-primary-foreground mb-1 flex size-10 items-center justify-center rounded-xl">
            <span className="font-heading text-lg font-bold">O</span>
          </div>
          <CardTitle className="text-lg">{APP_NAME}</CardTitle>
          <CardDescription>{t("subtitle")}</CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm />
          {showDemo ? (
            <DemoCredentials
              email="ana@orbit.demo"
              password="OrbitDemo#2026"
              label={t("demoLabel")}
            />
          ) : null}
          <p className="text-muted-foreground mt-4 text-center text-xs">
            {t("portalPrompt")}{" "}
            <a href="/portal/login" className="text-primary hover:underline">
              {t("portalLink")}
            </a>
          </p>
          <LegalConsentNote variant="signIn" />
        </CardContent>
      </Card>
    </>
  )
}
