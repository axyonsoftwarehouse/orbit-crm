"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { resetEmailTemplateAction } from "@/server/actions/email"

export function ResetEmailTemplateButton({
  templateKey,
}: {
  templateKey: string
}) {
  const t = useTranslations("settings.email")

  return (
    <form
      action={resetEmailTemplateAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmReset"))) event.preventDefault()
      }}
    >
      <input type="hidden" name="key" value={templateKey} />
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        className="text-muted-foreground hover:text-destructive"
      >
        {t("reset")}
      </Button>
    </form>
  )
}
