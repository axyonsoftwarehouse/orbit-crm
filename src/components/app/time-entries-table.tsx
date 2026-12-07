import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Pagination } from "@/components/app/pagination"
import { PAGE_SIZE } from "@/lib/pagination"
import {
  formatDuration,
  listTimeEntries,
  listTimeEntriesPage,
  summarizeTimeEntries,
} from "@/server/queries/time"
import { DeleteTimeEntryButton } from "./delete-time-entry-button"
import { DEFAULT_CURRENCY, formatDate, formatMoney } from "@/lib/format"
import { getActiveMembership } from "@/lib/tenant"
import type { Locale } from "@/i18n/config"

function entryValue(
  seconds: number,
  isBillable: boolean,
  rate: number | null,
  currency: string,
  locale: Locale,
) {
  if (!isBillable || !rate) return "—"
  return formatMoney((seconds / 3600) * Number(rate), currency, locale)
}

export async function TimeEntriesTable({
  tenantId,
  projectId,
  taskId,
  showUser = false,
  title,
  page,
  paginationBasePath,
  currency: currencyProp,
}: {
  tenantId: string
  projectId?: string
  taskId?: string
  showUser?: boolean
  title?: string
  page?: number
  paginationBasePath?: string
  currency?: string
}) {
  const [rawLocale, timeZone, t, active] = await Promise.all([
    getLocale(),
    getTimeZone(),
    getTranslations("operations.timesheet"),
    currencyProp ? Promise.resolve(null) : getActiveMembership(),
  ])
  const currency = currencyProp ?? active?.tenant.currency ?? DEFAULT_CURRENCY
  const locale = rawLocale as Locale
  const heading = title ?? t("entriesTitle")
  const paginated = page !== undefined
  const pageResult = paginated
    ? await listTimeEntriesPage(tenantId, {
        page: page ?? 1,
        pageSize: PAGE_SIZE,
        projectId,
        taskId,
      })
    : null

  const [entries, summary] = await Promise.all([
    pageResult
      ? Promise.resolve(pageResult.rows)
      : listTimeEntries(tenantId, { projectId, taskId }),
    summarizeTimeEntries(tenantId, { projectId, taskId }),
  ])

  const total = summary.seconds
  const amount = summary.billableAmount
  const recordCount = pageResult?.total ?? entries.length

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-x-4">
        <CardTitle className="text-base">{heading}</CardTitle>
        <div className="text-muted-foreground flex items-center gap-4 text-xs">
          <span>
            {t("totalLabel")}{" "}
            <span className="text-foreground font-medium">
              {formatDuration(total)}
            </span>
          </span>
          <span>
            {t("billableLabel")}{" "}
            <span className="text-foreground font-medium">
              {formatMoney(amount, currency, locale)}
            </span>
          </span>
        </div>
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("colDate")}</TableHead>
              {showUser ? <TableHead>{t("colUser")}</TableHead> : null}
              {!projectId ? <TableHead>{t("colProject")}</TableHead> : null}
              {!taskId ? <TableHead>{t("colTask")}</TableHead> : null}
              <TableHead>{t("colDuration")}</TableHead>
              <TableHead>{t("colBillable")}</TableHead>
              <TableHead className="text-right">{t("colAmount")}</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={8}
                  className="text-muted-foreground h-20 text-center text-sm"
                >
                  {t("empty")}
                </TableCell>
              </TableRow>
            ) : (
              entries.map((entry) => {
                const seconds =
                  entry.duration_seconds ??
                  Math.max(
                    0,
                    Math.round(
                      (Date.now() - new Date(entry.started_at).getTime()) /
                        1000,
                    ),
                  )
                return (
                  <TableRow key={entry.id}>
                    <TableCell className="text-muted-foreground">
                      {formatDate(entry.started_at, timeZone, locale)}
                    </TableCell>
                    {showUser ? (
                      <TableCell>{entry.user_name ?? "—"}</TableCell>
                    ) : null}
                    {!projectId ? (
                      <TableCell className="text-muted-foreground">
                        {entry.project?.name ?? "—"}
                      </TableCell>
                    ) : null}
                    {!taskId ? (
                      <TableCell className="text-muted-foreground">
                        {entry.task?.name ?? "—"}
                      </TableCell>
                    ) : null}
                    <TableCell className="font-mono text-xs">
                      {formatDuration(seconds)}
                      {entry.ended_at === null ? (
                        <span className="text-muted-foreground ml-1">
                          {t("runningSuffix")}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      {entry.is_billable ? t("yes") : t("no")}
                    </TableCell>
                    <TableCell className="text-right">
                      {entryValue(
                        seconds,
                        entry.is_billable,
                        entry.rate,
                        currency,
                        locale,
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <DeleteTimeEntryButton id={entry.id} />
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>

        {paginated && paginationBasePath ? (
          <div className="border-t px-6 py-3">
            <Pagination
              page={page ?? 1}
              total={recordCount}
              hrefFor={(target) =>
                target > 1
                  ? `${paginationBasePath}?page=${target}`
                  : paginationBasePath
              }
            />
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
