"use client"

import { useTranslations } from "next-intl"
import { Copy, ExternalLink, Share2, CheckCircle2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { buildSocialShareLinks } from "@/lib/social-share"
import { markSocialPostPublishedAction } from "@/server/actions/social"

export function ManualPublishPanel({
  postId,
  content,
}: {
  postId: string
  content: string
}) {
  const t = useTranslations("social.detail.manualPublish")
  const links = buildSocialShareLinks(content)

  async function copyContent() {
    try {
      await navigator.clipboard.writeText(content)
      toast.success(t("copiedSuccess"))
    } catch {
      toast.error(t("copyError"))
    }
  }

  async function shareContent() {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ text: content })
        return
      } catch {
        // usuário cancelou ou o navegador não concluiu
      }
    }
    await copyContent()
  }

  return (
    <div className="bg-card space-y-4 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">{t("title")}</p>
          <p className="text-muted-foreground text-xs">{t("subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={copyContent}
          >
            <Copy className="size-3.5" />
            {t("copy")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={shareContent}
          >
            <Share2 className="size-3.5" />
            {t("share")}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {links.map((link) => (
          <Button
            key={link.provider}
            size="sm"
            variant="secondary"
            nativeButton={false}
            render={<a href={link.url} target="_blank" rel="noreferrer" />}
          >
            <ExternalLink className="size-3.5" />
            {link.label}
          </Button>
        ))}
      </div>

      <p className="text-muted-foreground text-xs">{t("hint")}</p>

      <form action={markSocialPostPublishedAction}>
        <input type="hidden" name="id" value={postId} />
        <Button type="submit" size="sm">
          <CheckCircle2 className="size-3.5" />
          {t("markPublished")}
        </Button>
      </form>
    </div>
  )
}
