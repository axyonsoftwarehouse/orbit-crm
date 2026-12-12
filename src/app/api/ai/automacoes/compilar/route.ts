import { NextResponse } from "next/server"
import { getLocale } from "next-intl/server"
import {
  compileDefinition,
  compileRequestSchema,
} from "@/lib/ai/automation-compile"
import { getUser } from "@/lib/auth"
import { logger } from "@/lib/logger"
import { createClient } from "@/lib/supabase/server"
import { getActiveMembership } from "@/lib/tenant"
import type { Locale } from "@/lib/user-prefs"
import {
  fail,
  rateLimitResponse,
  readJsonBody,
} from "@/server/ai/assistant/http"
import {
  BUDGET_BLOCKED_MESSAGE,
  checkAiBudget,
  recordAiUsage,
} from "@/server/ai/usage"
import { isAutomationsEnabled } from "@/server/queries/automations"

export const maxDuration = 30

const MAX_BODY_CHARS = 4_000

/** Texto livre → regra estruturada. A gravação só acontece na server action. */
export async function POST(request: Request): Promise<Response> {
  const user = await getUser()
  if (!user) return fail(401, "Não autenticado.")

  const active = await getActiveMembership()
  if (!active) return fail(403, "Nenhuma empresa ativa.")

  const supabase = await createClient()
  if (!(await isAutomationsEnabled(active.tenantId, supabase))) {
    return fail(404, "Automações indisponíveis.")
  }

  const read = await readJsonBody(request, MAX_BODY_CHARS)
  if ("response" in read) return read.response
  const parsed = compileRequestSchema.safeParse(read.body)
  if (!parsed.success) return fail(400, "Pedido inválido.")
  if (parsed.data.scope === "tenant" && active.role === "member") {
    return fail(403, "Só owner ou admin cria regra da empresa.")
  }

  const limited = await rateLimitResponse(user.id)
  if (limited) return limited

  const budget = await checkAiBudget(active.tenantId, supabase)
  if (budget.state === "blocked") {
    return fail(402, BUDGET_BLOCKED_MESSAGE)
  }

  const locale = (await getLocale()) as Locale

  try {
    const result = await compileDefinition({
      text: parsed.data.text,
      scope: parsed.data.scope,
      locale,
    })

    await recordAiUsage({
      supabase,
      tenantId: active.tenantId,
      userId: user.id,
      purpose: "automation",
      model: result.model,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      providerMetadata: result.providerMetadata,
    })

    return NextResponse.json({
      name: result.name,
      definition: result.definition,
      canonical: result.canonical,
      explanation: result.explanation,
    })
  } catch (error) {
    logger.error("automation.compile_failed", {
      tenant_id: active.tenantId,
      error: error instanceof Error ? error.message : String(error),
    })
    return fail(400, "Não consegui transformar isso em regra.")
  }
}
