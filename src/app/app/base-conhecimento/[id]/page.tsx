import Link from "next/link"
import { notFound } from "next/navigation"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import { ArrowLeft, Eye } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { formatDate } from "@/lib/format"
import type { Locale } from "@/i18n/config"
import { getMemberships } from "@/lib/auth"
import { getActiveTenant } from "@/lib/tenant"
import {
  getKbArticle,
  listKbCategories,
  recordKbArticleView,
} from "@/server/queries/kb"
import { ArticleFormDialog } from "../article-form-dialog"
import { DeleteArticleIcon } from "../delete-icons"

export default async function ArticlePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  if (!active) return null

  const article = await getKbArticle(active.tenantId, id)
  if (!article) notFound()
  await recordKbArticleView(article.id)

  const [rawLocale, timeZone, t, tc, categories] = await Promise.all([
    getLocale(),
    getTimeZone(),
    getTranslations("supportSeo.kb"),
    getTranslations("common"),
    listKbCategories(active.tenantId),
  ])
  const locale = rawLocale as Locale
  const categoryName =
    categories.find((c) => c.id === article.category_id)?.name ?? null

  return (
    <div className="space-y-6">
      <Link
        href="/app/base-conhecimento"
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
      >
        <ArrowLeft className="size-4" />
        {t("title")}
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-xl font-semibold tracking-tight">
            {article.title}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {categoryName ? (
              <Badge variant="outline">{categoryName}</Badge>
            ) : null}
            {article.is_published ? (
              <Badge variant="secondary">{t("published")}</Badge>
            ) : (
              <Badge variant="secondary">{t("draft")}</Badge>
            )}
            <span className="text-muted-foreground flex items-center gap-1">
              <Eye className="size-3.5" />
              {t("views", { count: article.views })}
            </span>
            <span className="text-muted-foreground">
              {t("updatedAt", {
                date: formatDate(article.updated_at, timeZone, locale),
              })}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ArticleFormDialog
            article={article}
            categories={categories}
            label={tc("edit")}
          />
          <DeleteArticleIcon id={article.id} />
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("content")}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm whitespace-pre-wrap">
            {article.content || t("noContent")}
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
