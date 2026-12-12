import { z } from "zod"

/** Gatilhos que a v1 aceita. Catálogo fechado: fora daqui é recusado. */
export const AUTOMATION_TRIGGERS = [
  "task.overdue",
  "task.created",
  "project.deadline_near",
  "invoice.overdue",
  "invoice.due_soon",
  "contract.expiring",
  "lead.stalled",
  "ticket.idle",
  "time.unbilled",
  "daily.scan",
] as const

export type AutomationTrigger = (typeof AUTOMATION_TRIGGERS)[number]

/** Ações que a v1 aceita. Só as quatro reversíveis podem rodar em `act`. */
export const AUTOMATION_ACTIONS = [
  "create_task",
  "propose_follow_up",
  "change_lead_stage",
  "add_comment",
  "notify_user",
  "draft_email",
  "assign_ticket",
  "tag_entity",
] as const

export type AutomationAction = (typeof AUTOMATION_ACTIONS)[number]

/** Ações que podem executar sem confirmação quando a regra está em `act`. */
export const REVERSIBLE_ACTIONS = [
  "tag_entity",
  "add_comment",
  "notify_user",
  "assign_ticket",
] as const satisfies readonly AutomationAction[]

export const CONDITION_OPERATORS = [
  "eq",
  "neq",
  "gt",
  "lt",
  "gte",
  "lte",
  "in",
  "is_null",
  "not_null",
  "contains",
  "not_contains",
] as const

export type ConditionOperator = (typeof CONDITION_OPERATORS)[number]

/** Campos consultáveis por gatilho. Condição com campo de outro gatilho é recusada. */
export const AUTOMATION_FIELDS: Record<AutomationTrigger, readonly string[]> = {
  "task.overdue": [
    "status",
    "priority",
    "due_date",
    "assignee_id",
    "project_id",
  ],
  "task.created": ["status", "priority", "project_id", "assignee_id"],
  "project.deadline_near": ["status", "deadline_in_days", "company_id"],
  "invoice.overdue": [
    "status",
    "total",
    "currency",
    "days_overdue",
    "company_id",
  ],
  "invoice.due_soon": [
    "status",
    "total",
    "currency",
    "days_to_due",
    "company_id",
  ],
  "contract.expiring": ["status", "expires_in_days", "company_id"],
  "lead.stalled": [
    "status_id",
    "days_without_next_step",
    "assignee_id",
    "source_id",
  ],
  "ticket.idle": [
    "status",
    "priority",
    "days_without_update",
    "assignee_id",
    "company_id",
  ],
  "time.unbilled": ["is_billable", "hours", "user_id", "project_id"],
  "daily.scan": ["count", "sum_hours"],
}

export const AUTOMATION_LIMITS = {
  rulesPerTenant: 50,
  rulesPerUser: 20,
  runsPerTenantPerDay: 200,
  runsPerInstancePerDay: 1000,
  conditionsPerRule: 5,
  actionsPerRule: 3,
  simulateMaxRecords: 5000,
  simulateDays: 30,
} as const

const conditionValueSchema = z.union([
  z.string().max(200),
  z.number(),
  z.boolean(),
  z.array(z.union([z.string().max(200), z.number()])).max(50),
])

export const automationConditionSchema = z.object({
  field: z.string().min(1).max(40),
  op: z.enum(CONDITION_OPERATORS),
  value: conditionValueSchema.optional(),
})

export type AutomationCondition = z.infer<typeof automationConditionSchema>

export const automationActionSpecSchema = z.object({
  action: z.enum(AUTOMATION_ACTIONS),
  params: z
    .record(
      z.string().min(1).max(40),
      z.union([z.string().max(500), z.number(), z.boolean()]),
    )
    .default({}),
})

export type AutomationActionSpec = z.infer<typeof automationActionSpecSchema>

export const automationModeSchema = z.enum(["suggest", "act"])
export type AutomationMode = z.infer<typeof automationModeSchema>

