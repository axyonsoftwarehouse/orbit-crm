"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { deleteSeoSiteAction } from "@/server/actions/seo"

export function DeleteSeoSiteButton({ id }: { id: string }) {
  const t = useTranslations("supportSeo.seo")
  const tc = useTranslations("common")

  return (
    <form
      action={deleteSeoSiteAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmDelete"))) {
          event.preventDefault()
        }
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
