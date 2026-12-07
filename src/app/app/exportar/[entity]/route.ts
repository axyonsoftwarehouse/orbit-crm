import type { NextRequest } from "next/server"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import { getMemberships } from "@/lib/auth"
import { getActiveTenant } from "@/lib/tenant"
import { toCsv } from "@/lib/csv"
import {
  ESTIMATE_STATUSES,
  INVOICE_STATUSES,
  SOCIAL_POST_STATUSES,
  SOCIAL_PROVIDERS,
} from "@/lib/constants"
import { statusLabel } from "@/lib/i18n/status"
import type { Locale } from "@/i18n/config"
import { listCompanies } from "@/server/queries/companies"
import { listLeads } from "@/server/queries/leads"
import { listEstimates, listInvoices } from "@/server/queries/documents"
import { listExpenses } from "@/server/queries/expenses"
import { listTimeEntries, formatDuration } from "@/server/queries/time"
import { getReportData } from "@/server/queries/reports"
import { listSeoAuditsForExport } from "@/server/queries/seo"
import { listSocialPostsForExport } from "@/server/queries/social"
import { formatDate, formatDateTime, todayIso } from "@/lib/format"

function csvResponse(filename: string, csv: string) {
  return new Response(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  })
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ entity: string }> },
) {
  const [rawLocale, timeZone, t, tc, ts, tSeoBadges, tReports, memberships] =
    await Promise.all([
      getLocale(),
      getTimeZone(),
      getTranslations("exports"),
      getTranslations("common"),
      getTranslations("status"),
      getTranslations("supportSeo.seo.badges"),
      getTranslations("analytics.reports"),
      getMemberships(),
    ])
  const locale = rawLocale as Locale
  const active = await getActiveTenant(memberships)
  if (!active) {
    return new Response(t("unauthorized"), { status: 401 })
  }

  const { entity } = await params
  const tenantId = active.tenantId
  const search = request.nextUrl.searchParams
  const stamp = todayIso()

  switch (entity) {
    case "clientes": {
      const rows = await listCompanies(tenantId)
      const csv = toCsv(
        [
          t("columns.name"),
          t("columns.phone"),
          t("columns.website"),
          t("columns.city"),
          t("columns.country"),
        ],
        rows.map((row) => [
          row.name,
          row.phone,
          row.website,
          row.city,
          row.country,
        ]),
      )
      return csvResponse(`clientes-${stamp}.csv`, csv)
    }

    case "leads": {
      const rows = await listLeads(tenantId, {
        statusId: search.get("status") ?? undefined,
      })
      const csv = toCsv(
        [
          t("columns.name"),
          t("columns.company"),
          t("columns.email"),
          t("columns.status"),
          t("columns.assignee"),
          t("columns.value"),
        ],
        rows.map((row) => [
          row.name,
          row.company,
          row.email,
          row.status?.name ?? null,
          row.assignee_name,
          row.value,
        ]),
      )
      return csvResponse(`leads-${stamp}.csv`, csv)
    }

    case "orcamentos": {
      const rows = await listEstimates(tenantId)
      const csv = toCsv(
        [
          t("columns.number"),
          t("columns.client"),
          t("columns.date"),
          t("columns.expiryDate"),
          t("columns.status"),
          t("columns.total"),
        ],
        rows.map((row) => [
          row.formatted_number,
          row.company?.name ?? null,
          row.date,
          row.expiry_date,
          row.status in ESTIMATE_STATUSES
            ? statusLabel(ts, "estimate", row.status)
            : String(row.status),
          row.total,
        ]),
      )
      return csvResponse(`orcamentos-${stamp}.csv`, csv)
    }

    case "faturas": {
      const rows = await listInvoices(tenantId)
      const csv = toCsv(
        [
          t("columns.number"),
          t("columns.client"),
          t("columns.date"),
          t("columns.dueDate"),
          t("columns.status"),
          t("columns.total"),
        ],
        rows.map((row) => [
          row.formatted_number,
          row.company?.name ?? null,
          row.date,
          row.due_date,
          row.status in INVOICE_STATUSES
            ? statusLabel(ts, "invoice", row.status)
            : String(row.status),
          row.total,
        ]),
      )
      return csvResponse(`faturas-${stamp}.csv`, csv)
    }

    case "despesas": {
      const rows = await listExpenses(tenantId, {
        projectId: search.get("project") ?? undefined,
        companyId: search.get("company") ?? undefined,
      })
      const csv = toCsv(
        [
          t("columns.date"),
          t("columns.description"),
          t("columns.category"),
          t("columns.project"),
          t("columns.client"),
          t("columns.billable"),
          t("columns.value"),
        ],
        rows.map((row) => [
          row.date,
          row.title,
          row.category,
          row.project?.name ?? null,
          row.company?.name ?? null,
          row.billable ? tc("yes") : tc("no"),
          row.amount,
        ]),
      )
      return csvResponse(`despesas-${stamp}.csv`, csv)
    }

    case "seo": {
      const rows = await listSeoAuditsForExport(tenantId)
      const statusLabels: Record<number, string> = {
        1: tSeoBadges("running"),
        2: tSeoBadges("completed"),
        3: tSeoBadges("error"),
      }
      const csv = toCsv(
        [
          t("columns.site"),
          t("columns.url"),
          t("columns.date"),
          t("columns.status"),
          t("columns.score"),
          t("columns.checks"),
          t("columns.issues"),
          t("columns.majorIssues"),
          t("columns.moderateIssues"),
          t("columns.minorIssues"),
        ],
        rows.map((row) => [
          row.site_label,
          row.url,
          formatDateTime(row.created_at, undefined, timeZone, locale),
          statusLabels[row.status] ?? String(row.status),
          row.score,
          row.checks_total,
          row.issues_total,
          row.major_issues,
          row.moderate_issues,
          row.minor_issues,
        ]),
      )
      return csvResponse(`seo-${stamp}.csv`, csv)
    }

    case "social": {
      const rows = await listSocialPostsForExport(tenantId)
      const csv = toCsv(
        [
          t("columns.content"),
          t("columns.client"),
          t("columns.networks"),
          t("columns.status"),
          t("columns.scheduled"),
          t("columns.published"),
          t("columns.created"),
        ],
        rows.map((row) => [
          row.content,
          row.company?.name ?? null,
          row.targets
            .map(
              (target) =>
                SOCIAL_PROVIDERS[
                  target.provider as keyof typeof SOCIAL_PROVIDERS
                ]?.label ?? target.provider,
            )
            .join(", "),
          row.status in SOCIAL_POST_STATUSES
            ? statusLabel(ts, "socialPost", row.status)
            : row.status,
          row.scheduled_at
            ? formatDateTime(row.scheduled_at, undefined, timeZone, locale)
            : null,
          row.published_at
            ? formatDateTime(row.published_at, undefined, timeZone, locale)
            : null,
          formatDateTime(row.created_at, undefined, timeZone, locale),
        ]),
      )
      return csvResponse(`social-${stamp}.csv`, csv)
    }

    case "timesheet": {
      const rows = await listTimeEntries(tenantId)
      const csv = toCsv(
        [
          t("columns.date"),
          t("columns.user"),
          t("columns.project"),
          t("columns.task"),
          t("columns.duration"),
          t("columns.billable"),
          t("columns.value"),
        ],
        rows.map((row) => {
          const seconds =
            row.duration_seconds ??
            Math.max(
              0,
              Math.round(
                (Date.now() - new Date(row.started_at).getTime()) / 1000,
              ),
            )
          const value =
            row.is_billable && row.rate
              ? Number(((seconds / 3600) * Number(row.rate)).toFixed(2))
              : null
          return [
            formatDate(row.started_at, timeZone, locale),
            row.user_name,
            row.project?.name ?? null,
            row.task?.name ?? null,
            formatDuration(seconds),
            row.is_billable ? tc("yes") : tc("no"),
            value,
          ]
        }),
      )
      return csvResponse(`timesheet-${stamp}.csv`, csv)
    }

    case "relatorios": {
      const report = search.get("report")
      const data = await getReportData(tenantId, {
        days: Number(search.get("range") ?? "90"),
        companyId: search.get("company") ?? undefined,
        projectId: search.get("project") ?? undefined,
      })

      let headers: string[] = []
      let rows: (string | number | null)[][] = []

      switch (report) {
        case "leads": {
          headers = [
            t("columns.source"),
            t("columns.leads"),
            t("columns.won"),
            t("columns.lost"),
            t("columns.open"),
            t("columns.conversionPct"),
            t("columns.wonValue"),
          ]
          rows = data.conversionRows.map((row) => [
            row.source ?? tReports("noSource"),
            row.total,
            row.won,
            row.lost,
            row.open,
            row.rate,
            row.wonValue,
          ])
          break
        }
        case "financeiro": {
          headers = [t("columns.month"), t("columns.revenue")]
          rows = data.months.map((month) => [month.label, month.total])
          break
        }
        case "rentabilidade": {
          headers = [
            t("columns.scope"),
            t("columns.name"),
            t("columns.billed"),
            t("columns.expenses"),
            t("columns.margin"),
          ]
          rows = [
            ...data.profitByProject.map((row) => [
              t("scopes.project"),
              row.label,
              row.revenue,
              row.expense,
              row.margin,
            ]),
            ...data.profitByClient.map((row) => [
              t("scopes.client"),
              row.label,
              row.revenue,
              row.expense,
              row.margin,
            ]),
          ]
          break
        }
        case "produtividade": {
          headers = [
            t("columns.person"),
            t("columns.tasksDone"),
            t("columns.hours"),
            t("columns.billableValue"),
          ]
          rows = data.productivity.map((row) => [
            row.name,
            row.tasksDone,
            formatDuration(row.seconds),
            row.billableAmount,
          ])
          break
        }
        case "despesas": {
          headers = [t("columns.scope"), t("columns.name"), t("columns.value")]
          rows = [
            ...data.topCategories.map(([name, value]) => [
              t("scopes.category"),
              name ?? tReports("noCategory"),
              value,
            ]),
            ...data.topExpenseProjects.map(([name, value]) => [
              t("scopes.project"),
              name,
              value,
            ]),
          ]
          break
        }
        case "horas": {
          headers = [
            t("columns.scope"),
            t("columns.name"),
            t("columns.duration"),
          ]
          rows = [
            ...data.topProjects.map(([name, seconds]) => [
              t("scopes.project"),
              name,
              formatDuration(seconds),
            ]),
            ...data.topUsers.map(([name, seconds]) => [
              t("scopes.person"),
              name,
              formatDuration(seconds),
            ]),
          ]
          break
        }
        default:
          return new Response(t("reportNotFound"), { status: 404 })
      }

      const csv = toCsv(headers, rows)
      return csvResponse(`relatorio-${report}-${stamp}.csv`, csv)
    }

    default:
      return new Response(t("resourceNotFound"), { status: 404 })
  }
}
