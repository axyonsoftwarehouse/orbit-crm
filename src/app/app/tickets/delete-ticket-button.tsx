"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { deleteTicketAction } from "@/server/actions/tickets"

export function DeleteTicketButton({ id }: { id: string }) {
  const t = useTranslations("supportSeo.tickets")
  const tc = useTranslations("common")

  return (
    <form
      action={deleteTicketAction}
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
