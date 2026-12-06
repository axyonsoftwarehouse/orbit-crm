"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { deleteTaskAction } from "@/server/actions/tasks"

export function DeleteTaskButton({
  id,
  projectId,
  redirectTo = "/app/tarefas",
}: {
  id: string
  projectId: string
  redirectTo?: string
}) {
  const t = useTranslations("tasks")
  const tc = useTranslations("common")
  return (
    <form
      action={deleteTaskAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmDelete"))) event.preventDefault()
      }}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="project_id" value={projectId} />
      <input type="hidden" name="redirect_to" value={redirectTo} />
      <Button type="submit" variant="destructive" size="sm">
        {tc("delete")}
      </Button>
    </form>
  )
}
