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
  createLeadAction,
  updateLeadAction,
  type LeadFormState,
} from "@/server/actions/leads"
import type { Lead, LeadSource, LeadStatus } from "@/server/queries/leads"
import type { CustomFieldDefinition } from "@/server/queries/custom-fields"

const fieldClass =
  "border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3"

export function LeadFormDialog({
  lead,
  statuses,
  sources,
  members,
  customFields,
  customValues,
  label,
}: {
  lead?: Lead
  statuses: LeadStatus[]
  sources: LeadSource[]
  members: { user_id: string; full_name: string | null }[]
  customFields?: CustomFieldDefinition[]
  customValues?: Record<string, string>
  label: string
}) {
  const t = useTranslations("leads.form")
  const tc = useTranslations("common")
  const [open, setOpen] = useState(false)
  const action = lead ? updateLeadAction : createLeadAction
  const [state, formAction, isPending] = useActionState<
    LeadFormState,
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
            variant={lead ? "outline" : "default"}
            size={lead ? "sm" : "default"}
          />
        }
      >
        {lead ? null : <Plus className="size-4" />}
        {label}
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{lead ? t("editTitle") : t("newTitle")}</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          {lead ? <input type="hidden" name="id" value={lead.id} /> : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="lead-name">{t("name")}</Label>
              <Input
                id="lead-name"
                name="name"
                defaultValue={lead?.name ?? ""}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lead-company">{t("company")}</Label>
              <Input
                id="lead-company"
                name="company"
                defaultValue={lead?.company ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lead-title">{t("title")}</Label>
              <Input
                id="lead-title"
                name="title"
                defaultValue={lead?.title ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lead-email">{t("email")}</Label>
              <Input
                id="lead-email"
                name="email"
                type="email"
                defaultValue={lead?.email ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lead-phone">{t("phone")}</Label>
              <Input
                id="lead-phone"
                name="phone"
                defaultValue={lead?.phone ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lead-website">{t("website")}</Label>
              <Input
                id="lead-website"
                name="website"
                defaultValue={lead?.website ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lead-status">{t("status")}</Label>
              <select
                id="lead-status"
                name="status_id"
                defaultValue={lead?.status_id ?? ""}
                className={fieldClass}
              >
                <option value="">{t("noStatus")}</option>
                {statuses.map((status) => (
                  <option key={status.id} value={status.id}>
                    {status.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="lead-source">{t("source")}</Label>
              <select
                id="lead-source"
                name="source_id"
                defaultValue={lead?.source_id ?? ""}
                className={fieldClass}
              >
                <option value="">{t("noSource")}</option>
                {sources.map((source) => (
                  <option key={source.id} value={source.id}>
                    {source.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="lead-value">{t("value")}</Label>
              <Input
                id="lead-value"
                name="value"
                type="number"
                step="0.01"
                min="0"
                defaultValue={lead?.value ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lead-assignee">{t("assignee")}</Label>
              <select
                id="lead-assignee"
                name="assignee_id"
                defaultValue={lead?.assignee_id ?? ""}
                className={fieldClass}
              >
                <option value="">{t("noAssignee")}</option>
                {members.map((member) => (
                  <option key={member.user_id} value={member.user_id}>
                    {member.full_name ?? member.user_id}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="lead-city">{t("city")}</Label>
              <Input
                id="lead-city"
                name="city"
                defaultValue={lead?.city ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lead-country">{t("country")}</Label>
              <Input
                id="lead-country"
                name="country"
                defaultValue={lead?.country ?? ""}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="lead-description">{t("description")}</Label>
            <Textarea
              id="lead-description"
              name="description"
              rows={3}
              defaultValue={lead?.description ?? ""}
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
