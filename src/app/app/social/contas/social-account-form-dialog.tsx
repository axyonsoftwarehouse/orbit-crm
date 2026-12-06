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
import { SOCIAL_PROVIDERS } from "@/lib/constants"
import {
  createSocialAccountAction,
  type SocialFormState,
} from "@/server/actions/social"

const fieldClass =
  "border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3"

export function SocialAccountFormDialog({
  companies,
  nativeEnabled,
}: {
  companies: { id: string; name: string }[]
  nativeEnabled: boolean
}) {
  const t = useTranslations("social.accounts.form")
  const tc = useTranslations("common")
  const [open, setOpen] = useState(false)
  const [state, formAction, isPending] = useActionState<
    SocialFormState,
    FormData
  >(createSocialAccountAction, undefined)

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
        {t("title")}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="social-provider">{t("network")}</Label>
              <select
                id="social-provider"
                name="provider"
                required
                className={fieldClass}
              >
                {Object.entries(SOCIAL_PROVIDERS)
                  .filter(
                    ([value]) =>
                      !(
                        nativeEnabled &&
                        (value === "instagram" || value === "linkedin")
                      ),
                  )
                  .map(([value, config]) => (
                    <option key={value} value={value}>
                      {config.label}
                    </option>
                  ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="social-company">{t("client")}</Label>
              <select
                id="social-company"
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
            <Label htmlFor="social-display-name">{t("displayName")}</Label>
            <Input
              id="social-display-name"
              name="display_name"
              placeholder={t("displayNamePlaceholder")}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="social-account-id">{t("accountId")}</Label>
            <Input
              id="social-account-id"
              name="provider_account_id"
              placeholder={t("accountIdPlaceholder")}
              required
            />
          </div>

          <p className="text-muted-foreground text-xs">{t("hint")}</p>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              {tc("cancel")}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? t("adding") : t("add")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
