import Link from "next/link"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import { Search } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { SeoScoreBadge } from "@/components/app/seo-bits"
import type { Locale } from "@/i18n/config"
import { formatDate } from "@/lib/format"
import { getPortalContact, listPortalSeoSites } from "@/server/queries/portal"

export default async function PortalSeoPage() {
  const contact = await getPortalContact()
  if (!contact) return null

  const [sites, t, localeName, timeZone] = await Promise.all([
    listPortalSeoSites(contact.company_id),
    getTranslations("portal.seo"),
    getLocale(),
    getTimeZone(),
  ])
  const locale = localeName as Locale

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-xl font-semibold tracking-tight">
          {t("title")}
        </h1>
        <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
      </div>

      {sites.length === 0 ? (
        <div className="text-muted-foreground rounded-2xl border border-dashed p-12 text-center text-sm">
          {t("empty")}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {sites.map((site) => (
            <Card key={site.id}>
              <CardContent className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/portal/seo/${site.id}`}
                      className="font-heading block truncate text-sm font-semibold hover:underline"
                    >
                      {site.label}
                    </Link>
                    <p className="text-muted-foreground truncate text-xs">
                      {site.url}
                    </p>
                  </div>
                  <SeoScoreBadge score={site.score} />
                </div>

                <div className="text-muted-foreground flex items-center justify-between text-xs">
                  <span>
                    {site.last_audit_at
                      ? t("lastAudit", {
                          date: formatDate(
                            site.last_audit_at,
                            timeZone,
                            locale,
                          ),
                        })
                      : t("noAudit")}
                  </span>
                  {site.last_audit_at ? (
                    <span>
                      {t("issuesCount", { count: site.issues_total })}
                    </span>
                  ) : null}
                </div>

                {!site.last_audit_at ? (
                  <div className="text-muted-foreground flex items-center gap-2 text-xs">
                    <Search className="size-3.5" />
                    {t("notPublished")}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
