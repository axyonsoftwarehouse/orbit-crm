import Link from "next/link"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import { Repeat } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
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
import {
  RECURRENCE_INTERVALS,
  nextOccurrenceDate,
  type RecurrenceInterval,
} from "@/lib/recurrence"
import { stopInvoiceRecurrenceAction } from "@/server/actions/invoices"
import type { Invoice, RecurrenceChild } from "@/server/queries/documents"

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-muted-foreground text-xs">{label}</div>
      <div>{value}</div>
    </div>
  )
}

/** Resumo da recorrência de um modelo (com "Parar recorrência"). */
export async function RecurrenceCard({
  invoice,
  lastSequence,
}: {
  invoice: Invoice
  lastSequence: number
}) {
  const [t, localeName, timeZone] = await Promise.all([
    getTranslations("commercial.invoices.recurrence"),
    getLocale(),
    getTimeZone(),
  ])
  const locale = localeName as Locale
  const interval = invoice.recurrence_interval_months as RecurrenceInterval
  const next = nextOccurrenceDate(
    {
      date: invoice.date,
      due_date: invoice.due_date,
      recurrence_interval_months: interval,
      recurrence_end_date: invoice.recurrence_end_date,
    },
    lastSequence,
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Repeat className="size-4" />
          {t("title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <Row
          label={t("repeat")}
          value={
            RECURRENCE_INTERVALS[interval] ? t(`intervals.${interval}`) : "—"
          }
        />
        <Row
          label={t("nextInvoice")}
          value={next ? formatDate(next, timeZone, locale) : t("ended")}
        />
        <Row
          label={t("until")}
          value={
            invoice.recurrence_end_date
              ? formatDate(invoice.recurrence_end_date, timeZone, locale)
              : t("noEndDate")
          }
        />
        <Row
          label={t("delivery")}
          value={
            invoice.recurrence_auto_send
              ? t("deliveryAuto")
              : t("deliveryManual")
          }
        />
        <form action={stopInvoiceRecurrenceAction}>
          <input type="hidden" name="id" value={invoice.id} />
          <Button type="submit" variant="outline" size="sm">
            {t("stop")}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

/** Aviso numa fatura gerada, com link para o modelo. */
export async function GeneratedFromNotice({
  parent,
  sequence,
}: {
  parent: { id: string; formatted_number: string } | null
  sequence: number | null
}) {
  const t = await getTranslations("commercial.invoices.recurrence")
  return (
    <p className="text-muted-foreground inline-flex items-center gap-1.5 text-sm">
      <Repeat className="size-4" />
      {t("generatedFrom")}
      {parent ? (
        <>
          {" "}
          {t("generatedFromParent")}{" "}
          <Link
            href={`/app/faturas/${parent.id}`}
            className="text-foreground hover:underline"
          >
            {parent.formatted_number}
          </Link>
        </>
      ) : null}
      {sequence ? ` (#${sequence})` : null}
    </p>
  )
}

export async function RecurrenceChildrenCard({
  rows,
  currency,
}: {
  rows: RecurrenceChild[]
  currency: string
}) {
  const [t, tInv, localeName, timeZone] = await Promise.all([
    getTranslations("commercial.invoices.recurrence"),
    getTranslations("commercial.invoices"),
    getLocale(),
    getTimeZone(),
  ])
  const locale = localeName as Locale
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("generatedListTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{tInv("colNumber")}</TableHead>
              <TableHead>{t("colStatus")}</TableHead>
              <TableHead>{tInv("colDate")}</TableHead>
              <TableHead>{tInv("colDueDate")}</TableHead>
              <TableHead className="text-right">{tInv("colTotal")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="text-muted-foreground h-20 text-center text-sm"
                >
                  {t("emptyGenerated")}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <Link
                      href={`/app/faturas/${row.id}`}
                      className="font-medium hover:underline"
                    >
                      {row.formatted_number}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <InvoiceStatusBadge
                      status={row.status}
                      dueDate={row.due_date}
                    />
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(row.date, timeZone, locale)}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(row.due_date, timeZone, locale)}
                  </TableCell>
                  <TableCell className="text-right">
                    {formatMoney(Number(row.total), currency, locale)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}
