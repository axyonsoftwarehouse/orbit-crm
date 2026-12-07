"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { sendCampaignAction } from "@/server/actions/campaigns"

export function SendCampaignButton({
  campaignId,
  pendingCount,
  mode = "send",
}: {
  campaignId: string
  pendingCount: number
  /** `resume`: retoma um envio interrompido ou reenvia as falhas. */
  mode?: "send" | "resume"
}) {
  const t = useTranslations("campaigns")
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [confirming, setConfirming] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function handleSend() {
    setError(null)
    setFeedback(null)
    startTransition(async () => {
      const res = await sendCampaignAction(campaignId)
      if (res.error) {
        setError(res.error)
      } else {
        setFeedback(
          t("sentSummary", {
            sent: res.sent ?? 0,
            failed: res.failed ?? 0,
            skipped: res.skipped ?? 0,
          }),
        )
        setConfirming(false)
        router.refresh()
      }
    })
  }

  return (
    <div className="space-y-2">
      {!confirming ? (
        <Button
          type="button"
          onClick={() => setConfirming(true)}
          disabled={(mode === "send" && pendingCount === 0) || isPending}
        >
          <Send className="mr-1.5 size-4" />
          {t(mode === "resume" ? "resumeSend" : "sendNow", {
            count: pendingCount,
          })}
        </Button>
      ) : (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/40">
          <span className="font-medium">
            {t("confirmSendPrompt", { count: pendingCount })}
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={handleSend}
              disabled={isPending}
            >
              {isPending ? t("sending") : t("confirmSendButton")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setConfirming(false)}
              disabled={isPending}
            >
              {t("cancel")}
            </Button>
          </div>
        </div>
      )}
      {feedback && (
        <p
          role="status"
          className="text-sm text-emerald-700 dark:text-emerald-400"
        >
          {feedback}
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  )
}
