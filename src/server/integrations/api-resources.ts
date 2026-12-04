import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import {
  PROJECT_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from "@/lib/constants"
import { logger } from "@/lib/logger"
import { checkPlanLimitWith } from "@/server/plan-limits"
import { escapeLike, LEAD_SOURCE_NAME } from "./easyprospect"

/**
 * Recursos da API de integração. Toda consulta filtra pelo tenant do token;
 * nenhum id de tenant vem do pedido. As respostas trazem rótulos (status,
 * prioridade) em vez de números, porque quem consome é um assistente de IA.
 */

type Admin = SupabaseClient

export type ApiResult = { status: number; body: Record<string, unknown> }

export const READ_RESOURCES = ["leads", "tickets", "tasks", "projects"] as const
export const WRITE_RESOURCES = ["leads", "tasks"] as const

const OPEN_TICKET_STATUSES = [1, 2, 3]
const OPEN_PROJECT_STATUSES = [1, 2, 3]
const DONE_TASK_STATUS = 5

function label(map: Record<number, { label: string }>, value: unknown) {
  return map[Number(value)]?.label ?? null
}

function relationName(value: unknown): string | null {
  const row = Array.isArray(value) ? value[0] : value
  return row && typeof row === "object" && "name" in row
    ? String((row as { name: unknown }).name)
    : null
}

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  scope: z.enum(["open", "all"]).default("open"),
  project_id: z.string().uuid().optional(),
})

function dbFailure(context: string, error: { message: string }): ApiResult {
  logger.error(`integrations.api.${context}`, { error: error.message })
  return { status: 500, body: { error: "internal" } }
}

/**
 * Termo de busca seguro para `ilike` e para o filtro `or` do PostgREST, onde
 * vírgula, parênteses e aspas mudam a sintaxe do filtro.
 */
