"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { deleteContactAction } from "@/server/actions/contacts"

export function DeleteContactButton({
  id,
  companyId,
}: {
  id: string
  companyId: string
}) {
  const t = useTranslations("clients.contactForm")
  const tc = useTranslations("common")
  return (
    <form
      action={deleteContactAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmRemove"))) event.preventDefault()
      }}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="company_id" value={companyId} />
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        className="text-destructive"
      >
        {tc("remove")}
      </Button>
    </form>
  )
}
