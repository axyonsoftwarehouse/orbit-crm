"use client"

import { useActionState, useEffect, useState } from "react"
import { toast } from "sonner"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { CustomFieldInputs } from "@/components/app/custom-field-inputs"
import { useTranslations } from "next-intl"
import { statusLabel } from "@/lib/i18n/status"
import { PROJECT_BILLING_TYPES, PROJECT_STATUSES } from "@/lib/constants"
import {
  createProjectAction,
  updateProjectAction,
  type ProjectFormState,
} from "@/server/actions/projects"
import type { Project } from "@/server/queries/projects"
import type { CustomFieldDefinition } from "@/server/queries/custom-fields"

const fieldClass =
  "border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3"

export function ProjectFormDialog({
  project,
  companies,
  customFields,
  customValues,
  label,
}: {
  project?: Project
  companies: { id: string; name: string }[]
  customFields?: CustomFieldDefinition[]
  customValues?: Record<string, string>
  label: string
}) {
  const t = useTranslations("operations.projects")
  const tc = useTranslations("common")
  const ts = useTranslations("status")
  const [open, setOpen] = useState(false)
  const action = project ? updateProjectAction : createProjectAction
  const [state, formAction, isPending] = useActionState<
    ProjectFormState,
    FormData
  >(action, undefined)

  useEffect(() => {
    if (state?.success) {
      setOpen(false)
      toast.success(state.success)
    } else if (state?.error) {
      toast.error(state.error)
    }
  }, [state])

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            variant={project ? "outline" : "default"}
            size={project ? "sm" : "default"}
          />
        }
      >
        {project ? null : <Plus className="size-4" />}
        {label}
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{project ? t("edit") : t("new")}</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          {project ? (
            <input type="hidden" name="id" value={project.id} />
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="project-name">{t("form.name")}</Label>
            <Input
              id="project-name"
              name="name"
              defaultValue={project?.name ?? ""}
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="project-company">{t("form.client")}</Label>
              <select
                id="project-company"
                name="company_id"
                defaultValue={project?.company_id ?? ""}
                className={fieldClass}
              >
                <option value="">{t("form.noneInternal")}</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="project-status">{t("form.status")}</Label>
              <select
                id="project-status"
                name="status"
                defaultValue={String(project?.status ?? 1)}
                className={fieldClass}
              >
                {Object.keys(PROJECT_STATUSES).map((value) => (
                  <option key={value} value={value}>
                    {statusLabel(ts, "project", value)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="project-billing">{t("form.billingType")}</Label>
              <select
                id="project-billing"
                name="billing_type"
                defaultValue={String(project?.billing_type ?? 1)}
                className={fieldClass}
              >
                {Object.keys(PROJECT_BILLING_TYPES).map((value) => (
                  <option key={value} value={value}>
                    {t(`billingTypes.${value as "1" | "2" | "3"}`)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="project-estimated">
                {t("form.estimatedHours")}
              </Label>
              <Input
                id="project-estimated"
                name="estimated_hours"
                type="number"
                step="0.01"
                min="0"
                defaultValue={project?.estimated_hours ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="project-start">{t("form.startDate")}</Label>
              <Input
                id="project-start"
                name="start_date"
                type="date"
                defaultValue={project?.start_date ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="project-deadline">{t("form.deadline")}</Label>
              <Input
                id="project-deadline"
                name="deadline"
                type="date"
                defaultValue={project?.deadline ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="project-cost">{t("form.projectCost")}</Label>
              <Input
                id="project-cost"
                name="project_cost"
                type="number"
                step="0.01"
                min="0"
                defaultValue={project?.project_cost ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="project-rate">{t("form.ratePerHour")}</Label>
              <Input
                id="project-rate"
                name="rate_per_hour"
                type="number"
                step="0.01"
                min="0"
                defaultValue={project?.rate_per_hour ?? ""}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="project-progress">{t("form.progress")}</Label>
              <Input
                id="project-progress"
                name="progress"
                type="number"
                min="0"
                max="100"
                defaultValue={project?.progress ?? 0}
              />
            </div>
            <label className="flex items-end gap-2 pb-1.5 text-sm">
              <input
                type="checkbox"
                name="progress_from_tasks"
                defaultChecked={project?.progress_from_tasks ?? false}
                className="accent-primary size-4"
              />
              {t("form.progressFromTasks")}
            </label>
          </div>

          <div className="space-y-2">
            <Label htmlFor="project-description">{t("form.description")}</Label>
            <Textarea
              id="project-description"
              name="description"
              rows={3}
              defaultValue={project?.description ?? ""}
            />
          </div>

          <CustomFieldInputs
            fields={customFields ?? []}
            values={customValues}
          />

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              {tc("cancel")}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? tc("saving") : tc("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
