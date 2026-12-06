import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import {
  TicketPriorityBadge,
  TicketStatusBadge,
  TicketTypeBadge,
} from "@/components/app/ticket-bits"
import { AttachmentsSection } from "@/components/app/attachments-section"
import { TagPicker } from "@/components/app/tag-picker"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import { statusLabel } from "@/lib/i18n/status"
import { TICKET_STATUSES } from "@/lib/constants"
import { formatDate, formatDateTime } from "@/lib/format"
import type { Locale } from "@/i18n/config"
import { getMemberships } from "@/lib/auth"
import { getActiveTenant } from "@/lib/tenant"
import { getAssistantModelId, isAiConfigured } from "@/server/ai/model"
import { EntityAssistant } from "@/components/app/assistant/entity-assistant"
import { TICKET_REPLY_FIELD_ID } from "@/components/app/assistant/constants"
import { createClient } from "@/lib/supabase/server"
import { getCompany, listCompanies } from "@/server/queries/companies"
import { listProjects, listTenantMembers } from "@/server/queries/projects"
import {
  getTicket,
  listDepartments,
  listTicketReplies,
} from "@/server/queries/tickets"
import { listTags, tagsForEntity } from "@/server/queries/tags"
import {
  addTicketReplyAction,
  updateTicketStatusAction,
} from "@/server/actions/tickets"
import { TicketFormDialog } from "../ticket-form-dialog"
import { DeleteTicketButton } from "../delete-ticket-button"
import { DeleteReplyButton } from "./delete-reply-button"

const fieldClass =
  "border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3"

function DetailRow({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="space-y-1">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-sm">{value || "—"}</dd>
    </div>
  )
}

