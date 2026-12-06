"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { deleteMilestoneAction } from "@/server/actions/milestones"

export function DeleteMilestoneButton({
  id,
  projectId,
}: {
  id: string
  projectId: string
}) {
  const t = useTranslations("operations.projects.milestoneForm")
  const tc = useTranslations("common")

  return (
    <form
      action={deleteMilestoneAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmDelete"))) event.preventDefault()
      }}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="project_id" value={projectId} />
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        className="text-muted-foreground hover:text-destructive"
      >
        {tc("delete")}
      </Button>
    </form>
  )
}
