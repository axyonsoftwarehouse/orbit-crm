"use client"

import { useActionState, useEffect, useRef } from "react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { LEAD_ACTIVITY_TYPES, type LeadActivityType } from "@/lib/lead-activity"
import {
  addLeadActivityAction,
  type LeadActivityFormState,
} from "@/server/actions/leads"

const fieldClass =
  "border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3"

export function LeadActivityForm({ leadId }: { leadId: string }) {
  const t = useTranslations("leads.activity")
  const tf = useTranslations("leads.form")
  const formRef = useRef<HTMLFormElement>(null)
  const [state, formAction, isPending] = useActionState<
    LeadActivityFormState,
    FormData
  >(addLeadActivityAction, undefined)

  useEffect(() => {
    if (state?.success) {
      formRef.current?.reset()
      toast.success(state.success)
    } else if (state?.error) {
      toast.error(state.error)
    }
  }, [state])

  return (
    <form ref={formRef} action={formAction} className="space-y-3">
      <input type="hidden" name="lead_id" value={leadId} />
      <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
        <div className="space-y-2">
          <Label htmlFor="activity-type">{t("type")}</Label>
          <select
            id="activity-type"
            name="type"
            defaultValue="call"
            className={fieldClass}
          >
            {(Object.keys(LEAD_ACTIVITY_TYPES) as LeadActivityType[]).map(
              (value) => (
                <option key={value} value={value}>
                  {t(`types.${value}`)}
                </option>
              ),
            )}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="activity-description">{t("whatHappened")}</Label>
          <Textarea
            id="activity-description"
            name="description"
            rows={2}
            placeholder={t("placeholder")}
            required
            maxLength={2000}
          />
        </div>
      </div>

      <fieldset className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[200px_1fr]">
        <legend className="px-1 text-sm font-medium">
          {t("nextStepLegend")}
        </legend>
        <div className="space-y-2">
          <Label htmlFor="activity-next-at">{t("when")}</Label>
          <Input
            id="activity-next-at"
            name="next_step_at"
            type="datetime-local"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="activity-next-note">{t("whatToDo")}</Label>
          <Input
            id="activity-next-note"
            name="next_step_note"
            placeholder={t("nextStepPlaceholder")}
            maxLength={500}
          />
        </div>
        <p className="text-muted-foreground text-xs sm:col-span-2">
          {t("nextStepHint")}
        </p>
      </fieldset>

      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? tf("saving") : t("submit")}
        </Button>
      </div>
    </form>
  )
}
