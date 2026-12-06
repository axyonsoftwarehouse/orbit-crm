"use client"

import { useActionState, useEffect, useState } from "react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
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
import { LOCALES, LOCALE_LABELS, type Locale } from "@/lib/user-prefs"
import { DEFAULT_CLIENT_LOCALE } from "@/lib/i18n/client-locale"
import {
  inviteContactToPortalAction,
  type InviteContactState,
} from "@/server/actions/contacts"

const fieldClass =
  "border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3"

export function InvitePortalDialog({
  contactId,
  companyId,
  contactName,
  defaultLocale = DEFAULT_CLIENT_LOCALE,
  hasEmail,
  alreadyActive,
}: {
  contactId: string
  companyId: string
  contactName: string
  defaultLocale?: Locale
  hasEmail: boolean
  alreadyActive: boolean
}) {
  const t = useTranslations("clients.portalInvite")
  const [open, setOpen] = useState(false)
  // Cada abertura começa do zero (sem o link do convite anterior).
  const [session, setSession] = useState(0)

  if (alreadyActive) {
    return (
      <Badge variant="secondary" className="text-[10px]">
        {t("activeBadge")}
      </Badge>
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setSession((value) => value + 1)
        setOpen(next)
      }}
    >
      <DialogTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            disabled={!hasEmail}
            title={hasEmail ? undefined : t("noEmailTitle")}
          />
        }
      >
        {t("grantAccess")}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
        </DialogHeader>
        <InviteBody
          key={session}
          contactId={contactId}
          companyId={companyId}
          contactName={contactName}
          defaultLocale={defaultLocale}
          onClose={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function InviteBody({
  contactId,
  companyId,
  contactName,
  defaultLocale,
  onClose,
}: {
  contactId: string
  companyId: string
  contactName: string
  defaultLocale: Locale
  onClose: () => void
}) {
  const t = useTranslations("clients.portalInvite")
  const tc = useTranslations("common")
  const [state, formAction, isPending] = useActionState<
    InviteContactState,
    FormData
  >(inviteContactToPortalAction, undefined)

  useEffect(() => {
    if (state?.success) toast.success(state.success)
    else if (state?.error) toast.error(state.error)
  }, [state])

  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link)
      toast.success(t("copied"))
    } catch {
      toast.error(t("copyFailed"))
    }
  }

  const link = state?.inviteLink

  return (
    <>
      {link ? (
        <div className="space-y-4">
          <p className="text-sm">{state?.success}</p>
          <div className="space-y-2">
            <p className="text-muted-foreground text-xs">{t("linkNote")}</p>
            <div className="flex gap-2">
              <Input value={link} readOnly onFocus={(e) => e.target.select()} />
              <Button
                type="button"
                variant="outline"
                onClick={() => copyLink(link)}
              >
                {t("copy")}
              </Button>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" onClick={onClose}>
              {t("done")}
            </Button>
          </DialogFooter>
        </div>
      ) : (
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="contact_id" value={contactId} />
          <input type="hidden" name="company_id" value={companyId} />
          <p className="text-muted-foreground text-sm">
            {t.rich("description", {
              name: contactName,
              b: (chunks) => <strong>{chunks}</strong>,
            })}
          </p>
          <div className="space-y-2">
            <Label htmlFor="portal-invite-locale">{t("locale")}</Label>
            <select
              id="portal-invite-locale"
              name="locale"
              defaultValue={defaultLocale}
              className={fieldClass}
            >
              {LOCALES.map((value) => (
                <option key={value} value={value}>
                  {LOCALE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
          {state?.error ? (
            <p className="text-destructive text-sm" role="alert">
              {state.error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {tc("cancel")}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? t("sending") : t("send")}
            </Button>
          </DialogFooter>
        </form>
      )}
    </>
  )
}
