"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { deleteExpenseAction } from "@/server/actions/expenses"

export function DeleteExpenseButton({ id }: { id: string }) {
  const t = useTranslations("operations.expenses")
  const tc = useTranslations("common")

  return (
    <form
      action={deleteExpenseAction}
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
