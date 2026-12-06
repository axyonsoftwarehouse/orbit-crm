"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { deleteGoalAction } from "@/server/actions/goals"

export function DeleteGoalButton({ id }: { id: string }) {
  const t = useTranslations("analytics.goals")
  const tc = useTranslations("common")

  return (
    <form
      action={deleteGoalAction}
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
