"use client"

import { useActionState, useEffect } from "react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  updateNotificationPrefsAction,
  type NotificationPrefsState,
} from "@/server/actions/profile"

export function NotificationPrefsForm({
  notifyEmail,
}: {
  notifyEmail: boolean
}) {
  const t = useTranslations("settings")
  const tc = useTranslations("common")
  const [state, formAction, isPending] = useActionState<
    NotificationPrefsState,
    FormData
  >(updateNotificationPrefsAction, undefined)

  useEffect(() => {
    if (state?.success) toast.success(state.success)
    else if (state?.error) toast.error(state.error)
  }, [state])

  return (
    <form action={formAction} className="space-y-4 rounded-2xl border p-5">
      <div>
        <h2 className="font-heading text-sm font-semibold">
          {t("notifications.title")}
        </h2>
        <p className="text-muted-foreground text-xs">
          {t("notifications.description")}
        </p>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="notify_email"
          defaultChecked={notifyEmail}
          className="accent-primary size-4"
        />
        {t("notifications.emailReminders")}
      </label>

      <p className="text-muted-foreground text-xs">
        {t("notifications.inAppNote")}
      </p>

      <Button type="submit" disabled={isPending}>
        {isPending ? t("saving") : tc("save")}
      </Button>
    </form>
  )
}
