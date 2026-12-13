import type { SupabaseClient } from "@supabase/supabase-js"
import {
  SIGNUP_ORIGINS,
  type EasyProspectEvent,
} from "@/lib/integrations/easyprospect-events"
import { checkPlanLimitWith } from "@/server/plan-limits"
import {
  formatDocumentNumber,
  getTenantFinanceSettings,
} from "@/server/documents"

/**
 * Grava no tenant da Easy Prospect o que aconteceu no site dela.
 *
 * Roda com o cliente service role (sem usuário), então todo filtro leva
 * `tenant_id` explícito. Cada passo procura antes de criar: se uma tentativa
 * anterior caiu no meio, o reenvio do mesmo evento completa o que faltou sem
 * duplicar empresa, contato, fatura ou pagamento.
 */

export const LEAD_SOURCE_NAME = "Easy Prospect"

export type ProcessResult = {
  status: "done" | "skipped"
  result: Record<string, unknown>
}

export class IntegrationError extends Error {}

type Admin = SupabaseClient

function fail(step: string, error: { message: string } | null): never {
  throw new IntegrationError(`${step}: ${error?.message ?? "sem resposta"}`)
}

/** `ilike` sem curingas: e-mail com `_` não pode casar com outro. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

function nameFromEmail(email: string): string {
  return email.split("@")[0] || email
}

function splitName(full: string): { first: string; last: string | null } {
  const parts = full.trim().split(/\s+/)
  const first = parts.shift() ?? full
  return { first, last: parts.length > 0 ? parts.join(" ") : null }
}

async function ensureLeadSource(admin: Admin, tenantId: string) {
  const find = () =>
    admin
      .from("lead_sources")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("name", LEAD_SOURCE_NAME)
      .maybeSingle()

  const { data: existing } = await find()
  if (existing) return existing.id as string

  const { data: created, error } = await admin
    .from("lead_sources")
    .insert({ tenant_id: tenantId, name: LEAD_SOURCE_NAME })
    .select("id")
    .single()
  if (created) return created.id as string
  // 23505: outra requisição criou a origem ao mesmo tempo.
  if (error?.code === "23505") {
    const { data: again } = await find()
    if (again) return again.id as string
  }
  fail("lead_sources", error)
}

async function defaultLeadStatus(admin: Admin, tenantId: string) {
  const { data } = await admin
    .from("lead_statuses")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("is_default", true)
    .limit(1)
    .maybeSingle()
  return (data?.id as string | undefined) ?? null
}

async function findLeadByEmail(admin: Admin, tenantId: string, email: string) {
  const { data } = await admin
    .from("leads")
    .select("id, converted_at")
    .eq("tenant_id", tenantId)
    .ilike("email", escapeLike(email))
    .is("deleted_at", null)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle()
  return data as { id: string; converted_at: string | null } | null
}

async function findContactByEmail(
  admin: Admin,
  tenantId: string,
  email: string,
) {
  const { data } = await admin
    .from("contacts")
    .select("id, company_id")
    .eq("tenant_id", tenantId)
    .ilike("email", escapeLike(email))
    .is("deleted_at", null)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle()
  return data as { id: string; company_id: string } | null
}

/**
 * Lead novo, ou uma nota no lead que já existe com o mesmo e-mail. Quem se
 * cadastra e depois baixa o estudo gratuito vira um lead só, com o histórico.
 */
async function leadOrNote(
  admin: Admin,
  tenantId: string,
  input: { email: string; name: string | null; note: string },
): Promise<ProcessResult> {
  const existing = await findLeadByEmail(admin, tenantId, input.email)
  if (existing) {
    const { error } = await admin.from("lead_activities").insert({
      tenant_id: tenantId,
      lead_id: existing.id,
      type: "note",
      description: input.note,
    })
    if (error) fail("lead_activities", error)
    return { status: "done", result: { leadId: existing.id, created: false } }
  }

  const limit = await checkPlanLimitWith(admin, tenantId, "leads")
  if (!limit.ok) {
    return { status: "skipped", result: { reason: "plan_limit_leads" } }
  }

  const [sourceId, statusId] = await Promise.all([
    ensureLeadSource(admin, tenantId),
    defaultLeadStatus(admin, tenantId),
  ])
  const { data: lead, error } = await admin
    .from("leads")
    .insert({
      tenant_id: tenantId,
      name: input.name ?? nameFromEmail(input.email),
      email: input.email,
      description: input.note,
      source_id: sourceId,
      status_id: statusId,
    })
    .select("id")
    .single()
  if (error || !lead) fail("leads", error)
  return { status: "done", result: { leadId: lead.id, created: true } }
}

function day(iso: string): string {
  return iso.slice(0, 10)
}

