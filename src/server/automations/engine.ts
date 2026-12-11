import type {
  AutomationAction,
  AutomationDefinition,
  ConditionOperator,
} from "@/lib/ai/automations"

export type AutomationEntity =
  "task" | "project" | "invoice" | "contract" | "lead" | "ticket" | "time"

const AUTOMATION_ENTITIES: readonly AutomationEntity[] = [
  "task",
  "project",
  "invoice",
  "contract",
  "lead",
  "ticket",
  "time",
]

export function isAutomationEntity(value: string): value is AutomationEntity {
  return (AUTOMATION_ENTITIES as readonly string[]).includes(value)
}

export type AutomationValue = string | number | boolean | null

/** Um registro já resolvido por uma fonte: fatos prontos e valores comparáveis. */
export type AutomationRecord = {
  entityType: AutomationEntity
  entityId: string
  values: Record<string, AutomationValue>
  facts: string[]
  url: string
}

export type PlannedAction = {
  action: AutomationAction
  params: Record<string, string | number | boolean>
}

export type MatchResult = { matched: boolean; failedField?: string }

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value)
}

/**
 * Compara um valor do registro com o esperado pela condição. Tipos
 * incompatíveis devolvem `false` em vez de lançar: uma regra antiga não pode
 * derrubar a varredura.
 */
export function compare(
  op: ConditionOperator,
  value: unknown,
  expected: unknown,
): boolean {
  switch (op) {
    case "eq":
      return value === expected
    case "neq":
      return value !== expected
    case "gt":
      return isNumber(value) && isNumber(expected) && value > expected
    case "lt":
      return isNumber(value) && isNumber(expected) && value < expected
    case "gte":
      return isNumber(value) && isNumber(expected) && value >= expected
    case "lte":
      return isNumber(value) && isNumber(expected) && value <= expected
    case "in":
      return Array.isArray(expected) && expected.includes(value)
    case "is_null":
      return value === null
    case "not_null":
      return value !== null && value !== undefined
    case "contains":
      return (
        typeof value === "string" &&
        typeof expected === "string" &&
        value.toLowerCase().includes(expected.toLowerCase())
      )
    case "not_contains":
      return !(
        typeof value === "string" &&
        typeof expected === "string" &&
        value.toLowerCase().includes(expected.toLowerCase())
      )
    default:
      return false
  }
}

/**
 * Todas as condições precisam casar. Campo ausente no registro não casa —
 * inclusive para `is_null`, que só vale para um campo presente e nulo.
 */
export function matchDefinition(
  definition: AutomationDefinition,
  record: AutomationRecord,
): MatchResult {
  for (const condition of definition.conditions) {
    if (!Object.prototype.hasOwnProperty.call(record.values, condition.field)) {
      return { matched: false, failedField: condition.field }
    }
    if (
      !compare(condition.op, record.values[condition.field], condition.value)
    ) {
      return { matched: false, failedField: condition.field }
    }
  }
  return { matched: true }
}

/** Ações na ordem da regra, com cópia dos parâmetros (o banco não é tocado). */
export function planActions(
  definition: AutomationDefinition,
  record: AutomationRecord,
): PlannedAction[] {
  // O registro entra na assinatura porque ações futuras leem fatos dele
  // (título padrão, destinatário). Hoje a regra já traz tudo nos parâmetros.
  void record
  return definition.actions.map((spec) => ({
    action: spec.action,
    params: { ...spec.params },
  }))
}
