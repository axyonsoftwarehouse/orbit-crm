import { useTranslations } from "next-intl"
import { Badge } from "@/components/ui/badge"
import {
  SOCIAL_POST_STATUSES,
  SOCIAL_PROVIDERS,
  type SocialPostStatus,
} from "@/lib/constants"
import { statusLabel } from "@/lib/i18n/status"

export function SocialStatusBadge({ status }: { status: string }) {
  const t = useTranslations("status")
  const config =
    SOCIAL_POST_STATUSES[status as SocialPostStatus] ??
    SOCIAL_POST_STATUSES.draft

  return (
    <Badge variant="outline" className="gap-1.5">
      <span
        className="size-2 rounded-full"
        style={{ backgroundColor: config.color }}
      />
      {statusLabel(
        t,
        "socialPost",
        status in SOCIAL_POST_STATUSES ? status : "draft",
      )}
    </Badge>
  )
}

export function SocialProviderBadge({ provider }: { provider: string }) {
  const label =
    SOCIAL_PROVIDERS[provider as keyof typeof SOCIAL_PROVIDERS]?.label ??
    provider

  return <Badge variant="secondary">{label}</Badge>
}
