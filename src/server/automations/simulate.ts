import {
  AUTOMATION_LIMITS,
  type AutomationDefinition,
} from "@/lib/ai/automations"
import {
  matchDefinition,
  planActions,
  type AutomationEntity,
  type PlannedAction,
} from "@/server/automations/engine"
import {
  collectCandidates,
  type AutomationContext,
} from "@/server/automations/sources"

export type SimulationItem = {
  entityType: AutomationEntity
  entityId: string
  title: string
  url: string
  actions: PlannedAction[]
}

export type SimulationResult = {
  scanned: number
  matched: number
  truncated: boolean
  days: number
  items: SimulationItem[]
}

const MAX_EXAMPLES = 5

/**
 * Simulação com o mesmo motor da execução: coleta, casa e planeja, sem
 * escrever nada e sem chamar IA.
 */
export async function simulateRule(input: {
  definition: AutomationDefinition
  ctx: AutomationContext
  days: number
}): Promise<SimulationResult> {
  const days = Math.min(input.days, AUTOMATION_LIMITS.simulateDays)
  const definition: AutomationDefinition = { ...input.definition, days }

  const records = await collectCandidates({
    trigger: definition.trigger,
    definition,
    ctx: input.ctx,
  })

  const truncated = records.length > AUTOMATION_LIMITS.simulateMaxRecords
  const capped = truncated
    ? records.slice(0, AUTOMATION_LIMITS.simulateMaxRecords)
    : records

  const items: SimulationItem[] = []
  let matched = 0
  for (const record of capped) {
    if (!matchDefinition(definition, record).matched) continue
    matched += 1
    if (items.length < MAX_EXAMPLES) {
      items.push({
        entityType: record.entityType,
        entityId: record.entityId,
        title: record.facts[0] ?? "",
        url: record.url,
        actions: planActions(definition, record),
      })
    }
  }

  return { scanned: records.length, matched, truncated, days, items }
}