export default async function TicketDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const [rawLocale, timeZone, t, tc, ts] = await Promise.all([
    getLocale(),
    getTimeZone(),
    getTranslations("supportSeo.tickets"),
    getTranslations("common"),
    getTranslations("status"),
  ])
  const locale = rawLocale as Locale
  const { id } = await params
  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  if (!active) return null

  const ticket = await getTicket(active.tenantId, id)
  if (!ticket) notFound()

  const supabase = await createClient()
  const [replies, departments, companies, projects, members] =
    await Promise.all([
      listTicketReplies(active.tenantId, ticket.id),
      listDepartments(active.tenantId),
      listCompanies(active.tenantId),
      listProjects(active.tenantId),
      listTenantMembers(active.tenantId),
    ])

  const [entityTags, allTags] = await Promise.all([
    tagsForEntity(active.tenantId, "ticket", ticket.id),
    listTags(active.tenantId),
  ])

  const company = ticket.company_id
    ? await getCompany(active.tenantId, ticket.company_id)
    : null
  const departmentName =
    departments.find((d) => d.id === ticket.department_id)?.name ?? null
  const projectName =
    projects.find((p) => p.id === ticket.project_id)?.name ?? null
  const assigneeName =
    members.find((m) => m.user_id === ticket.assignee_id)?.full_name ?? null

  let contactName: string | null = null
  if (ticket.contact_id) {
    const { data: contact } = await supabase
      .from("contacts")
      .select("first_name, last_name")
      .eq("id", ticket.contact_id)
      .maybeSingle()
    if (contact) {
      contactName =
        `${contact.first_name} ${contact.last_name ?? ""}`.trim() || null
    }
  }

  const companyOptions = companies.map((c) => ({ id: c.id, name: c.name }))
  const projectOptions = projects.map((p) => ({ id: p.id, name: p.name }))

  return (
    <div className="space-y-6">
      <Link
        href="/app/tickets"
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
      >
        <ArrowLeft className="size-4" />
        {t("title")}
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="text-muted-foreground text-xs">
            {ticket.formatted_number}
          </div>
          <h1 className="text-xl font-semibold tracking-tight">
            {ticket.subject}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <TicketStatusBadge status={ticket.status} />
            <TicketPriorityBadge priority={ticket.priority} />
            <TicketTypeBadge type={ticket.type} />
          </div>
          <TagPicker
            entityType="ticket"
            entityId={ticket.id}
            assigned={entityTags}
            all={allTags}
          />
        </div>
        <div className="flex items-center gap-2">
          <TicketFormDialog
            ticket={ticket}
            departments={departments}
            companies={companyOptions}
            projects={projectOptions}
            members={members}
            label={tc("edit")}
          />
          <DeleteTicketButton id={ticket.id} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {t("detail.description")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-muted-foreground text-sm whitespace-pre-wrap">
                {ticket.details || t("detail.noDescription")}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {t("detail.conversation", { count: replies.length })}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {replies.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  {t("detail.noReplies")}
                </p>
              ) : (
                <ul className="space-y-3">
                  {replies.map((reply) => (
                    <li
                      key={reply.id}
                      className={
                        reply.is_internal
                          ? "rounded-lg border border-dashed bg-[#ffc542]/5 px-3 py-2"
                          : "rounded-lg border px-3 py-2"
                      }
                    >
                      <div className="text-muted-foreground mb-1 flex items-center justify-between text-xs">
                        <span>
                          <span className="text-foreground font-medium">
                            {reply.author_name ??
                              reply.contact_name ??
                              t("detail.userFallback")}
                          </span>{" "}
                          ·{" "}
                          {formatDateTime(
                            reply.created_at,
                            {
                              dateStyle: "short",
                              timeStyle: "short",
                            },
                            timeZone,
                            locale,
                          )}
                          {reply.is_internal
                            ? t("detail.internalNoteSuffix")
                            : ""}
                        </span>
                        <DeleteReplyButton id={reply.id} ticketId={ticket.id} />
                      </div>
                      <p className="text-sm whitespace-pre-wrap">
                        {reply.body}
                      </p>
                    </li>
                  ))}
                </ul>
              )}

              <form action={addTicketReplyAction} className="space-y-2">
                <input type="hidden" name="ticket_id" value={ticket.id} />
                <Textarea
                  id={TICKET_REPLY_FIELD_ID}
                  name="body"
                  rows={3}
                  placeholder={t("detail.replyPlaceholder")}
                  required
                />
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="is_internal"
                      className="accent-primary size-4"
                    />
                    {t("detail.internalNote")}
                  </label>
                  <Button type="submit" size="sm">
                    {t("detail.reply")}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <AttachmentsSection
            tenantId={active.tenantId}
            entityType="ticket"
            entityId={ticket.id}
          />

          <EntityAssistant
            api="/api/ai/ticket"
            body={{ ticketId: ticket.id }}
            enabled={isAiConfigured()}
            defaultModel={getAssistantModelId()}
            intro={t("detail.assistantIntro")}
            placeholder={t("detail.assistantPlaceholder")}
          />
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("detail.details")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <dl className="grid gap-3">
                <DetailRow
                  label={t("detail.client")}
                  value={company?.name ?? null}
                />
                <DetailRow label={t("detail.contact")} value={contactName} />
                <DetailRow
                  label={t("detail.department")}
                  value={departmentName}
                />
                <DetailRow label={t("detail.assignee")} value={assigneeName} />
                <DetailRow label={t("detail.project")} value={projectName} />
                <DetailRow
                  label={t("detail.openedAt")}
                  value={formatDate(ticket.created_at, timeZone, locale)}
                />
                <DetailRow
                  label={t("detail.closedAt")}
                  value={formatDate(ticket.closed_at, timeZone, locale)}
                />
              </dl>
            </CardContent>
          </Card>

          <form
            action={updateTicketStatusAction}
            className="flex items-end gap-2"
          >
            <input type="hidden" name="id" value={ticket.id} />
            <select
              name="status"
              defaultValue={String(ticket.status)}
              className={fieldClass}
            >
              {Object.keys(TICKET_STATUSES).map((value) => (
                <option key={value} value={value}>
                  {statusLabel(ts, "ticket", value)}
                </option>
              ))}
            </select>
            <Button type="submit" variant="outline" size="sm">
              {t("detail.updateStatus")}
            </Button>
          </form>
        </div>
      </div>
    </div>
  )
}
