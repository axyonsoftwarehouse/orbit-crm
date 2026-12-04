import type { SupabaseClient } from "@supabase/supabase-js"
import { easyProspectEventSchema } from "@/lib/integrations/easyprospect-events"
import { verifySignature } from "@/lib/integrations/signature"
import { logger } from "@/lib/logger"
import { processEasyProspectEvent } from "./easyprospect"

/**
 * Recebimento de um evento da Easy Prospect, separado da rota para ser testado
 * sem servidor.
 *
 * Idempotência: o evento é "reservado" com um insert em integration_events
 * (chave source + event_id) ANTES de processar. Reenvio de evento já feito
 * devolve 200 sem gravar nada. Se o processamento falhar, a reserva é apagada
 * para que o próximo reenvio tente de novo; se o processo morrer no meio, a
 * reserva "processing" vence em STALE_PROCESSING_MS e pode ser retomada.
 *
 * Códigos para quem envia: 2xx = entregue (não reenviar); 400/413/422 =
 * erro permanente do pedido; 401/409/5xx = tentar de novo mais tarde (401
 * costuma ser segredo trocado de um lado só).
 */

export const SOURCE = "easyprospect"
export const MAX_BODY_BYTES = 256_000
export const STALE_PROCESSING_MS = 5 * 60_000

export type ReceiveResult = { status: number; body: Record<string, unknown> }

type Admin = SupabaseClient

async function claim(
  admin: Admin,
  tenantId: string,
  eventId: string,
  type: string,
  now: Date,
): Promise<ReceiveResult | null> {
  const { error } = await admin.from("integration_events").insert({
    source: SOURCE,
    event_id: eventId,
    tenant_id: tenantId,
    type,
    status: "processing",
    received_at: now.toISOString(),
  })
  if (!error) return null
  if (error.code !== "23505") {
    logger.error("integrations.easyprospect.claim_failed", {
      eventId,
      error: error.message,
    })
    return { status: 500, body: { error: "internal" } }
  }

  const { data: existing } = await admin
    .from("integration_events")
    .select("status, received_at, result")
    .eq("source", SOURCE)
    .eq("event_id", eventId)
    .maybeSingle()
  if (!existing) return { status: 409, body: { error: "retry" } }

  if (existing.status !== "processing") {
    return {
      status: 200,
      body: {
        ok: true,
        duplicate: true,
        status: existing.status,
        result: existing.result,
      },
    }
  }

  const age = now.getTime() - new Date(existing.received_at).getTime()
  if (age < STALE_PROCESSING_MS) {
    return { status: 409, body: { error: "in_progress" } }
  }

  // Reserva abandonada: retoma só se ninguém a retomou desde a leitura.
  const { data: retaken } = await admin
    .from("integration_events")
    .update({ received_at: now.toISOString() })
    .eq("source", SOURCE)
    .eq("event_id", eventId)
    .eq("status", "processing")
    .eq("received_at", existing.received_at)
    .select("event_id")
  if (!retaken || retaken.length === 0) {
    return { status: 409, body: { error: "in_progress" } }
  }
  return null
}

export async function receiveEasyProspectEvent(input: {
  admin: Admin
  tenantId: string
  secret: string
  body: string
  signature: string | null
  now?: Date
}): Promise<ReceiveResult> {
  const now = input.now ?? new Date()

  if (Buffer.byteLength(input.body) > MAX_BODY_BYTES) {
    return { status: 413, body: { error: "too_large" } }
  }
  if (
    !verifySignature({
      secret: input.secret,
      header: input.signature,
      body: input.body,
      nowSeconds: Math.floor(now.getTime() / 1000),
    })
  ) {
    logger.warn("integrations.easyprospect.bad_signature")
    return { status: 401, body: { error: "unauthorized" } }
  }

  let json: unknown
  try {
    json = JSON.parse(input.body)
  } catch {
    return { status: 400, body: { error: "invalid_json" } }
  }

  const parsed = easyProspectEventSchema.safeParse(json)
  if (!parsed.success) {
    logger.warn("integrations.easyprospect.invalid_event", {
      issues: parsed.error.issues.slice(0, 5).map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    })
    return { status: 422, body: { error: "invalid_event" } }
  }
  const event = parsed.data

  const blocked = await claim(
    input.admin,
    input.tenantId,
    event.id,
    event.type,
    now,
  )
  if (blocked) return blocked

  try {
    const outcome = await processEasyProspectEvent(
      input.admin,
      input.tenantId,
      event,
    )
    await input.admin
      .from("integration_events")
      .update({
        status: outcome.status,
        result: outcome.result,
        processed_at: new Date().toISOString(),
      })
      .eq("source", SOURCE)
      .eq("event_id", event.id)
    logger.info("integrations.easyprospect.processed", {
      eventId: event.id,
      type: event.type,
      status: outcome.status,
    })
    return { status: 200, body: { ok: true, ...outcome } }
  } catch (error) {
    logger.error("integrations.easyprospect.process_failed", {
      eventId: event.id,
      type: event.type,
      error: error instanceof Error ? error.message : String(error),
    })
    await input.admin
      .from("integration_events")
      .delete()
      .eq("source", SOURCE)
      .eq("event_id", event.id)
      .eq("status", "processing")
    return { status: 500, body: { error: "internal" } }
  }
}
