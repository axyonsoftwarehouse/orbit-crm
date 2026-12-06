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
import { InvoiceStatusBadge } from "@/components/app/document-status-badge"
import type { Locale } from "@/i18n/config"
import { formatDate, formatMoney } from "@/lib/format"
import { getPortalContact, listPortalInvoices } from "@/server/queries/portal"

export default async function PortalInvoicesPage() {
  const contact = await getPortalContact()
  if (!contact) return null

  const [invoices, t, localeName, timeZone] = await Promise.all([
    listPortalInvoices(contact.company_id),
    getTranslations("portal.invoices"),
    getLocale(),
    getTimeZone(),
  ])
  const locale = localeName as Locale

  return (
    <div className="space-y-6">
      <h1 className="font-heading text-xl font-semibold tracking-tight">
        {t("title")}
      </h1>

      <div className="bg-card overflow-hidden rounded-2xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("colNumber")}</TableHead>
              <TableHead>{t("colDate")}</TableHead>
              <TableHead>{t("colDueDate")}</TableHead>
              <TableHead>{t("colStatus")}</TableHead>
              <TableHead className="text-right">{t("colTotal")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {invoices.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="text-muted-foreground text-center text-sm"
                >
                  {t("empty")}
                </TableCell>
              </TableRow>
            ) : (
              invoices.map((invoice) => (
                <TableRow key={invoice.id}>
                  <TableCell className="font-medium">
                    <Link
                      href={`/portal/faturas/${invoice.id}`}
                      className="hover:underline"
                    >
                      {invoice.formatted_number}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(invoice.date, timeZone, locale)}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(invoice.due_date, timeZone, locale)}
                  </TableCell>
                  <TableCell>
                    <InvoiceStatusBadge
                      status={invoice.status}
                      dueDate={invoice.due_date}
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    {formatMoney(
                      Number(invoice.total),
                      contact.tenant_currency,
                      locale,
                    )}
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
