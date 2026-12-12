import { NextResponse } from "next/server"
import { getTimeZone } from "next-intl/server"
import { getUser } from "@/lib/auth"
import { logger } from "@/lib/logger"
import { createClient } from "@/lib/supabase/server"
import { getActiveMembership } from "@/lib/tenant"
import { AUTOMATION_LIMITS } from "@/lib/ai/automations"
import { fail, readJsonBody } from "@/server/ai/assistant/http"
import { simulateRule } from "@/server/automations/simulate"
import { getRule, isAutomationsEnabled } from "@/server/queries/automations"

export const maxDuration = 60

const MAX_BODY_CHARS = 200

/** Simulação retroativa: mesmo motor da execução, sem escrever nada. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const user = await getUser()
  if (!user) return fail(401, "Não autenticado.")

  const active = await getActiveMembership()
  if (!active) return fail(403, "Nenhuma empresa ativa.")

  const supabase = await createClient()
  if (!(await isAutomationsEnabled(active.tenantId, supabase))) {
    return fail(404, "Automações indisponíveis.")
  }

  const { id } = await context.params
  const rule = await getRule({
    id,
    tenantId: active.tenantId,
    userId: user.id,
    role: active.role,
    client: supabase,
  })
  if (!rule) return fail(404, "Regra não encontrada.")

  const read = await readJsonBody(request, MAX_BODY_CHARS)
  if ("response" in read) return read.response
  const requested =
    read.body && typeof read.body === "object"
      ? Number((read.body as { days?: unknown }).days)
      : NaN
  const days = Number.isFinite(requested)
    ? Math.min(
        Math.max(Math.trunc(requested), 1),
        AUTOMATION_LIMITS.simulateDays,
      )
    : AUTOMATION_LIMITS.simulateDays

  try {
    const result = await simulateRule({
      definition: rule.definition,
      days,
      ctx: {
        tenantId: active.tenantId,
        userId: user.id,
        role: active.role,
        client: supabase,
        now: new Date(),
        timeZone: await getTimeZone(),
      },
    })
    return NextResponse.json(result)
  } catch (error) {
    logger.error("automation.simulate_failed", {
      tenant_id: active.tenantId,
      rule_id: id,
      error: error instanceof Error ? error.message : String(error),
    })
    return fail(500, "Não consegui simular agora.")
  }
}
