"use server"

import { revalidatePath } from "next/cache"
import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import type { Database } from "@/lib/database.types"
import { getUser } from "@/lib/auth"
import { logger } from "@/lib/logger"
import { createClient } from "@/lib/supabase/server"
import { getActiveMembership } from "@/lib/tenant"
import { zonedTimeToUtc } from "@/lib/timezone"
import type { UserPrefs } from "@/lib/user-prefs"
import { parseNextStepInput } from "@/lib/lead-activity"
import { leadSchema, type LeadInput } from "@/lib/validations/leads"
import { taskSchema } from "@/lib/validations/tasks"
import {
  copilotTaskInputSchema,
  isCardToolName,
  proposeCalendarEventInputSchema,
  proposeLeadActivityInputSchema,
  proposeLeadInputSchema,
  proposeLeadStatusChangeInputSchema,
  proposeSocialPostInputSchema,
  type CardOutput,
  type CardToolName,
} from "@/lib/ai/copilot-schemas"
import { dbError } from "@/lib/db-error"
import { validatePostTargets } from "@/lib/social-accounts"
import { resolveRequiresApproval } from "@/lib/social-approval"
import { sanitizeFileName, socialMediaFolder } from "@/lib/storage-paths"
import { getSocialSettings } from "@/server/queries/social"
import { claimToolCall, finishToolCall } from "@/server/assistant/tool-calls"
import { copilotUrl } from "@/server/ai/assistant/copilot/links"
import { insertCalendarEvent } from "@/server/calendar/insert-event"
import { insertLeadActivity } from "@/server/leads/insert-activity"
import { insertLead } from "@/server/leads/insert-lead"
import { setLeadStatus } from "@/server/leads/set-status"
import { checkPlanLimit } from "@/server/plan-limits"
import { recordBriefingFeedback } from "@/server/queries/assistant-briefings"
import { getUserPrefs } from "@/server/queries/user-prefs"
import type { Locale } from "@/i18n/config"
import { getActionI18n } from "@/lib/i18n/server-action"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import { insertTask } from "@/server/tasks/insert-task"

export type CardActionInput = {
  threadId: string
  messageId: string
  toolCallId: string
  fields: unknown
}

const cardRefSchema = z.object({
  threadId: z.string().uuid(),
  messageId: z.string().min(1).max(200),
  toolCallId: z.string().min(1).max(200),
})

type ActionT = Awaited<ReturnType<typeof getActionI18n>>["t"]
type Db = SupabaseClient<Database>

type CardContext = {
  supabase: Db
  tenantId: string
  userId: string
  prefs: UserPrefs
  t: ActionT
  locale: Locale
}

type ExecResult = { id: string; url: string } | { error: string }

const fail = (message: string): CardOutput => ({ status: "error", message })

function firstIssue(error: z.ZodError, fallback: string): string {
  return error.issues[0]?.message ?? fallback
}

function parseWith<S extends z.ZodType>(schema: S) {
  return (
    fields: unknown,
    t: ActionT,
    locale: Locale,
  ): { data: z.infer<S> } | { error: string } => {
    const card = schema.safeParse(fields, { error: zodErrorMap(locale) })
    return card.success
      ? { data: card.data as z.infer<S> }
      : { error: firstIssue(card.error, t("invalidData")) }
  }
}

/** Confere que um registro com esse id existe no tenant (e não foi excluído). */
async function existsInTenant(
  supabase: Db,
  table: "leads" | "projects" | "companies",
  id: string,
  tenantId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from(table)
    .select("id")
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .is("deleted_at", null)
    .maybeSingle()
  return Boolean(data)
}

/** Tabelas de configuração do lead (sem `deleted_at`). */
async function optionInTenant(
  supabase: Db,
  table: "lead_statuses" | "lead_sources",
  id: string,
  tenantId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from(table)
    .select("id")
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .maybeSingle()
  return Boolean(data)
}

/**
 * Fluxo comum: sessão e tenant → reserva idempotente do `toolCallId` →
 * execução → resultado gravado na linha e na parte da mensagem → feedback.
 * A validação pura dos campos (`parse`) acontece antes da reserva, para um
 * cartão com campo inválido poder ser corrigido sem marcar erro.
 */
