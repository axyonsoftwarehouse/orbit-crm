"use client"

import { useActionState, useEffect, useMemo, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { toast } from "sonner"
import { Plus } from "lucide-react"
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
import { DocumentItemsEditor } from "@/components/app/document-items-editor"
import type { Locale } from "@/i18n/config"
import { computeTotals, type LineItemInput } from "@/lib/documents/totals"
import { formatMoney, todayIso } from "@/lib/format"
import {
  createInvoiceAction,
  updateInvoiceAction,
  type InvoiceFormState,
} from "@/server/actions/invoices"
import type { DocumentItem, Invoice } from "@/server/queries/documents"
import type { ItemOption } from "@/server/queries/items"
import { RECURRENCE_INTERVALS } from "@/lib/recurrence"

const fieldClass =
  "border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3"

function toInputs(items: DocumentItem[]): LineItemInput[] {
  if (items.length === 0) return [{ description: "", qty: 1, rate: 0 }]
  return items.map((item) => ({
    description: item.description,
    qty: Number(item.qty),
    rate: Number(item.rate),
    unit: item.unit,
    tax_name: item.tax_name,
    tax_rate: item.tax_rate !== null ? Number(item.tax_rate) : null,
    item_id: item.item_id,
  }))
}

export function InvoiceFormDialog({
  invoice,
  items = [],
  companies,
  projects,
  defaultCurrency = "BRL",
  label,
  catalog,
}: {
  invoice?: Invoice
  items?: DocumentItem[]
  companies: { id: string; name: string }[]
  projects: { id: string; name: string }[]
  defaultCurrency?: string
  label: string
  catalog: ItemOption[]
}) {
  const t = useTranslations("commercial.invoices")
  const ts = useTranslations("commercial.shared")
  const tc = useTranslations("common")
  const locale = useLocale() as Locale
  const [open, setOpen] = useState(false)
  const [lineItems, setLineItems] = useState<LineItemInput[]>(() =>
    toInputs(items),
  )
  const [discountType, setDiscountType] = useState<"before_tax" | "after_tax">(
    invoice?.discount_type ?? "before_tax",
  )
  const [discountPercent, setDiscountPercent] = useState(
    invoice?.discount_percent ? String(invoice.discount_percent) : "",
  )
  const [adjustment, setAdjustment] = useState(
    invoice?.adjustment ? String(invoice.adjustment) : "",
  )
  const [recurrenceInterval, setRecurrenceInterval] = useState(
    invoice?.recurrence_interval_months
      ? String(invoice.recurrence_interval_months)
      : "",
  )
  const isGenerated = Boolean(invoice?.recurrence_parent_id)

  const action = invoice ? updateInvoiceAction : createInvoiceAction
  const [state, formAction, isPending] = useActionState<
    InvoiceFormState,
    FormData
  >(action, undefined)

  useEffect(() => {
    if (state?.success) {
      setOpen(false)
      toast.success(state.success)
    } else if (state?.error) {
      toast.error(state.error)
    }
  }, [state])

  const currency = invoice?.currency ?? defaultCurrency
  const totals = useMemo(
    () =>
      computeTotals(lineItems, {
        discount_type: discountType,
        discount_percent: discountPercent ? Number(discountPercent) : null,
        adjustment: adjustment ? Number(adjustment) : null,
      }),
    [lineItems, discountType, discountPercent, adjustment],
  )

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value)
        if (value) {
          setLineItems(toInputs(items))
          setDiscountType(invoice?.discount_type ?? "before_tax")
          setDiscountPercent(
            invoice?.discount_percent ? String(invoice.discount_percent) : "",
          )
          setAdjustment(invoice?.adjustment ? String(invoice.adjustment) : "")
          setRecurrenceInterval(
            invoice?.recurrence_interval_months
              ? String(invoice.recurrence_interval_months)
              : "",
          )
        }
      }}
    >
      <DialogTrigger
        render={
          <Button
            variant={invoice ? "outline" : "default"}
            size={invoice ? "sm" : "default"}
          />
        }
      >
        {invoice ? null : <Plus className="size-4" />}
        {label}
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{invoice ? t("edit") : t("new")}</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          {invoice ? (
            <input type="hidden" name="id" value={invoice.id} />
          ) : null}
          <input type="hidden" name="items" value={JSON.stringify(lineItems)} />
          <input
            type="hidden"
            name="currency"
            value={invoice?.currency ?? defaultCurrency}
          />

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="inv-company">{ts("client")}</Label>
              <select
                id="inv-company"
                name="company_id"
                defaultValue={invoice?.company_id ?? ""}
                className={fieldClass}
              >
                <option value="">{ts("noneOption")}</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="inv-project">{ts("project")}</Label>
              <select
                id="inv-project"
                name="project_id"
                defaultValue={invoice?.project_id ?? ""}
                className={fieldClass}
              >
                <option value="">{ts("noneOption")}</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="inv-ref">{ts("reference")}</Label>
              <Input
                id="inv-ref"
                name="reference_no"
                defaultValue={invoice?.reference_no ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="inv-date">{ts("dateRequired")}</Label>
              <Input
                id="inv-date"
                name="date"
                type="date"
                defaultValue={invoice?.date ?? todayIso()}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="inv-due">{t("dueDate")}</Label>
              <Input
                id="inv-due"
                name="due_date"
                type="date"
                defaultValue={invoice?.due_date ?? ""}
              />
            </div>
          </div>

          {isGenerated ? null : (
            <fieldset className="space-y-3 rounded-lg border p-3">
              <legend className="px-1 text-sm font-medium">
                {t("recurrence.title")}
              </legend>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="inv-recurrence">
                    {t("recurrence.repeat")}
                  </Label>
                  <select
                    id="inv-recurrence"
                    name="recurrence_interval_months"
                    value={recurrenceInterval}
                    onChange={(event) =>
                      setRecurrenceInterval(event.target.value)
                    }
                    className={fieldClass}
                  >
                    <option value="">{t("recurrence.noRepeat")}</option>
                    {Object.keys(RECURRENCE_INTERVALS).map((value) => (
                      <option key={value} value={value}>
                        {t(`recurrence.intervals.${value}`)}
                      </option>
                    ))}
                  </select>
                </div>
                {recurrenceInterval ? (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="inv-recurrence-end">
                        {t("recurrence.untilOptional")}
                      </Label>
                      <Input
                        id="inv-recurrence-end"
                        name="recurrence_end_date"
                        type="date"
                        defaultValue={invoice?.recurrence_end_date ?? ""}
                      />
                    </div>
                    <label className="flex items-center gap-2 self-end pb-1.5 text-sm">
                      <input
                        type="checkbox"
                        name="recurrence_auto_send"
                        defaultChecked={invoice?.recurrence_auto_send ?? false}
                        className="accent-primary size-4"
                      />
                      {t("recurrence.autoSend")}
                    </label>
                  </>
                ) : null}
              </div>
              {recurrenceInterval ? (
                <p className="text-muted-foreground text-xs">
                  {t("recurrence.autoSendHint")}
                </p>
              ) : null}
            </fieldset>
          )}

          <DocumentItemsEditor
            items={lineItems}
            onChange={setLineItems}
            catalog={catalog}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="inv-discount-type">{ts("discount")}</Label>
              <select
                id="inv-discount-type"
                name="discount_type"
                value={discountType}
                onChange={(event) =>
                  setDiscountType(
                    event.target.value as "before_tax" | "after_tax",
                  )
                }
                className={fieldClass}
              >
                <option value="before_tax">{ts("discountBeforeTax")}</option>
                <option value="after_tax">{ts("discountAfterTax")}</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="inv-discount-percent">
                {ts("discountPercent")}
              </Label>
              <Input
                id="inv-discount-percent"
                name="discount_percent"
                type="number"
                step="0.01"
                min="0"
                value={discountPercent}
                onChange={(event) => setDiscountPercent(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="inv-adjustment">{ts("adjustment")}</Label>
              <Input
                id="inv-adjustment"
                name="adjustment"
                type="number"
                step="0.01"
                value={adjustment}
                onChange={(event) => setAdjustment(event.target.value)}
              />
            </div>
          </div>

          <div className="bg-muted/40 space-y-1 rounded-lg border p-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{ts("subtotal")}</span>
              <span>{formatMoney(totals.subtotal, currency, locale)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{ts("taxes")}</span>
              <span>{formatMoney(totals.total_tax, currency, locale)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{ts("discount")}</span>
              <span>
                - {formatMoney(totals.discount_total, currency, locale)}
              </span>
            </div>
            <div className="flex justify-between font-medium">
              <span>{ts("total")}</span>
              <span>{formatMoney(totals.total, currency, locale)}</span>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="inv-client-note">{ts("clientNotes")}</Label>
              <Textarea
                id="inv-client-note"
                name="client_note"
                rows={2}
                defaultValue={invoice?.client_note ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="inv-terms">{ts("terms")}</Label>
              <Textarea
                id="inv-terms"
                name="terms"
                rows={2}
                defaultValue={invoice?.terms ?? ""}
              />
            </div>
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
              {isPending ? ts("saving") : tc("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
