"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { getLocale, getTranslations } from "next-intl/server"
import { createClient } from "@/lib/supabase/server"
import { getUser } from "@/lib/auth"
import { getActiveMembership } from "@/lib/tenant"
import type { Locale } from "@/i18n/config"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import { checklistItemSchema, taskSchema } from "@/lib/validations/tasks"
import { saveCustomFieldValues } from "@/server/custom-fields"
import { isManager } from "@/server/permissions"
import { dbError } from "@/lib/db-error"
import { insertTask } from "@/server/tasks/insert-task"

export type TaskFormState = { error?: string; success?: string } | undefined

function parseTask(formData: FormData, locale: Locale) {
  return taskSchema.safeParse(
    {
      project_id: formData.get("project_id") || undefined,
      name: formData.get("name"),
      description: formData.get("description") || undefined,
      status: formData.get("status") ?? 1,
      priority: formData.get("priority") ?? 2,
      start_date: formData.get("start_date") || undefined,
      due_date: formData.get("due_date") || undefined,
      assignee_id: formData.get("assignee_id") || undefined,
      milestone_id: formData.get("milestone_id") || undefined,
      billable: formData.get("billable") === "on",
      hourly_rate: formData.get("hourly_rate"),
    },
    { error: zodErrorMap(locale) },
  )
}

export async function createTaskAction(
  _prevState: TaskFormState,
  formData: FormData,
): Promise<TaskFormState> {
  const [t, localeName] = await Promise.all([
    getTranslations("tasks.actions"),
    getLocale(),
  ])
  const locale = localeName as Locale
  const active = await getActiveMembership()
  if (!active) return { error: t("noTenant") }

  const parsed = parseTask(formData, locale)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return {
      error:
        issue?.path[0] === "project_id"
          ? t("selectProject")
          : (issue?.message ?? t("invalidData")),
    }
  }

  const user = await getUser()
  const supabase = await createClient()
  const result = await insertTask(
    supabase,
    active.tenantId,
    user?.id,
    parsed.data,
  )
  if ("error" in result) return result

  await saveCustomFieldValues(
    supabase,
    active.tenantId,
    "task",
    result.id,
    formData,
  )

  return { success: t("created") }
}

export async function updateTaskAction(
  _prevState: TaskFormState,
  formData: FormData,
): Promise<TaskFormState> {
  const [t, localeName] = await Promise.all([
    getTranslations("tasks.actions"),
    getLocale(),
  ])
  const locale = localeName as Locale
  const active = await getActiveMembership()
  if (!active) return { error: t("noTenant") }

  const id = String(formData.get("id") ?? "")
  if (!id) return { error: t("invalidTask") }

  const parsed = parseTask(formData, locale)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return {
      error:
        issue?.path[0] === "project_id"
          ? t("selectProject")
          : (issue?.message ?? t("invalidData")),
    }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from("tasks")
    .update({
      ...parsed.data,
      date_finished: parsed.data.status === 5 ? new Date().toISOString() : null,
    })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  if (error) return dbError("tasks", error)

  await saveCustomFieldValues(supabase, active.tenantId, "task", id, formData)

  revalidatePath("/app/tarefas")
  revalidatePath(`/app/tarefas/${id}`)
  revalidatePath("/app/projetos")
  revalidatePath(`/app/projetos/${parsed.data.project_id}`)
  return { success: t("updated") }
}

export async function deleteTaskAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) redirect("/app")

  const id = String(formData.get("id") ?? "")
  const projectId = String(formData.get("project_id") ?? "")
  const redirectTo = String(formData.get("redirect_to") ?? "/app/tarefas")
  if (!isManager(active.role)) redirect(redirectTo)

  const supabase = await createClient()
  await supabase
    .from("tasks")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  revalidatePath("/app/tarefas")
  revalidatePath("/app/projetos")
  if (projectId) revalidatePath(`/app/projetos/${projectId}`)
  redirect(redirectTo)
}

export async function updateTaskStatusAction(input: {
  id: string
  status: number
}) {
  const active = await getActiveMembership()
  if (!active) return
  if (!input.id || ![1, 2, 3, 4, 5].includes(input.status)) return

  const supabase = await createClient()
  await supabase
    .from("tasks")
    .update({
      status: input.status,
      date_finished: input.status === 5 ? new Date().toISOString() : null,
    })
    .eq("id", input.id)
    .eq("tenant_id", active.tenantId)

  revalidatePath("/app/tarefas")
  revalidatePath(`/app/tarefas/${input.id}`)
}

export async function addChecklistItemAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) return

  const taskId = String(formData.get("task_id") ?? "")
  const parsed = checklistItemSchema.safeParse({ title: formData.get("title") })
  if (!taskId || !parsed.success) return

  const supabase = await createClient()
  await supabase.from("task_checklist_items").insert({
    tenant_id: active.tenantId,
    task_id: taskId,
    title: parsed.data.title,
  })

  revalidatePath(`/app/tarefas/${taskId}`)
}

export async function toggleChecklistItemAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) return

  const id = String(formData.get("id") ?? "")
  const taskId = String(formData.get("task_id") ?? "")
  const done = String(formData.get("done") ?? "0") === "1"
  if (!id || !taskId) return

  const supabase = await createClient()
  await supabase
    .from("task_checklist_items")
    .update({ is_done: done })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  revalidatePath(`/app/tarefas/${taskId}`)
}

export async function deleteChecklistItemAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) return

  const id = String(formData.get("id") ?? "")
  const taskId = String(formData.get("task_id") ?? "")
  if (!id || !taskId) return

  const supabase = await createClient()
  await supabase
    .from("task_checklist_items")
    .delete()
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  revalidatePath(`/app/tarefas/${taskId}`)
}