async function runCard<T>(
  tool: CardToolName,
  input: CardActionInput,
  parse: (
    fields: unknown,
    t: ActionT,
    locale: Locale,
  ) => { data: T } | { error: string },
  exec: (ctx: CardContext, fields: T) => Promise<ExecResult>,
  paths: (id: string) => string[],
): Promise<CardOutput> {
  const { t, locale } = await getActionI18n()
  const ref = cardRefSchema.safeParse(input)
  if (!ref.success) return fail(t("copilot.invalidCard"))

  const active = await getActiveMembership()
  if (!active) return fail(t("sessionExpiredSignIn"))
  const user = await getUser()
  if (!user) return fail(t("sessionExpiredSignIn"))

  const parsed = parse(input.fields, t, locale)
  if ("error" in parsed) return fail(parsed.error)

  const supabase = await createClient()
  const { threadId, messageId, toolCallId } = ref.data
  const claim = await claimToolCall(supabase, {
    tenantId: active.tenantId,
    userId: user.id,
    threadId,
    messageId,
    toolCallId,
    tool,
  })
  if (claim.kind === "not_found") return fail(t("copilot.notReady"))
  if (claim.kind === "busy") return fail(t("copilot.busy"))
  if (claim.kind === "done") return claim.result

  let result: ExecResult
  try {
    const prefs = await getUserPrefs(user.id, supabase)
    result = await exec(
      {
        supabase,
        tenantId: active.tenantId,
        userId: user.id,
        prefs,
        t,
        locale,
      },
      parsed.data,
    )
  } catch (error) {
    logger.error("copilot.card_failed", {
      tool,
      // Só o nome: a mensagem pode carregar valores do registro.
      error_name: error instanceof Error ? error.name : typeof error,
    })
    result = { error: t("operationFailed") }
  }

  if ("error" in result) {
    const output = fail(result.error)
    await finishToolCall(supabase, {
      messageId,
      toolCallId,
      status: "error",
      result: output,
    })
    return output
  }

  const output: CardOutput = { status: "done", id: result.id, url: result.url }
  await finishToolCall(supabase, {
    messageId,
    toolCallId,
    status: "done",
    result: output,
  })
  await recordBriefingFeedback({
    tenantId: active.tenantId,
    userId: user.id,
    briefingId: null,
    itemKey: tool,
    action: "accepted",
    metadata: { threadId, id: result.id },
    client: supabase,
  })
  for (const path of paths(result.id)) revalidatePath(path)
  return output
}

export async function confirmLeadAction(
  input: CardActionInput,
): Promise<CardOutput> {
  return runCard<LeadInput>(
    "proposeLead",
    input,
    (fields, t, locale) => {
      const card = proposeLeadInputSchema.safeParse(fields, {
        error: zodErrorMap(locale),
      })
      if (!card.success)
        return { error: firstIssue(card.error, t("invalidData")) }
      const lead = leadSchema.safeParse(card.data, {
        error: zodErrorMap(locale),
      })
      if (!lead.success)
        return { error: firstIssue(lead.error, t("invalidData")) }
      return { data: lead.data as LeadInput }
    },
    async ({ supabase, tenantId, userId, t }, lead) => {
      const limit = await checkPlanLimit(tenantId, "leads")
      if (!limit.ok) {
        return { error: limit.message ?? t("planLimitReached") }
      }
      if (
        lead.status_id &&
        !(await optionInTenant(
          supabase,
          "lead_statuses",
          lead.status_id,
          tenantId,
        ))
      ) {
        return { error: t("copilot.stageNotFound") }
      }
      if (
        lead.source_id &&
        !(await optionInTenant(
          supabase,
          "lead_sources",
          lead.source_id,
          tenantId,
        ))
      ) {
        return { error: t("copilot.sourceNotFound") }
      }

      const created = await insertLead(supabase, tenantId, userId, lead)
      if ("error" in created) return created
      return { id: created.id, url: copilotUrl("lead", created.id) }
    },
    () => ["/app/leads"],
  )
}

export async function confirmLeadActivityAction(
  input: CardActionInput,
): Promise<CardOutput> {
  return runCard(
    "proposeLeadActivity",
    input,
    parseWith(proposeLeadActivityInputSchema),
    async ({ supabase, tenantId, userId, prefs, t }, activity) => {
      // Mesma regra de addLeadActivityAction, mas no fuso do perfil.
      const nextStep = parseNextStepInput(
        { at: activity.next_step_at, note: activity.next_step_note },
        prefs.timeZone,
      )
      if ("error" in nextStep) return { error: nextStep.error }

      if (
        !(await existsInTenant(supabase, "leads", activity.lead_id, tenantId))
      ) {
        return { error: t("copilot.leadNotFound") }
      }

      const saved = await insertLeadActivity(supabase, {
        tenantId,
        leadId: activity.lead_id,
        authorId: userId,
        type: activity.type,
        description: activity.description,
        nextStep: nextStep.values,
      })
      if ("error" in saved) return saved
      return { id: activity.lead_id, url: copilotUrl("lead", activity.lead_id) }
    },
    (id) => [`/app/leads/${id}`, "/app"],
  )
}

