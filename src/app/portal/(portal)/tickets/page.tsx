import Link from "next/link"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  TicketPriorityBadge,
  TicketStatusBadge,
} from "@/components/app/ticket-bits"
import type { Locale } from "@/i18n/config"
import { formatDate } from "@/lib/format"
import { getPortalContact, listPortalTickets } from "@/server/queries/portal"
import { PortalTicketDialog } from "./portal-ticket-dialog"

export default async function PortalTicketsPage() {
  const contact = await getPortalContact()
  if (!contact) return null

  const [tickets, t, localeName, timeZone] = await Promise.all([
    listPortalTickets(contact.company_id),
    getTranslations("portal.tickets"),
    getLocale(),
    getTimeZone(),
  ])
  const locale = localeName as Locale

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-heading text-xl font-semibold tracking-tight">
            {t("title")}
          </h1>
          <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
        </div>
        <PortalTicketDialog />
      </div>

      <div className="bg-card overflow-hidden rounded-2xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("colNumber")}</TableHead>
              <TableHead>{t("colSubject")}</TableHead>
              <TableHead>{t("colPriority")}</TableHead>
              <TableHead>{t("colStatus")}</TableHead>
              <TableHead>{t("colUpdated")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tickets.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="text-muted-foreground text-center text-sm"
                >
                  {t("empty")}
                </TableCell>
              </TableRow>
            ) : (
              tickets.map((ticket) => (
                <TableRow key={ticket.id}>
                  <TableCell className="font-medium">
                    <Link
                      href={`/portal/tickets/${ticket.id}`}
                      className="hover:underline"
                    >
                      {ticket.formatted_number}
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-[280px] truncate">
                    {ticket.subject}
                  </TableCell>
                  <TableCell>
                    <TicketPriorityBadge priority={ticket.priority} />
                  </TableCell>
                  <TableCell>
                    <TicketStatusBadge status={ticket.status} />
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(ticket.updated_at, timeZone, locale)}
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
