import type { SupabaseClient } from "@supabase/supabase-js"
import type { Locale } from "@/i18n/config"
import { env } from "@/lib/env"
import { formatDate, formatMoney } from "@/lib/format"
import { resolveClientLocale } from "@/lib/i18n/client-locale"
import { logger } from "@/lib/logger"
import { sendTenantEmail } from "@/server/email"
import { createDocumentLink } from "@/server/document-sharing/links"
import { loadDocument } from "@/server/document-sharing/load"
import {
  documentFileName,
  renderDocumentPdf,
} from "@/server/document-sharing/pdf"
import type { DocumentKind } from "@/server/queries/documents"

export const DOCUMENT_KIND = {
  estimate: {
    table: "estimates",
    dateColumn: "expiry_date",
    template: "estimate_sent",
    path: "/app/orcamentos",
    /** Rascunho → Enviado */
    statusFrom: 1,
    statusTo: 2,
    /** Só rascunho ou enviado (não respondido nem vencido). */
    sendable: [1, 2],
  },
  invoice: {
    table: "invoices",
    dateColumn: "due_date",
    template: "invoice_sent",
    path: "/app/faturas",
    /** Rascunho → Em aberto */
    statusFrom: 6,
    statusTo: 1,
    /** Qualquer uma, menos cancelada (5). */
    sendable: [1, 2, 3, 6],
  },
} as const

export type DeliverableDocument = {
  id: string
  formatted_number: string
  total: number | string
  currency: string
  expiry_date?: string | null
  due_date?: string | null
}

export type DeliverResult = { error: string } | { sent: number; total: number }

/**
 * Envia o documento por e-mail (link público + PDF anexo) e, se ao menos um
 * e-mail sair, tira o documento do rascunho. Serve à ação "Enviar" e ao cron
 * de faturas recorrentes (com o client admin). Os destinatários já devem ter
 * sido validados por quem chama.
 */
export type DocumentRecipient = {
  email: string
  locale?: string | null
}

export async function deliverDocumentEmail(
  supabase: SupabaseClient,
  input: {
    tenantId: string
    kind: DocumentKind
    doc: DeliverableDocument
    emails?: string[]
    recipients?: DocumentRecipient[]
    message?: string
    userId: string | null
  },
): Promise<DeliverResult> {
  const config = DOCUMENT_KIND[input.kind]
  const { doc, tenantId } = input
  const recipients: DocumentRecipient[] =
    input.recipients ?? (input.emails ?? []).map((email) => ({ email }))

  const view = await loadDocument(supabase, tenantId, input.kind, doc.id)
  if (!view) return { error: "Documento não encontrado." }

  const dateValue =
    (input.kind === "estimate" ? doc.expiry_date : doc.due_date) ?? null

  const link = await createDocumentLink(supabase, {
    tenantId,
    kind: input.kind,
    docId: doc.id,
    expiryDate: input.kind === "estimate" ? dateValue : null,
    userId: input.userId,
  })
  if ("error" in link) return { error: link.error }
  const { data: tenant } = await supabase
    .from("tenants")
    .select("name")
    .eq("id", tenantId)
    .maybeSingle()

  const siteUrl = env().NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")
  const tenantName = (tenant as { name?: string } | null)?.name ?? ""
  const publicLink = `${siteUrl}/d/${link.token}`
  const trimmedMessage = input.message?.trim() ?? ""

  // Gera um PDF por idioma distinto dos destinatários (normalmente apenas 1).
  const attachmentByLocale = new Map<
    Locale,
    { filename: string; content: string }
  >()
  const resolvedRecipients = recipients.map((recipient) => ({
    email: recipient.email,
    locale: resolveClientLocale({
      contactLocale: recipient.locale,
      companyLocale: view.company?.locale,
    }),
  }))
  for (const recipient of resolvedRecipients) {
    if (!attachmentByLocale.has(recipient.locale)) {
      const pdf = Buffer.from(
        await renderDocumentPdf(view, recipient.locale),
      ).toString("base64")
      attachmentByLocale.set(recipient.locale, {
        filename: documentFileName(view, recipient.locale),
        content: pdf,
      })
    }
  }

  const results = await Promise.allSettled(
    resolvedRecipients.map((recipient) => {
      const recipientLocale = recipient.locale
      const attachment = attachmentByLocale.get(recipientLocale)!
      return sendTenantEmail(supabase, {
        tenantId,
        templateKey: config.template,
        to: recipient.email,
        locale: recipientLocale,
        vars: {
          tenant: tenantName,
          number: doc.formatted_number,
          total: formatMoney(Number(doc.total), doc.currency, recipientLocale),
          date: formatDate(dateValue, undefined, recipientLocale),
          link: publicLink,
          message: trimmedMessage,
        },
        attachments: [attachment],
      })
    }),
  )
  const outcomes = results.map((result) =>
    result.status === "fulfilled" ? result.value : { sent: false },
  )
  for (const result of results) {
    if (result.status === "rejected") {
      logger.error("documents.send_failed", {
        kind: input.kind,
        error:
          result.reason instanceof Error
            ? result.reason.message
            : String(result.reason),
      })
    }
  }
  const sent = outcomes.filter((outcome) => outcome.sent).length

  if (sent === 0) {
    await supabase
      .from("document_links")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", link.id)
      .eq("tenant_id", tenantId)
    const skipped = outcomes.every(
      (outcome) => "skipped" in outcome && outcome.skipped,
    )
    return {
      error: skipped
        ? "E-mail não configurado. Configure o Resend para enviar documentos."
        : "Não foi possível enviar o e-mail. Tente novamente.",
    }
  }

  await supabase
    .from(config.table)
    .update({ status: config.statusTo })
    .eq("id", doc.id)
    .eq("tenant_id", tenantId)
    .eq("status", config.statusFrom)

  return { sent, total: recipients.length }
}