export function searchPattern(q: string | undefined): string | null {
  const clean = q?.replace(/[,()"'*]/g, " ").trim()
  return clean ? `%${escapeLike(clean)}%` : null
}

export async function listResource(
  admin: Admin,
  tenantId: string,
  resource: (typeof READ_RESOURCES)[number],
  params: URLSearchParams,
): Promise<ApiResult> {
  const parsed = listQuery.safeParse(Object.fromEntries(params))
  if (!parsed.success) return { status: 400, body: { error: "invalid_query" } }
  const { q, limit, scope, project_id } = parsed.data
  const like = searchPattern(q)

  if (resource === "leads") {
    let query = admin
      .from("leads")
      .select(
        "id, name, email, phone, company, value, lost, converted_at, created_at, status:lead_statuses(name), source:lead_sources(name)",
      )
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(limit)
    if (scope === "open")
      query = query.is("converted_at", null).eq("lost", false)
    if (like) {
      query = query.or(
        `name.ilike.${like},email.ilike.${like},company.ilike.${like}`,
      )
    }
    const { data, error } = await query
    if (error) return dbFailure("leads", error)
    return {
      status: 200,
      body: {
        leads: (data ?? []).map((lead) => ({
          id: lead.id,
          nome: lead.name,
          email: lead.email,
          telefone: lead.phone,
          empresa: lead.company,
          valor: lead.value,
          status: relationName(lead.status),
          origem: relationName(lead.source),
          perdido: lead.lost,
          convertidoEm: lead.converted_at,
          criadoEm: lead.created_at,
        })),
      },
    }
  }

  if (resource === "tickets") {
    let query = admin
      .from("tickets")
      .select(
        "id, formatted_number, subject, status, priority, source, created_at, company:companies(name)",
      )
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(limit)
    if (scope === "open") query = query.in("status", OPEN_TICKET_STATUSES)
    if (like) query = query.ilike("subject", like)
    const { data, error } = await query
    if (error) return dbFailure("tickets", error)
    return {
      status: 200,
      body: {
        tickets: (data ?? []).map((ticket) => ({
          id: ticket.id,
          numero: ticket.formatted_number,
          assunto: ticket.subject,
          status: label(TICKET_STATUSES, ticket.status),
          prioridade: label(TICKET_PRIORITIES, ticket.priority),
          origem: ticket.source,
          cliente: relationName(ticket.company),
          criadoEm: ticket.created_at,
        })),
      },
    }
  }

  if (resource === "tasks") {
    let query = admin
      .from("tasks")
      .select(
        "id, name, status, priority, due_date, created_at, project:projects(name)",
      )
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .order("due_date", { ascending: true, nullsFirst: false })
      .limit(limit)
    if (scope === "open") query = query.neq("status", DONE_TASK_STATUS)
    if (project_id) query = query.eq("project_id", project_id)
    if (like) query = query.ilike("name", like)
    const { data, error } = await query
    if (error) return dbFailure("tasks", error)
    return {
      status: 200,
      body: {
        tarefas: (data ?? []).map((task) => ({
          id: task.id,
          nome: task.name,
          status: label(TASK_STATUSES, task.status),
          prioridade: label(TASK_PRIORITIES, task.priority),
          prazo: task.due_date,
          projeto: relationName(task.project),
          criadaEm: task.created_at,
        })),
      },
    }
  }

  let query = admin
    .from("projects")
    .select("id, name, status, deadline, company:companies(name)")
    .eq("tenant_id", tenantId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(limit)
  if (scope === "open") query = query.in("status", OPEN_PROJECT_STATUSES)
  if (like) query = query.ilike("name", like)
  const { data, error } = await query
  if (error) return dbFailure("projects", error)
  return {
    status: 200,
    body: {
      projetos: (data ?? []).map((project) => ({
        id: project.id,
        nome: project.name,
        status: label(PROJECT_STATUSES, project.status),
        prazo: project.deadline,
        cliente: relationName(project.company),
      })),
    },
  }
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || null)

export const createLeadSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email()
    .max(200)
    .optional()
    .transform((value) => value || null),
  phone: optionalText(50),
  company: optionalText(200),
  description: optionalText(5_000),
})

export const createTaskSchema = z.object({
  project_id: z.string().uuid(),
  name: z.string().trim().min(1).max(300),
  description: optionalText(5_000),
  due_date: z.iso.date().optional(),
  priority: z.number().int().min(1).max(4).default(2),
})

async function leadSourceId(admin: Admin, tenantId: string) {
  const { data } = await admin
    .from("lead_sources")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("name", LEAD_SOURCE_NAME)
    .maybeSingle()
  return (data?.id as string | undefined) ?? null
}

export async function createResource(
  admin: Admin,
  tenantId: string,
  resource: (typeof WRITE_RESOURCES)[number],
  payload: unknown,
): Promise<ApiResult> {
  if (resource === "leads") {
    const parsed = createLeadSchema.safeParse(payload)
    if (!parsed.success) {
      return { status: 422, body: { error: "invalid_body" } }
    }
    const limit = await checkPlanLimitWith(admin, tenantId, "leads")
    if (!limit.ok) return { status: 409, body: { error: "plan_limit" } }

    const [{ data: status }, sourceId] = await Promise.all([
      admin
        .from("lead_statuses")
        .select("id")
        .eq("tenant_id", tenantId)
        .eq("is_default", true)
        .limit(1)
        .maybeSingle(),
      leadSourceId(admin, tenantId),
    ])
    const { data, error } = await admin
      .from("leads")
      .insert({
        tenant_id: tenantId,
        ...parsed.data,
        status_id: (status?.id as string | undefined) ?? null,
        source_id: sourceId,
      })
      .select("id, name")
      .single()
    if (error || !data)
      return dbFailure("leads.create", error ?? { message: "vazio" })
    return { status: 201, body: { id: data.id, nome: data.name } }
  }

  const parsed = createTaskSchema.safeParse(payload)
  if (!parsed.success) return { status: 422, body: { error: "invalid_body" } }

  const { data: project } = await admin
    .from("projects")
    .select("id, name")
    .eq("tenant_id", tenantId)
    .eq("id", parsed.data.project_id)
    .is("deleted_at", null)
    .maybeSingle()
  if (!project) return { status: 404, body: { error: "project_not_found" } }

  const limit = await checkPlanLimitWith(admin, tenantId, "tasks")
  if (!limit.ok) return { status: 409, body: { error: "plan_limit" } }

  const { data, error } = await admin
    .from("tasks")
    .insert({
      tenant_id: tenantId,
      project_id: project.id,
      name: parsed.data.name,
      description: parsed.data.description,
      due_date: parsed.data.due_date ?? null,
      priority: parsed.data.priority,
      status: 1,
    })
    .select("id, name")
    .single()
  if (error || !data)
    return dbFailure("tasks.create", error ?? { message: "vazio" })
  return {
    status: 201,
    body: { id: data.id, nome: data.name, projeto: project.name },
  }
}
