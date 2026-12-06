import Link from "next/link"
import { FileSignature } from "lucide-react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Pagination } from "@/components/app/pagination"
import {
  ContractStatusBadge,
  ContractSignatureBadge,
} from "@/components/app/contract-bits"
import { formatDate, formatMoney } from "@/lib/format"
import { getMemberships } from "@/lib/auth"
import { getActiveTenant } from "@/lib/tenant"
import { PAGE_SIZE, parsePage } from "@/lib/pagination"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import type { Locale } from "@/i18n/config"
import { statusLabel } from "@/lib/i18n/status"
import { CONTRACT_STATUSES } from "@/lib/constants"
import { listCompanies } from "@/server/queries/companies"
import { listContractsPage } from "@/server/queries/contracts"
import { ContractFormDialog } from "./contract-form-dialog"
import { DeleteContractButton } from "./delete-contract-button"

const fieldClass =
  "border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 rounded-lg border px-2 text-sm outline-none focus-visible:ring-3"

export default async function ContratosPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; company?: string; status?: string }>
}) {
  const [ts, t, tc, localeName, timeZone] = await Promise.all([
    getTranslations("status"),
    getTranslations("commercial.contracts"),
    getTranslations("common"),
    getLocale(),
    getTimeZone(),
  ])
  const locale = localeName as Locale
  const { page: pageParam, company, status } = await searchParams
  const page = parsePage(pageParam)
  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  if (!active) return null

  const [companies, { rows: contracts, total }] = await Promise.all([
    listCompanies(active.tenantId),
    listContractsPage(active.tenantId, {
      page,
      pageSize: PAGE_SIZE,
      companyId: company,
      status,
    }),
  ])

  const companyOptions = companies.map((item) => ({
    id: item.id,
    name: item.name,
  }))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">
            {t("subtitle", { total })}
          </p>
        </div>
        <ContractFormDialog companies={companyOptions} label={t("new")} />
      </div>

      <form
        method="get"
        action="/app/contratos"
        className="flex flex-wrap items-end gap-2"
      >
        <select
          name="company"
          defaultValue={company ?? ""}
          className={fieldClass}
        >
          <option value="">{t("allClients")}</option>
          {companyOptions.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          name="status"
          defaultValue={status ?? ""}
          className={fieldClass}
        >
          <option value="">{t("allStatuses")}</option>
          {Object.keys(CONTRACT_STATUSES).map((value) => (
            <option key={value} value={value}>
              {statusLabel(ts, "contract", value)}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline" size="sm">
          {t("filter")}
        </Button>
        {company || status ? (
          <Link
            href="/app/contratos"
            className="text-muted-foreground text-sm hover:underline"
          >
            {t("clear")}
          </Link>
        ) : null}
      </form>

      <div className="bg-card overflow-hidden rounded-2xl border shadow-[0_6px_24px_-14px_rgba(23,23,37,0.18)] dark:shadow-none">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("colTitle")}</TableHead>
              <TableHead>{t("colClient")}</TableHead>
              <TableHead>{t("colStart")}</TableHead>
              <TableHead>{t("colEnd")}</TableHead>
              <TableHead>{t("colStatus")}</TableHead>
              <TableHead>{t("colSignature")}</TableHead>
              <TableHead className="text-right">{t("colValue")}</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {contracts.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="h-24 text-center">
                  <div className="text-muted-foreground flex flex-col items-center gap-1 text-sm">
                    <FileSignature className="size-5" />
                    {t("empty")}
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              contracts.map((contract) => (
                <TableRow key={contract.id}>
                  <TableCell className="font-medium">
                    <Link
                      href={`/app/contratos/${contract.id}`}
                      className="hover:underline"
                    >
                      {contract.title}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {contract.company?.name ?? "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(contract.start_date, timeZone, locale)}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(contract.end_date, timeZone, locale)}
                  </TableCell>
                  <TableCell>
                    <ContractStatusBadge
                      status={contract.status}
                      endDate={contract.end_date}
                    />
                  </TableCell>
                  <TableCell>
                    <ContractSignatureBadge
                      signedAt={contract.signed_at}
                      markedAsSignedAt={contract.marked_as_signed_at}
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    {formatMoney(
                      contract.value,
                      active.tenant.currency,
                      locale,
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <ContractFormDialog
                        contract={contract}
                        companies={companyOptions}
                        label={tc("edit")}
                      />
                      <DeleteContractButton id={contract.id} />
                    </div>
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
        hrefFor={(target) => {
          const params = new URLSearchParams()
          if (company) params.set("company", company)
          if (status) params.set("status", status)
          if (target > 1) params.set("page", String(target))
          const query = params.toString()
          return query ? `/app/contratos?${query}` : "/app/contratos"
        }}
      />
    </div>
  )
}
