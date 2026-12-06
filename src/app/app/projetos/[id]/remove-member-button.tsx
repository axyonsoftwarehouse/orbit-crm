"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { removeProjectMemberAction } from "@/server/actions/projects"

export function RemoveMemberButton({
  projectId,
  userId,
}: {
  projectId: string
  userId: string
}) {
  const t = useTranslations("operations.projects.detail")

  return (
    <form
      action={removeProjectMemberAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmRemoveMember"))) event.preventDefault()
      }}
    >
      <input type="hidden" name="project_id" value={projectId} />
      <input type="hidden" name="user_id" value={userId} />
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        className="text-destructive"
      >
        {t("removeMember")}
      </Button>
    </form>
  )
}
