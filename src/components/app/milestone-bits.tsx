import { useTranslations } from "next-intl"
import { Badge } from "@/components/ui/badge"
import { MILESTONE_STATUSES, type MilestoneStatus } from "@/lib/constants"
import { statusLabel } from "@/lib/i18n/status"

export function MilestoneStatusBadge({ status }: { status: number }) {
  const t = useTranslations("status")
  const config = MILESTONE_STATUSES[status as MilestoneStatus]
  if (!config) return null

  return (
    <Badge variant="secondary" className="gap-1.5">
      <span
        className="size-2 rounded-full"
        style={{ backgroundColor: config.color }}
      />
      {statusLabel(t, "milestone", status)}
    </Badge>
  )
}
