"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { CheckCheck, Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  clearContractSignatureAction,
  markContractSignedAction,
} from "@/server/actions/contracts"

export function ContractSignatureActions({
  contractId,
  signed,
  markedAsSigned,
}: {
  contractId: string
  signed: boolean
  markedAsSigned: boolean
}) {
  const t = useTranslations("commercial.contracts.signatureActions")
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  function run(
    action: (id: string) => Promise<{ ok?: true; error?: string }>,
    okMessage: string,
  ) {
    startTransition(async () => {
      const result = await action(contractId)
      if (result.error) {
        toast.error(result.error)
        return
      }
      toast.success(okMessage)
      router.refresh()
    })
  }

  return (
    <div className="flex flex-wrap gap-2">
      {!markedAsSigned ? (
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => run(markContractSignedAction, t("markedSuccess"))}
        >
          <CheckCheck className="size-4" />
          {t("markSigned")}
        </Button>
      ) : null}
      {signed ? (
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => run(clearContractSignatureAction, t("clearedSuccess"))}
        >
          <Undo2 className="size-4" />
          {t("clearSignature")}
        </Button>
      ) : null}
    </div>
  )
}
