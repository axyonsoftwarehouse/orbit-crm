"use client"

import { useFormStatus } from "react-dom"
import { useTranslations } from "next-intl"
import { RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { runSeoAuditAction } from "@/server/actions/seo"
import { cn } from "@/lib/utils"

function SubmitButton({ label }: { label?: string }) {
  const { pending } = useFormStatus()
  const t = useTranslations("supportSeo.seo")

  return (
    <Button type="submit" size="sm" variant="outline" disabled={pending}>
      <RefreshCw className={cn("size-3.5", pending && "animate-spin")} />
      {pending ? t("auditing") : (label ?? t("auditNow"))}
    </Button>
  )
}

export function RunAuditButton({
  siteId,
  label,
}: {
  siteId: string
  label?: string
}) {
  return (
    <form action={runSeoAuditAction}>
      <input type="hidden" name="site_id" value={siteId} />
      <SubmitButton label={label} />
    </form>
  )
}
