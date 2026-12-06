"use client"

import { useTransition } from "react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { unsubscribeCurrentDevice } from "@/lib/push/client"
import { signOutAction } from "@/server/actions/auth"

/** Sair para telas sem o menu do usuário (cancela o push deste aparelho). */
export function SignOutButton() {
  const t = useTranslations("common")
  const [isPending, startTransition] = useTransition()
  return (
    <Button
      type="button"
      variant="outline"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          await unsubscribeCurrentDevice()
          await signOutAction()
        })
      }
    >
      {t("signOut")}
    </Button>
  )
}
