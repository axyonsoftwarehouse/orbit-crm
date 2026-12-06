"use client"

import { useTranslations } from "next-intl"
import { Trash2 } from "lucide-react"
import { deletePaymentAction } from "@/server/actions/invoices"

export function DeletePaymentButton({
  id,
  invoiceId,
}: {
  id: string
  invoiceId: string
}) {
  const t = useTranslations("commercial.invoices.payments")
  return (
    <form
      action={deletePaymentAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmRemove"))) event.preventDefault()
      }}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="invoice_id" value={invoiceId} />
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