async function processSupportMessage(
  admin: Admin,
  tenantId: string,
  event: Extract<EasyProspectEvent, { type: "support_message" }>,
): Promise<ProcessResult> {
  const data = event.data
  const limit = await checkPlanLimitWith(admin, tenantId, "tickets")
  if (!limit.ok) {
    return { status: "skipped", result: { reason: "plan_limit_tickets" } }
  }

  const contact = await findContactByEmail(admin, tenantId, data.email)

  const { data: number, error: numberError } = await admin.rpc(
    "next_document_number",
    { p_tenant: tenantId, p_kind: "ticket" },
  )
  if (numberError || typeof number !== "number") {
    fail("next_document_number", numberError)
  }
  const { data: tenant } = await admin
    .from("tenants")
    .select("ticket_prefix")
    .eq("id", tenantId)
    .maybeSingle()
  const prefix = (tenant?.ticket_prefix as string | undefined) ?? "TCK-"

  const sender = [
    `${data.name} <${data.email}>`,
    data.company,
    data.locale ? `idioma ${data.locale}` : null,
  ]
    .filter(Boolean)
    .join(" · ")

  const { data: ticket, error } = await admin
    .from("tickets")
    .insert({
      tenant_id: tenantId,
      number,
      formatted_number: formatDocumentNumber(prefix, number),
      subject: data.subject,
      details: `${data.message}\n\n— ${sender}\nFormulário de contato da Easy Prospect (mensagem ${data.messageId}).`,
      source: "integration",
      company_id: contact?.company_id ?? null,
      contact_id: contact?.id ?? null,
    })
    .select("id, formatted_number")
    .single()
  if (error || !ticket) fail("tickets", error)
  return {
    status: "done",
    result: { ticketId: ticket.id, number: ticket.formatted_number },
  }
}

async function ensureCustomer(
  admin: Admin,
  tenantId: string,
  data: Extract<EasyProspectEvent, { type: "purchase" }>["data"],
) {
  const contact = await findContactByEmail(admin, tenantId, data.email)
  if (contact) return { companyId: contact.company_id, contactId: contact.id }

  const displayName = data.name ?? nameFromEmail(data.email)
  const { data: company, error: companyError } = await admin
    .from("companies")
    .insert({
      tenant_id: tenantId,
      name: displayName,
      vat: data.taxId,
      notes: "Cliente da Easy Prospect (criado pela integração).",
    })
    .select("id")
    .single()
  if (companyError || !company) fail("companies", companyError)

  const { first, last } = splitName(displayName)
  const { data: created, error: contactError } = await admin
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      company_id: company.id,
      first_name: first,
      last_name: last,
      email: data.email,
      is_primary: true,
    })
    .select("id")
    .single()
  if (contactError || !created) fail("contacts", contactError)
  return { companyId: company.id as string, contactId: created.id as string }
}

export function purchaseReference(purchaseId: string): string {
  return `EP-${purchaseId}`
}

