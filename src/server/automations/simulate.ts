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
  // `definition.days` é o limiar do gatilho (lead parado há N dias, contrato
  // vencendo em N dias). A janela retroativa não pode sobrescrever isso, senão
  // a simulação mostra um cenário e a produção dispara outro.
  const records = await collectCandidates({
    trigger: input.definition.trigger,
    definition: input.definition,
    ctx: input.ctx,
  })

  const truncated = records.length > AUTOMATION_LIMITS.simulateMaxRecords
  const capped = truncated
    ? records.slice(0, AUTOMATION_LIMITS.simulateMaxRecords)
    : records

  const items: SimulationItem[] = []
  let matched = 0
  for (const record of capped) {
    if (!matchDefinition(input.definition, record).matched) continue
    matched += 1
    if (items.length < MAX_EXAMPLES) {
      items.push({
        entityType: record.entityType,
        entityId: record.entityId,
        title: record.facts[0] ?? "",
        url: record.url,
        actions: planActions(input.definition, record),
      })
    }
  }

  return { scanned: records.length, matched, truncated, days, items }
}
