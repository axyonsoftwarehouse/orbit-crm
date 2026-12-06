"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import type { SupabaseClient } from "@supabase/supabase-js"
import { computeTotals } from "@/lib/documents/totals"
import { createClient } from "@/lib/supabase/server"
import { getUser } from "@/lib/auth"
import { getActiveMembership } from "@/lib/tenant"
import { listUnbilledBillableEntries } from "@/server/queries/time"
import { dbError } from "@/lib/db-error"
import {
  buildDocumentValues,
  formatDocumentNumber,
  getTenantFinanceSettings,
  parseDocumentForm,
  replaceDocumentItems,
} from "@/server/documents"
import { addDaysIso, todayIso } from "@/lib/format"
import { parseRecurrenceInput } from "@/lib/recurrence"
import { getActionI18n } from "@/lib/i18n/server-action"

function readRecurrence(formData: FormData, invoiceDate: string) {
  return parseRecurrenceInput(
    {
      interval: formData.get("recurrence_interval_months"),
      endDate: formData.get("recurrence_end_date"),
      autoSend: formData.get("recurrence_auto_send"),
    },
    invoiceDate,
  )
}

export type InvoiceFormState = { error?: string; success?: string } | undefined

async function recomputeInvoiceStatus(
  supabase: SupabaseClient,
  tenantId: string,
  invoiceId: string,
) {
  const { data: invoice } = await supabase
    .from("invoices")
    .select("total, status")
    .eq("id", invoiceId)
    .eq("tenant_id", tenantId)
    .maybeSingle()

  if (!invoice || invoice.status === 5 || invoice.status === 6) return

  const { data: payments } = await supabase
    .from("payments")
    .select("amount")
    .eq("invoice_id", invoiceId)
    .eq("tenant_id", tenantId)

  const paid = ((payments ?? []) as { amount: number }[]).reduce(
    (total, payment) => total + Number(payment.amount),
    0,
  )
  const total = Number(invoice.total)

  let status = 1
  if (paid <= 0) status = 1
  else if (paid + 0.001 >= total) status = 2
  else status = 3

  await supabase
    .from("invoices")
    .update({ status })
    .eq("id", invoiceId)
    .eq("tenant_id", tenantId)
}

