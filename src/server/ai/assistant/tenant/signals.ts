import type { SupabaseClient } from "@supabase/supabase-js"
import type { TodaySignalKind } from "@/lib/ai/today"
import type { Role } from "@/lib/constants"
import type { Database } from "@/lib/database.types"
import { addDaysIso, formatDate, formatMoney, todayIso } from "@/lib/format"
import { endOfTodayUtc, formatNextStep } from "@/lib/lead-activity"
import type { Locale } from "@/lib/user-prefs"
import { listOpenNextSteps } from "@/server/queries/lead-next-steps"
import { nextStepPhrases, statusTexts, todayTexts } from "./texts"

export const SIGNAL_LIMIT = 12
export const SIGNAL_ROW_LIMIT = 20

const DUE_SOON_DAYS = 7
const CONTRACT_SOON_DAYS = 30
const TICKET_STALE_DAYS = 3
const DAY_MS = 24 * 60 * 60 * 1000

export type TodaySignal = {
  id: string
  kind: TodaySignalKind
  title: string
  facts: string[]
  severity: number
  url: string
}

type Context = {
  supabase: SupabaseClient<Database>
  tenantId: string
  userId: string
  today: string
  locale?: Locale
  timeZone?: string
}

type TaskRow = {
  id: string
  name: string
  status: number
  priority: number
  due_date: string | null
  project: { name: string } | null
}

type ProjectRow = {
  id: string
  name: string
  status: number
  deadline: string | null
  progress: number
  company: { name: string } | null
}

type InvoiceRow = {
  id: string
  formatted_number: string
  status: number
  total: number
  currency: string
  due_date: string | null
  company: { name: string } | null
}

type ContractRow = {
  id: string
  title: string
  status: number
  value: number | null
  end_date: string | null
}

type TicketRow = {
  id: string
  formatted_number: string
  subject: string
  status: number
  priority: number
  updated_at: string
  assignee_id: string | null
}

/** Dias de `fromIso` até `toIso` (negativo quando `toIso` já passou). */
function daysBetween(fromIso: string, toIso: string) {
  const from = Date.parse(`${fromIso.slice(0, 10)}T00:00:00.000Z`)
  const to = Date.parse(`${toIso.slice(0, 10)}T00:00:00.000Z`)
  return Math.round((to - from) / DAY_MS)
}

async function collectTasks({
  supabase,
  tenantId,
  userId,
  today,
  locale,
  timeZone,
}: Context): Promise<TodaySignal[]> {
  const t = todayTexts(locale)
  const status = statusTexts(locale)
  const { data, error } = await supabase
    .from("tasks")
    .select("id, name, status, priority, due_date, project:projects(name)")
    .eq("tenant_id", tenantId)
    .eq("assignee_id", userId)
    .neq("status", 5)
    .not("due_date", "is", null)
    .lte("due_date", addDaysIso(today, DUE_SOON_DAYS))
    .is("deleted_at", null)
    .order("due_date")
    .limit(SIGNAL_ROW_LIMIT)
  if (error) return []

  return ((data ?? []) as unknown as TaskRow[])
    .map((row): TodaySignal | null => {
      if (!row.due_date) return null
      const days = daysBetween(today, row.due_date)
      const severity =
        days < 0 ? 100 + Math.min(-days, 30) : days === 0 ? 95 : 80 - days
      return {
        id: `task:${row.id}`,
        kind: "task",
        title: t("task", { name: row.name }),
        facts: [
          t("due", { date: formatDate(row.due_date, timeZone, locale) }),
          t("project", { name: row.project?.name ?? "—" }),
          t("status", { label: status("task", row.status) }),
        ],
        severity,
        url: `/app/tarefas/${row.id}`,
      }
    })
    .filter((signal): signal is TodaySignal => signal !== null)
}

