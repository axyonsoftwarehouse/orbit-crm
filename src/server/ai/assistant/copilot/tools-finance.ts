import { tool, type ToolSet } from "ai"
import { z } from "zod"
import {
  CONTRACT_STATUSES,
  ESTIMATE_STATUSES,
  INVOICE_STATUSES,
} from "@/lib/constants"
import { addDaysIso, todayInZone } from "@/lib/timezone"
import { failTool as fail, label, ROW_LIMIT } from "../common"
import {
  DAY_INPUT_PATTERN,
  dateTimeOut,
  dayOut,
  resolveDay,
  type CopilotContext,
} from "./context"
import { copilotUrl } from "./links"

const SUM_LIMIT = 1000
const OPEN_INVOICE_STATUSES = [1, 3]
/** Rascunho e cancelada não contam como faturado. */
const NOT_BILLED_STATUSES = "(5,6)"

const dayInput = z
  .string()
  .regex(DAY_INPUT_PATTERN)
  .describe('"hoje" ou data AAAA-MM-DD')
const idInput = z.string().uuid()

type Named = { name: string } | null

function addTo(map: Record<string, number>, key: string, value: number) {
  map[key] = Math.round(((map[key] ?? 0) + value) * 100) / 100
}

export function buildCopilotFinanceTools(ctx: CopilotContext): ToolSet {
  const { supabase, tenantId, prefs } = ctx
  const tz = prefs.timeZone

  return {
    listInvoices: tool({
      description:
        "Lista faturas (owner/admin). Filtros: status (1 em aberto, 2 pago, 3 parcial, 5 cancelada, 6 rascunho), cliente, vencimento até uma data, só vencidas.",
      inputSchema: z.object({
        status: z.number().int().min(1).max(6).optional(),
        company_id: idInput.optional(),
        due_until: dayInput.optional(),
        overdue: z.boolean().optional(),
      }),
      execute: async (input) => {
        let query = supabase
          .from("invoices")
          .select(
            "id, formatted_number, status, total, currency, date, due_date, company:companies(name)",
          )
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
        if (input.overdue) {
          query = query
            .in("status", OPEN_INVOICE_STATUSES)
            .lt("due_date", todayInZone(tz))
        } else if (input.status) {
          query = query.eq("status", input.status)
        }
        if (input.company_id) query = query.eq("company_id", input.company_id)
        if (input.due_until) {
          query = query
            .not("due_date", "is", null)
            .lte("due_date", resolveDay(input.due_until, ctx))
        }
        const { data, error } = await query
          .order("due_date", { ascending: true, nullsFirst: false })
          .limit(ROW_LIMIT)
        if (error) return fail("listInvoices", error)
        return {
          invoices: (data ?? []).map((i) => ({
            id: i.id,
            number: i.formatted_number,
            status: label(INVOICE_STATUSES, i.status),
            total: i.total,
            currency: i.currency,
            client: (i.company as Named)?.name ?? null,
            date: dayOut(i.date, ctx),
            due: dayOut(i.due_date, ctx),
            url: copilotUrl("invoice", i.id),
          })),
        }
      },
    }),

    listEstimates: tool({
      description:
        "Lista orçamentos (owner/admin). Filtros: status (1 rascunho, 2 enviado, 3 recusado, 4 aceito, 5 expirado) e cliente.",
      inputSchema: z.object({
        status: z.number().int().min(1).max(5).optional(),
        company_id: idInput.optional(),
      }),
      execute: async (input) => {
        let query = supabase
          .from("estimates")
          .select(
            "id, formatted_number, status, total, currency, date, expiry_date, company:companies(name)",
          )
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
        if (input.status) query = query.eq("status", input.status)
        if (input.company_id) query = query.eq("company_id", input.company_id)
        const { data, error } = await query
          .order("date", { ascending: false })
          .limit(ROW_LIMIT)
        if (error) return fail("listEstimates", error)
        return {
          estimates: (data ?? []).map((e) => ({
            id: e.id,
            number: e.formatted_number,
            status: label(ESTIMATE_STATUSES, e.status),
            total: e.total,
            currency: e.currency,
            client: (e.company as Named)?.name ?? null,
            date: dayOut(e.date, ctx),
            expires: dayOut(e.expiry_date, ctx),
            url: copilotUrl("estimate", e.id),
          })),
        }
      },
    }),

    listContracts: tool({
      description:
        "Lista contratos (owner/admin). Filtros: cliente e vence em até N dias (só contratos ativos).",
      inputSchema: z.object({
        company_id: idInput.optional(),
        expires_in_days: z.number().int().min(0).max(730).optional(),
      }),
      execute: async (input) => {
        let query = supabase
          .from("contracts")
          .select(
            "id, title, status, value, start_date, end_date, company:companies(name)",
          )
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
        if (input.company_id) query = query.eq("company_id", input.company_id)
        if (input.expires_in_days !== undefined) {
          const today = todayInZone(tz)
          query = query
            .eq("status", 1)
            .not("end_date", "is", null)
            .lte("end_date", addDaysIso(today, input.expires_in_days))
        }
        const { data, error } = await query
          .order("end_date", { ascending: true, nullsFirst: false })
          .limit(ROW_LIMIT)
        if (error) return fail("listContracts", error)
        return {
          contracts: (data ?? []).map((c) => ({
            id: c.id,
            title: c.title,
            status: label(CONTRACT_STATUSES, c.status),
            value: c.value,
            client: (c.company as Named)?.name ?? null,
            start: dayOut(c.start_date, ctx),
            end: dayOut(c.end_date, ctx),
            url: copilotUrl("contract", c.id),
          })),
        }
      },
    }),

    getFinancialSummary: tool({
      description:
        "Resumo financeiro (owner/admin), por moeda. `period` (padrão: mês atual) traz só faturado e recebido DENTRO do período. `asOfToday` traz em aberto e vencido de TODAS as faturas, na data de hoje, independente do período; não diga que são do período.",
      inputSchema: z.object({
        from: dayInput.optional(),
        to: dayInput.optional(),
      }),
      execute: async ({ from, to }) => {
        const today = todayInZone(tz)
        const first = from ? resolveDay(from, ctx) : `${today.slice(0, 7)}-01`
        const last = to ? resolveDay(to, ctx) : today

        const [billed, received, open] = await Promise.all([
          supabase
            .from("invoices")
            .select("total, currency")
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
            .not("status", "in", NOT_BILLED_STATUSES)
            .gte("date", first)
            .lte("date", last)
            .limit(SUM_LIMIT),
          supabase
            .from("payments")
            .select("amount, invoice:invoices!inner(currency, deleted_at)")
            .eq("tenant_id", tenantId)
            .is("invoice.deleted_at", null)
            .gte("payment_date", first)
            .lte("payment_date", last)
            .limit(SUM_LIMIT),
          supabase
            .from("invoices")
            .select("id, total, currency, due_date")
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
            .in("status", OPEN_INVOICE_STATUSES)
            .limit(SUM_LIMIT),
        ])
        for (const result of [billed, received, open]) {
          if (result.error) return fail("getFinancialSummary", result.error)
        }

        // Saldo em aberto = total menos o que já foi pago de cada fatura.
        let paymentsTruncated = false
        const openIds = (open.data ?? []).map((i) => i.id)
        const paid = new Map<string, number>()
        if (openIds.length > 0) {
          const payments = await supabase
            .from("payments")
            .select("invoice_id, amount")
            .eq("tenant_id", tenantId)
            .in("invoice_id", openIds)
            .limit(SUM_LIMIT * 5)
          if (payments.error) return fail("getFinancialSummary", payments.error)
          paymentsTruncated = (payments.data?.length ?? 0) >= SUM_LIMIT * 5
          for (const p of payments.data ?? []) {
            paid.set(p.invoice_id, (paid.get(p.invoice_id) ?? 0) + p.amount)
          }
        }

        const invoiced: Record<string, number> = {}
        const receivedBy: Record<string, number> = {}
        const outstanding: Record<string, number> = {}
        const overdue: Record<string, number> = {}
        for (const i of billed.data ?? []) addTo(invoiced, i.currency, i.total)
        for (const p of received.data ?? []) {
          const currency =
            (p.invoice as { currency: string } | null)?.currency ?? "?"
          addTo(receivedBy, currency, p.amount)
        }
        for (const i of open.data ?? []) {
          const balance = i.total - (paid.get(i.id) ?? 0)
          addTo(outstanding, i.currency, balance)
          if (i.due_date && i.due_date < today)
            addTo(overdue, i.currency, balance)
        }
        return {
          period: {
            from: dayOut(first, ctx),
            to: dayOut(last, ctx),
            invoiced,
            received: receivedBy,
          },
          asOfToday: {
            date: dayOut(today, ctx),
            outstanding,
            overdue,
          },
          truncated:
            paymentsTruncated ||
            (billed.data?.length ?? 0) >= SUM_LIMIT ||
            (received.data?.length ?? 0) >= SUM_LIMIT ||
            (open.data?.length ?? 0) >= SUM_LIMIT,
        }
      },
    }),

    listUnbilledTime: tool({
      description:
        "Horas faturáveis ainda não faturadas (owner/admin), por cliente e/ou projeto.",
      inputSchema: z.object({
        company_id: idInput.optional(),
        project_id: idInput.optional(),
      }),
      execute: async (input) => {
        let query = supabase
          .from("time_entries")
          .select(
            "id, started_at, duration_seconds, rate, note, project:projects!inner(id, name, company_id, company:companies(name))",
          )
          .eq("tenant_id", tenantId)
          .eq("is_billable", true)
          .eq("billed", false)
          .not("duration_seconds", "is", null)
        if (input.project_id) query = query.eq("project_id", input.project_id)
        if (input.company_id)
          query = query.eq("project.company_id", input.company_id)
        const { data, error } = await query
          .order("started_at", { ascending: false })
          .limit(ROW_LIMIT)
        if (error) return fail("listUnbilledTime", error)
        const rows = data ?? []
        type Proj = {
          id: string
          name: string
          company: Named
        } | null
        return {
          entries: rows.map((e) => {
            const project = e.project as unknown as Proj
            const hours =
              Math.round(((e.duration_seconds ?? 0) / 3600) * 100) / 100
            return {
              id: e.id,
              project: project?.name ?? null,
              project_url: project ? copilotUrl("project", project.id) : null,
              client: project?.company?.name ?? null,
              note: e.note,
              hours,
              rate: e.rate,
              started: dateTimeOut(e.started_at, ctx),
            }
          }),
          // Total só das linhas devolvidas (limite de 20): não é o saldo geral.
          shownHours:
            Math.round(
              (rows.reduce((sum, e) => sum + (e.duration_seconds ?? 0), 0) /
                3600) *
                100,
            ) / 100,
          truncated: rows.length >= ROW_LIMIT,
        }
      },
    }),
  }
}
