import Link from "next/link"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import {
  Building2,
  Clock,
  FolderKanban,
  ListChecks,
  MessageSquare,
  TrendingDown,
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { StatCard } from "@/components/app/stat-card"
import { ProgressBar, ProjectStatusBadge } from "@/components/app/project-bits"
import { InvoiceStatusBadge } from "@/components/app/document-status-badge"
import { TASK_STATUSES } from "@/lib/constants"
import { statusLabel } from "@/lib/i18n/status"
import type { Locale } from "@/lib/user-prefs"
import {
  addDaysIso,
  formatDate,
  formatDateTime,
  formatMoney,
  toDateKey,
  todayIso,
} from "@/lib/format"
import { formatDuration } from "@/server/queries/time"
import { getMemberships, getUser } from "@/lib/auth"
import { endOfTodayUtc } from "@/lib/lead-activity"
import { listOpenNextSteps } from "@/server/queries/lead-next-steps"
import { NextStepsCard } from "@/components/app/next-steps-card"
import {
  OnboardingCard,
  type OnboardingStep,
} from "@/components/app/onboarding-card"
import { TodayCard } from "@/components/app/assistant/today-card"
import { getActiveTenant } from "@/lib/tenant"
import { createClient } from "@/lib/supabase/server"
import { isAssistantEnabled } from "@/server/queries/assistant-settings"
import { listProjects } from "@/server/queries/projects"
import { listTasks } from "@/server/queries/tasks"

type InvoiceLite = {
  id: string
  formatted_number: string
  status: number
  total: number
  due_date: string | null
  date: string
  company: { name: string } | null
}

type FeedItem = {
  id: string
  when: string
  text: string
  kind: "comment" | "time"
}

export default async function DashboardPage() {
  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  if (!active) return null

  const supabase = await createClient()
  const tenantId = active.tenantId

  const [t, tc, ts, localeName, timeZone] = await Promise.all([
    getTranslations("home"),
    getTranslations("common"),
    getTranslations("status"),
    getLocale(),
    getTimeZone(),
  ])
  const locale = localeName as Locale

  const today = todayIso(new Date(), timeZone)
  const monthStartIso = `${today.slice(0, 8)}01`

  const [user, openNextSteps, assistantEnabled] = await Promise.all([
    getUser(),
    listOpenNextSteps(tenantId, {
      untilIso: endOfTodayUtc(new Date(), timeZone),
      client: supabase,
    }),
    isAssistantEnabled(tenantId, supabase),
  ])
  const myNextSteps = openNextSteps.filter((step) => step.owner_id === user?.id)

  const [
    companies,
    projectsCount,
    openTasksCount,
    timeRows,
    projects,
    tasks,
    invoices,
    payments,
    commentsFeed,
    timeFeed,
    monthExpenses,
  ] = await Promise.all([
    supabase
      .from("companies")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .is("deleted_at", null),
    supabase
      .from("projects")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .is("deleted_at", null),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .neq("status", 5),
    supabase
      .from("time_entries")
      .select("started_at, duration_seconds")
      .eq("tenant_id", tenantId),
    listProjects(tenantId),
    listTasks(tenantId),
    supabase
      .from("invoices")
      .select(
        "id, formatted_number, status, total, due_date, date, company:companies(name)",
      )
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .order("date", { ascending: false }),
    supabase
      .from("payments")
      .select("invoice_id, amount")
      .eq("tenant_id", tenantId),
    supabase
      .from("comments")
      .select("id, content, created_at, author:profiles(full_name)")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(6),
    supabase
      .from("time_entries")
      .select(
        "id, started_at, duration_seconds, user:profiles(full_name), project:projects(name)",
      )
      .eq("tenant_id", tenantId)
      .order("started_at", { ascending: false })
      .limit(6),
    supabase
      .from("expenses")
      .select("amount")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .gte("date", monthStartIso),
  ])

  const expenseMonth = (
    (monthExpenses.data ?? []) as { amount: number }[]
  ).reduce((sum, row) => sum + Number(row.amount), 0)

  const entries = (timeRows.data ?? []) as {
    started_at: string
    duration_seconds: number | null
  }[]
  const totalSeconds = entries.reduce(
    (sum, row) => sum + Number(row.duration_seconds ?? 0),
    0,
  )

  const days: { label: string; date: string; seconds: number }[] = []
  for (let i = 13; i >= 0; i--) {
    const date = addDaysIso(today, -i)
    days.push({ label: date.slice(8, 10), date, seconds: 0 })
  }
  const byDate = new Map(days.map((day) => [day.date, day]))
  for (const row of entries) {
    const key = toDateKey(row.started_at, timeZone)
    const day = byDate.get(key)
    if (day) day.seconds += Number(row.duration_seconds ?? 0)
  }
  const maxSeconds = Math.max(...days.map((day) => day.seconds), 1)

  const taskStatusCounts = Object.entries(TASK_STATUSES).map(
    ([key, config]) => ({
      status: Number(key),
      label: statusLabel(ts, "task", key),
      color: config.color,
      count: tasks.filter((task) => task.status === Number(key)).length,
    }),
  )
  const taskTotal = tasks.length
  let acc = 0
  const gradient = taskStatusCounts
    .filter((s) => s.count > 0)
    .map((s) => {
      const start = (acc / taskTotal) * 100
      acc += s.count
      const end = (acc / taskTotal) * 100
      return `${s.color} ${start}% ${end}%`
    })
    .join(", ")

  const invoiceList = (invoices.data ?? []) as unknown as InvoiceLite[]
  const paidByInvoice = new Map<string, number>()
  for (const payment of (payments.data ?? []) as {
    invoice_id: string
    amount: number
  }[]) {
    paidByInvoice.set(
      payment.invoice_id,
      (paidByInvoice.get(payment.invoice_id) ?? 0) + Number(payment.amount),
    )
  }
  let receivable = 0
  let received = 0
  for (const invoice of invoiceList) {
    const paid = paidByInvoice.get(invoice.id) ?? 0
    received += paid
    if (invoice.status === 1 || invoice.status === 3) {
      receivable += Math.max(0, Number(invoice.total) - paid)
    }
  }

  const months: { key: string; label: string; total: number }[] = []
  for (let i = 5; i >= 0; i--) {
    const [year, month] = today.split("-").map(Number)
    const d = new Date(Date.UTC(year, month - 1 - i, 1))
    months.push({
      key: d.toISOString().slice(0, 7),
      label: d.toLocaleDateString(locale, { month: "short", timeZone: "UTC" }),
      total: 0,
    })
  }
  for (const invoice of invoiceList) {
    if (invoice.status === 5) continue
    const month = months.find((m) => m.key === String(invoice.date).slice(0, 7))
    if (month) month.total += Number(invoice.total)
  }
  const maxMonth = Math.max(...months.map((m) => m.total), 1)

  const feed: FeedItem[] = []
  for (const comment of (commentsFeed.data ?? []) as unknown as {
    id: string
    content: string
    created_at: string
    author: { full_name: string | null } | null
  }[]) {
    feed.push({
      id: `c-${comment.id}`,
      when: comment.created_at,
      kind: "comment",
      text: t("feed.commented", {
        name: comment.author?.full_name ?? tc("someone"),
        content: comment.content,
      }),
    })
  }
  for (const entry of (timeFeed.data ?? []) as unknown as {
    id: string
    started_at: string
    duration_seconds: number | null
    user: { full_name: string | null } | null
    project: { name: string } | null
  }[]) {
    feed.push({
      id: `t-${entry.id}`,
      when: entry.started_at,
      kind: "time",
      text: t("feed.loggedTime", {
        name: entry.user?.full_name ?? tc("someone"),
        duration: formatDuration(Number(entry.duration_seconds ?? 0)),
        project: entry.project?.name ?? t("feed.aProject"),
      }),
    })
  }
  feed.sort((a, b) => (a.when < b.when ? 1 : -1))
  const recentFeed = feed.slice(0, 8)

  const recentProjects = projects.slice(0, 5)
  const recentInvoices = invoiceList.slice(0, 4)

  const onboardingSteps: OnboardingStep[] = [
    {
      key: "brand",
      done:
        Boolean(active.tenant.logoUrl) ||
        active.tenant.currency !== "BRL" ||
        Boolean(
          active.tenant.primaryColor &&
          active.tenant.primaryColor.toLowerCase() !== "#0062ff",
        ),
      href: "/app/configuracoes",
    },
    {
      key: "client",
      done: (companies.count ?? 0) > 0,
      href: "/app/clientes",
    },
    {
      key: "project",
      done: (projectsCount.count ?? 0) > 0 || (openTasksCount.count ?? 0) > 0,
      href: "/app/projetos",
    },
    {
      key: "invoice",
      done: invoiceList.length > 0,
      href: "/app/faturas",
    },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground text-sm">
          {t("subtitle", { name: active.tenant.name })}
        </p>
      </div>

      <OnboardingCard tenantId={tenantId} steps={onboardingSteps} />

      <div
        data-tour="dashboard-stats"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <StatCard
          label={t("stats.clients")}
          value={String(companies.count ?? 0)}
          icon={Building2}
          tone="primary"
        />
        <StatCard
          label={t("stats.projects")}
          value={String(projectsCount.count ?? 0)}
          icon={FolderKanban}
          tone="blue"
        />
        <StatCard
          label={t("stats.openTasks")}
          value={String(openTasksCount.count ?? 0)}
          icon={ListChecks}
          tone="yellow"
        />
        <StatCard
          label={t("stats.hours")}
          value={formatDuration(totalSeconds)}
          icon={Clock}
          tone="green"
        />
      </div>

      {assistantEnabled && user ? (
        <TodayCard tenantId={tenantId} userId={user.id} role={active.role} />
      ) : null}

      <NextStepsCard steps={myNextSteps} />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">{t("hoursChart")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex h-44 items-end gap-1.5">
              {days.map((day) => (
                <div
                  key={day.date}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                  title={`${day.label}: ${formatDuration(day.seconds)}`}
                >
                  <div
                    className="bg-primary/85 w-full rounded-t-md"
                    style={{
                      height: `${Math.max((day.seconds / maxSeconds) * 100, day.seconds > 0 ? 4 : 0)}%`,
                    }}
                  />
                  <span className="text-muted-foreground text-[10px]">
                    {day.label}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("tasksByStatus")}</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center gap-5">
            {taskTotal > 0 ? (
              <div
                className="relative size-28 shrink-0 rounded-full"
                style={{ background: `conic-gradient(${gradient})` }}
              >
                <div className="bg-card absolute inset-4 flex flex-col items-center justify-center rounded-full">
                  <span className="font-heading text-xl font-semibold">
                    {taskTotal}
                  </span>
                  <span className="text-muted-foreground text-[10px]">
                    {t("tasksUnit")}
                  </span>
                </div>
              </div>
            ) : (
              <div className="bg-muted size-28 shrink-0 rounded-full" />
            )}
            <ul className="space-y-1.5 text-sm">
              {taskStatusCounts.map((status) => (
                <li key={status.status} className="flex items-center gap-2">
                  <span
                    className="size-2.5 rounded-full"
                    style={{ backgroundColor: status.color }}
                  />
                  <span className="text-muted-foreground flex-1">
                    {status.label}
                  </span>
                  <span className="font-medium">{status.count}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">{t("revenue")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex h-44 items-end gap-4">
              {months.map((month) => (
                <div
                  key={month.key}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                  title={formatMoney(
                    month.total,
                    active.tenant.currency,
                    locale,
                  )}
                >
                  <span className="text-muted-foreground text-[10px]">
                    {formatMoney(month.total, active.tenant.currency, locale)}
                  </span>
                  <div
                    className="w-full rounded-t-md bg-[#0062ff]"
                    style={{
                      height: `${Math.max((month.total / maxMonth) * 100, month.total > 0 ? 4 : 0)}%`,
                    }}
                  />
                  <span className="text-muted-foreground text-xs capitalize">
                    {month.label}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("recentActivity")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {recentFeed.length === 0 ? (
              <p className="text-muted-foreground text-sm">{t("noActivity")}</p>
            ) : (
              recentFeed.map((item) => (
                <div key={item.id} className="flex items-start gap-2 text-sm">
                  <span className="bg-muted text-muted-foreground mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full">
                    {item.kind === "comment" ? (
                      <MessageSquare className="size-3.5" />
                    ) : (
                      <Clock className="size-3.5" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="line-clamp-2">{item.text}</p>
                    <p className="text-muted-foreground text-xs">
                      {formatDateTime(
                        item.when,
                        { dateStyle: "short", timeStyle: "short" },
                        timeZone,
                        locale,
                      )}
                    </p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="text-base">{t("recentProjects")}</CardTitle>
            <Link
              href="/app/projetos"
              className="text-primary text-xs hover:underline"
            >
              {t("viewAll")}
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {recentProjects.length === 0 ? (
              <p className="text-muted-foreground text-sm">{t("noProjects")}</p>
            ) : (
              recentProjects.map((project) => (
                <div
                  key={project.id}
                  className="flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/app/projetos/${project.id}`}
                      className="block truncate text-sm font-medium hover:underline"
                    >
                      {project.name}
                    </Link>
                    <div className="text-muted-foreground truncate text-xs">
                      {project.company?.name ?? t("internal")}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <ProjectStatusBadge status={project.status} />
                    <ProgressBar value={project.progress} />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card data-tour="dashboard-finance">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="text-base">{t("finance")}</CardTitle>
            <Link
              href="/app/faturas"
              className="text-primary text-xs hover:underline"
            >
              {t("viewInvoices")}
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border p-3">
                <div className="text-muted-foreground text-xs">
                  {t("receivable")}
                </div>
                <div className="font-heading text-lg font-semibold text-[#e08600] dark:text-[#ffc542]">
                  {formatMoney(receivable, active.tenant.currency, locale)}
                </div>
              </div>
              <div className="rounded-xl border p-3">
                <div className="text-muted-foreground text-xs">
                  {t("received")}
                </div>
                <div className="font-heading text-lg font-semibold text-[#12a06b] dark:text-[#3dd598]">
                  {formatMoney(received, active.tenant.currency, locale)}
                </div>
              </div>
              <Link
                href="/app/despesas"
                className="hover:bg-muted/40 rounded-xl border p-3"
              >
                <div className="text-muted-foreground flex items-center gap-1 text-xs">
                  <TrendingDown className="size-3" />
                  {t("monthExpenses")}
                </div>
                <div className="font-heading text-lg font-semibold text-[#e02e2e] dark:text-[#ff6b6b]">
                  {formatMoney(expenseMonth, active.tenant.currency, locale)}
                </div>
              </Link>
            </div>

            <div className="space-y-2">
              {recentInvoices.map((invoice) => (
                <div
                  key={invoice.id}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <Link
                    href={`/app/faturas/${invoice.id}`}
                    className="font-medium hover:underline"
                  >
                    {invoice.formatted_number}
                  </Link>
                  <span className="text-muted-foreground hidden flex-1 truncate text-xs sm:block">
                    {invoice.company?.name ?? "—"}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {formatDate(invoice.due_date, timeZone, locale)}
                  </span>
                  <InvoiceStatusBadge
                    status={invoice.status}
                    dueDate={invoice.due_date}
                  />
                  <span className="w-24 text-right">
                    {formatMoney(
                      Number(invoice.total),
                      active.tenant.currency,
                      locale,
                    )}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
