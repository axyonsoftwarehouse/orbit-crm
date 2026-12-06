import Link from "next/link"
import { notFound } from "next/navigation"
import { getLocale, getTranslations } from "next-intl/server"
import {
  ArrowLeft,
  CalendarClock,
  MessageSquare,
  MessageSquareWarning,
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  SocialProviderBadge,
  SocialStatusBadge,
} from "@/components/app/social-bits"
import { formatDate, formatDateTime } from "@/lib/format"
import type { Locale } from "@/i18n/config"
import { socialNativeEnabled } from "@/lib/env"
import { getMemberships } from "@/lib/auth"
import { getActiveTenant } from "@/lib/tenant"
import { isManager } from "@/server/permissions"
import {
  getSocialPost,
  getSocialSettings,
  listSocialAccounts,
  listSocialMedia,
} from "@/server/queries/social"
import { editResetsApproval, isSocialPostEditable } from "@/lib/social-edit"
import { SocialPostFormDialog } from "../social-post-form-dialog"
import { SocialPostActions } from "./social-post-actions"
import { ManualPublishPanel } from "./manual-publish-panel"
import { SocialMediaSection } from "./social-media-section"
import { SocialPreview } from "@/components/app/social-preview"

const TARGET_STATUS_KEYS = new Set([
  "pending",
  "publishing",
  "published",
  "failed",
])

const EVENT_KEYS = new Set([
  "created",
  "submitted",
  "approved",
  "rejected",
  "scheduled",
  "publishing",
  "published",
  "failed",
  "retried",
  "cancelled",
  "edited",
  "approval_reset",
])

const NATIVE_PROVIDERS = ["instagram", "linkedin"]

function publishModeKey(
  providers: string[],
  nativeEnabled: boolean,
): "auto" | "manual" | "mixed" | null {
  if (providers.length === 0) return null
  const native = nativeEnabled
    ? providers.filter((provider) => NATIVE_PROVIDERS.includes(provider))
    : []
  if (native.length === providers.length) return "auto"
  if (native.length === 0) return "manual"
  return "mixed"
}

