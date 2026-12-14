import Link from "next/link"
import { useTranslations } from "next-intl"
import { SeoSeverityBadge } from "@/components/app/seo-bits"
import type { SeoCheckSeverity } from "@/server/seo/audit"
import {
  SITE_ISSUE_SEVERITY,
  type SiteAuditResult,
  type SiteIssueType,
} from "@/server/seo/site/types"

const SEVERITY_ORDER: Record<SeoCheckSeverity, number> = {
  major: 0,
  moderate: 1,
  minor: 2,
}

export type SiteIssueGroup = {
  type: SiteIssueType
  severity: SeoCheckSeverity
  pages: number
}

/** Agrupa por tipo, contando páginas distintas; ordena por gravidade e depois por nº de páginas. */
export function groupSiteIssues(site: SiteAuditResult): SiteIssueGroup[] {
  const byType = new Map<SiteIssueType, Set<string>>()
  for (const issue of site.issues) {
    if (!Object.hasOwn(SITE_ISSUE_SEVERITY, issue.type)) continue
    const urls = byType.get(issue.type) ?? new Set<string>()
    urls.add(issue.url)
    byType.set(issue.type, urls)
  }
  return [...byType.entries()]
    .map(([type, urls]) => ({
      type,
      severity: SITE_ISSUE_SEVERITY[type] as SeoCheckSeverity,
      pages: urls.size,
    }))
    .sort(
      (a, b) =>
        SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
        b.pages - a.pages ||
        a.type.localeCompare(b.type),
    )
}

export function SiteIssuesList({ site }: { site: SiteAuditResult }) {
  const t = useTranslations("supportSeo.seo")
  const groups = groupSiteIssues(site)

  if (groups.length === 0) {
    return <p className="text-muted-foreground text-sm">{t("site.noIssues")}</p>
  }

  return (
    <ul className="divide-y rounded-lg border">
      {groups.map((group) => (
        <li
          key={group.type}
          className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
        >
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">
                {t(`issues.${group.type}.title`)}
              </span>
              <SeoSeverityBadge severity={group.severity} />
            </div>
            <p className="text-muted-foreground text-sm">
              {t(`issues.${group.type}.help`)}
            </p>
            <Link
              href={`?tab=pages&issue=${group.type}`}
              className="text-primary text-xs hover:underline"
            >
              {t("site.viewPages")}
            </Link>
          </div>
          <div className="flex shrink-0 items-baseline gap-1">
            <span className="text-lg font-semibold">{group.pages}</span>
            <span className="text-muted-foreground text-xs">
              {t("site.pagesAffected", { count: group.pages })}
            </span>
          </div>
        </li>
      ))}
    </ul>
  )
}

const NOTICE_CLASS =
  "rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300"

/**
 * Aviso de rastreamento incompleto: `partial` = acabou o tempo; sem
 * `partial` e com `complete === false` = parou no limite de páginas.
 * Auditorias antigas não têm `complete` e só mostram o aviso de tempo.
 */
export function SiteCrawlNotice({ site }: { site: SiteAuditResult }) {
  const t = useTranslations("supportSeo.seo")
  if (site.partial) return <p className={NOTICE_CLASS}>{t("site.partial")}</p>
  if (site.complete === false) {
    return <p className={NOTICE_CLASS}>{t("site.pageLimit")}</p>
  }
  return null
}
