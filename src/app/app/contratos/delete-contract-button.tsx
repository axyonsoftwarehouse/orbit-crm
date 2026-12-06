"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { deleteContractAction } from "@/server/actions/contracts"

export function DeleteContractButton({ id }: { id: string }) {
  const t = useTranslations("commercial.contracts")
  const tc = useTranslations("common")
  return (
    <form
      action={deleteContractAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmDelete"))) event.preventDefault()
      }}
    >
      <input type="hidden" name="id" value={id} />
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        className="text-muted-foreground hover:text-destructive"
      >
        {tc("delete")}
      </Button>
    </form>
  )
}
