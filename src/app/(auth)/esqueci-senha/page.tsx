import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form"
import { AuthCorner } from "@/components/auth/language-switcher"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.forgot")
  return { title: t("metaTitle") }
}

export default async function EsqueciSenhaPage() {
  const t = await getTranslations("auth.forgot")
  return (
    <>
      <AuthCorner />
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-lg">{t("title")}</CardTitle>
          <CardDescription>{t("description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <ForgotPasswordForm area="app" />
        </CardContent>
      </Card>
    </>
  )
}
