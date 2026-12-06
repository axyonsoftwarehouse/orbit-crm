"use client"

import { useActionState, useEffect, useState } from "react"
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
import { useTranslations } from "next-intl"
import { statusLabel } from "@/lib/i18n/status"
import { CONTRACT_STATUSES } from "@/lib/constants"
import {
  createContractAction,
  updateContractAction,
  type ContractFormState,
} from "@/server/actions/contracts"
import type { Contract } from "@/server/queries/contracts"

const fieldClass =
  "border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3"

export function ContractFormDialog({
  contract,
  companies,
  label,
}: {
  contract?: Contract
  companies: { id: string; name: string }[]
  label: string
}) {
  const ts = useTranslations("status")
  const t = useTranslations("commercial.contracts")
  const tShared = useTranslations("commercial.shared")
  const tc = useTranslations("common")
  const [open, setOpen] = useState(false)
  const action = contract ? updateContractAction : createContractAction
  const [state, formAction, isPending] = useActionState<
    ContractFormState,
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

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            variant={contract ? "outline" : "default"}
            size={contract ? "sm" : "default"}
          />
        }
      >
        {contract ? null : <Plus className="size-4" />}
        {label}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{contract ? t("edit") : t("new")}</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          {contract ? (
            <input type="hidden" name="id" value={contract.id} />
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="contract-title">{t("form.title")}</Label>
            <Input
              id="contract-title"
              name="title"
              defaultValue={contract?.title ?? ""}
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="contract-company">{t("form.client")}</Label>
              <select
                id="contract-company"
                name="company_id"
                defaultValue={contract?.company_id ?? ""}
                className={fieldClass}
              >
                <option value="">{tShared("noneOption")}</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="contract-status">{t("form.status")}</Label>
              <select
                id="contract-status"
                name="status"
                defaultValue={String(contract?.status ?? 1)}
                className={fieldClass}
              >
                {Object.keys(CONTRACT_STATUSES).map((value) => (
                  <option key={value} value={value}>
                    {statusLabel(ts, "contract", value)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="contract-value">{t("form.value")}</Label>
              <Input
                id="contract-value"
                name="value"
                type="number"
                step="0.01"
                min="0"
                defaultValue={contract?.value ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="contract-start">{t("form.start")}</Label>
              <Input
                id="contract-start"
                name="start_date"
                type="date"
                defaultValue={contract?.start_date ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="contract-end">{t("form.end")}</Label>
              <Input
                id="contract-end"
                name="end_date"
                type="date"
                defaultValue={contract?.end_date ?? ""}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="contract-content">{t("form.content")}</Label>
            <Textarea
              id="contract-content"
              name="content"
              rows={8}
              defaultValue={contract?.content ?? ""}
              placeholder={t("form.contentPlaceholder")}
            />
            <p className="text-muted-foreground text-xs">
              {t("form.contentHint")}
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="contract-description">
              {t("form.description")}
            </Label>
            <Textarea
              id="contract-description"
              name="description"
              rows={3}
              defaultValue={contract?.description ?? ""}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="contract-note">{t("form.notes")}</Label>
            <Textarea
              id="contract-note"
              name="note"
              rows={2}
              defaultValue={contract?.note ?? ""}
            />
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
              {isPending ? tShared("saving") : tc("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
