"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { deleteSocialAccountAction } from "@/server/actions/social"

export function DeleteSocialAccountButton({ id }: { id: string }) {
  const t = useTranslations("social.accounts")
  const tc = useTranslations("common")

  return (
    <form
      action={deleteSocialAccountAction}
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
