import type { SupabaseClient } from "@supabase/supabase-js"
import {
  AUTOMATION_LIMITS,
  type AutomationDefinition,
  type AutomationTrigger,
} from "@/lib/ai/automations"
import type { Role } from "@/lib/constants"
import type { Database } from "@/lib/database.types"
import { dbError } from "@/lib/db-error"
import { addDaysIso, todayIso } from "@/lib/format"
import type { AutomationRecord } from "@/server/automations/engine"

type Db = SupabaseClient<Database>

export type AutomationContext = {
  tenantId: string
  userId: string
  role: Role
  client: Db
  now: Date
  timeZone: string
}

const MAX_ROWS = AUTOMATION_LIMITS.simulateMaxRecords

/** Registro aberto há mais que isso deixa de virar sugestão: evita que o
 * mesmo item antigo ocupe o teto diário para sempre. */
const STALE_AFTER_DAYS = 90
const DEFAULT_DAYS = 7

function daysBetween(dateIso: string, today: string): number {
  const target = Date.parse(`${dateIso}T00:00:00Z`)
  const base = Date.parse(`${today}T00:00:00Z`)
  return Math.round((target - base) / 86_400_000)
}

function money(value: number, currency: string): string {
  return `${currency} ${value.toFixed(2)}`
}

type Row = Record<string, unknown> & { id: string }

type QueryChain = {
  eq: (column: string, value: unknown) => QueryChain
  neq: (column: string, value: unknown) => QueryChain
  in: (column: string, values: unknown[]) => QueryChain
  gte: (column: string, value: string) => QueryChain
  lte: (column: string, value: string) => QueryChain
  lt: (column: string, value: string) => QueryChain
  is: (column: string, value: null) => QueryChain
  not: (column: string, operator: string, value: unknown) => QueryChain
  order: (column: string, options?: { ascending?: boolean }) => QueryChain
  limit: (count: number) => QueryChain
}

async function query(
  ctx: AutomationContext,
  table:
    | "invoices"
    | "tasks"
    | "projects"
    | "contracts"
    | "tickets"
    | "leads"
    | "lead_activities"
    | "time_entries",
  build: (q: ReturnType<Db["from"]>) => unknown,
): Promise<Row[]> {
  const builder = ctx.client.from(table).select("*")
  build(builder as unknown as ReturnType<Db["from"]>)
  const { data, error } = await (builder as unknown as PromiseLike<{
    data: Row[] | null
    error: unknown
  }>)
  if (error) {
    dbError(`automation.sources.${table}`, error)
    return []
  }
  return data ?? []
}

