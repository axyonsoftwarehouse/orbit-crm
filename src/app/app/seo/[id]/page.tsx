import Link from "next/link"
import { notFound } from "next/navigation"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import {
  ArrowLeft,
  Download,
  ExternalLink,
  Globe,
  ShieldCheck,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  SeoAuditStatusBadge,
  SeoCheckStatusBadge,
  SeoScoreBadge,
  SeoSeverityBadge,
} from "@/components/app/seo-bits"
import { formatDate, formatDateTime } from "@/lib/format"
import type { Locale } from "@/i18n/config"
import { SEO_CHECK_INTERVAL_LABELS } from "@/lib/constants"
import { getMemberships } from "@/lib/auth"
import { getActiveTenant } from "@/lib/tenant"
import { updateSeoMonitoringAction } from "@/server/actions/seo"
import { isManager } from "@/server/permissions"
import {
  getLatestSeoAudit,
  getSeoSite,
  listSeoAuditHistory,
} from "@/server/queries/seo"
import { DeleteSeoSiteButton } from "../delete-seo-site-button"
import { RunAuditButton } from "../run-audit-button"
import { isSiteAudit } from "@/server/seo/audit"
import { GenerateAiSummaryButton } from "./generate-ai-summary-button"
import { PageSpeedPanel } from "./pagespeed-panel"
import { SiteCrawlNotice, SiteIssuesList } from "./site-issues-list"
import { parseSiteIssueFilter, SitePagesTable } from "./site-pages-table"
import { parseSiteTab, SiteTabs } from "./site-tabs"

const CATEGORIES = [
  "Conteúdo",
  "Técnico",
  "Performance",
  "Segurança",
  "Social",
] as const

export const maxDuration = 300

