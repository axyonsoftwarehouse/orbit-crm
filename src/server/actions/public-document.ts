"use server"

import { translatorFor } from "@/i18n/config"
import { createAdminClient } from "@/lib/supabase/admin"
import { todayIso } from "@/lib/format"
import { resolveDocumentLink } from "@/server/document-sharing/links"
import { resolvePublicLocale } from "@/server/public-locale"
import { getClientIp, isRateLimited } from "@/server/rate-limit"

/**
 * Resposta do cliente ao orçamento pelo link público (sem login). Fluxo
 * controlado com o client admin: o token é validado pelo hash, o orçamento é
 * lido pelo tenant e id do link, e o update só vale enquanto o orçamento está
 * Enviado (2), então um segundo clique não muda nada.
 */
export async function respondPublicEstimateAction(
  token: string,
  accept: boolean,
): Promise<{ status: number } | { error: string }> {
  const locale = await resolvePublicLocale()
  const [tCommon, tDoc] = await Promise.all([
    translatorFor(locale, "publicDocs.common"),
    translatorFor(locale, "publicDocs.document"),
  ])
  const ip = await getClientIp()
  if (await isRateLimited(`doc:ip:${ip}`, 20, 600)) {
    return { error: tCommon("tooManyAttempts") }
  }

  const admin = createAdminClient()
  const link = await resolveDocumentLink(admin, token)
  if (!link || link.rel_type !== "estimate") {
    return { error: tCommon("invalidLink") }
  }

  const { data } = await admin
    .from("estimates")
    .select("id, status, expiry_date")
    .eq("id", link.rel_id)
    .eq("tenant_id", link.tenant_id)
    .is("deleted_at", null)
    .maybeSingle()
  const estimate = data as {
    id: string
    status: number
    expiry_date: string | null
  } | null
  if (!estimate) return { error: tCommon("invalidLink") }
  if (estimate.status !== 2) return { status: estimate.status }
  if (estimate.expiry_date && estimate.expiry_date < todayIso()) {
    return { error: tDoc("expiredError") }
  }

  const next = accept ? 4 : 3
  const { data: updated } = await admin
    .from("estimates")
    .update({ status: next })
    .eq("id", estimate.id)
    .eq("tenant_id", link.tenant_id)
    .eq("status", 2)
    .select("status")

  if (!updated?.length) {
    const { data: current } = await admin
      .from("estimates")
      .select("status")
      .eq("id", estimate.id)
      .eq("tenant_id", link.tenant_id)
      .maybeSingle()
    return { status: (current as { status: number } | null)?.status ?? 2 }
  }

  await admin
    .from("document_links")
    .update({ responded_at: new Date().toISOString() })
    .eq("id", link.id)

  return { status: next }
}
