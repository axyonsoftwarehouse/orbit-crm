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
import { SEO_CHECK_INTERVAL_LABELS } from "@/lib/constants"
import {
  createSeoSiteAction,
  type SeoSiteFormState,
} from "@/server/actions/seo"

const fieldClass =
  "border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3"

export function SeoSiteFormDialog({
  companies,
  label,
}: {
  companies: { id: string; name: string }[]
  label?: string
}) {
  const t = useTranslations("supportSeo.seo")
  const tc = useTranslations("common")
  const [open, setOpen] = useState(false)
  const [state, formAction, isPending] = useActionState<
    SeoSiteFormState,
    FormData
  >(createSeoSiteAction, undefined)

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
        <Plus className="size-4" />
        {label ?? t("newSite")}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("newSiteTitle")}</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="seo-site-url">{t("form.url")}</Label>
            <Input
              id="seo-site-url"
              name="url"
              type="url"
              placeholder={t("form.urlPlaceholder")}
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="seo-site-label">{t("form.name")}</Label>
              <Input
                id="seo-site-label"
                name="label"
                placeholder={t("form.namePlaceholder")}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="seo-site-company">{t("form.client")}</Label>
              <select
                id="seo-site-company"
                name="company_id"
                className={fieldClass}
              >
                <option value="">{tc("noneDash")}</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="seo-site-monitoring">{t("form.monitoring")}</Label>
            <select
              id="seo-site-monitoring"
              name="check_interval_days"
              defaultValue="0"
              className={fieldClass}
            >
              {Object.keys(SEO_CHECK_INTERVAL_LABELS).map((value) => (
                <option key={value} value={value}>
                  {t(`intervals.${value as "0" | "1" | "7" | "30"}`)}
                </option>
              ))}
            </select>
          </div>

          <p className="text-muted-foreground text-xs">{t("form.hint")}</p>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              {tc("cancel")}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? t("form.adding") : t("form.add")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
