import { useLocale, useTimeZone, useTranslations } from "next-intl"
import { Badge } from "@/components/ui/badge"
import { CONTRACT_STATUSES, type ContractStatus } from "@/lib/constants"
import { formatDate } from "@/lib/format"
import type { Locale } from "@/lib/user-prefs"
import { statusLabel } from "@/lib/i18n/status"

export function ContractStatusBadge({
  status,
  endDate,
}: {
  status: number
  endDate: string | null
}) {
  const t = useTranslations("status")
  const config = CONTRACT_STATUSES[status as ContractStatus]
  if (!config) return null

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const expired =
    status === 1 &&
    endDate !== null &&
    new Date(`${endDate}T00:00:00`).getTime() < today.getTime()

  return (
    <Badge variant="secondary" className="gap-1.5">
      <span
        className="size-2 rounded-full"
        style={{ backgroundColor: expired ? "#f59e0b" : config.color }}
      />
      {statusLabel(t, "contract", expired ? "expired" : status)}
    </Badge>
  )
}

export function ContractSignatureBadge({
  signedAt,
  markedAsSignedAt,
}: {
  signedAt: string | null
  markedAsSignedAt: string | null
}) {
  const t = useTranslations("status.contractSignature")
  const locale = useLocale() as Locale
  const timeZone = useTimeZone() ?? undefined
  if (signedAt) {
    return (
      <Badge className="gap-1.5 border-green-600/30 bg-green-600/10 text-green-700 dark:text-green-400">
        {t("signedAt", { date: formatDate(signedAt, timeZone, locale) })}
      </Badge>
    )
  }
  if (markedAsSignedAt) {
    return <Badge variant="secondary">{t("paper")}</Badge>
  }
  return <Badge variant="outline">{t("awaiting")}</Badge>
}
