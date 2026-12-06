import { Output, generateText } from "ai"
import {
  TODAY_BRIEFING_ITEM_LIMIT,
  todayModelSchema,
  type TodayBriefing,
  type TodayModel,
} from "@/lib/ai/today"
import type { Role } from "@/lib/constants"
import type { Locale } from "@/lib/user-prefs"
import { getBriefingModelId, getChatModel } from "@/server/ai/model"
import { hasNewNumbers } from "./numbers"
import { buildTodaySystemPrompt, buildTodayUserPrompt } from "./prompt"
import type { TodaySignal } from "./signals"

export const GENERIC_WHY = "Este item pede sua atenção hoje."
export const GENERIC_NEXT_STEP = "Abra o item para revisar os detalhes."

const GENERIC_SUMMARY = "Há itens que pedem atenção hoje."
const EMPTY_SUMMARY = "Nada urgente por aqui hoje."

function canonicalTexts(signal: TodaySignal): string[] {
  return [signal.title, ...signal.facts]
}

function summaryForItemCount(count: number): string {
  if (count === 0) return EMPTY_SUMMARY
  if (count === 1) return "1 item pede atenção hoje."
  return `${count} itens pedem atenção hoje.`
}

/**
 * Fallback determinístico: os sinais já vêm ordenados por severidade, então
 * basta cortar os 5 primeiros e usar textos genéricos.
 */
export function buildFallbackBriefing(signals: TodaySignal[]): TodayBriefing {
  const items = signals.slice(0, TODAY_BRIEFING_ITEM_LIMIT).map((signal) => ({
    signalId: signal.id,
    kind: signal.kind,
    title: signal.title,
    facts: signal.facts,
    why: GENERIC_WHY,
    nextStep: GENERIC_NEXT_STEP,
    url: signal.url,
  }))

  return { summary: summaryForItemCount(items.length), items }
}

/**
 * Recorte de papel na leitura: member não recebe itens financeiros, mesmo que
 * o cache tenha sido gerado quando ele era owner/admin. O resumo também é
 * genérico porque o texto antigo pode citar faturas ou contratos.
 */
export function limitBriefingForRole<T extends TodayBriefing>(
  briefing: T,
  role: Role,
): T {
  if (role !== "member") return briefing

  const items = briefing.items.filter(
    (item) => item.kind !== "invoice" && item.kind !== "contract",
  )
  return {
    ...briefing,
    summary: summaryForItemCount(items.length),
    items,
  } as T
}

/**
 * Descarta sinais desconhecidos e números inventados. `title`, `facts` e `url`
 * vêm sempre do sinal canônico; o texto da IA só sobrevive quando é qualitativo.
 */
export function sanitizeModelBriefing(
  model: TodayModel,
  signals: TodaySignal[],
): TodayBriefing {
  const signalsById = new Map(signals.map((signal) => [signal.id, signal]))
  const items: TodayBriefing["items"] = []
  const used = new Set<string>()

  for (const item of model.items) {
    const signal = signalsById.get(item.signalId)
    if (!signal || used.has(signal.id)) continue
    used.add(signal.id)

    const allowed = canonicalTexts(signal)
    items.push({
      signalId: signal.id,
      kind: signal.kind,
      title: signal.title,
      facts: signal.facts,
      why: hasNewNumbers(item.why, allowed) ? GENERIC_WHY : item.why,
      nextStep: hasNewNumbers(item.nextStep, allowed)
        ? GENERIC_NEXT_STEP
        : item.nextStep,
      url: signal.url,
    })

    if (items.length === TODAY_BRIEFING_ITEM_LIMIT) break
  }

  if (items.length === 0 && signals.length > 0) {
    return buildFallbackBriefing(signals)
  }

  let summary = model.summary
  if (hasNewNumbers(summary, signals.flatMap(canonicalTexts))) {
    summary = items.length > 0 ? GENERIC_SUMMARY : EMPTY_SUMMARY
  }

  return { summary, items }
}

export async function generateAiBriefing(input: {
  signals: TodaySignal[]
  userName: string | null
  today: string
  locale?: Locale
}): Promise<{
  briefing: TodayBriefing
  model: string
  inputTokens: number
  outputTokens: number
  providerMetadata: unknown
}> {
  const result = await generateText({
    model: getChatModel("briefing"),
    system: buildTodaySystemPrompt({
      userName: input.userName,
      today: input.today,
      locale: input.locale,
    }),
    prompt: buildTodayUserPrompt({
      signals: input.signals,
      today: input.today,
      userName: input.userName,
    }),
    output: Output.object({ schema: todayModelSchema }),
    maxOutputTokens: 800,
    maxRetries: 1,
  })

  if (!result.output) {
    throw new Error("A IA não retornou um briefing válido.")
  }

  return {
    briefing: sanitizeModelBriefing(result.output, input.signals),
    model: getBriefingModelId(),
    inputTokens: result.usage.inputTokens ?? 0,
    outputTokens: result.usage.outputTokens ?? 0,
    providerMetadata: result.providerMetadata,
  }
}
