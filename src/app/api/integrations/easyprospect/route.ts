import { NextResponse } from "next/server"
import { env } from "@/lib/env"
import { logger } from "@/lib/logger"
import { SIGNATURE_HEADER } from "@/lib/integrations/signature"
import { createAdminClient } from "@/lib/supabase/admin"
import { receiveEasyProspectEvent } from "@/server/integrations/receive"

export const dynamic = "force-dynamic"

/**
 * Eventos da Easy Prospect (cadastro, compra, contato, amostra), assinados com
 * HMAC. Ver `src/server/integrations/receive.ts` para o contrato de respostas.
 */
export async function POST(request: Request) {
  const {
    EASYPROSPECT_TENANT_ID: tenantId,
    EASYPROSPECT_WEBHOOK_SECRET: secret,
  } = env()
  if (!tenantId || !secret) {
    logger.error("integrations.easyprospect.not_configured")
    return NextResponse.json({ error: "not_configured" }, { status: 503 })
  }

  const result = await receiveEasyProspectEvent({
    admin: createAdminClient(),
    tenantId,
    secret,
    body: await request.text(),
    signature: request.headers.get(SIGNATURE_HEADER),
  })
  return NextResponse.json(result.body, { status: result.status })
}
