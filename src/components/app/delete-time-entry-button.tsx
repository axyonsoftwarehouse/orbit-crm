"use client"

import { useTranslations } from "next-intl"
import { Trash2 } from "lucide-react"
import { deleteTimeEntryAction } from "@/server/actions/time"

export function DeleteTimeEntryButton({ id }: { id: string }) {
  const t = useTranslations("operations.timesheet")

  return (
    <form
      action={deleteTimeEntryAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmRemove"))) event.preventDefault()
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        aria-label={t("removeAria")}
        className="text-muted-foreground hover:text-destructive"
      >
        <Trash2 className="size-4" />
      </button>
    </form>
  )
}
