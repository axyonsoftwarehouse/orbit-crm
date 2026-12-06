"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { invoiceBillableTimeAction } from "@/server/actions/invoices"

export function InvoiceTimeButton({ projectId }: { projectId: string }) {
  const t = useTranslations("operations.projects.detail")

  return (
    <form
      action={invoiceBillableTimeAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmInvoiceTime"))) {
          event.preventDefault()
        }
      }}
    >
      <input type="hidden" name="project_id" value={projectId} />
      <Button type="submit" size="sm">
        {t("invoiceTime")}
      </Button>
    </form>
  )
}
