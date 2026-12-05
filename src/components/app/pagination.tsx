import Link from "next/link"
import { useTranslations } from "next-intl"
import { cn } from "@/lib/utils"
import { PAGE_SIZE } from "@/lib/pagination"

export function Pagination({
  page,
  total,
  pageSize = PAGE_SIZE,
  hrefFor,
}: {
  page: number
  total: number
  pageSize?: number
  hrefFor: (page: number) => string
}) {
  const t = useTranslations("common")
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  if (total <= pageSize) return null

  const itemClass =
    "inline-flex h-8 items-center rounded-lg border px-3 text-sm"

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-muted-foreground text-xs">
        {t("pageSummary", { page, totalPages, total })}
      </span>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Link href={hrefFor(page - 1)} className={itemClass}>
            {t("previous")}
          </Link>
        ) : (
          <span className={cn(itemClass, "text-muted-foreground opacity-50")}>
            {t("previous")}
          </span>
        )}
        {page < totalPages ? (
          <Link href={hrefFor(page + 1)} className={itemClass}>
            {t("next")}
          </Link>
        ) : (
          <span className={cn(itemClass, "text-muted-foreground opacity-50")}>
            {t("next")}
          </span>
        )}
      </div>
    </div>
  )
}
