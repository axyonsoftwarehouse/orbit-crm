import { tool, type ToolSet } from "ai"
import { z } from "zod"
import {
  INVOICE_STATUSES,
  MILESTONE_STATUSES,
  PROJECT_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from "@/lib/constants"
import { APP_TIME_ZONE, todayIso } from "@/lib/format"
import { sanitizeSearchTerm } from "@/lib/search"
import { addDaysIso, startOfDayUtc, todayInZone } from "@/lib/timezone"
import { formatBrandKitForPrompt } from "@/lib/validations/brand-kit"
import { getCachedBriefing } from "@/server/queries/assistant-briefings"
import { listOpenNextSteps } from "@/server/queries/lead-next-steps"
import { limitBriefingForRole } from "../tenant/briefing"
import { collectTodaySignals } from "../tenant/signals"
import { failTool as fail, label, noInput, ROW_LIMIT } from "../common"
import { searchKb } from "../kb-search"
import {
  DAY_INPUT_PATTERN,
  dateTimeOut,
  dayOut,
  profileNames,
  resolveDay,
  type CopilotContext,
} from "./context"
import { copilotUrl } from "./links"

const SEARCH_LIMIT = 5
const COUNT_LIMIT = 1000
const EXCERPT_CHARS = 600
const FULL_NAME = (first: string, last: string | null) =>
  [first, last].filter(Boolean).join(" ")

const dayInput = z
  .string()
  .regex(DAY_INPUT_PATTERN)
  .describe('"hoje" ou data AAAA-MM-DD')
const idInput = z.string().uuid()

function clip(text: string | null, size = EXCERPT_CHARS) {
  if (!text) return null
  return text.length > size ? `${text.slice(0, size)}…` : text
}

type Named = { name: string } | null

export function buildCopilotReadTools(ctx: CopilotContext): ToolSet {
  const { supabase, tenantId, userId, role, prefs } = ctx
  const tz = prefs.timeZone
  const isManager = role !== "member"

  return {
    getToday: tool({
      description:
        "Resumo do dia (o mesmo cartão Hoje): itens que pedem atenção hoje, com link. Use para 'o que preciso fazer hoje?'.",
      inputSchema: noInput,
      execute: async () => {
        // O Hoje fecha o dia no fuso do app (cache e sinais usam a mesma data).
        const today = todayIso(new Date(), APP_TIME_ZONE)
        const cached = await getCachedBriefing({
          tenantId,
          userId,
          date: today,
          client: supabase,
        })
        if (cached) {
          const briefing = limitBriefingForRole(cached.payload, role)
          return {
            date: today,
            summary: briefing.summary,
            items: briefing.items.map((item) => ({
              kind: item.kind,
              title: item.title,
              facts: item.facts,
              why: item.why,
              nextStep: item.nextStep,
              url: item.url,
            })),
          }
        }
        const signals = await collectTodaySignals({
          supabase,
          tenantId,
          userId,
          role,
          today,
        })
        return {
          date: today,
          summary: null,
          items: signals.map((s) => ({
            kind: s.kind,
            title: s.title,
            facts: s.facts,
            url: s.url,
          })),
        }
      },
    }),

    searchAll: tool({
      description:
        "Busca por nome em clientes, contatos, leads e projetos (até 5 de cada tipo).",
      inputSchema: z.object({ query: z.string().min(2).max(80) }),
      execute: async ({ query }) => {
        const term = sanitizeSearchTerm(query)
        if (term.length < 2) {
          return { companies: [], contacts: [], leads: [], projects: [] }
        }
        const like = `%${term}%`
        const [companies, contacts, leads, projects] = await Promise.all([
          supabase
            .from("companies")
            .select("id, name")
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
            .ilike("name", like)
            .limit(SEARCH_LIMIT),
          supabase
            .from("contacts")
            .select("id, first_name, last_name, email, company_id")
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
            .or(
              `first_name.ilike.${like},last_name.ilike.${like},email.ilike.${like}`,
            )
            .limit(SEARCH_LIMIT),
          supabase
            .from("leads")
            .select("id, name, company")
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
            .or(`name.ilike.${like},company.ilike.${like}`)
            .limit(SEARCH_LIMIT),
          supabase
            .from("projects")
            .select("id, name, status")
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
            .ilike("name", like)
            .limit(SEARCH_LIMIT),
        ])
        for (const result of [companies, contacts, leads, projects]) {
          if (result.error) return fail("searchAll", result.error)
        }
        return {
          companies: (companies.data ?? []).map((c) => ({
            ...c,
            url: copilotUrl("company", c.id),
          })),
          contacts: (contacts.data ?? []).map((c) => ({
            id: c.id,
            name: FULL_NAME(c.first_name, c.last_name),
            email: c.email,
            company_id: c.company_id,
            url: copilotUrl("company", c.company_id),
          })),
          leads: (leads.data ?? []).map((l) => ({
            ...l,
            url: copilotUrl("lead", l.id),
          })),
          projects: (projects.data ?? []).map((p) => ({
            ...p,
            status: label(PROJECT_STATUSES, p.status),
            url: copilotUrl("project", p.id),
          })),
        }
      },
    }),

    getCompany360: tool({
      description:
        "Visão completa de um cliente: dados, contatos, projetos, tickets abertos e (owner/admin) faturas abertas.",
      inputSchema: z.object({ company_id: idInput }),
      execute: async ({ company_id }) => {
        const [company, contacts, projects, tickets, invoices] =
          await Promise.all([
            supabase
              .from("companies")
              .select("id, name, website, phone, city, state, country, notes")
              .eq("tenant_id", tenantId)
              .eq("id", company_id)
              .is("deleted_at", null)
              .maybeSingle(),
            supabase
              .from("contacts")
              .select("id, first_name, last_name, title, email, phone")
              .eq("tenant_id", tenantId)
              .eq("company_id", company_id)
              .is("deleted_at", null)
              .limit(ROW_LIMIT),
            supabase
              .from("projects")
              .select("id, name, status, deadline")
              .eq("tenant_id", tenantId)
              .eq("company_id", company_id)
              .is("deleted_at", null)
              .order("created_at", { ascending: false })
              .limit(ROW_LIMIT),
            supabase
              .from("tickets")
              .select("id, formatted_number, subject, status, priority")
              .eq("tenant_id", tenantId)
              .eq("company_id", company_id)
              .in("status", [1, 2, 3])
              .is("deleted_at", null)
              .order("created_at", { ascending: false })
              .limit(ROW_LIMIT),
            isManager
              ? supabase
                  .from("invoices")
                  .select(
                    "id, formatted_number, status, total, currency, due_date",
                  )
                  .eq("tenant_id", tenantId)
                  .eq("company_id", company_id)
                  .in("status", [1, 3])
                  .is("deleted_at", null)
                  .order("due_date", { ascending: true })
                  .limit(ROW_LIMIT)
              : Promise.resolve({ data: [], error: null }),
          ])
        for (const result of [company, contacts, projects, tickets, invoices]) {
          if (result.error) return fail("getCompany360", result.error)
        }
        if (!company.data) return { company: null }
        return {
          company: { ...company.data, url: copilotUrl("company", company_id) },
          contacts: (contacts.data ?? []).map((c) => ({
            id: c.id,
            name: FULL_NAME(c.first_name, c.last_name),
            title: c.title,
            email: c.email,
            phone: c.phone,
          })),
          projects: (projects.data ?? []).map((p) => ({
            id: p.id,
            name: p.name,
            status: label(PROJECT_STATUSES, p.status),
            deadline: dayOut(p.deadline, ctx),
            url: copilotUrl("project", p.id),
          })),
          openTickets: (tickets.data ?? []).map((t) => ({
            id: t.id,
            number: t.formatted_number,
            subject: t.subject,
            status: label(TICKET_STATUSES, t.status),
            priority: label(TICKET_PRIORITIES, t.priority),
            url: copilotUrl("ticket", t.id),
          })),
          ...(isManager && {
            openInvoices: (invoices.data ?? []).map((i) => ({
              id: i.id,
              number: i.formatted_number,
              status: label(INVOICE_STATUSES, i.status),
              total: i.total,
              currency: i.currency,
              due: dayOut(i.due_date, ctx),
              url: copilotUrl("invoice", i.id),
            })),
          }),
        }
      },
    }),

    listLeads: tool({
      description:
        "Lista leads. Filtros: etapa (status_id), responsável (assignee_id), texto, perdidos, parados há N dias (sem atualização), sem próximo passo em aberto. Por padrão, só leads não perdidos.",
      inputSchema: z.object({
        status_id: idInput.optional(),
        assignee_id: idInput.optional(),
        query: z.string().max(80).optional(),
        lost: z.boolean().optional(),
        stale_days: z.number().int().min(1).max(365).optional(),
        no_next_step: z.boolean().optional(),
      }),
      execute: async (input) => {
        let query = supabase
          .from("leads")
          .select(
            "id, name, company, email, value, lost, converted_at, updated_at, assignee_id, status:lead_statuses(name), source:lead_sources(name)",
          )
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
          .eq("lost", input.lost ?? false)
        if (input.status_id) query = query.eq("status_id", input.status_id)
        if (input.assignee_id)
          query = query.eq("assignee_id", input.assignee_id)
        const term = sanitizeSearchTerm(input.query ?? "")
        if (term) {
          query = query.or(
            `name.ilike.%${term}%,company.ilike.%${term}%,email.ilike.%${term}%`,
          )
        }
        if (input.stale_days) {
          const limit = startOfDayUtc(
            addDaysIso(todayInZone(tz), -input.stale_days),
            tz,
          )
          query = query
            .is("converted_at", null)
            .lt("updated_at", limit.toISOString())
        }
        // "Sem próximo passo" é filtrado depois; busca mais linhas para sobrar 20.
        const fetchLimit = input.no_next_step ? COUNT_LIMIT / 10 : ROW_LIMIT
        const { data, error } = await query
          .order("updated_at", { ascending: false })
          .limit(fetchLimit)
        if (error) return fail("listLeads", error)

        let rows = data ?? []
        if (input.no_next_step && rows.length > 0) {
          const steps = await supabase
            .from("lead_activities")
            .select("lead_id")
            .eq("tenant_id", tenantId)
            .in(
              "lead_id",
              rows.map((r) => r.id),
            )
            .not("next_step_at", "is", null)
            .is("next_step_done_at", null)
          if (steps.error) return fail("listLeads", steps.error)
          const withStep = new Set((steps.data ?? []).map((s) => s.lead_id))
          rows = rows.filter((r) => !withStep.has(r.id))
        }
        rows = rows.slice(0, ROW_LIMIT)

        const names = await profileNames(
          ctx,
          rows.map((r) => r.assignee_id),
        )
        return {
          leads: rows.map((l) => ({
            id: l.id,
            name: l.name,
            company: l.company,
            email: l.email,
            value: l.value,
            lost: l.lost,
            stage: (l.status as Named)?.name ?? null,
            source: (l.source as Named)?.name ?? null,
            assignee: l.assignee_id ? (names.get(l.assignee_id) ?? null) : null,
            updated: dateTimeOut(l.updated_at, ctx),
            url: copilotUrl("lead", l.id),
          })),
        }
      },
    }),

    getLead: tool({
      description:
        "Um lead: dados, atividades recentes e o próximo passo em aberto.",
      inputSchema: z.object({ lead_id: idInput }),
      execute: async ({ lead_id }) => {
        const [lead, activities, nextStep] = await Promise.all([
          supabase
            .from("leads")
            .select(
              "id, name, title, company, email, phone, website, city, state, country, value, description, lost, converted_at, created_at, updated_at, assignee_id, status:lead_statuses(name), source:lead_sources(name)",
            )
            .eq("tenant_id", tenantId)
            .eq("id", lead_id)
            .is("deleted_at", null)
            .maybeSingle(),
          supabase
            .from("lead_activities")
            .select("id, type, description, created_at, author_id")
            .eq("tenant_id", tenantId)
            .eq("lead_id", lead_id)
            .order("created_at", { ascending: false })
            .limit(ROW_LIMIT),
          supabase
            .from("lead_activities")
            .select("id, type, next_step_at, next_step_note")
            .eq("tenant_id", tenantId)
            .eq("lead_id", lead_id)
            .not("next_step_at", "is", null)
            .is("next_step_done_at", null)
            .order("next_step_at", { ascending: true })
            .limit(1),
        ])
        for (const result of [lead, activities, nextStep]) {
          if (result.error) return fail("getLead", result.error)
        }
        if (!lead.data) return { lead: null }
        const { status, source, assignee_id, ...rest } = lead.data
        const names = await profileNames(ctx, [
          assignee_id,
          ...(activities.data ?? []).map((a) => a.author_id),
        ])
        const step = nextStep.data?.[0]
        return {
          lead: {
            ...rest,
            stage: (status as Named)?.name ?? null,
            source: (source as Named)?.name ?? null,
            assignee: assignee_id ? (names.get(assignee_id) ?? null) : null,
            created: dateTimeOut(rest.created_at, ctx),
            updated: dateTimeOut(rest.updated_at, ctx),
            url: copilotUrl("lead", lead_id),
          },
          activities: (activities.data ?? []).map((a) => ({
            id: a.id,
            type: a.type,
            description: clip(a.description),
            author: a.author_id ? (names.get(a.author_id) ?? null) : null,
            at: dateTimeOut(a.created_at, ctx),
          })),
          nextStep: step
            ? {
                id: step.id,
                type: step.type,
                note: step.next_step_note,
                at: dateTimeOut(step.next_step_at, ctx),
              }
            : null,
        }
      },
    }),

    listLeadOptions: tool({
      description:
        "Etapas do funil, origens de lead e membros da equipe, com ids (necessários para filtrar e para propor ações).",
      inputSchema: noInput,
      execute: async () => {
        const [stages, sources, members] = await Promise.all([
          supabase
            .from("lead_statuses")
            .select("id, name, position, is_won, is_lost")
            .eq("tenant_id", tenantId)
            .order("position", { ascending: true })
            .limit(ROW_LIMIT),
          supabase
            .from("lead_sources")
            .select("id, name")
            .eq("tenant_id", tenantId)
            .order("name", { ascending: true })
            .limit(ROW_LIMIT),
          supabase
            .from("memberships")
            .select("user_id, role, profile:profiles(full_name)")
            .eq("tenant_id", tenantId)
            .eq("status", "active")
            .limit(ROW_LIMIT),
        ])
        for (const result of [stages, sources, members]) {
          if (result.error) return fail("listLeadOptions", result.error)
        }
        return {
          stages: (stages.data ?? []).map((s) => ({
            id: s.id,
            name: s.name,
            won: s.is_won,
            lost: s.is_lost,
          })),
          sources: sources.data ?? [],
          members: (members.data ?? []).map((m) => ({
            id: m.user_id,
            name:
              (m.profile as { full_name: string | null } | null)?.full_name ??
              null,
            role: m.role,
          })),
        }
      },
    }),

    listProjects: tool({
      description:
        "Lista projetos. Filtros: status (1 não iniciado, 2 em andamento, 3 em espera, 4 concluído, 5 cancelado), cliente, texto e prazo até uma data.",
      inputSchema: z.object({
        status: z.number().int().min(1).max(5).optional(),
        company_id: idInput.optional(),
        query: z.string().max(80).optional(),
        deadline_until: dayInput.optional(),
      }),
      execute: async (input) => {
        let query = supabase
          .from("projects")
          .select(
            "id, name, status, start_date, deadline, progress, company:companies(name)",
          )
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
        if (input.status) query = query.eq("status", input.status)
        if (input.company_id) query = query.eq("company_id", input.company_id)
        const term = sanitizeSearchTerm(input.query ?? "")
        if (term) query = query.ilike("name", `%${term}%`)
        if (input.deadline_until) {
          query = query
            .not("deadline", "is", null)
            .lte("deadline", resolveDay(input.deadline_until, ctx))
        }
        const { data, error } = await query
          .order("deadline", { ascending: true, nullsFirst: false })
          .limit(ROW_LIMIT)
        if (error) return fail("listProjects", error)
        return {
          projects: (data ?? []).map((p) => ({
            id: p.id,
            name: p.name,
            status: label(PROJECT_STATUSES, p.status),
            client: (p.company as Named)?.name ?? null,
            start: dayOut(p.start_date, ctx),
            deadline: dayOut(p.deadline, ctx),
            progress: p.progress,
            url: copilotUrl("project", p.id),
          })),
        }
      },
    }),

    getProjectStatus: tool({
      description:
        "Situação de um projeto: status, prazo, tarefas por status (e quantas atrasadas) e marcos.",
      inputSchema: z.object({ project_id: idInput }),
      execute: async ({ project_id }) => {
        const [project, tasks, milestones] = await Promise.all([
          supabase
            .from("projects")
            .select(
              "id, name, status, start_date, deadline, progress, company:companies(name)",
            )
            .eq("tenant_id", tenantId)
            .eq("id", project_id)
            .is("deleted_at", null)
            .maybeSingle(),
          supabase
            .from("tasks")
            .select("status, due_date")
            .eq("tenant_id", tenantId)
            .eq("project_id", project_id)
            .is("deleted_at", null)
            .limit(COUNT_LIMIT),
          supabase
            .from("milestones")
            .select("id, name, status, due_date")
            .eq("tenant_id", tenantId)
            .eq("project_id", project_id)
            .is("deleted_at", null)
            .order("position", { ascending: true })
            .limit(ROW_LIMIT),
        ])
        for (const result of [project, tasks, milestones]) {
          if (result.error) return fail("getProjectStatus", result.error)
        }
        if (!project.data) return { project: null }
        const today = todayInZone(tz)
        const byStatus = new Map<number, number>()
        let overdue = 0
        for (const t of tasks.data ?? []) {
          byStatus.set(t.status, (byStatus.get(t.status) ?? 0) + 1)
          if (t.status !== 5 && t.due_date && t.due_date < today) overdue += 1
        }
        const p = project.data
        return {
          project: {
            id: p.id,
            name: p.name,
            status: label(PROJECT_STATUSES, p.status),
            client: (p.company as Named)?.name ?? null,
            start: dayOut(p.start_date, ctx),
            deadline: dayOut(p.deadline, ctx),
            progress: p.progress,
            url: copilotUrl("project", p.id),
          },
          tasksByStatus: [...byStatus].map(([status, count]) => ({
            status: label(TASK_STATUSES, status),
            count,
          })),
          overdueTasks: overdue,
          milestones: (milestones.data ?? []).map((m) => ({
            id: m.id,
            name: m.name,
            status: label(MILESTONE_STATUSES, m.status),
            due: dayOut(m.due_date, ctx),
          })),
        }
      },
    }),

    listTasks: tool({
      description:
        'Lista tarefas. Por padrão, as MINHAS tarefas não concluídas. assignee: "me" (padrão), "all" ou o id de um membro. status: 1 não iniciada, 2 aguardando retorno, 3 em teste, 4 em andamento, 5 concluída.',
      inputSchema: z.object({
        assignee: z.union([z.enum(["me", "all"]), idInput]).optional(),
        status: z.number().int().min(1).max(5).optional(),
        project_id: idInput.optional(),
        due_until: dayInput.optional(),
      }),
      execute: async (input) => {
        const assignee = input.assignee ?? "me"
        let query = supabase
          .from("tasks")
          .select(
            "id, name, status, priority, due_date, assignee_id, project:projects(name)",
          )
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
        if (assignee !== "all") {
          query = query.eq("assignee_id", assignee === "me" ? userId : assignee)
        }
        query = input.status
          ? query.eq("status", input.status)
          : query.neq("status", 5)
        if (input.project_id) query = query.eq("project_id", input.project_id)
        if (input.due_until) {
          query = query
            .not("due_date", "is", null)
            .lte("due_date", resolveDay(input.due_until, ctx))
        }
        const { data, error } = await query
          .order("due_date", { ascending: true, nullsFirst: false })
          .limit(ROW_LIMIT)
        if (error) return fail("listTasks", error)
        const names = await profileNames(
          ctx,
          (data ?? []).map((t) => t.assignee_id),
        )
        return {
          tasks: (data ?? []).map((t) => ({
            id: t.id,
            name: t.name,
            status: label(TASK_STATUSES, t.status),
            priority: label(TASK_PRIORITIES, t.priority),
            due: dayOut(t.due_date, ctx),
            project: (t.project as Named)?.name ?? null,
            assignee: t.assignee_id ? (names.get(t.assignee_id) ?? null) : null,
            url: copilotUrl("task", t.id),
          })),
        }
      },
    }),

    getCalendar: tool({
      description:
        "Agenda: eventos do calendário e próximos passos de leads em aberto num período (padrão: próximos 7 dias a partir de hoje). Datas no fuso da pessoa.",
      inputSchema: z.object({
        from: dayInput.optional(),
        to: dayInput.optional().describe("Último dia, inclusive"),
      }),
      execute: async ({ from, to }) => {
        const first = resolveDay(from ?? "hoje", ctx)
        const lastExclusive = to
          ? addDaysIso(resolveDay(to, ctx), 1)
          : addDaysIso(first, 7)
        const fromIso = startOfDayUtc(first, tz).toISOString()
        const untilIso = startOfDayUtc(lastExclusive, tz).toISOString()

        const [events, steps] = await Promise.all([
          supabase
            .from("calendar_events")
            .select("id, title, description, start_at, end_at")
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
            .gte("start_at", fromIso)
            .lt("start_at", untilIso)
            .order("start_at", { ascending: true })
            .limit(ROW_LIMIT),
          listOpenNextSteps(tenantId, { fromIso, untilIso, client: supabase }),
        ])
        if (events.error) return fail("getCalendar", events.error)
        return {
          period: { from: first, until: addDaysIso(lastExclusive, -1) },
          events: (events.data ?? []).map((e) => ({
            id: e.id,
            title: e.title,
            description: clip(e.description),
            start: dateTimeOut(e.start_at, ctx),
            end: dateTimeOut(e.end_at, ctx),
            url: copilotUrl("calendar"),
          })),
          leadNextSteps: steps.slice(0, ROW_LIMIT).map((s) => ({
            lead_id: s.lead_id,
            lead: s.lead_name,
            type: s.type,
            note: s.next_step_note,
            at: dateTimeOut(s.next_step_at, ctx),
            url: copilotUrl("lead", s.lead_id),
          })),
        }
      },
    }),

    listTickets: tool({
      description:
        "Lista tickets de suporte. Filtros: status (1 aberto, 2 pendente, 3 em andamento, 4 resolvido, 5 fechado, 6 cancelado), prioridade (1 baixa a 4 crítica), responsável, cliente.",
      inputSchema: z.object({
        status: z.number().int().min(1).max(6).optional(),
        priority: z.number().int().min(1).max(4).optional(),
        assignee_id: idInput.optional(),
        company_id: idInput.optional(),
      }),
      execute: async (input) => {
        let query = supabase
          .from("tickets")
          .select(
            "id, formatted_number, subject, status, priority, assignee_id, created_at, company:companies(name)",
          )
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
        if (input.status) query = query.eq("status", input.status)
        if (input.priority) query = query.eq("priority", input.priority)
        if (input.assignee_id)
          query = query.eq("assignee_id", input.assignee_id)
        if (input.company_id) query = query.eq("company_id", input.company_id)
        const { data, error } = await query
          .order("created_at", { ascending: false })
          .limit(ROW_LIMIT)
        if (error) return fail("listTickets", error)
        const names = await profileNames(
          ctx,
          (data ?? []).map((t) => t.assignee_id),
        )
        return {
          tickets: (data ?? []).map((t) => ({
            id: t.id,
            number: t.formatted_number,
            subject: t.subject,
            status: label(TICKET_STATUSES, t.status),
            priority: label(TICKET_PRIORITIES, t.priority),
            client: (t.company as Named)?.name ?? null,
            assignee: t.assignee_id ? (names.get(t.assignee_id) ?? null) : null,
            created: dateTimeOut(t.created_at, ctx),
            url: copilotUrl("ticket", t.id),
          })),
        }
      },
    }),

    searchKnowledgeBase: tool({
      description:
        "Busca artigos publicados da base de conhecimento e perguntas frequentes por palavra-chave.",
      inputSchema: z.object({ query: z.string().min(2).max(80) }),
      execute: async ({ query }) => {
        const result = await searchKb(supabase, tenantId, query)
        if (!result.ok) return fail("searchKnowledgeBase", result.error)
        return {
          articles: result.articles.map((a) => ({
            id: a.id,
            title: a.title,
            content: clip(a.content ?? a.excerpt),
            url: copilotUrl("kb", a.id),
          })),
          faqs: result.faqs.map((f) => ({
            question: f.question,
            answer: clip(f.answer),
          })),
        }
      },
    }),

    getClientBrandKit: tool({
      description:
        "Lê o Kit de Marca (cores, tom de voz, estilo visual, público-alvo, diretrizes e se deve seguir o padrão), as mídias/referências da biblioteca e as contas sociais conectadas de um cliente. Use antes de propor um post social ou campanha.",
      inputSchema: z.object({ company_id: idInput }),
      execute: async ({ company_id }) => {
        const [company, kit, assets, accounts] = await Promise.all([
          supabase
            .from("companies")
            .select("id, name")
            .eq("tenant_id", tenantId)
            .eq("id", company_id)
            .is("deleted_at", null)
            .maybeSingle(),
          supabase
            .from("company_brand_kits")
            .select(
              "enforce_brand, primary_color, secondary_color, accent_color, tone_of_voice, visual_style, audience, guidelines",
            )
            .eq("tenant_id", tenantId)
            .eq("company_id", company_id)
            .maybeSingle(),
          supabase
            .from("company_brand_assets")
            .select("id, kind, title, note, file_name, mime_type, is_reference")
            .eq("tenant_id", tenantId)
            .eq("company_id", company_id)
            .order("is_reference", { ascending: false })
            .order("created_at", { ascending: false })
            .limit(ROW_LIMIT),
          supabase
            .from("social_accounts")
            .select("id, provider, display_name, company_id")
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
            .or(`company_id.eq.${company_id},company_id.is.null`)
            .order("display_name", { ascending: true })
            .limit(ROW_LIMIT),
        ])

        for (const result of [company, kit, assets, accounts]) {
          if (result.error) return fail("getClientBrandKit", result.error)
        }
        if (!company.data) return { company: null }

        const assetRows = assets.data ?? []
        const brief = formatBrandKitForPrompt(
          kit.data ?? null,
          assetRows.map((a) => ({
            kind: a.kind === "video" ? "video" : "image",
            title: a.title,
            note: a.note,
            is_reference: a.is_reference,
          })),
        )

        return {
          company: {
            id: company.data.id,
            name: company.data.name,
            url: copilotUrl("company", company_id),
          },
          brandKit: kit.data ?? null,
          brandBrief: brief,
          assets: assetRows.map((a) => ({
            id: a.id,
            kind: a.kind,
            title: a.title,
            file_name: a.file_name,
            mime_type: a.mime_type,
            is_reference: a.is_reference,
            note: a.note,
          })),
          socialAccounts: (accounts.data ?? []).map((acc) => ({
            id: acc.id,
            provider: acc.provider,
            display_name: acc.display_name,
            scope: acc.company_id ? "client" : "agency",
          })),
        }
      },
    }),
  }
}