export default async function SocialPostDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ error?: string }>
}) {
  const { id } = await params
  const { error } = await searchParams
  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  if (!active) return null

  const [rawLocale, tSocial, t, post, settings] = await Promise.all([
    getLocale(),
    getTranslations("social"),
    getTranslations("social.detail"),
    getSocialPost(active.tenantId, id),
    getSocialSettings(active.tenantId),
  ])
  const locale = rawLocale as Locale
  if (!post) notFound()

  const editable = isSocialPostEditable(post.status)
  const [media, accounts] = await Promise.all([
    listSocialMedia(active.tenantId, post.id),
    editable ? listSocialAccounts(active.tenantId) : Promise.resolve([]),
  ])
  const lastEvent = post.events.at(-1)?.event
  const approvalWasReset =
    post.status === "draft" && lastEvent === "approval_reset"
  const resetsApproval = editResetsApproval(post.status, post.requires_approval)
  const nativeEnabled = socialNativeEnabled()
  const hasNativeTarget = post.targets.some(
    (target) =>
      target.provider === "instagram" || target.provider === "linkedin",
  )
  const hasInstagramTarget = post.targets.some(
    (target) => target.provider === "instagram",
  )
  const showManualPublish =
    ["approved", "scheduled"].includes(post.status) &&
    !(nativeEnabled && hasNativeTarget)

  const modeKey = publishModeKey(
    post.targets.map((target) => target.provider),
    nativeEnabled,
  )

  return (
    <div className="space-y-6">
      <Link
        href="/app/social"
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
      >
        <ArrowLeft className="size-4" />
        {tSocial("title")}
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <MessageSquare className="text-muted-foreground size-5" />
            <h1 className="text-xl font-semibold tracking-tight">
              {t("heading")}
            </h1>
            <SocialStatusBadge status={post.status} />
          </div>
          <p className="text-muted-foreground text-sm">
            {t("createdAtMeta", {
              client: post.company?.name ?? t("noClient"),
              date: formatDateTime(
                post.created_at,
                undefined,
                settings.default_timezone,
                locale,
              ),
            })}
          </p>
        </div>
      </div>

      {error === "media" ? (
        <div className="border-destructive/30 bg-destructive/10 text-destructive rounded-xl border px-4 py-3 text-sm">
          {t("errorMedia")}
        </div>
      ) : null}
      {error === "schedule" ? (
        <div className="border-destructive/30 bg-destructive/10 text-destructive rounded-xl border px-4 py-3 text-sm">
          {t("errorSchedule")}
        </div>
      ) : null}
      {nativeEnabled && hasInstagramTarget && media.length === 0 ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
          {t("instagramMissingMedia")}
        </div>
      ) : null}

      {post.status === "rejected" ? (
        <div className="border-destructive/30 bg-destructive/10 flex gap-3 rounded-xl border px-4 py-3">
          <MessageSquareWarning className="text-destructive mt-0.5 size-5 shrink-0" />
          <div className="space-y-1 text-sm">
            <p className="text-destructive font-medium">{t("rejectedTitle")}</p>
            {post.rejection_note ? (
              <p className="whitespace-pre-wrap">“{post.rejection_note}”</p>
            ) : (
              <p className="text-muted-foreground">{t("rejectedNoNote")}</p>
            )}
            <p className="text-muted-foreground text-xs">{t("rejectedHint")}</p>
          </div>
        </div>
      ) : null}
      {approvalWasReset ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
          {t("approvalResetNotice")}
        </div>
      ) : null}

      <SocialPostActions
        id={post.id}
        status={post.status}
        canManage={isManager(active.role)}
        editSlot={
          editable && post.company ? (
            <SocialPostFormDialog
              accounts={accounts}
              post={{
                id: post.id,
                company: post.company,
                content: post.content,
                targetIds: post.targets.map((target) => target.account_id),
                resetsApproval,
              }}
            />
          ) : null
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>{t("contentTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm whitespace-pre-wrap">{post.content}</p>
        </CardContent>
      </Card>

      {showManualPublish ? (
        <ManualPublishPanel postId={post.id} content={post.content} />
      ) : null}

      {resetsApproval ? (
        <p className="text-muted-foreground -mb-3 text-xs">
          {t("mediaResetHint")}
        </p>
      ) : null}
      <SocialMediaSection
        tenantId={active.tenantId}
        postId={post.id}
        editable={editable}
      />

      {post.targets.length > 0 ? (
        <div>
          <h2 className="mb-3 text-sm font-semibold">{t("previewHeading")}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {post.targets.map((target) => (
              <SocialPreview
                key={target.id}
                provider={target.provider}
                content={post.content}
                media={media.map((item) => ({
                  url: item.url,
                  alt: item.alt_text,
                }))}
              />
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("targetsTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {post.targets.length === 0 ? (
              <p className="text-muted-foreground text-sm">{t("noTargets")}</p>
            ) : (
              post.targets.map((target) => (
                <div
                  key={target.id}
                  className="flex items-center justify-between gap-2 border-b pb-2 last:border-0 last:pb-0"
                >
                  <div className="flex items-center gap-2">
                    <SocialProviderBadge provider={target.provider} />
                    <span className="text-sm">{target.display_name}</span>
                  </div>
                  <div className="text-right">
                    <div className="text-muted-foreground text-xs">
                      {TARGET_STATUS_KEYS.has(target.status)
                        ? t(
                            `targetStatuses.${target.status as "pending" | "publishing" | "published" | "failed"}`,
                          )
                        : target.status}
                    </div>
                    {target.error ? (
                      <div className="text-destructive max-w-56 text-xs">
                        {t("targetPublishFailed")}
                        <details className="text-muted-foreground mt-0.5">
                          <summary className="cursor-pointer">
                            {t("technicalDetails")}
                          </summary>
                          <span className="break-words">{target.error}</span>
                        </details>
                      </div>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("scheduleTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex items-center gap-2">
              <CalendarClock className="text-muted-foreground size-4" />
              <span>
                {t("scheduledLabel", {
                  date: formatDateTime(
                    post.scheduled_at,
                    undefined,
                    settings.default_timezone,
                    locale,
                  ),
                })}
              </span>
            </div>
            <p className="text-muted-foreground">
              {t("publishedLabel", {
                date: formatDateTime(
                  post.published_at,
                  undefined,
                  settings.default_timezone,
                  locale,
                ),
              })}
            </p>
            {post.failure_reason ? (
              <p className="text-destructive">
                {t("failureReason", { reason: post.failure_reason })}
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("historyTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {post.events.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t("noEvents")}</p>
          ) : (
            post.events.map((event) => (
              <div
                key={event.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 text-sm last:border-0 last:pb-0"
              >
                <span>
                  {EVENT_KEYS.has(event.event)
                    ? t(
                        `events.${event.event as "created" | "submitted" | "approved" | "rejected" | "scheduled" | "publishing" | "published" | "failed" | "retried" | "cancelled" | "edited" | "approval_reset"}`,
                      )
                    : event.event}
                </span>
                <span className="text-muted-foreground text-xs">
                  {formatDateTime(
                    event.created_at,
                    undefined,
                    settings.default_timezone,
                    locale,
                  )}
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <p className="text-muted-foreground text-xs">
        {t("createdFooter", {
          date: formatDate(post.created_at, settings.default_timezone, locale),
        })}
        {modeKey ? ` ${t(`publishMode.${modeKey}`)}` : ""}
      </p>
    </div>
  )
}
