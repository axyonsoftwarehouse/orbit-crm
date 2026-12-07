import Link from "next/link"
import { MessageSquare } from "lucide-react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { ExportButton } from "@/components/app/export-button"
import { Pagination } from "@/components/app/pagination"
import {
  SocialProviderBadge,
  SocialStatusBadge,
} from "@/components/app/social-bits"
import { formatDate } from "@/lib/format"
import type { Locale } from "@/i18n/config"
import { getMemberships } from "@/lib/auth"
import { getActiveTenant } from "@/lib/tenant"
import { PAGE_SIZE, parsePage } from "@/lib/pagination"
import { getLocale, getTranslations } from "next-intl/server"
import { statusLabel } from "@/lib/i18n/status"
import { SOCIAL_POST_STATUSES } from "@/lib/constants"
import { isManager } from "@/server/permissions"
import { listCompanies } from "@/server/queries/companies"
import {
  getSocialSettings,
  listSocialAccounts,
  listSocialPostsPage,
} from "@/server/queries/social"
import { SocialPostFormDialog } from "./social-post-form-dialog"

const fieldClass =
  "border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 rounded-lg border px-2 text-sm outline-none focus-visible:ring-3"

export default async function SocialPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string; company?: string }>
}) {
  const [rawLocale, t, ts] = await Promise.all([
    getLocale(),
    getTranslations("social"),
    getTranslations("status"),
  ])
  const locale = rawLocale as Locale
  const { page: pageParam, status, company } = await searchParams
  const page = parsePage(pageParam)
  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  if (!active) return null

  const [companies, accounts, settings, { rows: posts, total }] =
    await Promise.all([
      listCompanies(active.tenantId),
      listSocialAccounts(active.tenantId),
      getSocialSettings(active.tenantId),
      listSocialPostsPage(active.tenantId, {
        page,
        pageSize: PAGE_SIZE,
        status,
        companyId: company,
      }),
    ])

  const companyOptions = companies.map((item) => ({
    id: item.id,
    name: item.name,
  }))

  return (
    <div className="space-y-6">
      <div
        data-tour="social-header"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">
            {t("subtitle", { posts: total, accounts: accounts.length })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ExportButton href="/app/exportar/social" />
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link href="/app/social/calendario" />}
          >
            {t("calendarButton")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link href="/app/social/contas" />}
          >
            {t("accountsButton")}
          </Button>
          {isManager(active.role) ? (
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<Link href="/app/social/configuracoes" />}
            >
              {t("settingsButton")}
            </Button>
          ) : null}
          <SocialPostFormDialog
            companies={companyOptions}
            accounts={accounts}
            approvalRequired={settings.approval_required}
          />
        </div>
      </div>

      <form
        method="get"
        action="/app/social"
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
          {Object.keys(SOCIAL_POST_STATUSES).map((value) => (
            <option key={value} value={value}>
              {statusLabel(ts, "socialPost", value)}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline" size="sm">
          {t("filter")}
        </Button>
        {company || status ? (
          <Link
            href="/app/social"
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
              <TableHead>{t("colPost")}</TableHead>
              <TableHead>{t("colClient")}</TableHead>
              <TableHead>{t("colNetworks")}</TableHead>
              <TableHead>{t("colStatus")}</TableHead>
              <TableHead>{t("colScheduled")}</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {posts.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center">
                  <div className="text-muted-foreground flex flex-col items-center gap-1 text-sm">
                    <MessageSquare className="size-5" />
                    {t("empty")}
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              posts.map((post) => (
                <TableRow key={post.id}>
                  <TableCell>
                    <Link
                      href={`/app/social/${post.id}`}
                      className="line-clamp-2 max-w-[360px] text-sm font-medium hover:underline"
                    >
                      {post.content}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {post.company?.name ?? "—"}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {post.targets.map((target) => (
                        <SocialProviderBadge
                          key={target.id}
                          provider={target.provider}
                        />
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    <SocialStatusBadge status={post.status} />
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(
                      post.scheduled_at,
                      settings.default_timezone,
                      locale,
                    )}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      nativeButton={false}
                      render={<Link href={`/app/social/${post.id}`} />}
                    >
                      {t("open")}
                    </Button>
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
          if (status) params.set("status", status)
          if (company) params.set("company", company)
          if (target > 1) params.set("page", String(target))
          const query = params.toString()
          return query ? `/app/social?${query}` : "/app/social"
        }}
      />
    </div>
  )
}
