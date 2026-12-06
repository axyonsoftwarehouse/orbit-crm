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
  ContractSignatureBadge,
  ContractStatusBadge,
} from "@/components/app/contract-bits"
import type { Locale } from "@/i18n/config"
import { formatDate, formatMoney } from "@/lib/format"
import { getPortalContact, listPortalContracts } from "@/server/queries/portal"

export default async function PortalContractsPage() {
  const contact = await getPortalContact()
  if (!contact) return null

  const [contracts, t, localeName, timeZone] = await Promise.all([
    listPortalContracts(contact.company_id),
    getTranslations("portal.contracts"),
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
              <TableHead>{t("colTitle")}</TableHead>
              <TableHead>{t("colStart")}</TableHead>
              <TableHead>{t("colEnd")}</TableHead>
              <TableHead>{t("colStatus")}</TableHead>
              <TableHead>{t("colSignature")}</TableHead>
              <TableHead className="text-right">{t("colValue")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {contracts.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="text-muted-foreground text-center text-sm"
                >
                  {t("empty")}
                </TableCell>
              </TableRow>
            ) : (
              contracts.map((contract) => (
                <TableRow key={contract.id}>
                  <TableCell className="font-medium">
                    {contract.title}
                    {contract.description ? (
                      <div className="text-muted-foreground text-xs font-normal">
                        {contract.description}
                      </div>
                    ) : null}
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