async function collectProjects(
  context: Context,
  isManager: boolean,
): Promise<TodaySignal[]> {
  const { supabase, tenantId, userId, today, locale, timeZone } = context
  const t = todayTexts(locale)

  let projectIds: string[] | null = null
  if (!isManager) {
    const { data, error } = await supabase
      .from("project_members")
      .select("project_id")
      .eq("tenant_id", tenantId)
      .eq("user_id", userId)
    if (error) return []
    projectIds = (data ?? []).map((row) => row.project_id)
    if (projectIds.length === 0) return []
  }

  let query = supabase
    .from("projects")
    .select("id, name, status, deadline, progress, company:companies(name)")
    .eq("tenant_id", tenantId)
  if (projectIds) query = query.in("id", projectIds)

  const { data, error } = await query
    .lte("deadline", addDaysIso(today, DUE_SOON_DAYS))
    .not("status", "in", "(4,5)")
    .is("deleted_at", null)
    .order("deadline")
    .limit(SIGNAL_ROW_LIMIT)
  if (error) return []

  return ((data ?? []) as unknown as ProjectRow[])
    .map((row): TodaySignal | null => {
      if (!row.deadline) return null
      const days = daysBetween(today, row.deadline)
      const severity = days < 0 ? 90 + Math.min(-days, 20) : 75 - days
      return {
        id: `project:${row.id}`,
        kind: "project",
        title: t("project", { name: row.name }),
        facts: [
          t("deadline", { date: formatDate(row.deadline, timeZone, locale) }),
          t("progress", { value: String(row.progress) }),
          t("client", { name: row.company?.name ?? "—" }),
        ],
        severity,
        url: `/app/projetos/${row.id}`,
      }
    })
    .filter((signal): signal is TodaySignal => signal !== null)
}

async function collectInvoices({
  supabase,
  tenantId,
  today,
  locale,
  timeZone,
}: Context): Promise<TodaySignal[]> {
  const t = todayTexts(locale)
  const { data, error } = await supabase
    .from("invoices")
    .select(
      "id, formatted_number, status, total, currency, due_date, company:companies(name)",
    )
    .eq("tenant_id", tenantId)
    .in("status", [1, 3])
    .lte("due_date", addDaysIso(today, DUE_SOON_DAYS))
    .is("deleted_at", null)
    .order("due_date")
    .limit(SIGNAL_ROW_LIMIT)
  if (error) return []

  return ((data ?? []) as unknown as InvoiceRow[])
    .map((row): TodaySignal | null => {
      if (!row.due_date) return null
      const days = daysBetween(today, row.due_date)
      const severity = days < 0 ? 98 + Math.min(-days, 20) : 85 - days
      return {
        id: `invoice:${row.id}`,
        kind: "invoice",
        title: t("invoice", { number: row.formatted_number }),
        facts: [
          t("due", { date: formatDate(row.due_date, timeZone, locale) }),
          t("total", { value: formatMoney(row.total, row.currency, locale) }),
          t("client", { name: row.company?.name ?? "—" }),
        ],
        severity,
        url: `/app/faturas/${row.id}`,
      }
    })
    .filter((signal): signal is TodaySignal => signal !== null)
}

async function collectContracts({
  supabase,
  tenantId,
  today,
  locale,
  timeZone,
}: Context): Promise<TodaySignal[]> {
  const t = todayTexts(locale)
  const { data, error } = await supabase
    .from("contracts")
    .select("id, title, status, value, end_date")
    .eq("tenant_id", tenantId)
    .eq("status", 1)
    .gte("end_date", addDaysIso(today, -7))
    .lte("end_date", addDaysIso(today, CONTRACT_SOON_DAYS))
    .is("deleted_at", null)
    .order("end_date")
    .limit(SIGNAL_ROW_LIMIT)
  if (error) return []

  return ((data ?? []) as unknown as ContractRow[])
    .map((row): TodaySignal | null => {
      if (!row.end_date) return null
      const days = daysBetween(today, row.end_date)
      return {
        id: `contract:${row.id}`,
        kind: "contract",
        title: t("contract", { name: row.title }),
        facts: [
          days < 0
            ? t("expired", { date: formatDate(row.end_date, timeZone, locale) })
            : t("ends", { date: formatDate(row.end_date, timeZone, locale) }),
          t("value", { value: formatMoney(row.value, undefined, locale) }),
        ],
        // Vencido é urgente, mas com teto: muitos contratos antigos não podem
        // empurrar as renovações que estão chegando.
        severity:
          days < 0 ? 70 + Math.min(-days, 30) / 2 : 70 - Math.floor(days / 2),
        url: `/app/contratos/${row.id}`,
      }
    })
    .filter((signal): signal is TodaySignal => signal !== null)
}

