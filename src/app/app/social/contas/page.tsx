import { getTranslations } from "next-intl/server"
import { SocialProviderBadge } from "@/components/app/social-bits"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { getMemberships } from "@/lib/auth"
import { socialNativeEnabled } from "@/lib/env"
import { getActiveTenant } from "@/lib/tenant"
import { isManager } from "@/server/permissions"
import { upgradeHint } from "@/server/plan-limits"
import { listCompanies } from "@/server/queries/companies"
import { listSocialAccounts } from "@/server/queries/social"
import { getSocialProvider } from "@/server/social"
import { DeleteSocialAccountButton } from "./delete-social-account-button"
import { SocialAccountFormDialog } from "./social-account-form-dialog"

const ERROR_KEYS = new Set([
  "permission",
  "disabled",
  "provider",
  "not_configured",
  "account_type",
  "denied",
  "state",
  "code",
  "oauth",
])

const DETAIL_KEYS = new Set([
  "invalid_scope",
  "unauthorized_scope_error",
  "insufficient_developer_role",
  "linkedin_organization",
  "instagram_tester",
])

function accountStatusKey(account: {
  status: number
  token_expires_at: string | null
}):
  "statusDisconnected" | "statusManual" | "statusExpired" | "statusConnected" {
  if (account.status !== 1) return "statusDisconnected"
  if (!account.token_expires_at) return "statusManual"
  if (new Date(account.token_expires_at).getTime() < Date.now()) {
    return "statusExpired"
  }
  return "statusConnected"
}

export default async function SocialAccountsPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string
    connected?: string
    detail?: string
  }>
}) {
  const { error, connected, detail } = await searchParams
  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  if (!active) return null

  const [t, companies, accounts] = await Promise.all([
    getTranslations("social.accounts"),
    listCompanies(active.tenantId),
    listSocialAccounts(active.tenantId),
  ])

  const companyOptions = companies.map((company) => ({
    id: company.id,
    name: company.name,
  }))
  const companyMap = new Map(
    companyOptions.map((company) => [company.id, company.name]),
  )

  const nativeEnabled = socialNativeEnabled()
  const instagram = getSocialProvider("instagram")
  const linkedin = getSocialProvider("linkedin")
  const nativeConfigured =
    Boolean(instagram?.isConfigured) || Boolean(linkedin?.isConfigured)
  const errorMessage =
    (detail && DETAIL_KEYS.has(detail)
      ? t(
          `details.${detail as "invalid_scope" | "unauthorized_scope_error" | "insufficient_developer_role" | "linkedin_organization" | "instagram_tester"}`,
        )
      : null) ??
    (error === "plan_limit"
      ? t("planLimitError", { hint: upgradeHint("manager") })
      : error && ERROR_KEYS.has(error)
        ? t(
            `errors.${error as "permission" | "disabled" | "provider" | "not_configured" | "account_type" | "denied" | "state" | "code" | "oauth"}`,
          )
        : null)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">
            {t("subtitle", { count: accounts.length })}
          </p>
        </div>
        {isManager(active.role) ? (
          <SocialAccountFormDialog
            companies={companyOptions}
            nativeEnabled={nativeEnabled}
          />
        ) : null}
      </div>

      {errorMessage ? (
        <div className="border-destructive/30 bg-destructive/10 text-destructive rounded-xl border px-4 py-3 text-sm">
          {errorMessage}
        </div>
      ) : null}
      {connected ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {t("connectedSuccess")}
        </div>
      ) : null}

      {nativeEnabled && isManager(active.role) ? (
        <div className="bg-card space-y-3 rounded-2xl border p-4">
          <div>
            <h2 className="text-sm font-semibold">{t("autoPublishTitle")}</h2>
            <p className="text-muted-foreground text-sm">
              {t("autoPublishDescription")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <form action="/api/social/connect/instagram">
              <Button type="submit" size="sm">
                {t("connectInstagram")}
              </Button>
            </form>
            <form action="/api/social/connect/linkedin">
              <input type="hidden" name="type" value="member" />
              <Button type="submit" size="sm" variant="outline">
                {t("connectLinkedinMember")}
              </Button>
            </form>
            <form action="/api/social/connect/linkedin">
              <input type="hidden" name="type" value="organization" />
              <Button type="submit" size="sm" variant="outline">
                {t("connectLinkedinOrg")}
              </Button>
            </form>
          </div>
          {!nativeConfigured ? (
            <p className="text-muted-foreground text-xs">
              {t("nativeNotConfigured")}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="bg-card overflow-hidden rounded-2xl border shadow-[0_6px_24px_-14px_rgba(23,23,37,0.18)] dark:shadow-none">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("colAccount")}</TableHead>
              <TableHead>{t("colNetwork")}</TableHead>
              <TableHead>{t("colClient")}</TableHead>
              <TableHead>{t("colStatus")}</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {accounts.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="text-muted-foreground h-24 text-center text-sm"
                >
                  {t("empty")}
                </TableCell>
              </TableRow>
            ) : (
              accounts.map((account) => (
                <TableRow key={account.id}>
                  <TableCell className="font-medium">
                    <div>{account.display_name}</div>
                    <div className="text-muted-foreground text-xs">
                      {account.account_type === "organization"
                        ? t("typeOrganization")
                        : account.account_type === "member"
                          ? t("typeMember")
                          : account.account_type}
                    </div>
                  </TableCell>
                  <TableCell>
                    <SocialProviderBadge provider={account.provider} />
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {account.company_id
                      ? (companyMap.get(account.company_id) ?? "—")
                      : t("agency")}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {t(accountStatusKey(account))}
                  </TableCell>
                  <TableCell className="text-right">
                    {isManager(active.role) ? (
                      <DeleteSocialAccountButton id={account.id} />
                    ) : null}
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
