import Link from "next/link"
import { getTranslations } from "next-intl/server"
import { APP_NAME } from "@/lib/constants"
import { LEGAL_PATHS } from "@/lib/legal"

export default async function AuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const t = await getTranslations("auth.layout")
  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <div className="bg-primary text-primary-foreground relative hidden flex-col justify-between overflow-hidden p-10 lg:flex">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-20 -right-20 size-72 rounded-full bg-white/10"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-24 -left-10 size-80 rounded-full bg-white/5"
        />

        <div className="relative flex items-center gap-2">
          <div className="flex size-9 items-center justify-center rounded-xl bg-white/15">
            <span className="font-heading text-lg font-bold">O</span>
          </div>
          <span className="font-heading text-lg font-semibold">{APP_NAME}</span>
        </div>

        <div className="relative space-y-3">
          <h2 className="font-heading text-3xl leading-tight font-semibold">
            {t("tagline")}
          </h2>
          <p className="text-sm text-white/80">{t("subtitle")}</p>
        </div>

        <p className="relative flex flex-wrap gap-x-3 text-xs text-white/60">
          <span>
            © {new Date().getFullYear()} {APP_NAME}
          </span>
          <Link href={LEGAL_PATHS.terms} className="hover:text-white">
            {t("terms")}
          </Link>
          <Link href={LEGAL_PATHS.privacy} className="hover:text-white">
            {t("privacy")}
          </Link>
        </p>
      </div>

      <div className="relative flex items-center justify-center p-6">
        {children}
      </div>
    </div>
  )
}
