import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import { Badge } from "@/components/ui/badge"
import { EMAIL_TEMPLATES } from "@/lib/email-templates"
import type { EmailLogRow, EmailTemplateRow } from "@/server/queries/email"
import { EmailTemplateDialog } from "./email-template-dialog"
import { ResetEmailTemplateButton } from "./reset-email-template-button"
import { formatDateTime } from "@/lib/format"
import type { Locale } from "@/i18n/config"

function extractVariables(text: string) {
  const matches = text.matchAll(/\{\{(\w+)\}\}/g)
  return Array.from(new Set(Array.from(matches, (m) => m[1])))
}

const STATUS_KEYS = new Set(["sent", "skipped", "error"])

export async function EmailSection({
  templates,
  log,
  canManage,
}: {
  templates: Record<string, EmailTemplateRow>
  log: EmailLogRow[]
  canManage: boolean
}) {
  const [rawLocale, timeZone, t] = await Promise.all([
    getLocale(),
    getTimeZone(),
    getTranslations("settings.email"),
  ])
  const locale = rawLocale as Locale

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <h2 className="font-heading text-sm font-semibold">
          {t("templatesHeading")}
        </h2>
        <ul className="divide-y rounded-2xl border">
          {Object.entries(EMAIL_TEMPLATES).map(([key, entry]) => {
            const definition = entry[locale] ?? entry["pt-BR"]
            const custom = templates[key]
            const subject = custom?.subject ?? definition.subject
            const body = custom?.body ?? definition.body
            const variables = Array.from(
              new Set([
                ...extractVariables(subject),
                ...extractVariables(body),
              ]),
            )
            return (
              <li
                key={key}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
              >
                <div>
                  <p className="flex items-center gap-2 text-sm font-medium">
                    {definition.label}
                    {custom ? (
                      <Badge variant="secondary">{t("customBadge")}</Badge>
                    ) : null}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {definition.description}
                  </p>
                </div>
                {canManage ? (
                  <div className="flex items-center gap-1">
                    <EmailTemplateDialog
                      templateKey={key}
                      label={definition.label}
                      description={definition.description}
                      subject={subject}
                      body={body}
                      variables={variables}
                    />
                    {custom ? (
                      <ResetEmailTemplateButton templateKey={key} />
                    ) : null}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      </div>

      <div className="space-y-3">
        <h2 className="font-heading text-sm font-semibold">
          {t("recentHeading")}
        </h2>
        {log.length === 0 ? (
          <p className="text-muted-foreground rounded-xl border border-dashed px-4 py-3 text-xs">
            {t("emptyLog")}
          </p>
        ) : (
          <ul className="divide-y rounded-2xl border">
            {log.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm">{row.subject}</p>
                  <p className="text-muted-foreground truncate text-xs">
                    {row.to_email}
                    {row.error ? ` · ${row.error}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge
                    variant={
                      row.status === "error" ? "destructive" : "secondary"
                    }
                  >
                    {STATUS_KEYS.has(row.status)
                      ? t(
                          `statuses.${row.status as "sent" | "skipped" | "error"}`,
                        )
                      : row.status}
                  </Badge>
                  <span className="text-muted-foreground text-xs">
                    {formatDateTime(
                      row.created_at,
                      {
                        dateStyle: "short",
                        timeStyle: "short",
                      },
                      timeZone,
                      locale,
                    )}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
