"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { deleteEstimateAction } from "@/server/actions/estimates"

export function DeleteEstimateButton({ id }: { id: string }) {
  const t = useTranslations("commercial.estimates")
  const tc = useTranslations("common")
  return (
    <form
      action={deleteEstimateAction}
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
