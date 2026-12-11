import Link from "next/link"
import { LinkPending } from "@/components/app/link-pending"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import { Eye } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { formatDate } from "@/lib/format"
import type { Locale } from "@/i18n/config"
import { getMemberships } from "@/lib/auth"
import { getActiveTenant } from "@/lib/tenant"
import { listFaqs, listKbArticles, listKbCategories } from "@/server/queries/kb"
import { ArticleFormDialog } from "./article-form-dialog"
import { CategoryFormDialog } from "./category-form-dialog"
import { FaqFormDialog } from "./faq-form-dialog"
import {
  DeleteArticleIcon,
  DeleteCategoryIcon,
  DeleteFaqIcon,
} from "./delete-icons"

const TABS = [
  { key: "artigos", labelKey: "articles", href: "/app/base-conhecimento" },
  {
    key: "categorias",
    labelKey: "categories",
    href: "/app/base-conhecimento?tab=categorias",
  },
  { key: "faq", labelKey: "faq", href: "/app/base-conhecimento?tab=faq" },
] as const

export default async function KnowledgeBasePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; categoria?: string }>
}) {
  const { tab = "artigos", categoria } = await searchParams

  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  if (!active) return null

  const [rawLocale, timeZone, t, articles, categories, faqs] =
    await Promise.all([
      getLocale(),
      getTimeZone(),
      getTranslations("supportSeo.kb"),
      listKbArticles(active.tenantId, { categoryId: categoria }),
      listKbCategories(active.tenantId),
      listFaqs(active.tenantId),
    ])
  const locale = rawLocale as Locale

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">
            {t("subtitle", {
              articles: articles.length,
              faqs: faqs.length,
              categories: categories.length,
            })}
          </p>
        </div>
        {tab === "categorias" ? (
          <CategoryFormDialog />
        ) : tab === "faq" ? (
          <FaqFormDialog />
        ) : (
          <ArticleFormDialog categories={categories} label={t("newArticle")} />
        )}
      </div>

      <div className="flex gap-1 border-b">
        {TABS.map((item) => (
          <Link
            key={item.key}
            href={item.href}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm",
              tab === item.key
                ? "border-primary text-primary font-medium"
                : "text-muted-foreground hover:text-foreground border-transparent",
            )}
          >
            {t(`tabs.${item.labelKey}`)}
            <LinkPending />
          </Link>
        ))}
      </div>

      {tab === "categorias" ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {categories.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              {t("emptyCategories")}
            </p>
          ) : (
            categories.map((category) => (
              <Card key={category.id}>
                <CardContent className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-heading text-sm font-semibold">
                      {category.name}
                    </div>
                    <div className="text-muted-foreground line-clamp-2 text-xs">
                      {category.description ?? "—"}
                    </div>
                  </div>
                  <DeleteCategoryIcon id={category.id} />
                </CardContent>
              </Card>
            ))
          )}
        </div>
      ) : tab === "faq" ? (
        <div className="space-y-3">
          {faqs.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t("emptyFaqs")}</p>
          ) : (
            faqs.map((faq) => (
              <Card key={faq.id}>
                <CardContent className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-heading text-sm font-semibold">
                      {faq.question}
                    </div>
                    <div className="text-muted-foreground text-sm whitespace-pre-wrap">
                      {faq.answer ?? "—"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {!faq.is_published ? (
                      <Badge variant="secondary">{t("draft")}</Badge>
                    ) : null}
                    <DeleteFaqIcon id={faq.id} />
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      ) : (
        <>
          {categories.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              <Link
                href="/app/base-conhecimento"
                className={cn(
                  "rounded-full border px-3 py-1 text-xs",
                  !categoria
                    ? "border-primary bg-primary/10 text-primary"
                    : "text-muted-foreground",
                )}
              >
                {t("allCategories")}
              </Link>
              {categories.map((category) => (
                <Link
                  key={category.id}
                  href={`/app/base-conhecimento?categoria=${category.id}`}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs",
                    categoria === category.id
                      ? "border-primary bg-primary/10 text-primary"
                      : "text-muted-foreground",
                  )}
                >
                  {category.name}
                </Link>
              ))}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {articles.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                {t("emptyArticles")}
              </p>
            ) : (
              articles.map((article) => (
                <Card key={article.id}>
                  <CardContent className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/app/base-conhecimento/${article.id}`}
                        className="font-heading text-sm font-semibold hover:underline"
                      >
                        {article.title}
                      </Link>
                      <DeleteArticleIcon id={article.id} />
                    </div>
                    <p className="text-muted-foreground line-clamp-2 text-xs">
                      {article.excerpt ?? "—"}
                    </p>
                    <div className="text-muted-foreground flex items-center gap-3 text-xs">
                      {article.category ? (
                        <Badge variant="outline">{article.category.name}</Badge>
                      ) : null}
                      {article.is_published ? (
                        <Badge variant="secondary">{t("published")}</Badge>
                      ) : (
                        <Badge variant="secondary">{t("draft")}</Badge>
                      )}
                      <span className="flex items-center gap-1">
                        <Eye className="size-3.5" />
                        {article.views}
                      </span>
                      <span>
                        {formatDate(article.updated_at, timeZone, locale)}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </>
      )}
    </div>
  )
}
