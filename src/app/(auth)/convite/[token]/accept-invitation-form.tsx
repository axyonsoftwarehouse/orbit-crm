"use client"

import { useActionState, useEffect } from "react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { LegalConsentNote } from "@/components/legal/legal-page"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  acceptInvitationAction,
  acceptInvitationAsCurrentUserAction,
  type TeamFormState,
} from "@/server/actions/team"

export function AcceptInvitationForm({
  token,
  email,
  tenantName,
  loggedEmail,
}: {
  token: string
  email: string
  tenantName: string | null
  loggedEmail: string | null
}) {
  const t = useTranslations("auth.invite")
  const tenant = tenantName ?? t("fallbackTenant")
  const sameUser =
    loggedEmail !== null && loggedEmail.toLowerCase() === email.toLowerCase()
  const [state, formAction, isPending] = useActionState<
    TeamFormState,
    FormData
  >(acceptInvitationAction, undefined)

  useEffect(() => {
    if (state?.error) toast.error(state.error)
  }, [state])

  if (sameUser) {
    return (
      <div className="w-full max-w-sm space-y-4">
        <div className="space-y-1">
          <h1 className="font-heading text-xl font-semibold">{t("accept")}</h1>
          <p className="text-muted-foreground text-sm">
            {t.rich("invitedTo", {
              tenant,
              b: (chunks) => <strong>{chunks}</strong>,
            })}
          </p>
        </div>
        <form action={acceptInvitationAsCurrentUserAction}>
          <input type="hidden" name="token" value={token} />
          <Button type="submit" className="w-full">
            {t("accept")}
          </Button>
        </form>
        <LegalConsentNote variant="acceptInvite" />
      </div>
    )
  }

  return (
    <div className="w-full max-w-sm space-y-4">
      <div className="space-y-1">
        <h1 className="font-heading text-xl font-semibold">{t("accept")}</h1>
        <p className="text-muted-foreground text-sm">
          {t.rich("invitedAs", {
            tenant,
            email,
            b: (chunks) => <strong>{chunks}</strong>,
          })}
        </p>
      </div>
      <form action={formAction} className="space-y-4">
        <input type="hidden" name="token" value={token} />
        <div className="space-y-2">
          <Label htmlFor="invite-name">{t("name")}</Label>
          <Input id="invite-name" name="full_name" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="invite-password">{t("password")}</Label>
          <Input
            id="invite-password"
            name="password"
            type="password"
            minLength={8}
            required
          />
          <p className="text-muted-foreground text-xs">{t("min")}</p>
        </div>
        <Button type="submit" className="w-full" disabled={isPending}>
          {isPending ? t("submitting") : t("submit")}
        </Button>
      </form>
      <LegalConsentNote variant="acceptInvite" />
    </div>
  )
}
