import Link from "next/link"
import { getTranslations } from "next-intl/server"
import { Button } from "@/components/ui/button"

export default async function NotFound() {
  const t = await getTranslations("common.errorPage")
  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="max-w-sm space-y-3 text-center">
        <p className="text-muted-foreground text-sm">404</p>
        <h1 className="text-lg font-semibold">{t("notFound")}</h1>
        <Button nativeButton={false} render={<Link href="/app" />}>
          {t("goToApp")}
        </Button>
      </div>
    </div>
  )
}
