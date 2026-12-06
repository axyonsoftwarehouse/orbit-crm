import { useTranslations } from "next-intl"
import { Badge } from "@/components/ui/badge"
import {
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  TICKET_TYPES,
} from "@/lib/constants"
import { statusLabel } from "@/lib/i18n/status"

export function TicketStatusBadge({ status }: { status: number }) {
  const t = useTranslations("status")
  const config = TICKET_STATUSES[status as keyof typeof TICKET_STATUSES]
  if (!config) return null
  return (
    <Badge variant="secondary" className="gap-1.5">
      <span
        className="size-2 rounded-full"
        style={{ backgroundColor: config.color }}
      />
      {statusLabel(t, "ticket", status)}
    </Badge>
  )
}

export function TicketPriorityBadge({ priority }: { priority: number }) {
  const t = useTranslations("status")
  const config = TICKET_PRIORITIES[priority as keyof typeof TICKET_PRIORITIES]
  if (!config) return null
  return (
    <Badge variant="secondary" className="gap-1.5">
      <span
        className="size-2 rounded-full"
        style={{ backgroundColor: config.color }}
      />
      {statusLabel(t, "ticketPriority", priority)}
    </Badge>
  )
}

export function TicketTypeBadge({ type }: { type: number }) {
  const t = useTranslations("supportSeo.tickets.types")
  const config = TICKET_TYPES[type as keyof typeof TICKET_TYPES]
  if (!config) return null
  return (
    <Badge variant="outline">{t(String(type) as "1" | "2" | "3" | "4")}</Badge>
  )
}