async function collectLeads(
  { supabase, tenantId, userId, today, locale, timeZone }: Context,
  isManager: boolean,
): Promise<TodaySignal[]> {
  const t = todayTexts(locale)
  const phrases = nextStepPhrases(locale)
  const steps = await listOpenNextSteps(tenantId, {
    untilIso: endOfTodayUtc(new Date(), timeZone),
    client: supabase,
  })

  return steps
    .filter((step) => isManager || step.owner_id === userId)
    .slice(0, SIGNAL_ROW_LIMIT)
    .map((step): TodaySignal => {
      const late = todayIso(new Date(step.next_step_at), timeZone) < today
      return {
        id: `lead:${step.id}`,
        kind: "lead",
        title: t("lead", { name: step.lead_name }),
        facts: [
          t("at", {
            when: formatNextStep(
              step.next_step_at,
              new Date(),
              timeZone,
              locale,
              phrases,
            ),
          }),
          t("note", { note: step.next_step_note ?? t("noNote") }),
        ],
        severity: late ? 88 : 84,
        url: `/app/leads/${step.lead_id}`,
      }
    })
}

async function collectTickets(
  { supabase, tenantId, userId, today, locale, timeZone }: Context,
  isManager: boolean,
): Promise<TodaySignal[]> {
  const t = todayTexts(locale)
  const status = statusTexts(locale)
  let query = supabase
    .from("tickets")
    .select(
      "id, formatted_number, subject, status, priority, updated_at, assignee_id",
    )
    .eq("tenant_id", tenantId)
    .in("status", [1, 2, 3])
    .lt("updated_at", `${addDaysIso(today, -TICKET_STALE_DAYS)}T00:00:00.000Z`)
    .is("deleted_at", null)
  if (!isManager) {
    query = query.or(`assignee_id.eq.${userId},assignee_id.is.null`)
  }

  const { data, error } = await query
    .order("priority", { ascending: false })
    .order("updated_at")
    .limit(SIGNAL_ROW_LIMIT)
  if (error) return []

  return ((data ?? []) as unknown as TicketRow[]).map((row): TodaySignal => ({
    id: `ticket:${row.id}`,
    kind: "ticket",
    title: t("ticket", { number: row.formatted_number, name: row.subject }),
    facts: [
      t("status", { label: status("ticket", row.status) }),
      t("priority", { label: status("ticketPriority", row.priority) }),
      t("stale", { date: formatDate(row.updated_at, timeZone, locale) }),
    ],
    severity: 60 + row.priority,
    url: `/app/tickets/${row.id}`,
  }))
}

/**
 * Coleta os sinais do dia para um usuário do tenant. Usa o client SSR (RLS)
 * e aplica o recorte de papel: finanças só para owner/admin e projetos/tickets
 * de membro restritos ao que ele enxerga. Não escreve nada.
 */
export async function collectTodaySignals(input: {
  supabase: SupabaseClient<Database>
  tenantId: string
  userId: string
  role: Role
  today: string
  locale?: Locale
  timeZone?: string
}): Promise<TodaySignal[]> {
  const context: Context = input
  const isManager = input.role === "owner" || input.role === "admin"

  const [tasks, projects, invoices, contracts, leads, tickets] =
    await Promise.all([
      collectTasks(context),
      collectProjects(context, isManager),
      isManager ? collectInvoices(context) : Promise.resolve([]),
      isManager ? collectContracts(context) : Promise.resolve([]),
      collectLeads(context, isManager),
      collectTickets(context, isManager),
    ])

  return [
    ...tasks,
    ...projects,
    ...invoices,
    ...contracts,
    ...leads,
    ...tickets,
  ]
    .sort((a, b) => b.severity - a.severity)
    .slice(0, SIGNAL_LIMIT)
}
