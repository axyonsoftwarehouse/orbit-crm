import Link from "next/link"
import { notFound } from "next/navigation"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import { ArrowLeft, CalendarClock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  SocialProviderBadge,
  SocialStatusBadge,
} from "@/components/app/social-bits"
import type { Locale } from "@/i18n/config"
import { getPortalContact } from "@/server/queries/portal"
import { getPortalSocialPost } from "@/server/queries/social"
import { respondPortalSocialPostAction } from "@/server/actions/social"
import { formatDateTime } from "@/lib/format"

export default async function PortalSocialDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const contact = await getPortalContact()
  if (!contact) return null

  const [post, t, localeName, timeZone] = await Promise.all([
    getPortalSocialPost(contact.company_id, id),
    getTranslations("portal.social"),
    getLocale(),
    getTimeZone(),
  ])
  if (!post) notFound()
  const locale = localeName as Locale

  return (
    <div className="space-y-6">
      <Link
        href="/portal/social"
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
      >
        <ArrowLeft className="size-4" />
        {t("title")}
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-heading text-xl font-semibold tracking-tight">
            {t("postTitle")}
          </h1>
          <p className="text-muted-foreground text-sm">
            {t("createdAt", {
              date: formatDateTime(
                post.created_at,
                undefined,
                timeZone,
                locale,
              ),
            })}
          </p>
        </div>
        <SocialStatusBadge status={post.status} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("contentTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm whitespace-pre-wrap">{post.content}</p>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("networksTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {post.targets.length === 0 ? (
              <p className="text-muted-foreground text-sm">{t("noNetworks")}</p>
            ) : (
              post.targets.map((target, index) => (
                <div
                  key={`${target.provider}-${index}`}
                  className="flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2">
                    <SocialProviderBadge provider={target.provider} />
                    <span className="text-sm">{target.display_name}</span>
                  </div>
                  <span className="text-muted-foreground text-xs">
                    {target.status}
                  </span>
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
                {t("scheduled", {
                  date: formatDateTime(
                    post.scheduled_at,
                    undefined,
                    timeZone,
                    locale,
                  ),
                })}
              </span>
            </div>
            <p className="text-muted-foreground">
              {t("published", {
                date: formatDateTime(
                  post.published_at,
                  undefined,
                  timeZone,
                  locale,
                ),
              })}
            </p>
          </CardContent>
        </Card>
      </div>

      {post.status === "pending_approval" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("approvalTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={respondPortalSocialPostAction} className="space-y-3">
              <input type="hidden" name="post_id" value={post.id} />
              <Input name="note" placeholder={t("commentPlaceholder")} />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" name="approve" value="1">
                  {t("approve")}
                </Button>
                <Button
                  type="submit"
                  name="approve"
                  value="0"
                  variant="destructive"
                >
                  {t("reject")}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {post.rejection_note ? (
        <p className="text-destructive text-sm">
          {t("rejectionReason", { note: post.rejection_note })}
        </p>
      ) : null}
    </div>
  )
}
