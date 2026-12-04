import type { SupabaseClient } from "@supabase/supabase-js"
import {
  hashIntegrationToken,
  hasScope,
  parseBearerToken,
  type IntegrationScope,
} from "@/lib/integrations/tokens"
import { isRateLimited } from "@/server/rate-limit"

/**
 * Autenticação da API de integração (`/api/integrations/v1/*`) por token de
 * tenant. O token identifica o tenant: nenhum id de tenant vem do pedido.
 */

export const API_RATE_LIMIT = 120
export const API_RATE_WINDOW_SECONDS = 60

export type IntegrationAuth =
  | { ok: true; tenantId: string; tokenId: string }
  | { ok: false; status: 401 | 403 | 429; error: string }

export async function authenticateIntegration(
  admin: SupabaseClient,
  authorization: string | null,
  scope: IntegrationScope,
): Promise<IntegrationAuth> {
  const token = parseBearerToken(authorization)
  if (!token) return { ok: false, status: 401, error: "unauthorized" }

  const { data } = await admin
    .from("integration_tokens")
    .select("id, tenant_id, scopes, revoked_at")
    .eq("token_hash", hashIntegrationToken(token))
    .maybeSingle()
  if (!data || data.revoked_at) {
    return { ok: false, status: 401, error: "unauthorized" }
  }
  if (!hasScope(data.scopes as string[], scope)) {
    return { ok: false, status: 403, error: "insufficient_scope" }
  }
  if (
    await isRateLimited(
      `integration:${data.id}`,
      API_RATE_LIMIT,
      API_RATE_WINDOW_SECONDS,
    )
  ) {
    return { ok: false, status: 429, error: "rate_limited" }
  }

  // Melhor esforço: falhar aqui não deve barrar a chamada.
  void admin
    .from("integration_tokens")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", data.id)
    .then(() => undefined)

  return {
    ok: true,
    tenantId: data.tenant_id as string,
    tokenId: data.id as string,
  }
}
