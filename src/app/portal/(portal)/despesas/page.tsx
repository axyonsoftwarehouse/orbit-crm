import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { Locale } from "@/i18n/config"
import { formatDate, formatMoney } from "@/lib/format"
import { getPortalContact, listPortalExpenses } from "@/server/queries/portal"

export default async function PortalExpensesPage() {
  const contact = await getPortalContact()
  if (!contact) return null

  const [expenses, t, localeName, timeZone] = await Promise.all([
    listPortalExpenses(contact.company_id),
    getTranslations("portal.expenses"),
    getLocale(),
    getTimeZone(),
  ])
  const locale = localeName as Locale

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-xl font-semibold tracking-tight">
          {t("title")}
        </h1>
        <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
      </div>

      <div className="bg-card overflow-hidden rounded-2xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("colDate")}</TableHead>
              <TableHead>{t("colDescription")}</TableHead>
              <TableHead>{t("colCategory")}</TableHead>
              <TableHead>{t("colProject")}</TableHead>
              <TableHead className="text-right">{t("colAmount")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {expenses.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="text-muted-foreground text-center text-sm"
                >
                  {t("empty")}
                </TableCell>
              </TableRow>
            ) : (
              expenses.map((expense) => (
                <TableRow key={expense.id}>
                  <TableCell className="text-muted-foreground">
                    {formatDate(expense.date, timeZone, locale)}
                  </TableCell>
                  <TableCell className="font-medium">{expense.title}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {expense.category ?? "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {expense.project?.name ?? "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    {formatMoney(
                      Number(expense.amount),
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
