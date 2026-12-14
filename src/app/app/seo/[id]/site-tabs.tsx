import Link from "next/link"
import { useTranslations } from "next-intl"
import { LinkPending } from "@/components/app/link-pending"
import { cn } from "@/lib/utils"

export const SITE_TABS = ["overview", "pages", "speed"] as const
export type SiteTab = (typeof SITE_TABS)[number]

export function parseSiteTab(value: unknown): SiteTab {
  return SITE_TABS.includes(value as SiteTab) ? (value as SiteTab) : "overview"
}

export function SiteTabs({
  siteId,
  active,
}: {
  siteId: string
  active: SiteTab
}) {
  const t = useTranslations("supportSeo.seo.tabs")
  return (
    <div className="flex gap-1 overflow-x-auto border-b">
      {SITE_TABS.map((key) => (
        <Link
          key={key}
          href={
            key === "overview"
              ? `/app/seo/${siteId}`
              : `/app/seo/${siteId}?tab=${key}`
          }
          aria-current={active === key ? "page" : undefined}
          className={cn(
            "-mb-px shrink-0 border-b-2 px-3 py-2 text-sm whitespace-nowrap",
            active === key
              ? "border-primary text-primary font-medium"
              : "text-muted-foreground hover:text-foreground border-transparent",
          )}
        >
          {t(key)}
          <LinkPending />
        </Link>
      ))}
    </div>
  )
}
