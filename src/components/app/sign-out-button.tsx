"use client"

import { useTransition } from "react"
import { Button } from "@/components/ui/button"
import { unsubscribeCurrentDevice } from "@/lib/push/client"
import { signOutAction } from "@/server/actions/auth"

/** Sair para telas sem o menu do usuário (cancela o push deste aparelho). */
export function SignOutButton() {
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
      Sair
    </Button>
  )
}
