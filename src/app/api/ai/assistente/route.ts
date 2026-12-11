import {
  APICallError,
  TypeValidationError,
  convertToModelMessages,
  createIdGenerator,
  safeValidateUIMessages,
  stepCountIs,
  streamText,
  type UIMessage,
} from "ai"
import { z } from "zod"
import { getProfile, getUser } from "@/lib/auth"
import type { Role } from "@/lib/constants"
import { ASSISTANT_MODEL_IDS } from "@/lib/ai/models"
import { todayIso } from "@/lib/format"
import { logger } from "@/lib/logger"
import { createClient } from "@/lib/supabase/server"
import { getActiveMembership } from "@/lib/tenant"
import { buildCopilotTools } from "@/server/ai/assistant/copilot"
import { buildCopilotSystemPrompt } from "@/server/ai/assistant/copilot/prompt"
import {
  fail,
  rateLimitResponse,
  readJsonBody,
} from "@/server/ai/assistant/http"
import {
  getAssistantModelId,
  getChatModel,
  isAiConfigured,
} from "@/server/ai/model"
import {
  BUDGET_BLOCKED_MESSAGE,
  checkAiBudget,
  extractCost,
  recordAiUsage,
  sumStepsCost,
} from "@/server/ai/usage"
import { getCachedBriefing } from "@/server/queries/assistant-briefings"
import {
  createThread,
  findMessageRole,
  getThread,
  insertUserMessage,
  loadMessages,
  titleFromText,
  touchThread,
  upsertAssistantMessage,
} from "@/server/queries/assistant-threads"
import { isCopilotEnabled } from "@/server/queries/copilot-gate"
import { getUserPrefs } from "@/server/queries/user-prefs"

export const maxDuration = 60

const MAX_HISTORY = 30
const MAX_STEPS = 10
const MAX_OUTPUT_TOKENS = 1500
/** Tamanho máximo do corpo (caracteres): limita o custo por requisição. */
const MAX_BODY_CHARS = 100_000
/** Texto da mensagem do usuário: cabe no limite de 64 KB de `parts`. */
const MAX_USER_TEXT_CHARS = 16_000
const COPILOT_ERROR = "Não foi possível gerar a resposta agora."
const INVALID = "Requisição inválida."

const generateMessageId = createIdGenerator({ prefix: "msg", size: 24 })

const bodySchema = z.object({
  threadId: z.string().uuid().optional(),
  message: z.object({
    id: z.string().min(1).max(200),
    role: z.enum(["user", "assistant"]),
    parts: z.array(z.unknown()),
  }),
  model: z.enum(ASSISTANT_MODEL_IDS).optional(),
})

const textPartSchema = z.object({
  type: z.literal("text"),
  text: z.string(),
})

/** Da mensagem do usuário só aproveitamos as partes de texto não vazias. */
function userTextParts(parts: unknown[]): { type: "text"; text: string }[] {
  return parts.flatMap((part) => {
    const parsed = textPartSchema.safeParse(part)
    return parsed.success && parsed.data.text.trim()
      ? [{ type: "text" as const, text: parsed.data.text }]
      : []
  })
}

type StepLike = {
  usage: { inputTokens?: number; outputTokens?: number }
  providerMetadata?: unknown
  toolCalls: ReadonlyArray<{ toolName: string }>
}

/**
 * Campos de erro sem conteúdo para o log. A mensagem dos erros do SDK pode
 * trazer o valor validado (`TypeValidationError` inclui `Value: <json>`) ou a
 * entrada de uma ferramenta, ou seja, texto da conversa e dados do CRM: nunca
 * é registrada.
 */
function safeErrorFields(code: string, error: unknown) {
  const fields: Record<string, string | number> = {
    code,
    error_name: error instanceof Error ? error.name : typeof error,
  }
  if (TypeValidationError.isInstance(error)) {
    if (error.context?.field) fields.field = error.context.field
    if (error.context?.entityId) fields.entity_id = error.context.entityId
  }
  if (APICallError.isInstance(error) && error.statusCode !== undefined) {
    fields.status_code = error.statusCode
  }
  return fields
}

