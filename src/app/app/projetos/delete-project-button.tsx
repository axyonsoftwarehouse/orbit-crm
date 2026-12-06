"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { deleteProjectAction } from "@/server/actions/projects"

export function DeleteProjectButton({ id }: { id: string }) {
  const t = useTranslations("operations.projects")
  const tc = useTranslations("common")

  return (
    <form
      action={deleteProjectAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmDelete"))) event.preventDefault()
      }}
    >
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="destructive" size="sm">
        {tc("delete")}
      </Button>
    </form>
  )
}
