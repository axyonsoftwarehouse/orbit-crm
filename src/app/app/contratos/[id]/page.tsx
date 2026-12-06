import Link from "next/link"
import { notFound } from "next/navigation"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  ContractSignatureBadge,
  ContractStatusBadge,
} from "@/components/app/contract-bits"
import type { Locale } from "@/i18n/config"
import { formatDate, formatDateTime, formatMoney } from "@/lib/format"
import { getMemberships } from "@/lib/auth"
import { getActiveTenant } from "@/lib/tenant"
import { listContacts, listCompanies } from "@/server/queries/companies"
import { getContract, listContractEvents } from "@/server/queries/contracts"
import { ContractFormDialog } from "../contract-form-dialog"
import { SendContractDialog } from "./send-contract-dialog"
import { ContractSignatureActions } from "./contract-signature-actions"

const KNOWN_EVENTS = new Set([
  "created",
  "sent",
  "viewed",
  "signed",
  "unsigned",
  "marked_signed",
  "reminder",
])

export default async function ContractDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  if (!active) return null

  const contract = await getContract(active.tenantId, id)
  if (!contract) notFound()

  const [events, contacts, companies, t, tc, localeName, timeZone] =
    await Promise.all([
      listContractEvents(active.tenantId, id),
      contract.company_id
        ? listContacts(active.tenantId, contract.company_id)
        : Promise.resolve([]),
      listCompanies(active.tenantId),
      getTranslations("commercial.contracts"),
      getTranslations("common"),
      getLocale(),
      getTimeZone(),
    ])
  const locale = localeName as Locale

  const signed = Boolean(contract.signed_at)
  const markedAsSigned = Boolean(contract.marked_as_signed_at)
  const canManage = active.role !== "member"

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Button
            variant="ghost"
            size="sm"
            nativeButton={false}
            render={<Link href="/app/contratos" />}
            className="-ml-2"
          >
            <ArrowLeft className="size-4" />
            {t("title")}
          </Button>
          <h1 className="text-xl font-semibold tracking-tight">
            {contract.title}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <ContractStatusBadge
              status={contract.status}
              endDate={contract.end_date}
            />
            <ContractSignatureBadge
              signedAt={contract.signed_at}
              markedAsSignedAt={contract.marked_as_signed_at}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!signed ? (
            <SendContractDialog
              contractId={contract.id}
              contacts={contacts.map((contact) => ({
                id: contact.id,
                name: [contact.first_name, contact.last_name]
                  .filter(Boolean)
                  .join(" "),
                email: contact.email,
                isPrimary: contact.is_primary,
              }))}
            />
          ) : null}
          <ContractFormDialog
            contract={contract}
            companies={companies.map((company) => ({
              id: company.id,
              name: company.name,
            }))}
            label={tc("edit")}
          />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
        <section className="bg-card space-y-4 rounded-2xl border p-5">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground text-xs uppercase">
                {t("colClient")}
              </dt>
              <dd>{contract.company?.name ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-xs uppercase">
                {t("colValue")}
              </dt>
              <dd>
                {contract.value === null
                  ? "—"
                  : formatMoney(contract.value, active.tenant.currency, locale)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-xs uppercase">
                {t("colStart")}
              </dt>
              <dd>{formatDate(contract.start_date, timeZone, locale)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-xs uppercase">
                {t("colEnd")}
              </dt>
              <dd>{formatDate(contract.end_date, timeZone, locale)}</dd>
            </div>
          </dl>

          <div className="space-y-2">
            <h2 className="text-sm font-semibold">
              {t("detail.contentTitle")}
            </h2>
            <div className="bg-muted/40 rounded-xl border p-4 text-sm leading-relaxed whitespace-pre-wrap">
              {contract.content?.trim() ||
                contract.description?.trim() ||
                t("detail.emptyContent")}
            </div>
          </div>

          {signed ? (
            <div className="rounded-xl border border-green-600/30 bg-green-600/10 p-4 text-sm">
              <p className="font-semibold">
                {t("detail.signedAt", {
                  date: formatDateTime(
                    contract.signed_at,
                    undefined,
                    timeZone,
                    locale,
                  ),
                })}
              </p>
              {contract.content_hash ? (
                <p className="text-muted-foreground mt-1 font-mono text-xs">
                  SHA-256 {contract.content_hash.slice(0, 24)}…
                </p>
              ) : null}
            </div>
          ) : null}
        </section>

        <aside className="space-y-4">
          {canManage ? (
            <div className="bg-card space-y-3 rounded-2xl border p-5">
              <h2 className="text-sm font-semibold">
                {t("detail.signatureSection")}
              </h2>
              <ContractSignatureActions
                contractId={contract.id}
                signed={signed}
                markedAsSigned={markedAsSigned}
              />
              <p className="text-muted-foreground text-xs">
                {t("detail.signatureHelp")}
              </p>
            </div>
          ) : null}

          <div className="bg-card space-y-3 rounded-2xl border p-5">
            <h2 className="text-sm font-semibold">
              {t("detail.historyTitle")}
            </h2>
            {events.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                {t("detail.noEvents")}
              </p>
            ) : (
              <ol className="space-y-3 text-sm">
                {events.map((event) => (
                  <li key={event.id} className="border-muted border-l-2 pl-3">
                    <p className="font-medium">
                      {KNOWN_EVENTS.has(event.kind)
                        ? t(`detail.events.${event.kind}`)
                        : event.kind}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {formatDateTime(
                        event.created_at,
                        undefined,
                        timeZone,
                        locale,
                      )}
                      {event.actor_kind === "client"
                        ? ` · ${t("detail.clientActor")}`
                        : ""}
                      {event.ip ? ` · ${event.ip}` : ""}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
