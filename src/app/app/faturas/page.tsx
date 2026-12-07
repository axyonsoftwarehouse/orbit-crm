import Link from "next/link"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import { Receipt, Repeat } from "lucide-react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { InvoiceStatusBadge } from "@/components/app/document-status-badge"
import { Pagination } from "@/components/app/pagination"
import { ExportButton } from "@/components/app/export-button"
import type { Locale } from "@/i18n/config"
import { formatDate, formatMoney } from "@/lib/format"
import { getMemberships } from "@/lib/auth"
import { getActiveTenant } from "@/lib/tenant"
import { PAGE_SIZE, parsePage } from "@/lib/pagination"
import { createClient } from "@/lib/supabase/server"
import { getTenantFinanceSettings } from "@/server/documents"
import { listCompanies } from "@/server/queries/companies"
import { listProjects } from "@/server/queries/projects"
import { listInvoicesPage } from "@/server/queries/documents"
import { listItemOptions } from "@/server/queries/items"
import { InvoiceFormDialog } from "./invoice-form-dialog"

export default async function FaturasPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>
}) {
  const { page: pageParam } = await searchParams
  const page = parsePage(pageParam)
  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  if (!active) return null

  const supabase = await createClient()
  const [
    { rows: invoices, total },
    companies,
    projects,
    settings,
    catalog,
    t,
    localeName,
    timeZone,
  ] = await Promise.all([
    listInvoicesPage(active.tenantId, { page, pageSize: PAGE_SIZE }),
    listCompanies(active.tenantId),
    listProjects(active.tenantId),
    getTenantFinanceSettings(supabase, active.tenantId),
    listItemOptions(active.tenantId),
    getTranslations("commercial.invoices"),
    getLocale(),
    getTimeZone(),
  ])
  const locale = localeName as Locale

  const companyOptions = companies.map((c) => ({ id: c.id, name: c.name }))
  const projectOptions = projects.map((p) => ({ id: p.id, name: p.name }))

  return (
    <div className="space-y-6">
      <div
        data-tour="invoices-header"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">
            {t("subtitle", { total })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ExportButton href="/app/exportar/faturas" />
          <InvoiceFormDialog
            companies={companyOptions}
            projects={projectOptions}
            defaultCurrency={settings.currency}
            label={t("new")}
            catalog={catalog}
          />
        </div>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("colNumber")}</TableHead>
              <TableHead>{t("colClient")}</TableHead>
              <TableHead>{t("colDate")}</TableHead>
              <TableHead>{t("colDueDate")}</TableHead>
              <TableHead>{t("colStatus")}</TableHead>
              <TableHead className="text-right">{t("colTotal")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {invoices.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center">
                  <div className="text-muted-foreground flex flex-col items-center gap-1 text-sm">
                    <Receipt className="size-5" />
                    {t("empty")}
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              invoices.map((invoice) => (
                <TableRow key={invoice.id}>
                  <TableCell className="font-medium">
                    <Link
                      href={`/app/faturas/${invoice.id}`}
                      className="hover:underline"
                    >
                      {invoice.formatted_number}
                    </Link>
                    {invoice.recurrence_interval_months ? (
                      <span
                        className="text-muted-foreground ml-2 inline-flex items-center gap-1 text-xs font-normal"
                        title={t("recurringTitle")}
                      >
                        <Repeat className="size-3" />
                        {t("recurringBadge")}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {invoice.company?.name ?? "—"}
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
                    {formatMoney(invoice.total, active.tenant.currency, locale)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Pagination
        page={page}
        total={total}
        hrefFor={(target) =>
          target > 1 ? `/app/faturas?page=${target}` : "/app/faturas"
        }
      />
    </div>
  )
}
