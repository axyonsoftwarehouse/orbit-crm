"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { deleteItemAction } from "@/server/actions/items"

export function DeleteItemButton({ id }: { id: string }) {
  const t = useTranslations("operations.items")
  const tc = useTranslations("common")

  return (
    <form
      action={deleteItemAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmDelete"))) {
          event.preventDefault()
        }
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
