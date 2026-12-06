"use client"

import { useActionState, useEffect } from "react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  convertLeadToCustomerAction,
  deleteLeadAction,
  type ConvertLeadState,
} from "@/server/actions/leads"

export function DeleteLeadButton({ id }: { id: string }) {
  const t = useTranslations("leads.detail")
  const tc = useTranslations("common")
  return (
    <form
      action={deleteLeadAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmDelete"))) event.preventDefault()
      }}
    >
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="destructive" size="sm">
        {tc("delete")}
      </Button>
    </form>
  )
}

export function ConvertLeadButton({ id }: { id: string }) {
  const t = useTranslations("leads.detail")
  const [state, formAction, isPending] = useActionState<
    ConvertLeadState,
    FormData
  >(convertLeadToCustomerAction, undefined)

  useEffect(() => {
    if (state?.error) toast.error(state.error)
  }, [state])

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmConvert"))) {
          event.preventDefault()
        }
      }}
    >
      <input type="hidden" name="id" value={id} />
      <Button type="submit" size="sm" disabled={isPending}>
        {isPending ? t("converting") : t("convert")}
      </Button>
    </form>
  )
}
