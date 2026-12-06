"use client"

import { useActionState, useEffect, useState } from "react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { PAYMENT_MODES } from "@/lib/constants"
import {
  recordPaymentAction,
  type InvoiceFormState,
} from "@/server/actions/invoices"
import { todayIso } from "@/lib/format"

const fieldClass =
  "border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3"

export function RecordPaymentDialog({
  invoiceId,
  amountDue,
  label,
}: {
  invoiceId: string
  amountDue: number
  label?: string
}) {
  const t = useTranslations("commercial.invoices.payments")
  const ts = useTranslations("commercial.shared")
  const tc = useTranslations("common")
  const [open, setOpen] = useState(false)
  const [state, formAction, isPending] = useActionState<
    InvoiceFormState,
    FormData
  >(recordPaymentAction, undefined)

  useEffect(() => {
    if (state?.success) {
      setOpen(false)
      toast.success(state.success)
    } else if (state?.error) {
      toast.error(state.error)
    }
  }, [state])

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        {label ?? t("recordTitle")}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("recordTitle")}</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="invoice_id" value={invoiceId} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="pay-amount">{t("amount")}</Label>
              <Input
                id="pay-amount"
                name="amount"
                type="number"
                step="0.01"
                min="0.01"
                defaultValue={amountDue > 0 ? amountDue.toFixed(2) : ""}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pay-date">{t("date")}</Label>
              <Input
                id="pay-date"
                name="payment_date"
                type="date"
                defaultValue={todayIso()}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pay-mode">{t("mode")}</Label>
              <select
                id="pay-mode"
                name="payment_mode"
                defaultValue="Pix"
                className={fieldClass}
              >
                {PAYMENT_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {mode}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="pay-tx">{t("transaction")}</Label>
              <Input id="pay-tx" name="transaction_id" />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="pay-note">{t("note")}</Label>
            <Textarea id="pay-note" name="note" rows={2} />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              {tc("cancel")}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? ts("saving") : t("register")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
