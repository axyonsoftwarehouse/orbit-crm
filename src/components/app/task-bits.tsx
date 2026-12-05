import { useTranslations } from "next-intl"
import { Badge } from "@/components/ui/badge"
import { TASK_PRIORITIES, TASK_STATUSES } from "@/lib/constants"
import { statusLabel } from "@/lib/i18n/status"

export function TaskStatusBadge({ status }: { status: number }) {
  const t = useTranslations("status")
  const config = TASK_STATUSES[status as keyof typeof TASK_STATUSES]
  if (!config) return null

  return (
    <Badge variant="secondary" className="gap-1.5">
      <span
        className="size-2 rounded-full"
        style={{ backgroundColor: config.color }}
      />
      {statusLabel(t, "task", status)}
    </Badge>
  )
}

export function TaskPriorityBadge({ priority }: { priority: number }) {
  const t = useTranslations("status")
  const config = TASK_PRIORITIES[priority as keyof typeof TASK_PRIORITIES]
  if (!config) return null

  return (
    <Badge variant="secondary" className="gap-1.5">
      <span
        className="size-2 rounded-full"
        style={{ backgroundColor: config.color }}
      />
      {statusLabel(t, "taskPriority", priority)}
    </Badge>
  )
}