export async function confirmLeadStatusAction(
  input: CardActionInput,
): Promise<CardOutput> {
  return runCard(
    "proposeLeadStatusChange",
    input,
    parseWith(proposeLeadStatusChangeInputSchema),
    async ({ supabase, tenantId, t }, change) => {
      if (
        !(await existsInTenant(supabase, "leads", change.lead_id, tenantId))
      ) {
        return { error: t("copilot.leadNotFound") }
      }
      if (
        !(await optionInTenant(
          supabase,
          "lead_statuses",
          change.status_id,
          tenantId,
        ))
      ) {
        return { error: t("copilot.stageNotFound") }
      }

      const saved = await setLeadStatus(
        supabase,
        tenantId,
        change.lead_id,
        change.status_id,
      )
      if ("error" in saved) return saved
      return { id: change.lead_id, url: copilotUrl("lead", change.lead_id) }
    },
    (id) => ["/app/leads", `/app/leads/${id}`],
  )
}

export async function confirmTaskAction(
  input: CardActionInput,
): Promise<CardOutput> {
  return runCard(
    "proposeTask",
    input,
    parseWith(copilotTaskInputSchema),
    async ({ supabase, tenantId, userId, t, locale }, card) => {
      const { assignee_id, ...task } = card
      if (
        !(await existsInTenant(supabase, "projects", task.project_id, tenantId))
      ) {
        return { error: t("copilot.projectNotFound") }
      }

      const assignee = assignee_id ?? userId
      if (assignee !== userId) {
        const { data: member } = await supabase
          .from("memberships")
          .select("user_id")
          .eq("tenant_id", tenantId)
          .eq("user_id", assignee)
          .eq("status", "active")
          .maybeSingle()
        if (!member) return { error: t("assistant.invalidAssignee") }
      }

      const taskInput = taskSchema.safeParse(
        {
          ...task,
          status: 1,
          billable: false,
          assignee_id: assignee,
        },
        { error: zodErrorMap(locale) },
      )
      if (!taskInput.success) {
        return { error: firstIssue(taskInput.error, t("invalidData")) }
      }

      // insertTask aplica o limite do plano e revalida tarefas/projetos.
      const created = await insertTask(
        supabase,
        tenantId,
        userId,
        taskInput.data,
      )
      if ("error" in created) return created
      return { id: created.id, url: copilotUrl("task", created.id) }
    },
    () => [],
  )
}

export async function confirmCalendarEventAction(
  input: CardActionInput,
): Promise<CardOutput> {
  return runCard(
    "proposeCalendarEvent",
    input,
    parseWith(proposeCalendarEventInputSchema),
    async ({ supabase, tenantId, userId, prefs, t }, event) => {
      const startAt = zonedTimeToUtc(event.start_at, prefs.timeZone)
      if (!startAt || Number.isNaN(startAt.getTime())) {
        return { error: t("copilot.invalidStartDate") }
      }
      const endAt = event.end_at
        ? zonedTimeToUtc(event.end_at, prefs.timeZone)
        : null
      if (event.end_at && (!endAt || Number.isNaN(endAt.getTime()))) {
        return { error: t("copilot.invalidEndDate") }
      }
      if (endAt && endAt.getTime() < startAt.getTime()) {
        return { error: t("copilot.endBeforeStart") }
      }

      if (
        event.company_id &&
        !(await existsInTenant(
          supabase,
          "companies",
          event.company_id,
          tenantId,
        ))
      ) {
        return { error: t("copilot.clientNotFound") }
      }
      if (
        event.project_id &&
        !(await existsInTenant(
          supabase,
          "projects",
          event.project_id,
          tenantId,
        ))
      ) {
        return { error: t("copilot.projectNotFound") }
      }

      const created = await insertCalendarEvent(supabase, tenantId, userId, {
        title: event.title.trim(),
        description: event.description?.trim() || null,
        startAt: startAt.toISOString(),
        endAt: endAt ? endAt.toISOString() : null,
        companyId: event.company_id ?? null,
        projectId: event.project_id ?? null,
      })
      if ("error" in created) return created
      return {
        id: created.id,
        url: `${copilotUrl("calendar")}?month=${event.start_at.slice(0, 7)}`,
      }
    },
    () => ["/app/calendario"],
  )
}

