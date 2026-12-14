import Link from "next/link"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import { ArrowUpRight, Search } from "lucide-react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ExportButton } from "@/components/app/export-button"
import { Pagination } from "@/components/app/pagination"
import { SeoAuditStatusBadge, SeoScoreBadge } from "@/components/app/seo-bits"
import { formatDate } from "@/lib/format"
import type { Locale } from "@/i18n/config"
import { getMemberships } from "@/lib/auth"
import { getActiveTenant } from "@/lib/tenant"
import { PAGE_SIZE, parsePage } from "@/lib/pagination"
import { listCompanies } from "@/server/queries/companies"
import { listSeoSitesPage } from "@/server/queries/seo"
import { RunAuditButton } from "./run-audit-button"
import { SeoSiteFormDialog } from "./seo-site-form-dialog"

export const maxDuration = 300

export default async function SeoPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>
}) {
  const { page: pageParam } = await searchParams
  const page = parsePage(pageParam)
  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  if (!active) return null

  const [rawLocale, timeZone, t, companies, { rows: sites, total }] =
    await Promise.all([
      getLocale(),
      getTimeZone(),
      getTranslations("supportSeo.seo"),
      listCompanies(active.tenantId),
      listSeoSitesPage(active.tenantId, { page, pageSize: PAGE_SIZE }),
    ])
  const locale = rawLocale as Locale

  const companyOptions = companies.map((company) => ({
    id: company.id,
    name: company.name,
  }))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">
            {t("subtitle", { total })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ExportButton href="/app/exportar/seo" />
          <SeoSiteFormDialog companies={companyOptions} />
        </div>
      </div>

      {sites.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed p-12 text-center">
          <Search className="text-muted-foreground size-6" />
          <div className="space-y-1">
            <p className="text-sm font-medium">{t("emptyTitle")}</p>
            <p className="text-muted-foreground text-sm">
              {t("emptyDescription")}
            </p>
          </div>
        </div>
      ) : (
        <div className="bg-card overflow-hidden rounded-2xl border shadow-[0_6px_24px_-14px_rgba(23,23,37,0.18)] dark:shadow-none">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("colSite")}</TableHead>
                <TableHead>{t("colClient")}</TableHead>
                <TableHead>{t("colScore")}</TableHead>
                <TableHead>{t("colLastAudit")}</TableHead>
                <TableHead className="w-0" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {sites.map((site) => (
                <TableRow key={site.id}>
                  <TableCell>
                    <div className="space-y-0.5">
                      <Link
                        href={`/app/seo/${site.id}`}
                        className="font-medium hover:underline"
                      >
                        {site.label}
                      </Link>
                      <p className="text-muted-foreground max-w-[280px] truncate text-xs">
                        {site.url}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {site.company?.name ?? "—"}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <SeoScoreBadge score={site.latestAudit?.score ?? null} />
                      {site.latestAudit ? (
                        <SeoAuditStatusBadge status={site.latestAudit.status} />
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {site.latestAudit
                      ? formatDate(
                          site.latestAudit.created_at,
                          timeZone,
                          locale,
                        )
                      : t("neverAudited")}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-2">
                      <RunAuditButton
                        siteId={site.id}
                        label={t("auditShort")}
                      />
                      <Link
                        href={`/app/seo/${site.id}`}
                        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
                      >
                        {t("open")}
                        <ArrowUpRight className="size-3.5" />
                      </Link>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Pagination
        page={page}
        total={total}
        hrefFor={(target) =>
          target > 1 ? `/app/seo?page=${target}` : "/app/seo"
        }
      />
    </div>
  )
}