async function processPurchase(
  admin: Admin,
  tenantId: string,
  event: Extract<EasyProspectEvent, { type: "purchase" }>,
): Promise<ProcessResult> {
  const data = event.data
  const reference = purchaseReference(data.purchaseId)
  const paidDay = day(data.paidAt)

  const { data: found } = await admin
    .from("invoices")
    .select("id, company_id, formatted_number")
    .eq("tenant_id", tenantId)
    .eq("reference_no", reference)
    .is("deleted_at", null)
    .limit(1)
    .maybeSingle()

  let invoice = found as {
    id: string
    company_id: string | null
    formatted_number: string
  } | null
  let companyId = invoice?.company_id ?? null

  if (!invoice) {
    const customer = await ensureCustomer(admin, tenantId, data)
    companyId = customer.companyId

    const { data: number, error: numberError } = await admin.rpc(
      "next_document_number",
      { p_tenant: tenantId, p_kind: "invoice" },
    )
    if (numberError || typeof number !== "number") {
      fail("next_document_number", numberError)
    }
    const settings = await getTenantFinanceSettings(admin, tenantId)

    const { data: created, error } = await admin
      .from("invoices")
      .insert({
        tenant_id: tenantId,
        company_id: companyId,
        number,
        prefix: settings.invoice_prefix,
        formatted_number: formatDocumentNumber(settings.invoice_prefix, number),
        status: 2,
        date: paidDay,
        due_date: paidDay,
        currency: data.currency,
        subtotal: data.subtotal,
        discount_total: data.discount,
        total_tax: 0,
        total: data.total,
        reference_no: reference,
        client_note: `Compra ${data.purchaseId} na Easy Prospect${data.provider ? ` (${data.provider})` : ""}.`,
      })
      .select("id, company_id, formatted_number")
      .single()
    if (error || !created) fail("invoices", error)
    invoice = created as typeof invoice & object
  }

  const { count: itemCount } = await admin
    .from("document_items")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .eq("rel_type", "invoice")
    .eq("rel_id", invoice.id)
  if (!itemCount) {
    const { error } = await admin.from("document_items").insert(
      data.items.map((item, position) => ({
        tenant_id: tenantId,
        rel_type: "invoice",
        rel_id: invoice.id,
        description: item.leadsCount
          ? `${item.title} (${item.leadsCount} empresas)`
          : item.title,
        qty: 1,
        rate: item.price,
        position,
      })),
    )
    if (error) fail("document_items", error)
  }

  const { count: paymentCount } = await admin
    .from("payments")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .eq("invoice_id", invoice.id)
  if (!paymentCount && data.total > 0) {
    const { error } = await admin.from("payments").insert({
      tenant_id: tenantId,
      invoice_id: invoice.id,
      amount: data.total,
      payment_mode: data.provider,
      payment_date: paidDay,
      transaction_id: data.purchaseId,
      note: "Pagamento confirmado na Easy Prospect.",
    })
    if (error) fail("payments", error)
  }

  // Quem já era lead (cadastro, amostra) passa a convertido.
  const lead = await findLeadByEmail(admin, tenantId, data.email)
  if (lead && !lead.converted_at && companyId) {
    const { error } = await admin
      .from("leads")
      .update({
        converted_at: data.paidAt,
        converted_company_id: companyId,
      })
      .eq("id", lead.id)
      .eq("tenant_id", tenantId)
    if (error) fail("leads.convert", error)
  }

  return {
    status: "done",
    result: {
      invoiceId: invoice.id,
      number: invoice.formatted_number,
      companyId,
      convertedLeadId: lead && !lead.converted_at ? lead.id : null,
    },
  }
}

export async function processEasyProspectEvent(
  admin: Admin,
  tenantId: string,
  event: EasyProspectEvent,
): Promise<ProcessResult> {
  switch (event.type) {
    case "signup":
      return leadOrNote(admin, tenantId, {
        email: event.data.email,
        name: event.data.name,
        note: signupNote(event.occurredAt, event.data),
      })
    case "sample_download":
      return leadOrNote(admin, tenantId, {
        email: event.data.email,
        name: null,
        note: `Baixou o estudo gratuito da Easy Prospect em ${day(event.occurredAt)} (${event.data.via === "form" ? "formulário da home" : "pela conta"}).`,
      })
    case "support_message":
      return processSupportMessage(admin, tenantId, event)
    case "purchase":
      return processPurchase(admin, tenantId, event)
    case "checkout_abandoned":
      return leadOrNote(admin, tenantId, {
        email: event.data.email,
        name: event.data.name,
        note: checkoutAbandonedNote(event.data),
      })
  }
}

const SIGNUP_ORIGIN_LABEL: Record<(typeof SIGNUP_ORIGINS)[number], string> = {
  linkedin: "LinkedIn",
  grupo: "grupo ou comunidade online",
  google: "busca no Google ou outro buscador",
  indicacao: "indicação",
  camara: "câmara de comércio ou associação",
  outro: "outro",
}

/** Nota do cadastro: quando, em que idioma e, se veio, por qual canal. */
export function signupNote(
  occurredAt: string,
  data: Extract<EasyProspectEvent, { type: "signup" }>["data"],
): string {
  let note = `Cadastro na Easy Prospect em ${day(occurredAt)}${data.locale ? ` (idioma ${data.locale})` : ""}.`
  if (data.origin) {
    note += ` Como conheceu: ${SIGNUP_ORIGIN_LABEL[data.origin]}.`
  }
  const utm = [data.utm?.source, data.utm?.medium, data.utm?.campaign]
  if (utm.some(Boolean)) {
    note += ` Link de campanha: ${utm.map((v) => v ?? "-").join(" / ")} (source / medium / campaign).`
  }
  return note
}

/** Nota da compra não concluída: o que, quanto, por onde e por que parou. */
export function checkoutAbandonedNote(
  data: Extract<EasyProspectEvent, { type: "checkout_abandoned" }>["data"],
): string {
  const motivo =
    data.status === "failed"
      ? "o pagamento foi recusado ou expirou"
      : "o pagamento não foi concluído"
  const via = data.provider ? `, ${data.provider}` : ""
  return (
    `Tentou comprar na Easy Prospect em ${day(data.startedAt)} e ${motivo}: ` +
    `${data.items.join(", ")} (${data.total.toFixed(2)} ${data.currency}${via}, compra ${data.purchaseId}). ` +
    `Vale procurar a pessoa hoje.`
  )
}
