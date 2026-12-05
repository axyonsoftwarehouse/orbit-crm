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
import { TASK_PRIORITIES, TASK_STATUSES } from "@/lib/constants"
import {
  createTaskAction,
  updateTaskAction,
  type TaskFormState,
} from "@/server/actions/tasks"
import type { Task } from "@/server/queries/tasks"
import type { MilestoneOption } from "@/server/queries/milestones"
import type { CustomFieldDefinition } from "@/server/queries/custom-fields"

const fieldClass =
  "border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3"

export function TaskFormDialog({
  projects,
  members,
  milestones,
  customFields,
  customValues,
  task,
  defaultProjectId,
  label,
}: {
  projects: { id: string; name: string }[]
  members: { user_id: string; full_name: string | null }[]
  milestones?: MilestoneOption[]
  customFields?: CustomFieldDefinition[]
  customValues?: Record<string, string>
  task?: Task
  defaultProjectId?: string
  label: string
}) {
  const t = useTranslations("tasks.form")
  const tc = useTranslations("common")
  const ts = useTranslations("status")
  const [open, setOpen] = useState(false)
  const [projectId, setProjectId] = useState(
    task?.project_id ?? defaultProjectId ?? "",
  )
  const projectMilestones = (milestones ?? []).filter(
    (milestone) => milestone.project_id === projectId,
  )
  const action = task ? updateTaskAction : createTaskAction
  const [state, formAction, isPending] = useActionState<
    TaskFormState,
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
            variant={task ? "outline" : "default"}
            size={task ? "sm" : "default"}
          />
        }
      >
        {task ? null : <Plus className="size-4" />}
        {label}
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{task ? t("editTitle") : t("newTitle")}</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          {task ? <input type="hidden" name="id" value={task.id} /> : null}

          <div className="space-y-2">
            <Label htmlFor="task-name">{t("title")}</Label>
            <Input
              id="task-name"
              name="name"
              defaultValue={task?.name ?? ""}
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="task-project">{t("project")}</Label>
              <select
                id="task-project"
                name="project_id"
                required
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
                className={fieldClass}
              >
                <option value="" disabled>
                  {t("selectProject")}
                </option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </div>
            {milestones && projectMilestones.length > 0 ? (
              <div className="space-y-2">
                <Label htmlFor="task-milestone">{t("milestone")}</Label>
                <select
                  id="task-milestone"
                  name="milestone_id"
                  key={projectId}
                  defaultValue={task?.milestone_id ?? ""}
                  className={fieldClass}
                >
                  <option value="">{t("none")}</option>
                  {projectMilestones.map((milestone) => (
                    <option key={milestone.id} value={milestone.id}>
                      {milestone.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="task-assignee">{t("assignee")}</Label>
              <select
                id="task-assignee"
                name="assignee_id"
                defaultValue={task?.assignee_id ?? ""}
                className={fieldClass}
              >
                <option value="">{t("noAssignee")}</option>
                {members.map((member) => (
                  <option key={member.user_id} value={member.user_id}>
                    {member.full_name ?? member.user_id}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-status">{t("status")}</Label>
              <select
                id="task-status"
                name="status"
                defaultValue={String(task?.status ?? 1)}
                className={fieldClass}
              >
                {Object.keys(TASK_STATUSES).map((value) => (
                  <option key={value} value={value}>
                    {statusLabel(ts, "task", value)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-priority">{t("priority")}</Label>
              <select
                id="task-priority"
                name="priority"
                defaultValue={String(task?.priority ?? 2)}
                className={fieldClass}
              >
                {Object.keys(TASK_PRIORITIES).map((value) => (
                  <option key={value} value={value}>
                    {statusLabel(ts, "taskPriority", value)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-start">{t("startDate")}</Label>
              <Input
                id="task-start"
                name="start_date"
                type="date"
                defaultValue={task?.start_date ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-due">{t("dueDate")}</Label>
              <Input
                id="task-due"
                name="due_date"
                type="date"
                defaultValue={task?.due_date ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-rate">{t("hourlyRate")}</Label>
              <Input
                id="task-rate"
                name="hourly_rate"
                type="number"
                step="0.01"
                min="0"
                defaultValue={task?.hourly_rate ?? ""}
              />
            </div>
            <label className="flex items-end gap-2 pb-1.5 text-sm">
              <input
                type="checkbox"
                name="billable"
                defaultChecked={task?.billable ?? false}
                className="accent-primary size-4"
              />
              {t("billable")}
            </label>
          </div>

          <div className="space-y-2">
            <Label htmlFor="task-description">{t("description")}</Label>
            <Textarea
              id="task-description"
              name="description"
              rows={3}
              defaultValue={task?.description ?? ""}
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
              {isPending ? t("saving") : tc("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
