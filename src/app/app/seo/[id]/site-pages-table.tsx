import Link from "next/link"
import { useLocale, useTranslations } from "next-intl"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { cn } from "@/lib/utils"
import {
  SITE_ISSUE_SEVERITY,
  type SiteAuditResult,
  type SiteIssueType,
} from "@/server/seo/site/types"
import { groupSiteIssues } from "./site-issues-list"

/** Só aceita tipos conhecidos; qualquer outro valor vira "sem filtro". */
export function parseSiteIssueFilter(
  value: unknown,
): SiteIssueType | undefined {
  return typeof value === "string" && Object.hasOwn(SITE_ISSUE_SEVERITY, value)
    ? (value as SiteIssueType)
    : undefined
}

export function SitePagesTable({
  site,
  filter,
}: {
  site: SiteAuditResult
  filter?: SiteIssueType
}) {
  const t = useTranslations("supportSeo.seo")
  const locale = useLocale()
  const number = new Intl.NumberFormat(locale)

  const issuesByUrl = new Map<string, number>()
  const filtered = new Set<string>()
  for (const issue of site.issues) {
    issuesByUrl.set(issue.url, (issuesByUrl.get(issue.url) ?? 0) + 1)
    if (issue.type === filter) filtered.add(issue.url)
  }
  const pages = filter
    ? site.pages.filter((page) => filtered.has(page.url))
    : site.pages
  const groups = groupSiteIssues(site)

  const chip = (active: boolean) =>
    cn(
      "rounded-full border px-2.5 py-1 text-xs whitespace-nowrap",
      active
        ? "border-primary bg-primary/10 text-primary font-medium"
        : "text-muted-foreground hover:text-foreground",
    )

  return (
    <div className="space-y-3">
      {groups.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          <Link href="?tab=pages" className={chip(!filter)}>
            {t("pages.filterAll")}
          </Link>
          {groups.map((group) => (
            <Link
              key={group.type}
              href={`?tab=pages&issue=${group.type}`}
              className={chip(filter === group.type)}
            >
              {t(`issues.${group.type}.title`)} ({group.pages})
            </Link>
          ))}
        </div>
      ) : null}

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("pages.colUrl")}</TableHead>
              <TableHead>{t("pages.colStatus")}</TableHead>
              <TableHead>{t("pages.colTitle")}</TableHead>
              <TableHead className="text-right">
                {t("pages.colWords")}
              </TableHead>
              <TableHead className="text-right">
                {t("pages.colIssues")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pages.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="text-muted-foreground h-20 text-center text-sm"
                >
                  {t("pages.empty")}
                </TableCell>
              </TableRow>
            ) : (
              pages.map((page) => (
                <TableRow key={page.url}>
                  <TableCell className="max-w-[18rem] truncate sm:max-w-[28rem]">
                    <a
                      href={page.url}
                      target="_blank"
                      rel="noreferrer"
                      title={page.url}
                      className="hover:underline"
                    >
                      {page.url}
                    </a>
                  </TableCell>
                  <TableCell
                    className={cn(
                      page.status === null || page.status >= 400
                        ? "text-destructive"
                        : "text-muted-foreground",
                    )}
                  >
                    {page.status ?? t("pages.fetchFailed")}
                  </TableCell>
                  <TableCell
                    className="text-muted-foreground max-w-[16rem] truncate"
                    title={page.title ?? undefined}
                  >
                    {page.title ?? "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-right">
                    {number.format(page.wordCount)}
                  </TableCell>
                  <TableCell className="text-right">
                    {number.format(issuesByUrl.get(page.url) ?? 0)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
