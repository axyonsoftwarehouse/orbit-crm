import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { MODEL_PRICES_USD_PER_MTOK } from "@/lib/ai/models"
import { dbError } from "@/lib/db-error"
import { logger } from "@/lib/logger"
import { createClient } from "@/lib/supabase/server"

export type AiPurpose =
  "copilot" | "entity_assistant" | "briefing" | "seo" | "automation"

export const BUDGET_BLOCKED_MESSAGE =
  "O limite mensal do assistente foi atingido."

const DEFAULT_BUDGET_USD = 30
const WARN_RATIO_NUM = 4
const WARN_RATIO_DEN = 5

function nonNegative(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value)
  return Number.isFinite(n) && n > 0 ? n : 0
}

function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6
}

function reportedCost(providerMetadata: unknown): number | null {
  if (!providerMetadata || typeof providerMetadata !== "object") return null
  const openrouter = (providerMetadata as Record<string, unknown>).openrouter
  if (!openrouter || typeof openrouter !== "object") return null
  const usage = (openrouter as Record<string, unknown>).usage
  if (!usage || typeof usage !== "object") return null
  const cost = (usage as Record<string, unknown>).cost
  return typeof cost === "number" && Number.isFinite(cost) && cost >= 0
    ? cost
    : null
}

/**
 * Custo de uma chamada: o valor real do OpenRouter (`usage.cost`) quando
 * existe; senão estimativa pela tabela de preços. Modelo sem preço custa 0
 * (marcado como estimado) e gera aviso.
 */
export function extractCost(input: {
  model: string
  inputTokens?: number
  outputTokens?: number
  providerMetadata?: unknown
}): { costUsd: number; estimated: boolean } {
  const reported = reportedCost(input.providerMetadata)
  if (reported !== null) return { costUsd: round6(reported), estimated: false }

  const price = MODEL_PRICES_USD_PER_MTOK[input.model]
  if (!price) {
    logger.warn("ai.usage_unknown_model_price", { model: input.model })
    return { costUsd: 0, estimated: true }
  }
  const cost =
    (nonNegative(input.inputTokens) * price.input +
      nonNegative(input.outputTokens) * price.output) /
    1_000_000
  return { costUsd: round6(cost), estimated: true }
}

/**
 * Soma o custo informado em cada passo de uma chamada com várias etapas
 * (ferramentas). Devolve metadata no formato do OpenRouter ou `undefined` se
 * algum passo não informou o custo (aí vale a estimativa por tokens).
 */
export function sumStepsCost(
  steps: ReadonlyArray<{ providerMetadata?: unknown }>,
): { openrouter: { usage: { cost: number } } } | undefined {
  if (steps.length === 0) return undefined
  let total = 0
  for (const step of steps) {
    const cost = reportedCost(step.providerMetadata)
    if (cost === null) return undefined
    total += cost
  }
  return { openrouter: { usage: { cost: round6(total) } } }
}

/** Registra o uso da chamada de IA. Nunca lança: falha só é logada. */
export async function recordAiUsage(input: {
  supabase: SupabaseClient<Database>
  tenantId: string
  userId: string | null
  purpose: AiPurpose
  threadId?: string | null
  model: string
  inputTokens?: number
  outputTokens?: number
  providerMetadata?: unknown
}): Promise<void> {
  try {
    const { costUsd, estimated } = extractCost(input)
    const { error } = await input.supabase.from("assistant_usage").insert({
      tenant_id: input.tenantId,
      user_id: input.userId,
      purpose: input.purpose,
      thread_id: input.threadId ?? null,
      model: input.model,
      input_tokens: Math.floor(nonNegative(input.inputTokens)),
      output_tokens: Math.floor(nonNegative(input.outputTokens)),
      cost_usd: costUsd,
      cost_estimated: estimated,
    })
    if (error) {
      logger.error("ai.usage_record_failed", {
        tenant_id: input.tenantId,
        purpose: input.purpose,
        error: error.message,
      })
    }
  } catch (error) {
    logger.error("ai.usage_record_failed", {
      tenant_id: input.tenantId,
      purpose: input.purpose,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

export type BudgetStatus = {
  state: "ok" | "warn" | "blocked"
  spentUsd: number
  budgetUsd: number
}

/**
 * Gasto do mês corrente do tenant contra o teto. Falha fechado: se não dá para
 * medir o gasto, bloqueia.
 */
export async function checkAiBudget(
  tenantId: string,
  supabase?: SupabaseClient<Database>,
): Promise<BudgetStatus> {
  try {
    const client = supabase ?? (await createClient())
    const [spentResult, settingsResult] = await Promise.all([
      client.rpc("assistant_month_cost", { p_tenant: tenantId }),
      client
        .from("assistant_settings")
        .select("monthly_budget_usd")
        .eq("tenant_id", tenantId)
        .maybeSingle(),
    ])
    if (spentResult.error) throw new Error(spentResult.error.message)
    if (settingsResult.error) {
      // Sem o teto real não dá para medir: falha fechado, não usa o padrão.
      dbError("assistant_settings.budget", settingsResult.error)
      return { state: "blocked", spentUsd: 0, budgetUsd: 0 }
    }

    const spentUsd = nonNegative(spentResult.data)
    const configured = settingsResult.data?.monthly_budget_usd
    const budgetUsd =
      configured === null || configured === undefined
        ? DEFAULT_BUDGET_USD
        : nonNegative(configured)

    const state =
      spentUsd >= budgetUsd
        ? "blocked"
        : spentUsd * WARN_RATIO_DEN >= budgetUsd * WARN_RATIO_NUM
          ? "warn"
          : "ok"
    return { state, spentUsd, budgetUsd }
  } catch (error) {
    logger.error("ai.budget_check_failed", {
      tenant_id: tenantId,
      error: error instanceof Error ? error.message : String(error),
    })
    return { state: "blocked", spentUsd: 0, budgetUsd: 0 }
  }
}
