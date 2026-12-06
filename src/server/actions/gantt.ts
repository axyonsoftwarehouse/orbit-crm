"use server"

import { dbError } from "@/lib/db-error"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { getUser } from "@/lib/auth"
import { getActiveMembership } from "@/lib/tenant"
import { getActionI18n } from "@/lib/i18n/server-action"
import {
  normalizeSchedule,
  wouldCreateCycle,
  type ScheduleDependency,
  type ScheduleTask,
} from "@/lib/gantt"

export type GanttState = { error?: string; success?: string } | undefined

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function isDate(value: string | null | undefined) {
  return value === null || value === undefined || DATE_RE.test(value)
}

async function loadProjectSchedule(
  tenantId: string,
  projectId: string,
): Promise<{ tasks: ScheduleTask[]; dependencies: ScheduleDependency[] }> {
  const supabase = await createClient()
  const { data: tasks } = await supabase
    .from("tasks")
    .select("id, start_date, due_date")
    .eq("tenant_id", tenantId)
    .eq("project_id", projectId)
    .is("deleted_at", null)

  const taskRows = (tasks ?? []) as ScheduleTask[]
  const ids = taskRows.map((task) => task.id)

  let dependencies: ScheduleDependency[] = []
  if (ids.length > 0) {
    const { data } = await supabase
      .from("task_dependencies")
      .select("task_id, depends_on_task_id")
      .eq("tenant_id", tenantId)
      .in("task_id", ids)
    dependencies = (data ?? []) as ScheduleDependency[]
  }

  return { tasks: taskRows, dependencies }
}

export async function updateTaskScheduleAction(input: {
  id: string
  projectId: string
  start_date: string | null
  due_date: string | null
}): Promise<GanttState> {
  const { t } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }
  if (!input.id || !input.projectId) return { error: t("gantt.invalidTask") }
  if (!isDate(input.start_date) || !isDate(input.due_date)) {
    return { error: t("gantt.invalidDates") }
  }
  if (input.start_date && input.due_date && input.start_date > input.due_date) {
    return { error: t("gantt.startAfterEnd") }
  }

  const { tasks, dependencies } = await loadProjectSchedule(
    active.tenantId,
    input.projectId,
  )

  const changes = normalizeSchedule(tasks, dependencies, {
    id: input.id,
    start_date: input.start_date,
    due_date: input.due_date,
  })
  if (changes.length === 0) return { success: t("gantt.scheduleUpdated") }

  const supabase = await createClient()
  for (const change of changes) {
    await supabase
      .from("tasks")
      .update({
        start_date: change.start_date,
        due_date: change.due_date,
      })
      .eq("id", change.id)
      .eq("tenant_id", active.tenantId)
  }

  revalidatePath("/app/tarefas")
  revalidatePath(`/app/projetos/${input.projectId}`)
  return { success: t("gantt.scheduleUpdated") }
}

export async function addTaskDependencyAction(
  _prevState: GanttState,
  formData: FormData,
): Promise<GanttState> {
  const { t } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  const taskId = String(formData.get("task_id") ?? "")
  const dependsOnId = String(formData.get("depends_on_task_id") ?? "")
  const projectId = String(formData.get("project_id") ?? "")
  if (!taskId || !dependsOnId || !projectId) {
    return { error: t("invalidData") }
  }
  if (taskId === dependsOnId) {
    return { error: t("gantt.selfDependency") }
  }

  const { dependencies } = await loadProjectSchedule(active.tenantId, projectId)
  if (wouldCreateCycle(dependencies, taskId, dependsOnId)) {
    return { error: t("gantt.cycleDependency") }
  }

  const user = await getUser()
  const supabase = await createClient()
  const { error } = await supabase.from("task_dependencies").insert({
    tenant_id: active.tenantId,
    task_id: taskId,
    depends_on_task_id: dependsOnId,
    created_by: user?.id,
  })

  if (error) {
    if (error.code === "23505") return { error: t("gantt.duplicateDependency") }
    return dbError("gantt", error, t("operationFailed"))
  }

  revalidatePath(`/app/projetos/${projectId}`)
  return { success: t("gantt.dependencyAdded") }
}

export async function removeTaskDependencyAction(
  formData: FormData,
): Promise<GanttState> {
  const { t } = await getActionI18n()
  const active = await getActiveMembership()
  if (!active) return { error: t("noActiveTenant") }

  const id = String(formData.get("id") ?? "")
  const projectId = String(formData.get("project_id") ?? "")
  if (!id) return { error: t("invalidData") }

  const supabase = await createClient()
  const { error } = await supabase
    .from("task_dependencies")
    .delete()
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  if (error) return dbError("gantt", error, t("operationFailed"))

  if (projectId) revalidatePath(`/app/projetos/${projectId}`)
  return { success: t("gantt.dependencyRemoved") }
}
