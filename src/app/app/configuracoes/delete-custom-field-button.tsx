"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { deleteCustomFieldAction } from "@/server/actions/custom-fields"

export function DeleteCustomFieldButton({
  id,
  label,
}: {
  id: string
  label: string
}) {
  const t = useTranslations("settings.customFields")
  const tc = useTranslations("common")

  return (
    <form
      action={deleteCustomFieldAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmDelete", { label }))) event.preventDefault()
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