export default async function SeoDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{
    tab?: string | string[]
    issue?: string | string[]
    error?: string | string[]
  }>
}) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  if (!active) return null

  const site = await getSeoSite(active.tenantId, id)
  if (!site) notFound()

  const [rawLocale, timeZone, t, tc, audit, history] = await Promise.all([
    getLocale(),
    getTimeZone(),
    getTranslations("supportSeo.seo"),
    getTranslations("common"),
    getLatestSeoAudit(active.tenantId, site.id),
    listSeoAuditHistory(active.tenantId, site.id),
  ])
  const locale = rawLocale as Locale

  const result = audit?.result ?? null
  // Abas só fazem sentido com uma auditoria concluída; fora disso, só a visão geral.
  const hasTabs = Boolean(
    audit && result && audit.status !== 1 && audit.status !== 3,
  )
  const tab = hasTabs ? parseSiteTab(query.tab) : "overview"
  const issueFilter = parseSiteIssueFilter(query.issue)
  const siteAudit = result && isSiteAudit(result) ? result : null
  const checksByCategory = CATEGORIES.map((category) => ({
    category,
    checks: (result?.checks ?? []).filter(
      (check) => check.category === category,
    ),
  })).filter((group) => group.checks.length > 0)

  return (
    <div className="space-y-6">
      <Link
        href="/app/seo"
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
      >
        <ArrowLeft className="size-4" />
        {t("title")}
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Globe className="text-muted-foreground size-5" />
            <h1 className="text-xl font-semibold tracking-tight">
              {site.label}
            </h1>
          </div>
          <a
            href={site.url}
            target="_blank"
            rel="noreferrer"
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
          >
            {site.url}
            <ExternalLink className="size-3.5" />
          </a>
          <p className="text-muted-foreground text-sm">
            {site.company?.name ?? t("detail.noClient")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {result && audit ? (
            <>
              <GenerateAiSummaryButton siteId={site.id} auditId={audit.id} />
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<a href={`/app/seo/${site.id}/relatorio`} download />}
              >
                <Download className="size-3.5" />
                {t("detail.pdf")}
              </Button>
            </>
          ) : null}
          <RunAuditButton siteId={site.id} />
          {isManager(active.role) ? <DeleteSeoSiteButton id={site.id} /> : null}
        </div>
      </div>

      {query.error === "running" ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
          {t("detail.alreadyRunning")}
        </div>
      ) : null}

      {hasTabs ? <SiteTabs siteId={site.id} active={tab} /> : null}

      {tab === "pages" ? (
        !siteAudit ? (
          <NoticeCard text={t("site.needsNewAudit")} />
        ) : !siteAudit.site ? (
          <NoticeCard text={t("site.crawlFailed")} />
        ) : (
          <SitePagesTable site={siteAudit.site} filter={issueFilter} />
        )
      ) : tab === "speed" ? (
        !siteAudit ? (
          <NoticeCard text={t("site.needsNewAudit")} />
        ) : (
          <PageSpeedPanel results={siteAudit.pageSpeed} />
        )
      ) : (
        <>
          {!audit ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
                <ShieldCheck className="text-muted-foreground size-6" />
                <p className="text-sm font-medium">
                  {t("detail.noAuditTitle")}
                </p>
                <p className="text-muted-foreground text-sm">
                  {t("detail.noAuditDescription")}
                </p>
                <RunAuditButton siteId={site.id} label={t("detail.runAudit")} />
              </CardContent>
            </Card>
          ) : audit.status === 3 ? (
            <Card>
              <CardHeader>
                <CardTitle>{t("detail.failedTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1">
                <p className="text-destructive text-sm">
                  {audit.error ?? t("detail.failedFallback")}
                </p>
                <p className="text-muted-foreground text-xs">
                  {t("detail.executedAt", {
                    date: formatDateTime(
                      audit.created_at,
                      undefined,
                      timeZone,
                      locale,
                    ),
                  })}
                </p>
              </CardContent>
            </Card>
          ) : audit.status === 1 ? (
            <Card>
              <CardHeader>
                <CardTitle>{t("detail.runningTitle")}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-muted-foreground text-sm">
                  {t("detail.runningDescription")}
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card>
                  <CardHeader className="pb-0">
                    <CardTitle className="text-sm">
                      {t("detail.score")}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex items-center gap-3">
                    <SeoScoreBadge score={audit.score} />
                    <span className="text-muted-foreground text-xs">
                      {t("detail.of100")}
                    </span>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-0">
                    <CardTitle className="text-sm">
                      {t("detail.checks")}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-2xl font-semibold">
                    {audit.checks_total}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-0">
                    <CardTitle className="text-sm">
                      {t("detail.passed")}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400">
                    {result?.summary.passed ?? 0}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-0">
                    <CardTitle className="text-sm">
                      {t("detail.issues")}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-2xl font-semibold text-amber-600 dark:text-amber-400">
                    {result?.summary.issuesTotal ?? audit.issues_total}
                  </CardContent>
                </Card>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-sm">
                <SeoAuditStatusBadge status={audit.status} />
                <span className="text-muted-foreground">
                  {t("detail.executedAtShort", {
                    date: formatDateTime(
                      audit.created_at,
                      undefined,
                      timeZone,
                      locale,
                    ),
                  })}
                </span>
                {result ? (
                  <span className="text-muted-foreground">
                    {t("detail.warningsAndFailures", {
                      warnings: result.summary.warnings,
                      failed: result.summary.failed,
                    })}
                  </span>
                ) : null}
              </div>

              {siteAudit ? (
                <Card>
                  <CardHeader>
                    <CardTitle>{t("site.title")}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {siteAudit.site ? (
                      <>
                        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                          <div className="space-y-1">
                            <p className="text-muted-foreground text-xs">
                              {t("site.score")}
                            </p>
                            {siteAudit.site.pagesAnalyzed > 0 ? (
                              <SeoScoreBadge score={siteAudit.site.siteScore} />
                            ) : (
                              <span className="text-lg font-semibold">—</span>
                            )}
                          </div>
                          <p className="text-muted-foreground text-sm">
                            {t("site.pagesAnalyzed", {
                              count: siteAudit.site.pagesAnalyzed,
                            })}
                          </p>
                        </div>
                        <p className="text-muted-foreground text-xs">
                          {t("site.scoreHelp")}
                        </p>
                        <SiteCrawlNotice site={siteAudit.site} />
                        <SiteIssuesList site={siteAudit.site} />
                      </>
                    ) : (
                      <p className="text-muted-foreground text-sm">
                        {t("site.crawlFailed")}
                      </p>
                    )}
                  </CardContent>
                </Card>
              ) : null}

              {audit.ai_summary ? (
                <Card>
                  <CardHeader>
                    <CardTitle>{t("detail.aiSummary")}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm whitespace-pre-wrap">
                      {audit.ai_summary}
                    </p>
                  </CardContent>
                </Card>
              ) : null}

              {checksByCategory.length === 0 ? (
                <Card>
                  <CardContent className="text-muted-foreground py-8 text-center text-sm">
                    {t("detail.noDetails")}
                  </CardContent>
                </Card>
              ) : (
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
                              {check.details ? (
                                <p className="text-muted-foreground text-xs">
                                  {check.details}
                                </p>
                              ) : null}
                            </div>
                            <SeoCheckStatusBadge status={check.status} />
                          </div>
                        ))}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </>
          )}

          <Card>
            <CardHeader>
              <CardTitle>{t("detail.monitoringTitle")}</CardTitle>
            </CardHeader>
            <CardContent>
              <form
                action={updateSeoMonitoringAction}
                className="flex flex-wrap items-end gap-3"
              >
                <input type="hidden" name="id" value={site.id} />
                <div className="space-y-1">
                  <label
                    htmlFor="seo-monitoring"
                    className="text-muted-foreground text-xs"
                  >
                    {t("detail.frequency")}
                  </label>
                  <select
                    id="seo-monitoring"
                    name="check_interval_days"
                    defaultValue={String(site.check_interval_days)}
                    className="border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3"
                  >
                    {Object.keys(SEO_CHECK_INTERVAL_LABELS).map((value) => (
                      <option key={value} value={value}>
                        {t(`intervals.${value as "0" | "1" | "7" | "30"}`)}
                      </option>
                    ))}
                  </select>
                </div>
                <Button type="submit" variant="outline" size="sm">
                  {tc("save")}
                </Button>
                <span className="text-muted-foreground text-xs">
                  {site.next_audit_at
                    ? t("detail.nextRun", {
                        date: formatDateTime(
                          site.next_audit_at,
                          undefined,
                          timeZone,
                          locale,
                        ),
                      })
                    : t("detail.noNextRun")}
                </span>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("detail.historyTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("detail.colDate")}</TableHead>
                    <TableHead>{t("detail.colStatus")}</TableHead>
                    <TableHead>{t("detail.colScore")}</TableHead>
                    <TableHead>{t("detail.colChecks")}</TableHead>
                    <TableHead>{t("detail.colIssues")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="text-muted-foreground h-20 text-center text-sm"
                      >
                        {t("detail.emptyHistory")}
                      </TableCell>
                    </TableRow>
                  ) : (
                    history.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="text-muted-foreground">
                          {formatDateTime(
                            item.created_at,
                            undefined,
                            timeZone,
                            locale,
                          )}
                        </TableCell>
                        <TableCell>
                          <SeoAuditStatusBadge status={item.status} />
                        </TableCell>
                        <TableCell>
                          <SeoScoreBadge score={item.score} />
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {item.checks_total}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {item.issues_total}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <p className="text-muted-foreground text-xs">
            {t("detail.lastCheck", {
              date: formatDate(audit?.created_at ?? null, timeZone, locale),
            })}
          </p>
        </>
      )}
    </div>
  )
}

function NoticeCard({ text }: { text: string }) {
  return (
    <Card>
      <CardContent className="text-muted-foreground py-8 text-center text-sm">
        {text}
      </CardContent>
    </Card>
  )
}
