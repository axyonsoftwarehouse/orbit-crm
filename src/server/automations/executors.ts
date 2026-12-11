import type { SupabaseClient } from "@supabase/supabase-js"
import type { AutomationAction } from "@/lib/ai/automations"
import type { Database } from "@/lib/database.types"
import { dbError } from "@/lib/db-error"
import { addDaysIso, todayIso } from "@/lib/format"
import { taskSchema } from "@/lib/validations/tasks"
import type { AutomationRecord } from "@/server/automations/engine"
import { insertLeadActivity } from "@/server/leads/insert-activity"
import { setLeadStatus } from "@/server/leads/set-status"
import { createNotification } from "@/server/notifications"
import { insertTask } from "@/server/tasks/insert-task"

export type ExecutorInput = {
  tenantId: string
  userId: string
  client: SupabaseClient<Database>
  record: AutomationRecord
  params: Record<string, string | number | boolean>
}

export type ExecutorResult = { entityId?: string; url?: string }

export type Executor = (input: ExecutorInput) => Promise<ExecutorResult>

const COMMENT_ENTITIES = ["task", "project"] as const
const TAG_ENTITIES = ["company", "project", "task", "lead", "ticket"] as const

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

function number(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function projectIdFor(input: ExecutorInput): string | null {
  if (input.record.entityType === "project") return input.record.entityId
  return (
    text(input.params.project_id) ??
    text(input.record.values.project_id) ??
    null
  )
}

export const EXECUTORS: Partial<Record<AutomationAction, Executor>> = {
  create_task: async (input) => {
    const projectId = projectIdFor(input)
    if (!projectId) throw new Error("projeto_obrigatorio")
    const name =
      text(input.params.name) ??
      `Automação: ${input.record.facts[0] ?? "sem descrição"}`
    const dueIn = number(input.params.due_in_days)
    const dueDate =
      dueIn !== null
        ? addDaysIso(todayIso(new Date(), "America/Sao_Paulo"), dueIn)
        : undefined
    const taskInput = taskSchema.parse({
      project_id: projectId,
      name,
      status: 1,
      priority: 2,
      due_date: dueDate,
      assignee_id: text(input.params.assignee_id) ?? undefined,
    })
    const created = await insertTask(
      input.client,
      input.tenantId,
      input.userId,
      taskInput,
    )
    if ("error" in created) throw new Error(created.error)
    return { entityId: created.id, url: `/app/tarefas/${created.id}` }
  },

  notify_user: async (input) => {
    const target = text(input.params.user_id) ?? input.userId
    const ok = await createNotification(input.client, {
      tenantId: input.tenantId,
      userId: target,
      message: {
        key: "automationTriggered",
        params: {
          rule: text(input.params.rule) ?? "regra automática",
          facts: input.record.facts[0] ?? "",
        },
      },
      url: input.record.url,
      type: "automation",
    })
    if (!ok) throw new Error("notificacao_falhou")
    return {}
  },

  add_comment: async (input) => {
    const entityType = input.record.entityType
    if (!(COMMENT_ENTITIES as readonly string[]).includes(entityType)) {
      throw new Error("comentario_indisponivel")
    }
    const content =
      text(input.params.content) ??
      `Automação: ${input.record.facts[0] ?? "sem descrição"}`
    const { error } = await input.client.from("comments").insert({
      tenant_id: input.tenantId,
      entity_type: entityType,
      entity_id: input.record.entityId,
      author_id: input.userId,
      content,
    })
    if (error) {
      dbError("automation.executor.comment", error)
      throw new Error("comentario_falhou")
    }
    return { url: input.record.url }
  },

  tag_entity: async (input) => {
    const entityType = input.record.entityType
    if (!(TAG_ENTITIES as readonly string[]).includes(entityType)) {
      throw new Error("tag_indisponivel")
    }
    const tagId = text(input.params.tag_id)
    if (!tagId) throw new Error("tag_obrigatoria")
    const { error } = await input.client.from("taggables").insert({
      tenant_id: input.tenantId,
      tag_id: tagId,
      entity_type: entityType,
      entity_id: input.record.entityId,
    })
    if (error) {
      dbError("automation.executor.tag", error)
      throw new Error("tag_falhou")
    }
    return { url: input.record.url }
  },

  assign_ticket: async (input) => {
    if (input.record.entityType !== "ticket") {
      throw new Error("ticket_obrigatorio")
    }
    const assigneeId = text(input.params.assignee_id)
    if (!assigneeId) throw new Error("responsavel_obrigatorio")
    const { error } = await input.client
      .from("tickets")
      .update({ assignee_id: assigneeId })
      .eq("id", input.record.entityId)
      .eq("tenant_id", input.tenantId)
    if (error) {
      dbError("automation.executor.assign_ticket", error)
      throw new Error("atribuicao_falhou")
    }
    return { entityId: input.record.entityId, url: input.record.url }
  },

  change_lead_stage: async (input) => {
    if (input.record.entityType !== "lead") {
      throw new Error("lead_obrigatorio")
    }
    const statusId = text(input.params.status_id)
    // Sem etapa explícita o setLeadStatus gravaria null e tiraria o lead do
    // funil; melhor recusar do que perder o dado.
    if (!statusId) throw new Error("etapa_obrigatoria")
    const changed = await setLeadStatus(
      input.client,
      input.tenantId,
      input.record.entityId,
      statusId,
    )
    if ("error" in changed) throw new Error(changed.error)
    return { entityId: input.record.entityId, url: input.record.url }
  },

  propose_follow_up: async (input) => {
    if (input.record.entityType !== "lead") {
      throw new Error("lead_obrigatorio")
    }
    const description =
      text(input.params.description) ??
      `Follow-up automático: ${input.record.facts[0] ?? "lead parado"}`
    const created = await insertLeadActivity(input.client, {
      tenantId: input.tenantId,
      leadId: input.record.entityId,
      authorId: input.userId,
      type: "note",
      description,
      nextStep: { next_step_at: null, next_step_note: null },
    })
    if ("error" in created) throw new Error(created.error)
    return { entityId: input.record.entityId, url: input.record.url }
  },

  /**
   * Rascunho de e-mail ainda não tem onde ser guardado: o Orbit não tem caixa
   * de saída nem entidade de rascunho. A ação existe no catálogo para a etapa
   * 2 e, por enquanto, recusa em vez de fingir.
   */
  draft_email: async () => {
    throw new Error("rascunho_indisponivel")
  },
}
