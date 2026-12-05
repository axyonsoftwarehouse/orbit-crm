"use client"

import { useActionState, useEffect, useState } from "react"
import { useTranslations } from "next-intl"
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
import { CustomFieldInputs } from "@/components/app/custom-field-inputs"
import {
  createCompanyAction,
  updateCompanyAction,
  type CompanyFormState,
} from "@/server/actions/companies"
import type { Company } from "@/server/queries/companies"
import type { CustomFieldDefinition } from "@/server/queries/custom-fields"

export function CompanyFormDialog({
  company,
  customFields,
  customValues,
  label,
}: {
  company?: Company
  customFields?: CustomFieldDefinition[]
  customValues?: Record<string, string>
  label: string
}) {
  const t = useTranslations("clients.form")
  const tc = useTranslations("common")
  const [open, setOpen] = useState(false)
  const action = company ? updateCompanyAction : createCompanyAction
  const [state, formAction, isPending] = useActionState<
    CompanyFormState,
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
            variant={company ? "outline" : "default"}
            size={company ? "sm" : "default"}
          />
        }
      >
        {company ? null : <Plus className="size-4" />}
        {label}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{company ? t("editTitle") : t("newTitle")}</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          {company ? (
            <input type="hidden" name="id" value={company.id} />
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="company-name">{t("name")}</Label>
            <Input
              id="company-name"
              name="name"
              defaultValue={company?.name ?? ""}
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="company-vat">{t("vat")}</Label>
              <Input
                id="company-vat"
                name="vat"
                defaultValue={company?.vat ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="company-phone">{t("phone")}</Label>
              <Input
                id="company-phone"
                name="phone"
                defaultValue={company?.phone ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="company-website">{t("website")}</Label>
              <Input
                id="company-website"
                name="website"
                defaultValue={company?.website ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="company-city">{t("city")}</Label>
              <Input
                id="company-city"
                name="city"
                defaultValue={company?.city ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="company-state">{t("state")}</Label>
              <Input
                id="company-state"
                name="state"
                defaultValue={company?.state ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="company-country">{t("country")}</Label>
              <Input
                id="company-country"
                name="country"
                defaultValue={company?.country ?? ""}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="company-address">{t("address")}</Label>
            <Input
              id="company-address"
              name="address"
              defaultValue={company?.address ?? ""}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="company-notes">{t("notes")}</Label>
            <Textarea
              id="company-notes"
              name="notes"
              defaultValue={company?.notes ?? ""}
            />
          </div>

          <CustomFieldInputs
            fields={customFields ?? []}
            values={customValues}
          />

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              {tc("cancel")}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? t("saving") : tc("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
