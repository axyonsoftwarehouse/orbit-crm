import Link from "next/link"
import { getLocale, getTranslations } from "next-intl/server"
import {
  addMonths,
  buildCalendarDays,
  dateKeyInTimeZone,
  monthKey,
  monthRangeInTimeZone,
  parseMonth,
} from "@/lib/social-calendar"
import { SOCIAL_POST_STATUSES, type SocialPostStatus } from "@/lib/constants"
import { getMemberships } from "@/lib/auth"
import { getActiveTenant } from "@/lib/tenant"
import { listCompanies } from "@/server/queries/companies"
import {
  getSocialSettings,
  listSocialAccounts,
  listSocialCalendar,
  type SocialPostListRow,
} from "@/server/queries/social"
import { SocialPostFormDialog } from "../social-post-form-dialog"

const WEEKDAY_KEYS = ["0", "1", "2", "3", "4", "5", "6"] as const

function time(value: string | null, timeZone: string, locale: string) {
  if (!value) return ""
  return new Date(value).toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  })
}

export default async function SocialCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>
}) {
  const { month: monthParam } = await searchParams
  const current = parseMonth(monthParam)
  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  if (!active) return null

  const [locale, t, settings] = await Promise.all([
    getLocale(),
    getTranslations("social.calendar"),
    getSocialSettings(active.tenantId),
  ])
  const currentMonthLabel = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(current.year, current.month - 1, 1)))
  const range = monthRangeInTimeZone(current, settings.default_timezone)
  const [posts, companies, accounts] = await Promise.all([
    listSocialCalendar(active.tenantId, range.start, range.end),
    listCompanies(active.tenantId),
    listSocialAccounts(active.tenantId),
  ])

  const byDay = new Map<string, SocialPostListRow[]>()
  for (const post of posts) {
    if (!post.scheduled_at) continue
    const key = dateKeyInTimeZone(post.scheduled_at, settings.default_timezone)
    const list = byDay.get(key) ?? []
    list.push(post)
    byDay.set(key, list)
  }

  const days = buildCalendarDays(current)
  const previous = addMonths(current, -1)
  const next = addMonths(current, 1)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">
            {t("subtitle", { count: posts.length, month: currentMonthLabel })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/app/social"
            className="text-muted-foreground hover:text-foreground text-sm"
          >
            {t("listLink")}
          </Link>
          <SocialPostFormDialog
            companies={companies.map((company) => ({
              id: company.id,
              name: company.name,
            }))}
            accounts={accounts}
            approvalRequired={settings.approval_required}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link
            href={`/app/social/calendario?month=${monthKey(previous)}`}
            className="hover:bg-muted rounded-lg border px-3 py-1.5 text-sm"
          >
            {t("previous")}
          </Link>
          <Link
            href={`/app/social/calendario?month=${monthKey(next)}`}
            className="hover:bg-muted rounded-lg border px-3 py-1.5 text-sm"
          >
            {t("next")}
          </Link>
          <Link
            href="/app/social/calendario"
            className="text-muted-foreground hover:text-foreground text-sm"
          >
            {t("today")}
          </Link>
        </div>
        <p className="font-heading text-sm font-semibold capitalize">
          {currentMonthLabel}
        </p>
      </div>

      <div className="overflow-x-auto rounded-2xl border">
        <div className="grid min-w-[700px] grid-cols-7">
          {WEEKDAY_KEYS.map((weekday) => (
            <div
              key={weekday}
              className="bg-muted/40 text-muted-foreground border-b px-2 py-2 text-center text-xs font-medium"
            >
              {t(`weekdays.${weekday}`)}
            </div>
          ))}
          {days.map((day) => {
            const dayPosts = byDay.get(day.key) ?? []
            return (
              <div
                key={day.key}
                className={
                  day.inMonth
                    ? "min-h-28 border-r border-b p-2 last:border-r-0"
                    : "bg-muted/20 text-muted-foreground min-h-28 border-r border-b p-2 last:border-r-0"
                }
              >
                <div className="mb-1 text-xs font-medium">{day.day}</div>
                <div className="space-y-1">
                  {dayPosts.slice(0, 4).map((post) => {
                    const config =
                      SOCIAL_POST_STATUSES[post.status as SocialPostStatus] ??
                      SOCIAL_POST_STATUSES.draft
                    return (
                      <Link
                        key={post.id}
                        href={`/app/social/${post.id}`}
                        className="hover:bg-muted block rounded-md border px-1.5 py-1"
                        title={post.content}
                      >
                        <div className="flex items-center gap-1">
                          <span
                            className="size-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: config.color }}
                          />
                          <span className="truncate text-[11px] font-medium">
                            {time(
                              post.scheduled_at,
                              settings.default_timezone,
                              locale,
                            )}{" "}
                            · {post.content}
                          </span>
                        </div>
                        <div className="text-muted-foreground mt-0.5 truncate text-[10px]">
                          {post.company?.name ?? t("noClient")} ·{" "}
                          {post.targets
                            .map((target) => target.provider)
                            .join(", ")}
                        </div>
                      </Link>
                    )
                  })}
                  {dayPosts.length > 4 ? (
                    <p className="text-muted-foreground text-[10px]">
                      {t("morePosts", { count: dayPosts.length - 4 })}
                    </p>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
