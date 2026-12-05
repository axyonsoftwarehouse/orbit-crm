import Link from "next/link"
import { useLocale, useTimeZone, useTranslations } from "next-intl"
import { CalendarClock } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatNextStep, isNextStepOverdue } from "@/lib/lead-activity"
import type { Locale } from "@/lib/user-prefs"
import { cn } from "@/lib/utils"
import { completeLeadNextStepAction } from "@/server/actions/leads"
import type { OpenNextStep } from "@/server/queries/lead-next-steps"

/** Próximos passos de hoje e atrasados do usuário (painel). */
export function NextStepsCard({ steps }: { steps: OpenNextStep[] }) {
  const t = useTranslations("common.nextSteps")
  const locale = useLocale() as Locale
  const timeZone = useTimeZone() ?? "America/Sao_Paulo"
  const phrases = {
    today: (time: string) => t("today", { time }),
    tomorrow: (time: string) => t("tomorrow", { time }),
    yesterday: (time: string) => t("yesterday", { time }),
    dateAt: (date: string, time: string) => t("dateAt", { date, time }),
  }
  const overdue = steps.filter((step) => isNextStepOverdue(step.next_step_at))

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarClock className="size-4" />
          {t("title")}
        </CardTitle>
        {overdue.length > 0 ? (
          <Badge variant="destructive">
            {t("overdue", { count: overdue.length })}
          </Badge>
        ) : null}
      </CardHeader>
      <CardContent>
        {steps.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("empty")}</p>
        ) : (
          <ul className="divide-y">
            {steps.map((step) => (
              <li
                key={step.id}
                className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 text-sm">
                  <Link
                    href={`/app/leads/${step.lead_id}`}
                    className="block truncate font-medium hover:underline"
                  >
                    {step.lead_name}
                  </Link>
                  <p className="text-muted-foreground truncate text-xs">
                    <span
                      className={cn(
                        isNextStepOverdue(step.next_step_at) &&
                          "text-destructive",
                      )}
                    >
                      {formatNextStep(
                        step.next_step_at,
                        new Date(),
                        timeZone,
                        locale,
                        phrases,
                      )}
                    </span>
                    {" · "}
                    {step.next_step_note ?? t("noNote")}
                  </p>
                </div>
                <form action={completeLeadNextStepAction} className="shrink-0">
                  <input type="hidden" name="id" value={step.id} />
                  <input type="hidden" name="lead_id" value={step.lead_id} />
                  <Button type="submit" variant="ghost" size="xs">
                    {t("done")}
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
