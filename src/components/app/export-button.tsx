import { Download } from "lucide-react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"

export function ExportButton({ href }: { href: string }) {
  const t = useTranslations("common")
  return (
    <Button
      variant="outline"
      size="sm"
      nativeButton={false}
      render={<a href={href} />}
    >
      <Download className="size-4" />
      {t("exportCsv")}
    </Button>
  )
}