export async function confirmSocialPostAction(
  input: CardActionInput,
): Promise<CardOutput> {
  return runCard(
    "proposeSocialPost",
    input,
    parseWith(proposeSocialPostInputSchema),
    async ({ supabase, tenantId, userId, t }, post) => {
      const limit = await checkPlanLimit(tenantId, "social_posts_month")
      if (!limit.ok) {
        return { error: limit.message ?? t("planLimitReached") }
      }

      if (
        !(await existsInTenant(
          supabase,
          "companies",
          post.company_id,
          tenantId,
        ))
      ) {
        return { error: t("copilot.clientNotFound") }
      }

      const targetIds = [...new Set(post.target_ids)]
      const { data: accounts, error: accError } = await supabase
        .from("social_accounts")
        .select("id, company_id")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .in("id", targetIds)
      if (accError)
        return dbError("social_accounts", accError, t("operationFailed"))

      const validated = validatePostTargets(
        targetIds,
        accounts ?? [],
        post.company_id,
      )
      if (!validated.ok) {
        return {
          error:
            validated.reason === "other_company"
              ? t("social.targetsOtherCompany")
              : t("social.targetsInvalid"),
        }
      }

      const settings = await getSocialSettings(tenantId)
      const requiresApproval = resolveRequiresApproval(
        settings.approval_required,
        post.requires_approval ?? false,
      )

      const { data: created, error } = await supabase
        .from("social_posts")
        .insert({
          tenant_id: tenantId,
          company_id: post.company_id,
          content: post.content.trim(),
          requires_approval: requiresApproval,
          status: requiresApproval ? "draft" : "approved",
          created_by: userId,
        })
        .select("id")
        .single()
      if (error || !created) {
        return dbError("social_posts", error, t("operationFailed"))
      }

      const { error: targetsError } = await supabase
        .from("social_post_targets")
        .insert(
          targetIds.map((accountId) => ({
            tenant_id: tenantId,
            post_id: created.id,
            account_id: accountId,
          })),
        )
      if (targetsError) {
        return dbError(
          "social_post_targets",
          targetsError,
          t("operationFailed"),
        )
      }

      await supabase.from("social_post_events").insert({
        tenant_id: tenantId,
        post_id: created.id,
        event: "created",
        actor_id: userId,
        metadata: { source: "copilot" },
      })

      if (post.brand_asset_id) {
        const { data: asset } = await supabase
          .from("company_brand_assets")
          .select("id, storage_path, file_name, mime_type, size_bytes")
          .eq("id", post.brand_asset_id)
          .eq("tenant_id", tenantId)
          .eq("company_id", post.company_id)
          .maybeSingle()

        if (asset) {
          const downloaded = await supabase.storage
            .from("brand_assets")
            .download(asset.storage_path)
          if (!downloaded.error && downloaded.data) {
            const destPath = `${socialMediaFolder(tenantId, created.id)}${crypto.randomUUID()}-${sanitizeFileName(asset.file_name)}`
            const uploaded = await supabase.storage
              .from("social_media")
              .upload(destPath, downloaded.data, {
                contentType: asset.mime_type ?? undefined,
                upsert: false,
              })
            if (!uploaded.error) {
              await supabase.from("social_media").insert({
                tenant_id: tenantId,
                post_id: created.id,
                storage_path: destPath,
                file_name: asset.file_name,
                mime_type: asset.mime_type,
                size_bytes: asset.size_bytes,
                created_by: userId,
              })
            } else {
              logger.warn("copilot.social_asset_copy_failed", {
                asset_id: asset.id,
              })
            }
          }
        }
      }

      return { id: created.id, url: copilotUrl("social", created.id) }
    },
    (id) => ["/app/social", `/app/social/${id}`],
  )
}

/** Descartar também é idempotente: grava `discarded` e o feedback `declined`. */
export async function discardCardAction(input: {
  threadId: string
  messageId: string
  toolCallId: string
  tool: CardToolName
}): Promise<CardOutput> {
  const { t } = await getActionI18n()
  const ref = cardRefSchema.safeParse(input)
  if (!ref.success || !isCardToolName(input.tool)) {
    return fail(t("copilot.invalidCard"))
  }

  const active = await getActiveMembership()
  if (!active) return fail(t("sessionExpiredSignIn"))
  const user = await getUser()
  if (!user) return fail(t("sessionExpiredSignIn"))

  const supabase = await createClient()
  const { threadId, messageId, toolCallId } = ref.data
  const claim = await claimToolCall(supabase, {
    tenantId: active.tenantId,
    userId: user.id,
    threadId,
    messageId,
    toolCallId,
    tool: input.tool,
  })
  if (claim.kind === "not_found") return fail(t("copilot.notReady"))
  if (claim.kind === "busy") return fail(t("copilot.busy"))
  if (claim.kind === "done") return claim.result

  const output: CardOutput = { status: "discarded" }
  await finishToolCall(supabase, {
    messageId,
    toolCallId,
    status: "discarded",
    result: output,
  })
  await recordBriefingFeedback({
    tenantId: active.tenantId,
    userId: user.id,
    briefingId: null,
    itemKey: input.tool,
    action: "declined",
    metadata: { threadId, id: null },
    client: supabase,
  })
  return output
}
