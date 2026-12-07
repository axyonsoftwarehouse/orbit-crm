import Link from "next/link"
import { getLocale, getTranslations } from "next-intl/server"
import { Mail, Plus, Send } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { formatDateTime } from "@/lib/format"
import type { Locale } from "@/lib/user-prefs"
import { getActiveMembership } from "@/lib/tenant"
import { listCampaigns } from "@/server/queries/campaigns"

export default async function CampaignsPage() {
  const active = await getActiveMembership()
  if (!active) return null

  const [campaigns, t, locale] = await Promise.all([
    listCampaigns(active.tenantId),
    getTranslations("campaigns"),
    getLocale(),
  ])

  return (
    <div className="space-y-6">
      <div
        data-tour="campaigns-header"
        className="flex flex-wrap items-center justify-between gap-4"
      >
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("title")}
          </h1>
          <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
        </div>
        <Link href="/app/campanhas/nova" className={buttonVariants()}>
          <Plus className="mr-1.5 size-4" />
          {t("newCampaign")}
        </Link>
      </div>

      {campaigns.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <Mail className="text-muted-foreground size-10" />
            <div className="space-y-1">
              <p className="font-medium">{t("emptyTitle")}</p>
              <p className="text-muted-foreground max-w-md text-sm">
                {t("emptyDescription")}
              </p>
            </div>
            <Link
              href="/app/campanhas/nova"
              className={buttonVariants({ className: "mt-2" })}
            >
              <Plus className="mr-1.5 size-4" />
              {t("newCampaign")}
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {campaigns.map((c) => {
            const statusLabel =
              c.status === "sent"
                ? t("status.sent")
                : c.status === "sending"
                  ? t("status.sending")
                  : t("status.draft")

            return (
              <Link key={c.id} href={`/app/campanhas/${c.id}`}>
                <Card className="hover:border-primary/40 transition-colors">
                  <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{c.name}</span>
                        <Badge
                          variant={
                            c.status === "sent" ? "default" : "secondary"
                          }
                        >
                          {statusLabel}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground truncate text-sm">
                        {c.subject}
                      </p>
                    </div>
                    <div className="text-muted-foreground flex flex-wrap items-center gap-4 text-xs">
                      <span className="inline-flex items-center gap-1">
                        <Send className="size-3.5" />
                        {t("stats", {
                          sent: c.sent_count,
                          total: c.total_recipients,
                        })}
                      </span>
                      <span>
                        {formatDateTime(
                          c.sent_at ?? c.created_at,
                          undefined,
                          undefined,
                          locale as Locale,
                        )}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
