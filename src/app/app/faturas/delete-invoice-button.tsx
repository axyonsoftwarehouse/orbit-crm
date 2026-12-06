"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { deleteInvoiceAction } from "@/server/actions/invoices"

export function DeleteInvoiceButton({ id }: { id: string }) {
  const t = useTranslations("commercial.invoices")
  const tc = useTranslations("common")
  return (
    <form
      action={deleteInvoiceAction}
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
