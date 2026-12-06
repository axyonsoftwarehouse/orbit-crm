"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { respondPublicEstimateAction } from "@/server/actions/public-document"

export function RespondButtons({ token }: { token: string }) {
  const t = useTranslations("publicDocs.document")
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [confirming, setConfirming] = useState<"accept" | "decline" | null>(
    null,
  )
  const [error, setError] = useState<string | null>(null)

  function respond(accept: boolean) {
    setError(null)
    startTransition(async () => {
      const result = await respondPublicEstimateAction(token, accept)
      if ("error" in result) {
        setError(result.error)
        return
      }
      router.refresh()
    })
  }

  if (confirming) {
    const accept = confirming === "accept"
    return (
      <div className="space-y-3 rounded-xl border p-4">
        <p className="text-sm">
          {accept ? t("confirmAccept") : t("confirmDecline")}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => respond(accept)}
            disabled={isPending}
            variant={accept ? "default" : "destructive"}
          >
            {isPending
              ? t("sending")
              : accept
                ? t("confirmAcceptButton")
                : t("confirmDeclineButton")}
          </Button>
          <Button
            variant="outline"
            onClick={() => setConfirming(null)}
            disabled={isPending}
          >
            {t("back")}
          </Button>
        </div>
        {error ? <p className="text-destructive text-sm">{error}</p> : null}
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setConfirming("accept")}>
          {t("acceptButton")}
        </Button>
        <Button variant="outline" onClick={() => setConfirming("decline")}>
          {t("declineButton")}
        </Button>
      </div>
      {error ? <p className="text-destructive text-sm">{error}</p> : null}
    </div>
  )
}
