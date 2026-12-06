"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { duplicateItemAction } from "@/server/actions/items"

export function DuplicateItemButton({ id }: { id: string }) {
  const t = useTranslations("operations.items")

  return (
    <form action={duplicateItemAction}>
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="ghost" size="sm">
        {t("duplicate")}
      </Button>
    </form>
  )
}
