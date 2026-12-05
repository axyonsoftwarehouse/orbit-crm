"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { deleteCompanyAction } from "@/server/actions/companies"

export function DeleteCompanyButton({ id }: { id: string }) {
  const t = useTranslations("clients.detail")
  const tc = useTranslations("common")
  return (
    <form
      action={deleteCompanyAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmDelete"))) {
          event.preventDefault()
        }
      }}
    >
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="destructive" size="sm">
        {tc("delete")}
      </Button>
    </form>
  )
}