export const automationDefinitionSchema = z
  .object({
    version: z.literal(1),
    trigger: z.enum(AUTOMATION_TRIGGERS),
    days: z.number().int().min(0).max(90).optional(),
    conditions: z
      .array(automationConditionSchema)
      .max(AUTOMATION_LIMITS.conditionsPerRule),
    actions: z
      .array(automationActionSpecSchema)
      .min(1)
      .max(AUTOMATION_LIMITS.actionsPerRule),
  })
  .superRefine((definition, ctx) => {
    const allowed = new Set(AUTOMATION_FIELDS[definition.trigger])
    definition.conditions.forEach((condition, index) => {
      if (!allowed.has(condition.field)) {
        ctx.addIssue({
          code: "custom",
          path: ["conditions", index, "field"],
          message: `campo ${condition.field} não existe em ${definition.trigger}`,
        })
      }
      if (condition.op === "in" && !Array.isArray(condition.value)) {
        ctx.addIssue({
          code: "custom",
          path: ["conditions", index, "value"],
          message: "operador in exige lista",
        })
      }
    })
  })

export type AutomationDefinition = z.infer<typeof automationDefinitionSchema>

const TRIGGER_LABELS: Record<AutomationTrigger, string> = {
  "task.overdue": "Tarefa atrasada",
  "task.created": "Tarefa criada",
  "project.deadline_near": "Projeto perto do prazo",
  "invoice.overdue": "Fatura vencida",
  "invoice.due_soon": "Fatura perto do vencimento",
  "contract.expiring": "Contrato perto do fim",
  "lead.stalled": "Lead parado",
  "ticket.idle": "Ticket sem atualização",
  "time.unbilled": "Horas não faturadas",
  "daily.scan": "Varredura diária",
}

const ACTION_LABELS: Record<AutomationAction, string> = {
  create_task: "criar tarefa",
  propose_follow_up: "propor follow-up",
  change_lead_stage: "mudar etapa do lead",
  add_comment: "adicionar comentário",
  notify_user: "avisar a pessoa",
  draft_email: "gerar rascunho de e-mail",
  assign_ticket: "atribuir ticket",
  tag_entity: "aplicar tag",
}

const OPERATOR_LABELS: Record<ConditionOperator, string> = {
  eq: "igual a",
  neq: "diferente de",
  gt: "maior que",
  lt: "menor que",
  gte: "maior ou igual a",
  lte: "menor ou igual a",
  in: "em",
  is_null: "vazio",
  not_null: "preenchido",
  contains: "contém",
  not_contains: "não contém",
}

function describeCondition(condition: AutomationCondition): string {
  const label = OPERATOR_LABELS[condition.op]
  if (condition.op === "is_null" || condition.op === "not_null") {
    return `${condition.field} ${label}`
  }
  const value = Array.isArray(condition.value)
    ? condition.value.join(", ")
    : String(condition.value ?? "")
  return `${condition.field} ${label} ${value}`
}

function describeParam(key: string, value: unknown): string {
  const text = String(value)
  const shown = text.length > 40 ? `${text.slice(0, 37)}...` : text
  return `${key}: ${shown}`
}

function describeAction(spec: AutomationActionSpec): string {
  const label = ACTION_LABELS[spec.action]
  const params = Object.entries(spec.params ?? {})
    .slice(0, 3)
    .map(([key, value]) => describeParam(key, value))
  return params.length > 0 ? `${label} (${params.join(", ")})` : label
}

/**
 * Frase canônica da regra. Vem do servidor, nunca do modelo: é o texto que a
 * pessoa revisa antes de salvar e o que aparece na lista. Os parâmetros das
 * ações aparecem junto, senão a revisão é cega sobre o que a ação faz.
 */
export function describeDefinition(definition: AutomationDefinition): string {
  const days = definition.days != null ? ` há ${definition.days} dias` : ""
  const conditions = definition.conditions.length
    ? ` quando ${definition.conditions.map(describeCondition).join(" e ")}`
    : ""
  const actions = definition.actions.map(describeAction).join("; ")
  return `${TRIGGER_LABELS[definition.trigger]}${days}${conditions} → ${actions}.`
}
