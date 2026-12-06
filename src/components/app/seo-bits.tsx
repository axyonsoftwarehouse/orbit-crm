import { useTranslations } from "next-intl"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

export function SeoScoreBadge({ score }: { score: number | null }) {
  const t = useTranslations("supportSeo.seo.badges")
  if (score === null) {
    return <Badge variant="outline">{t("noScore")}</Badge>
  }

  return (
    <span
      className={cn(
        "inline-flex h-6 min-w-10 items-center justify-center rounded-full px-2 text-xs font-semibold",
        score >= 80
          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
          : score >= 50
            ? "bg-amber-500/10 text-amber-700 dark:text-amber-400"
            : "bg-destructive/10 text-destructive",
      )}
    >
      {score}
    </span>
  )
}

export function SeoAuditStatusBadge({ status }: { status: number }) {
  const t = useTranslations("supportSeo.seo.badges")
  if (status === 1) {
    return <Badge variant="secondary">{t("running")}</Badge>
  }
  if (status === 3) {
    return <Badge variant="destructive">{t("error")}</Badge>
  }
  return (
    <Badge
      variant="outline"
      className="border-emerald-500/30 text-emerald-700 dark:text-emerald-400"
    >
      {t("completed")}
    </Badge>
  )
}

export function SeoCheckStatusBadge({
  status,
}: {
  status: "pass" | "warn" | "fail"
}) {
  const t = useTranslations("supportSeo.seo.badges")
  if (status === "pass") {
    return (
      <Badge
        variant="outline"
        className="border-emerald-500/30 text-emerald-700 dark:text-emerald-400"
      >
        {t("pass")}
      </Badge>
    )
  }
  if (status === "warn") {
    return (
      <Badge
        variant="outline"
        className="border-amber-500/30 text-amber-700 dark:text-amber-400"
      >
        {t("warn")}
      </Badge>
    )
  }
  return <Badge variant="destructive">{t("fail")}</Badge>
}

export function SeoSeverityBadge({
  severity,
}: {
  severity: "major" | "moderate" | "minor"
}) {
  const t = useTranslations("supportSeo.seo.badges")
  return <Badge variant="secondary">{t(severity)}</Badge>
}
