import Link from "next/link"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import { History } from "lucide-react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Pagination } from "@/components/app/pagination"
import { getMemberships } from "@/lib/auth"
import { getActiveTenant } from "@/lib/tenant"
import { PAGE_SIZE, parsePage } from "@/lib/pagination"
import { listActivityPage } from "@/server/queries/activity"
import { formatDateTime } from "@/lib/format"
import type { Locale } from "@/i18n/config"

const fieldClass =
  "border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 rounded-lg border px-2 text-sm outline-none focus-visible:ring-3"

const ENTITY_BASES = {
  companies: "/app/clientes",
  contacts: "/app/clientes",
  projects: "/app/projetos",
  tasks: "/app/tarefas",
  invoices: "/app/faturas",
  payments: "/app/faturas",
  estimates: "/app/orcamentos",
  expenses: "/app/despesas",
  contracts: "/app/contratos",
  leads: "/app/leads",
  tickets: "/app/tickets",
} as const

type EntityKey = keyof typeof ENTITY_BASES
const ENTITY_KEYS = Object.keys(ENTITY_BASES) as EntityKey[]
const ACTION_KEYS = new Set(["insert", "update", "delete"])

function entityHref(entity: string, entityId: string | null) {
  const base = ENTITY_BASES[entity as EntityKey]
  if (!base) return null
  const perId = [
    "companies",
    "projects",
    "tasks",
    "invoices",
    "estimates",
    "leads",
    "tickets",
  ]
  if (entityId && perId.includes(entity)) return `${base}/${entityId}`
  return base
}

export default async function AtividadesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; entity?: string }>
}) {
  const { page: pageParam, entity } = await searchParams
  const page = parsePage(pageParam)
  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  if (!active) return null

  const [rawLocale, timeZone, t, { rows, total }] = await Promise.all([
    getLocale(),
    getTimeZone(),
    getTranslations("analytics.activities"),
    listActivityPage(active.tenantId, {
      page,
      pageSize: PAGE_SIZE,
      entity,
    }),
  ])
  const locale = rawLocale as Locale

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">
            {t("subtitle", { total })}
          </p>
        </div>
      </div>

      <form
        method="get"
        action="/app/atividades"
        className="flex flex-wrap items-end gap-2"
      >
        <select
          name="entity"
          defaultValue={entity ?? ""}
          className={fieldClass}
        >
          <option value="">{t("allEntities")}</option>
          {ENTITY_KEYS.map((key) => (
            <option key={key} value={key}>
              {t(`entities.${key}`)}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline" size="sm">
          {t("filter")}
        </Button>
        {entity ? (
          <Link
            href="/app/atividades"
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
              <TableHead>{t("colDate")}</TableHead>
              <TableHead>{t("colUser")}</TableHead>
              <TableHead>{t("colEntity")}</TableHead>
              <TableHead>{t("colAction")}</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center">
                  <div className="text-muted-foreground flex flex-col items-center gap-1 text-sm">
                    <History className="size-5" />
                    {t("empty")}
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => {
                const href = entityHref(row.entity, row.entity_id)
                const isKnownEntity = row.entity in ENTITY_BASES
                return (
                  <TableRow key={row.id}>
                    <TableCell className="text-muted-foreground">
                      {formatDateTime(
                        row.created_at,
                        {
                          dateStyle: "short",
                          timeStyle: "short",
                        },
                        timeZone,
                        locale,
                      )}
                    </TableCell>
                    <TableCell>
                      {row.actor?.full_name ?? t("systemActor")}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {isKnownEntity
                          ? t(`entities.${row.entity as EntityKey}`)
                          : row.entity}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {ACTION_KEYS.has(row.action)
                        ? t(
                            `actions.${row.action as "insert" | "update" | "delete"}`,
                          )
                        : row.action}
                    </TableCell>
                    <TableCell className="text-right">
                      {href ? (
                        <Link
                          href={href}
                          className="text-primary text-sm hover:underline"
                        >
                          {t("view")}
                        </Link>
                      ) : null}
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      <Pagination
        page={page}
        total={total}
        hrefFor={(target) => {
          const params = new URLSearchParams()
          if (entity) params.set("entity", entity)
          if (target > 1) params.set("page", String(target))
          const query = params.toString()
          return query ? `/app/atividades?${query}` : "/app/atividades"
        }}
      />
    </div>
  )
}
