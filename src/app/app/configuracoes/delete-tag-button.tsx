"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { deleteTagAction } from "@/server/actions/tags"

export function DeleteTagButton({ id, name }: { id: string; name: string }) {
  const t = useTranslations("settings.tags")
  const tc = useTranslations("common")

  return (
    <form
      action={deleteTagAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmDelete", { name }))) event.preventDefault()
      }}
    >
      <input type="hidden" name="id" value={id} />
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
