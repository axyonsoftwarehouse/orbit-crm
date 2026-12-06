"use client"

import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { revokeInvitationAction } from "@/server/actions/team"

export function RevokeInvitationButton({ id }: { id: string }) {
  const t = useTranslations("settings.team")

  return (
    <form
      action={revokeInvitationAction}
      onSubmit={(event) => {
        if (!confirm(t("confirmRevoke"))) event.preventDefault()
      }}
    >
      <input type="hidden" name="id" value={id} />
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        className="text-muted-foreground hover:text-destructive"
      >
        {t("revoke")}
      </Button>
    </form>
  )
}
