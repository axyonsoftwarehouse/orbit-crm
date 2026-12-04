import { notFound } from "next/navigation"
import { getUser } from "@/lib/auth"
import { createClient } from "@/lib/supabase/server"
import { getActiveMembership } from "@/lib/tenant"
import { getAssistantModelId } from "@/server/ai/model"
import { checkAiBudget } from "@/server/ai/usage"
import { isCopilotEnabled } from "@/server/queries/copilot-gate"
import { getUserPrefs } from "@/server/queries/user-prefs"

/**
 * Sessão, tenant ativo e gate do Copiloto. Desligado (ou sem sessão/empresa)
 * → 404. Layout e páginas renderizam em paralelo, então cada um chama isto.
 */
export async function requireCopilotContext() {
  const user = await getUser()
  const membership = await getActiveMembership()
  if (!user || !membership) notFound()
  const supabase = await createClient()
  if (!(await isCopilotEnabled(membership.tenantId, supabase))) notFound()
  const prefs = await getUserPrefs(user.id, supabase)
  return { user, membership, supabase, prefs }
}

/** Props do chat que não dependem da conversa. */
export async function loadChatEnvironment(
  ctx: Awaited<ReturnType<typeof requireCopilotContext>>,
) {
  const budget = await checkAiBudget(ctx.membership.tenantId, ctx.supabase)
  return {
    defaultModel: getAssistantModelId(),
    prefs: ctx.prefs,
    budget,
    canSeeBudget:
      ctx.membership.role === "owner" || ctx.membership.role === "admin",
  }
}
