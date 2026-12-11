"use client"

import { useEffect } from "react"
import { useTranslations } from "next-intl"
import * as Sentry from "@sentry/nextjs"
import { Button } from "@/components/ui/button"

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const t = useTranslations("common.errorPage")

  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="max-w-md space-y-3 text-center">
        <h1 className="text-lg font-semibold">{t("title")}</h1>
        <p className="text-muted-foreground text-sm">{t("description")}</p>
        {error.digest ? (
          <p className="text-muted-foreground text-xs">
            {t("code", { code: error.digest })}
          </p>
        ) : null}
        <Button onClick={() => reset()}>{t("retry")}</Button>
      </div>
    </div>
  )
}
