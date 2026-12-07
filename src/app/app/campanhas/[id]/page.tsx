import Link from "next/link"
import { notFound } from "next/navigation"
import { getLocale, getTranslations } from "next-intl/server"
import { ArrowLeft, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { isCampaignSending, isSendableRecipient } from "@/lib/campaign-status"
import { formatDateTime } from "@/lib/format"
import type { Locale } from "@/lib/user-prefs"
import { getActiveMembership } from "@/lib/tenant"
import { deleteCampaignAction } from "@/server/actions/campaigns"
import { getCampaignDetail } from "@/server/queries/campaigns"
import { SendCampaignButton } from "./send-campaign-button"

export default async function CampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const active = await getActiveMembership()
  if (!active) return null

  const { id } = await params
  const [campaign, t, locale] = await Promise.all([
    getCampaignDetail(active.tenantId, id),
    getTranslations("campaigns"),
    getLocale(),
  ])

  if (!campaign) notFound()

  const sendableCount = campaign.recipients.filter(isSendableRecipient).length
  // Rascunho, envio interrompido ou enviada com falhas a reenviar.
  const canSend =
    campaign.status === "draft" ||
    (!isCampaignSending(campaign) &&
      (campaign.status === "sending" || sendableCount > 0))
  const sentCount = campaign.recipients.filter(
    (r) => r.status === "sent",
  ).length
  const failedCount = campaign.recipients.filter(
    (r) => r.status === "failed",
  ).length
  const skippedCount = campaign.recipients.filter(
    (r) => r.status === "skipped",
  ).length

  const statusLabel =
    campaign.status === "sent"
      ? t("status.sent")
      : campaign.status === "sending"
        ? t("status.sending")
        : t("status.draft")

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/app/campanhas"
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          <ArrowLeft className="mr-1.5 size-4" />
          {t("back")}
        </Link>

        {campaign.status === "draft" && (
          <form action={deleteCampaignAction}>
            <input type="hidden" name="id" value={campaign.id} />
            <Button type="submit" variant="outline" size="sm">
              <Trash2 className="mr-1.5 size-4" />
              {t("delete")}
            </Button>
          </form>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            {campaign.name}
          </h1>
          <Badge variant={campaign.status === "sent" ? "default" : "secondary"}>
            {statusLabel}
          </Badge>
        </div>
        <p className="text-muted-foreground text-sm">
          {campaign.sent_at
            ? t("sentAt", {
                date: formatDateTime(
                  campaign.sent_at,
                  undefined,
                  undefined,
                  locale as Locale,
                ),
              })
            : t("createdAt", {
                date: formatDateTime(
                  campaign.created_at,
                  undefined,
                  undefined,
                  locale as Locale,
                ),
              })}
        </p>
      </div>

      {canSend && (
        <SendCampaignButton
          campaignId={campaign.id}
          pendingCount={sendableCount}
          mode={campaign.status === "draft" ? "send" : "resume"}
        />
      )}

      <div className="grid gap-4 sm:grid-cols-4">
        <Card>
          <CardContent className="py-4">
            <p className="text-muted-foreground text-xs">
              {t("counters.total")}
            </p>
            <p className="text-2xl font-semibold">
              {campaign.recipients.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <p className="text-muted-foreground text-xs">
              {t("counters.sent")}
            </p>
            <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400">
              {sentCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <p className="text-muted-foreground text-xs">
              {t("counters.skipped")}
            </p>
            <p className="text-2xl font-semibold">{skippedCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <p className="text-muted-foreground text-xs">
              {t("counters.failed")}
            </p>
            <p className="text-destructive text-2xl font-semibold">
              {failedCount}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("messagePreview")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>
            <span className="text-muted-foreground">
              {t("fields.subject")}:{" "}
            </span>
            <span className="font-medium">{campaign.subject}</span>
          </p>
          <div className="bg-muted/40 rounded-md border p-3 leading-relaxed whitespace-pre-wrap">
            {campaign.body}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("recipientsTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="divide-y rounded-md border">
            {campaign.recipients.map((r) => {
              const badgeLabel =
                r.status === "sent"
                  ? t("recipientStatus.sent")
                  : r.status === "failed"
                    ? t("recipientStatus.failed")
                    : r.status === "skipped"
                      ? t("recipientStatus.skipped")
                      : t("recipientStatus.pending")
              const variant =
                r.status === "sent"
                  ? "default"
                  : r.status === "failed"
                    ? "destructive"
                    : "secondary"

              return (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <div className="font-medium">
                      {r.lead_id ? (
                        <Link
                          href={`/app/leads/${r.lead_id}`}
                          className="hover:underline"
                        >
                          {r.name}
                        </Link>
                      ) : (
                        r.name
                      )}
                      {r.company && (
                        <span className="text-muted-foreground font-normal">
                          {" "}
                          · {r.company}
                        </span>
                      )}
                    </div>
                    <p className="text-muted-foreground text-xs">{r.email}</p>
                  </div>
                  <Badge variant={variant}>{badgeLabel}</Badge>
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
