import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import { Trophy } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { formatDate, formatMoney } from "@/lib/format"
import type { Locale } from "@/i18n/config"
import { getMemberships } from "@/lib/auth"
import { getActiveTenant } from "@/lib/tenant"
import { listGoals, type GoalMetric } from "@/server/queries/goals"
import { GoalFormDialog } from "./goal-form-dialog"
import { DeleteGoalButton } from "./delete-goal-button"

export default async function MetasPage() {
  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  if (!active) return null

  const [rawLocale, timeZone, t, tc, goals] = await Promise.all([
    getLocale(),
    getTimeZone(),
    getTranslations("analytics.goals"),
    getTranslations("common"),
    listGoals(active.tenantId),
  ])
  const locale = rawLocale as Locale

  const formatMetricValue = (metric: GoalMetric, value: number) => {
    if (metric === "revenue")
      return formatMoney(value, active.tenant.currency, locale)
    if (metric === "hours") return `${value} h`
    return String(value)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">
            {t("subtitle", { total: goals.length })}
          </p>
        </div>
        <GoalFormDialog label={t("new")} currency={active.tenant.currency} />
      </div>

      {goals.length === 0 ? (
        <div className="text-muted-foreground rounded-2xl border border-dashed p-12 text-center text-sm">
          {t("empty")}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {goals.map((goal) => {
            const metricLabel = t(`metrics.${goal.metric}`)
            const reached = goal.progress >= 100
            return (
              <Card key={goal.id}>
                <CardHeader className="flex-row items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Trophy
                      className={cn(
                        "size-4",
                        reached ? "text-[#3dd598]" : "text-muted-foreground",
                      )}
                    />
                    {goal.title || metricLabel}
                  </CardTitle>
                  <div className="flex items-center gap-1">
                    <GoalFormDialog
                      goal={goal}
                      label={tc("edit")}
                      currency={active.tenant.currency}
                    />
                    <DeleteGoalButton id={goal.id} />
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="text-muted-foreground text-xs">
                    {metricLabel} ·{" "}
                    {formatDate(goal.period_start, timeZone, locale)} –{" "}
                    {formatDate(goal.period_end, timeZone, locale)}
                  </div>
                  <div className="flex items-end justify-between">
                    <span className="font-heading text-2xl font-semibold">
                      {formatMetricValue(goal.metric, goal.achieved)}
                    </span>
                    <span className="text-muted-foreground text-sm">
                      {t("ofTarget", {
                        target: formatMetricValue(goal.metric, goal.target),
                      })}
                    </span>
                  </div>
                  <div className="bg-muted h-2.5 overflow-hidden rounded-full">
                    <div
                      className={cn(
                        "h-full rounded-full",
                        reached ? "bg-[#3dd598]" : "bg-primary",
                      )}
                      style={{ width: `${Math.min(goal.progress, 100)}%` }}
                    />
                  </div>
                  <div className="text-muted-foreground text-xs">
                    {t("percentOfGoal", { progress: goal.progress })}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
