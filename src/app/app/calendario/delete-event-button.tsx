"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { deleteCalendarEventAction } from "@/server/actions/calendar"

export function DeleteEventButton({ id }: { id: string }) {
  const t = useTranslations("calendar")
  const tc = useTranslations("common")
  return (
    <form
      action={deleteCalendarEventAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmDelete"))) event.preventDefault()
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