/**
 * Chat do Copiloto do tenant. O histórico vem sempre do banco (nunca do
 * cliente): a mensagem nova do usuário é gravada antes de chamar o modelo e a
 * resposta é gravada por id (upsert) ao fim do stream. Uma mensagem de
 * assistente vinda do cliente só pede a continuação de uma mensagem que já
 * existe na thread (depois de um cartão); suas partes são ignoradas.
 */
export async function POST(request: Request): Promise<Response> {
  const startedAt = Date.now()

  const user = await getUser()
  if (!user) return fail(401, "Não autenticado.")
  const userId = user.id

  const active = await getActiveMembership()
  if (!active) return fail(403, "Nenhuma empresa ativa.")
  const tenantId = active.tenantId
  const role = active.role as Role

  const supabase = await createClient()
  if (!(await isCopilotEnabled(tenantId, supabase))) {
    return fail(404, "Copiloto indisponível.")
  }

  const read = await readJsonBody(request, MAX_BODY_CHARS)
  if ("response" in read) return read.response
  const parsed = bodySchema.safeParse(read.body)
  if (!parsed.success) return fail(400, INVALID)

  const { message } = parsed.data
  const isContinuation = message.role === "assistant"
  const textParts = isContinuation ? [] : userTextParts(message.parts)
  if (!isContinuation && textParts.length === 0) return fail(400, INVALID)
  if (
    textParts.reduce((total, part) => total + part.text.length, 0) >
    MAX_USER_TEXT_CHARS
  ) {
    return fail(413, "Mensagem muito longa.")
  }
  if (isContinuation && !parsed.data.threadId) return fail(400, INVALID)

  let threadId = parsed.data.threadId ?? null
  if (threadId) {
    const thread = await getThread(supabase, threadId)
    if (!thread || thread.tenant_id !== tenantId || thread.user_id !== userId) {
      return fail(404, "Conversa não encontrada.")
    }
    if (
      isContinuation &&
      (await findMessageRole(supabase, threadId, message.id)) !== "assistant"
    ) {
      return fail(400, INVALID)
    }
  }

  if (!isAiConfigured()) return fail(503, "Assistente indisponível.")

  const limited = await rateLimitResponse(userId)
  if (limited) return limited

  const budget = await checkAiBudget(tenantId, supabase)
  if (budget.state === "blocked") return fail(402, BUDGET_BLOCKED_MESSAGE)

  const prefs = await getUserPrefs(userId, supabase)
  const [profile, briefing] = await Promise.all([
    getProfile(),
    // Resumo do Hoje só do cache (mesmo fuso do cartão Hoje); nunca gera.
    getCachedBriefing({
      tenantId,
      userId,
      date: todayIso(new Date(), prefs.timeZone),
      client: supabase,
    }).catch(() => null),
  ])

  const tools = buildCopilotTools({ supabase, tenantId, userId, role, prefs })

  let history: UIMessage[] = []
  if (threadId) {
    try {
      history = await loadMessages(supabase, threadId, MAX_HISTORY)
    } catch {
      return fail(500, COPILOT_ERROR)
    }
  }

  const userMessage: UIMessage | null = isContinuation
    ? null
    : { id: generateMessageId(), role: "user", parts: textParts }
  const candidate = (userMessage ? [...history, userMessage] : history).slice(
    -MAX_HISTORY,
  )

  const logContext = {
    tenant_id: tenantId,
    user_id: userId,
    thread_id: threadId,
  }

  const validated = await safeValidateUIMessages({
    messages: candidate,
    tools,
  })
  if (!validated.success) {
    logger.warn("ai.copilot_invalid_history", {
      ...logContext,
      ...safeErrorFields("validate_ui_messages", validated.error),
    })
    return fail(400, INVALID)
  }
  const messages = validated.data

  let modelMessages
  try {
    modelMessages = await convertToModelMessages(messages, {
      tools,
      // Um cartão ignorado (a pessoa seguiu conversando) deixa uma chamada
      // sem resultado no histórico; sem isto a conversa quebra.
      ignoreIncompleteToolCalls: true,
    })
  } catch (error) {
    logger.warn("ai.copilot_invalid_history", {
      ...logContext,
      ...safeErrorFields("convert_to_model_messages", error),
    })
    return fail(400, INVALID)
  }

  let newThreadTitle: string | null = null
  try {
    if (!threadId) {
      const title = titleFromText(textParts.map((p) => p.text).join(" "))
      threadId = (await createThread(supabase, { tenantId, userId, title })).id
      newThreadTitle = title
    }
    if (userMessage) {
      await insertUserMessage(supabase, {
        id: userMessage.id,
        threadId,
        tenantId,
        parts: userMessage.parts,
      })
    }
  } catch {
    return fail(500, "Não foi possível salvar a mensagem.")
  }
  const savedThreadId = threadId

  const modelId = parsed.data.model ?? getAssistantModelId()

  // Passos concluídos: base do uso quando o stream falha sem chamar o onEnd.
  const completedSteps: StepLike[] = []
  let usageRecorded = false
  let streamFailed = false

  /** Registra o uso uma única vez por requisição (fim, abort ou erro). */
  async function finishUsage(
    status: "completed" | "aborted" | "failed",
    steps: ReadonlyArray<StepLike>,
  ) {
    if (usageRecorded) return
    usageRecorded = true

    let inputTokens = 0
    let outputTokens = 0
    for (const step of steps) {
      inputTokens += step.usage.inputTokens ?? 0
      outputTokens += step.usage.outputTokens ?? 0
    }
    const providerMetadata = sumStepsCost(steps)
    const toolNames = [
      ...new Set(steps.flatMap((s) => s.toolCalls.map((c) => c.toolName))),
    ]

    if (steps.length > 0) {
      await recordAiUsage({
        supabase,
        tenantId,
        userId,
        purpose: "copilot",
        threadId: savedThreadId,
        model: modelId,
        inputTokens,
        outputTokens,
        providerMetadata,
      })
    }

    logger.info("ai.copilot_finished", {
      tenant_id: tenantId,
      user_id: userId,
      thread_id: savedThreadId,
      model: modelId,
      status,
      steps: steps.length,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      cost_usd: extractCost({
        model: modelId,
        inputTokens,
        outputTokens,
        providerMetadata,
      }).costUsd,
      latency_ms: Date.now() - startedAt,
      tools: toolNames,
    })
  }

  const result = streamText({
    model: getChatModel("assistant", modelId),
    system: buildCopilotSystemPrompt({
      userName: profile?.full_name ?? null,
      role,
      prefs,
      now: new Date(),
      todaySummary: briefing?.payload.summary || null,
    }),
    messages: modelMessages,
    tools,
    stopWhen: stepCountIs(MAX_STEPS),
    maxRetries: 1,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    abortSignal: request.signal,
    onStepEnd: (step) => {
      completedSteps.push(step)
    },
    onError: () => {
      streamFailed = true
    },
    onEnd: async (event) => {
      await finishUsage(streamFailed ? "failed" : "completed", event.steps)
    },
    onAbort: async (event) => {
      await finishUsage("aborted", event.steps)
    },
  })

  return result.toUIMessageStreamResponse({
    headers: {
      "x-thread-id": savedThreadId,
      // Só na conversa nova: o cliente põe o título na aba (URL-encoded).
      ...(newThreadTitle
        ? { "x-thread-title": encodeURIComponent(newThreadTitle) }
        : {}),
    },
    originalMessages: messages,
    generateMessageId,
    onEnd: async ({ responseMessage, outcome }) => {
      // Rede de segurança: se o streamText terminou sem onEnd/onAbort (falha
      // fatal), o uso dos passos já concluídos é registrado aqui. Nunca em
      // dobro: `finishUsage` só grava na primeira chamada.
      await finishUsage(
        outcome.status === "aborted" ? "aborted" : "failed",
        completedSteps,
      )
      if (responseMessage.parts.length > 0) {
        await upsertAssistantMessage(supabase, {
          id: responseMessage.id,
          threadId: savedThreadId,
          tenantId,
          parts: responseMessage.parts,
          model: modelId,
        })
      }
      await touchThread(supabase, savedThreadId)
    },
    onError: (error) => {
      logger.error("ai.copilot_failed", {
        tenant_id: tenantId,
        user_id: userId,
        thread_id: savedThreadId,
        model: modelId,
        ...safeErrorFields("stream", error),
      })
      return COPILOT_ERROR
    },
  })
}
