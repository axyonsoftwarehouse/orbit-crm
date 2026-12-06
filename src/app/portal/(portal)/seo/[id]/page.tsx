import Link from "next/link"
import { notFound } from "next/navigation"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import { ArrowLeft, ExternalLink, Globe } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  SeoCheckStatusBadge,
  SeoScoreBadge,
  SeoSeverityBadge,
} from "@/components/app/seo-bits"
import type { Locale } from "@/i18n/config"
import { getPortalContact, getPortalSeoAudit } from "@/server/queries/portal"
import { formatDateTime } from "@/lib/format"

const CATEGORIES = [
  "Conteúdo",
  "Técnico",
  "Performance",
  "Segurança",
  "Social",
] as const

export default async function PortalSeoDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const contact = await getPortalContact()
  if (!contact) return null

  const [audit, t, localeName, timeZone] = await Promise.all([
    getPortalSeoAudit(contact.company_id, id),
    getTranslations("portal.seo"),
    getLocale(),
    getTimeZone(),
  ])
  if (!audit) notFound()
  const locale = localeName as Locale

  const result = audit.result
  const checksByCategory = CATEGORIES.map((category) => ({
    category,
    checks: (result?.checks ?? []).filter(
      (check) => check.category === category,
    ),
  })).filter((group) => group.checks.length > 0)

  return (
    <div className="space-y-6">
      <Link
        href="/portal/seo"
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
      >
        <ArrowLeft className="size-4" />
        {t("title")}
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Globe className="text-muted-foreground size-5" />
            <h1 className="font-heading text-xl font-semibold tracking-tight">
              {audit.label}
            </h1>
          </div>
          <a
            href={audit.url}
            target="_blank"
            rel="noreferrer"
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
          >
            {audit.url}
            <ExternalLink className="size-3.5" />
          </a>
        </div>
        <SeoScoreBadge score={audit.score} />
      </div>

      {!result ? (
        <Card>
          <CardContent className="text-muted-foreground py-10 text-center text-sm">
            {t("noAuditDetail")}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-0">
                <CardTitle className="text-sm">{t("checks")}</CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-semibold">
                {audit.checks_total}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-0">
                <CardTitle className="text-sm">{t("passed")}</CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400">
                {result.summary.passed}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-0">
                <CardTitle className="text-sm">{t("warnings")}</CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-semibold text-amber-600 dark:text-amber-400">
                {result.summary.warnings}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-0">
                <CardTitle className="text-sm">{t("failed")}</CardTitle>
              </CardHeader>
              <CardContent className="text-destructive text-2xl font-semibold">
                {result.summary.failed}
              </CardContent>
            </Card>
          </div>

          <p className="text-muted-foreground text-sm">
            {t("completedAt", {
              date: formatDateTime(
                audit.created_at,
                undefined,
                timeZone,
                locale,
              ),
            })}
          </p>

          {audit.ai_summary ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("aiSummary")}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm whitespace-pre-wrap">
                  {audit.ai_summary}
                </p>
              </CardContent>
            </Card>
          ) : null}

          <div className="space-y-4">
            {checksByCategory.map((group) => (
              <Card key={group.category}>
                <CardHeader>
                  <CardTitle className="text-base">
                    {t(`categories.${group.category}`)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="divide-y p-0">
                  {group.checks.map((check) => (
                    <div
                      key={check.id}
                      className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium">
                            {check.label}
                          </span>
                          <SeoSeverityBadge severity={check.severity} />
                        </div>
                        <p className="text-muted-foreground text-sm">
                          {check.message}
                        </p>
                      </div>
                      <SeoCheckStatusBadge status={check.status} />
                    </div>
                  ))}
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