export async function createInvoiceAction(
  _prevState: InvoiceFormState,
  formData: FormData,
): Promise<InvoiceFormState> {
  const { t, locale } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  const parsed = parseDocumentForm(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const recurrence = readRecurrence(formData, parsed.data.date)
  if ("error" in recurrence) return { error: recurrence.error }

  const supabase = await createClient()
  const settings = await getTenantFinanceSettings(supabase, active.tenantId)
  const user = await getUser()

  const { data: number, error: numberError } = await supabase.rpc(
    "next_document_number",
    { p_tenant: active.tenantId, p_kind: "invoice" },
  )
  if (numberError || number === null) {
    return dbError("invoices.number", numberError, t("generateNumberFailed"))
  }

  const values = buildDocumentValues(parsed.data)
  const { data: invoice, error } = await supabase
    .from("invoices")
    .insert({
      tenant_id: active.tenantId,
      created_by: user?.id ?? null,
      number,
      prefix: settings.invoice_prefix,
      formatted_number: formatDocumentNumber(settings.invoice_prefix, number),
      status: 1,
      due_date: parsed.data.due_date ?? null,
      ...values,
      ...recurrence.values,
    })
    .select("id")
    .single()

  if (error || !invoice) {
    return dbError("invoices.create", error, t("invoices.createFailed"))
  }

  const itemsResult = await replaceDocumentItems(
    supabase,
    active.tenantId,
    "invoice",
    invoice.id,
    parsed.data.items,
  )
  if (itemsResult.error) {
    return {
      error: t("invoices.itemsNotSaved"),
    }
  }

  revalidatePath("/app/faturas")
  return { success: t("invoices.created") }
}

export async function updateInvoiceAction(
  _prevState: InvoiceFormState,
  formData: FormData,
): Promise<InvoiceFormState> {
  const { t, locale } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  const id = String(formData.get("id") ?? "")
  if (!id) return { error: t("invoices.invalid") }

  const parsed = parseDocumentForm(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const values = buildDocumentValues(parsed.data)
  const supabase = await createClient()

  const { data: current } = await supabase
    .from("invoices")
    .select("recurrence_parent_id")
    .eq("id", id)
    .eq("tenant_id", active.tenantId)
    .is("deleted_at", null)
    .maybeSingle()
  if (!current) return { error: t("invoices.notFound") }

  // Fatura gerada por uma recorrência não vira modelo de outra série.
  let recurrenceValues = {}
  if (!current.recurrence_parent_id) {
    const recurrence = readRecurrence(formData, parsed.data.date)
    if ("error" in recurrence) return { error: recurrence.error }
    recurrenceValues = recurrence.values
  }

  const { error } = await supabase
    .from("invoices")
    .update({
      ...values,
      due_date: parsed.data.due_date ?? null,
      ...recurrenceValues,
    })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  if (error) return dbError("invoices", error, t("operationFailed"))

  const itemsResult = await replaceDocumentItems(
    supabase,
    active.tenantId,
    "invoice",
    id,
    parsed.data.items,
  )
  if (itemsResult.error) return { error: itemsResult.error }

  await recomputeInvoiceStatus(supabase, active.tenantId, id)

  revalidatePath("/app/faturas")
  revalidatePath(`/app/faturas/${id}`)
  return { success: t("invoices.updated") }
}

/** Para a recorrência: o modelo deixa de gerar faturas (as geradas ficam). */
export async function stopInvoiceRecurrenceAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) return

  const id = String(formData.get("id") ?? "")
  if (!id) return

  const supabase = await createClient()
  const { error } = await supabase
    .from("invoices")
    .update({
      recurrence_interval_months: null,
      recurrence_end_date: null,
      recurrence_auto_send: false,
    })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)
  if (error) {
    dbError("invoices.stop_recurrence", error)
    return
  }

  revalidatePath("/app/faturas")
  revalidatePath(`/app/faturas/${id}`)
}

export async function updateInvoiceStatusAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) return

  const id = String(formData.get("id") ?? "")
  const status = Number(formData.get("status"))
  if (!id || ![1, 5, 6].includes(status)) return

  const supabase = await createClient()
  await supabase
    .from("invoices")
    .update({ status })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  await recomputeInvoiceStatus(supabase, active.tenantId, id)

  revalidatePath("/app/faturas")
  revalidatePath(`/app/faturas/${id}`)
}

export async function deleteInvoiceAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) redirect("/app")

  const id = String(formData.get("id") ?? "")
  const supabase = await createClient()
  await supabase
    .from("invoices")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  revalidatePath("/app/faturas")
  redirect("/app/faturas")
}

export async function recordPaymentAction(
  _prevState: InvoiceFormState,
  formData: FormData,
): Promise<InvoiceFormState> {
  const { t } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  const invoiceId = String(formData.get("invoice_id") ?? "")
  const amount = Number(formData.get("amount"))
  const paymentDate = String(formData.get("payment_date") ?? "")
  const paymentMode = String(formData.get("payment_mode") ?? "").trim() || null
  const transactionId =
    String(formData.get("transaction_id") ?? "").trim() || null
  const note = String(formData.get("note") ?? "").trim() || null

  if (!invoiceId || !amount || amount <= 0) {
    return { error: t("invoices.invalidAmount") }
  }
  if (!paymentDate) return { error: t("invoices.paymentDateRequired") }

  const user = await getUser()
  const supabase = await createClient()
  const { error } = await supabase.from("payments").insert({
    tenant_id: active.tenantId,
    invoice_id: invoiceId,
    amount,
    payment_mode: paymentMode,
    payment_date: paymentDate,
    transaction_id: transactionId,
    note,
    created_by: user?.id ?? null,
  })

  if (error) return dbError("invoices", error, t("operationFailed"))

  await recomputeInvoiceStatus(supabase, active.tenantId, invoiceId)

  revalidatePath("/app/faturas")
  revalidatePath(`/app/faturas/${invoiceId}`)
  return { success: t("invoices.paymentRecorded") }
}