export async function collectCandidates(input: {
  trigger: AutomationTrigger
  definition: AutomationDefinition
  ctx: AutomationContext
}): Promise<AutomationRecord[]> {
  const { definition, ctx } = input
  const today = todayIso(ctx.now, ctx.timeZone)
  const days = definition.days ?? DEFAULT_DAYS

  switch (input.trigger) {
    case "invoice.overdue": {
      const rows = await query(ctx, "invoices", (q) =>
        (q as unknown as QueryChain)
          .eq("tenant_id", ctx.tenantId)
          .in("status", [1, 3])
          .is("deleted_at", null)
          .lt("due_date", today)
          .gte("due_date", addDaysIso(today, -STALE_AFTER_DAYS))
          .order("due_date", { ascending: false })
          .limit(MAX_ROWS),
      )
      return rows.map((row) => ({
        entityType: "invoice" as const,
        entityId: row.id,
        values: {
          status: Number(row.status),
          total: Number(row.total ?? 0),
          currency: String(row.currency ?? "BRL"),
          days_overdue: -daysBetween(String(row.due_date), today),
          company_id: (row.company_id as string | null) ?? null,
        },
        facts: [
          `Fatura ${String(row.formatted_number)}, ${money(Number(row.total ?? 0), String(row.currency ?? "BRL"))}, vencida em ${String(row.due_date)}`,
        ],
        url: `/app/faturas/${row.id}`,
      }))
    }

    case "invoice.due_soon": {
      const rows = await query(ctx, "invoices", (q) =>
        (q as unknown as QueryChain)
          .eq("tenant_id", ctx.tenantId)
          .in("status", [1, 3])
          .is("deleted_at", null)
          .gte("due_date", today)
          .lte("due_date", addDaysIso(today, days))
          .order("due_date", { ascending: true })
          .limit(MAX_ROWS),
      )
      return rows.map((row) => ({
        entityType: "invoice" as const,
        entityId: row.id,
        values: {
          status: Number(row.status),
          total: Number(row.total ?? 0),
          currency: String(row.currency ?? "BRL"),
          days_to_due: daysBetween(String(row.due_date), today),
          company_id: (row.company_id as string | null) ?? null,
        },
        facts: [
          `Fatura ${String(row.formatted_number)}, ${money(Number(row.total ?? 0), String(row.currency ?? "BRL"))}, vence em ${String(row.due_date)}`,
        ],
        url: `/app/faturas/${row.id}`,
      }))
    }

    case "task.overdue": {
      const rows = await query(ctx, "tasks", (q) =>
        (q as unknown as QueryChain)
          .eq("tenant_id", ctx.tenantId)
          .neq("status", 5)
          .is("deleted_at", null)
          .lt("due_date", today)
          .gte("due_date", addDaysIso(today, -STALE_AFTER_DAYS))
          .order("due_date", { ascending: false })
          .limit(MAX_ROWS),
      )
      return rows.map((row) => ({
        entityType: "task" as const,
        entityId: row.id,
        values: {
          status: Number(row.status),
          priority: Number(row.priority ?? 2),
          due_date: (row.due_date as string | null) ?? null,
          assignee_id: (row.assignee_id as string | null) ?? null,
          project_id: (row.project_id as string | null) ?? null,
        },
        facts: [
          `Tarefa "${String(row.title)}" venceu em ${String(row.due_date)}`,
        ],
        url: `/app/tarefas/${row.id}`,
      }))
    }

    case "task.created": {
      const rows = await query(ctx, "tasks", (q) =>
        (q as unknown as QueryChain)
          .eq("tenant_id", ctx.tenantId)
          .is("deleted_at", null)
          .gte("created_at", `${today}T00:00:00.000Z`)
          .limit(MAX_ROWS),
      )
      return rows.map((row) => ({
        entityType: "task" as const,
        entityId: row.id,
        values: {
          status: Number(row.status),
          priority: Number(row.priority ?? 2),
          project_id: (row.project_id as string | null) ?? null,
          assignee_id: (row.assignee_id as string | null) ?? null,
        },
        facts: [`Tarefa criada: "${String(row.title)}"`],
        url: `/app/tarefas/${row.id}`,
      }))
    }

    case "project.deadline_near": {
      const rows = await query(ctx, "projects", (q) =>
        (q as unknown as QueryChain)
          .eq("tenant_id", ctx.tenantId)
          .not("deadline", "is", null)
          .is("deleted_at", null)
          .not("status", "in", "(4,5)")
          .gte("deadline", addDaysIso(today, -STALE_AFTER_DAYS))
          .lte("deadline", addDaysIso(today, days))
          .order("deadline", { ascending: true })
          .limit(MAX_ROWS),
      )
      return rows.map((row) => ({
        entityType: "project" as const,
        entityId: row.id,
        values: {
          status: Number(row.status),
          deadline_in_days: daysBetween(String(row.deadline), today),
          company_id: (row.company_id as string | null) ?? null,
        },
        facts: [
          `Projeto "${String(row.name)}" com prazo em ${String(row.deadline)}`,
        ],
        url: `/app/projetos/${row.id}`,
      }))
    }

    case "contract.expiring": {
      const rows = await query(ctx, "contracts", (q) =>
        (q as unknown as QueryChain)
          .eq("tenant_id", ctx.tenantId)
          .eq("status", 1)
          .is("deleted_at", null)
          .gte("end_date", addDaysIso(today, -STALE_AFTER_DAYS))
          .lte("end_date", addDaysIso(today, days))
          .order("end_date", { ascending: true })
          .limit(MAX_ROWS),
      )
      return rows.map((row) => ({
        entityType: "contract" as const,
        entityId: row.id,
        values: {
          status: Number(row.status),
          expires_in_days: daysBetween(String(row.end_date), today),
          company_id: (row.company_id as string | null) ?? null,
        },
        facts: [
          `Contrato "${String(row.title)}" termina em ${String(row.end_date)}`,
        ],
        url: `/app/contratos/${row.id}`,
      }))
    }

    case "lead.stalled": {
      const cutoff = new Date(
        ctx.now.getTime() - days * 86_400_000,
      ).toISOString()
      const rows = await query(ctx, "lead_activities", (q) =>
        (q as unknown as QueryChain)
          .eq("tenant_id", ctx.tenantId)
          .is("next_step_done_at", null)
          .lt("next_step_at", cutoff)
          .order("next_step_at", { ascending: false })
          .limit(MAX_ROWS),
      )
      const leadsSeen = new Set<string>()
      const pending: { leadId: string; nextStepAt: string }[] = []
      for (const row of rows) {
        const leadId = String(row.lead_id)
        if (leadsSeen.has(leadId)) continue
        leadsSeen.add(leadId)
        pending.push({ leadId, nextStepAt: String(row.next_step_at) })
      }
      if (pending.length === 0) return []
      const leadRows = await query(ctx, "leads", (q) =>
        (q as unknown as QueryChain).eq("tenant_id", ctx.tenantId).in(
          "id",
          pending.map((p) => p.leadId),
        ),
      )
      const leadsById = new Map(leadRows.map((lead) => [lead.id, lead]))
      return pending.map(({ leadId, nextStepAt }) => {
        const lead = leadsById.get(leadId)
        return {
          entityType: "lead" as const,
          entityId: leadId,
          values: {
            status_id: (lead?.status_id as string | null) ?? null,
            days_without_next_step: Math.floor(
              (ctx.now.getTime() - Date.parse(nextStepAt)) / 86_400_000,
            ),
            assignee_id: (lead?.assignee_id as string | null) ?? null,
            source_id: (lead?.source_id as string | null) ?? null,
          },
          facts: [
            `Lead "${String(lead?.name ?? leadId)}" com próximo passo atrasado desde ${nextStepAt}`,
          ],
          url: `/app/leads/${leadId}`,
        }
      })
    }

    case "ticket.idle": {
      const cutoff = new Date(
        ctx.now.getTime() - days * 86_400_000,
      ).toISOString()
      const rows = await query(ctx, "tickets", (q) =>
        (q as unknown as QueryChain)
          .eq("tenant_id", ctx.tenantId)
          .not("status", "in", "(4,5,6)")
          .is("deleted_at", null)
          .lt("updated_at", cutoff)
          .order("updated_at", { ascending: false })
          .limit(MAX_ROWS),
      )
      return rows.map((row) => ({
        entityType: "ticket" as const,
        entityId: row.id,
        values: {
          status: Number(row.status),
          priority: Number(row.priority ?? 2),
          days_without_update: Math.floor(
            (ctx.now.getTime() - Date.parse(String(row.updated_at))) /
              86_400_000,
          ),
          assignee_id: (row.assignee_id as string | null) ?? null,
          company_id: (row.company_id as string | null) ?? null,
        },
        facts: [
          `Ticket "${String(row.subject)}" sem atualização desde ${String(row.updated_at)}`,
        ],
        url: `/app/tickets/${row.id}`,
      }))
    }

    case "time.unbilled": {
      const rows = await query(ctx, "time_entries", (q) =>
        (q as unknown as QueryChain)
          .eq("tenant_id", ctx.tenantId)
          .eq("is_billable", true)
          .eq("billed", false)
          .not("ended_at", "is", null)
          .limit(MAX_ROWS),
      )
      const byProject = new Map<string, number>()
      for (const row of rows) {
        const projectId = String(row.project_id)
        const seconds = Number(row.duration_seconds ?? 0)
        byProject.set(projectId, (byProject.get(projectId) ?? 0) + seconds)
      }
      return [...byProject.entries()].map(([projectId, seconds]) => ({
        entityType: "time" as const,
        entityId: projectId,
        values: {
          is_billable: true,
          hours: Math.round((seconds / 3600) * 100) / 100,
          user_id: null,
          project_id: projectId,
        },
        facts: [
          `${Math.round((seconds / 3600) * 100) / 100} horas faturáveis não faturadas no projeto`,
        ],
        url: `/app/timesheet?project=${projectId}`,
      }))
    }

    case "daily.scan": {
      const rows = await query(ctx, "time_entries", (q) =>
        (q as unknown as QueryChain)
          .eq("tenant_id", ctx.tenantId)
          .eq("is_billable", true)
          .eq("billed", false)
          .not("ended_at", "is", null)
          .limit(MAX_ROWS),
      )
      const hours = rows.reduce(
        (total, row) => total + Number(row.duration_seconds ?? 0) / 3600,
        0,
      )
      const rounded = Math.round(hours * 100) / 100
      return [
        {
          entityType: "time",
          entityId: ctx.tenantId,
          values: { count: rows.length, sum_hours: rounded },
          facts: [
            `${rows.length} apontamentos e ${rounded} horas não faturadas`,
          ],
          url: "/app/timesheet",
        },
      ]
    }

    default:
      return []
  }
}