export async function deletePaymentAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) return

  const id = String(formData.get("id") ?? "")
  const invoiceId = String(formData.get("invoice_id") ?? "")
  if (!id || !invoiceId) return

  const supabase = await createClient()
  await supabase
    .from("payments")
    .delete()
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  await recomputeInvoiceStatus(supabase, active.tenantId, invoiceId)

  revalidatePath("/app/faturas")
  revalidatePath(`/app/faturas/${invoiceId}`)
}

export async function invoiceBillableTimeAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) redirect("/app")

  const projectId = String(formData.get("project_id") ?? "")
  if (!projectId) return

  const entries = await listUnbilledBillableEntries(active.tenantId, projectId)
  if (entries.length === 0) return

  const supabase = await createClient()
  const { data: project } = await supabase
    .from("projects")
    .select("company_id, name")
    .eq("id", projectId)
    .eq("tenant_id", active.tenantId)
    .maybeSingle()

  const settings = await getTenantFinanceSettings(supabase, active.tenantId)
  const user = await getUser()

  const groups = new Map<
    string,
    { description: string; qty: number; rate: number; ids: string[] }
  >()
  for (const entry of entries) {
    const key = `${entry.task_id ?? "none"}|${entry.rate ?? 0}`
    const group = groups.get(key) ?? {
      description: entry.task_name ?? "Horas do projeto",
      qty: 0,
      rate: Number(entry.rate ?? 0),
      ids: [],
    }
    group.qty += entry.duration_seconds / 3600
    group.ids.push(entry.id)
    groups.set(key, group)
  }

  const items = Array.from(groups.values()).map((group) => ({
    description: group.description,
    qty: Math.round(group.qty * 100) / 100,
    rate: group.rate,
  }))

  const { data: number, error: numberError } = await supabase.rpc(
    "next_document_number",
    { p_tenant: active.tenantId, p_kind: "invoice" },
  )
  if (numberError || number === null) return

  const totals = computeTotals(items, { discount_type: "before_tax" })

  const { data: invoice, error } = await supabase
    .from("invoices")
    .insert({
      tenant_id: active.tenantId,
      created_by: user?.id ?? null,
      number,
      prefix: settings.invoice_prefix,
      formatted_number: formatDocumentNumber(settings.invoice_prefix, number),
      status: 1,
      company_id: project?.company_id ?? null,
      project_id: projectId,
      date: todayIso(),
      due_date: addDaysIso(todayIso(), 30),
      currency: settings.currency,
      subtotal: totals.subtotal,
      total_tax: totals.total_tax,
      discount_total: totals.discount_total,
      total: totals.total,
    })
    .select("id")
    .single()

  if (error || !invoice) return

  const itemsResult = await replaceDocumentItems(
    supabase,
    active.tenantId,
    "invoice",
    invoice.id,
    items,
  )
  if (itemsResult.error) {
    await supabase
      .from("invoices")
      .delete()
      .eq("id", invoice.id)
      .eq("tenant_id", active.tenantId)
    return
  }

  const ids = Array.from(groups.values()).flatMap((group) => group.ids)
  await supabase
    .from("time_entries")
    .update({ billed: true })
    .in("id", ids)
    .eq("tenant_id", active.tenantId)

  revalidatePath("/app/faturas")
  revalidatePath(`/app/projetos/${projectId}`)
  redirect(`/app/faturas/${invoice.id}`)
}
