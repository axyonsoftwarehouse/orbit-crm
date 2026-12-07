import { getTranslations } from "next-intl/server"
import { TimeEntriesTable } from "@/components/app/time-entries-table"
import { ExportButton } from "@/components/app/export-button"
import { getUser, getMemberships } from "@/lib/auth"
import { getActiveTenant } from "@/lib/tenant"
import { parsePage } from "@/lib/pagination"
import { listProjects } from "@/server/queries/projects"
import { listTasks } from "@/server/queries/tasks"
import { getRunningEntry } from "@/server/queries/time"
import { ManualEntryDialog } from "./manual-entry-dialog"
import { TimerWidget } from "./timer-widget"

export default async function TimesheetPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>
}) {
  const { page: pageParam } = await searchParams
  const page = parsePage(pageParam)
  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  if (!active) return null

  const [t, user] = await Promise.all([
    getTranslations("operations.timesheet"),
    getUser(),
  ])
  const [projects, tasks, running] = await Promise.all([
    listProjects(active.tenantId),
    listTasks(active.tenantId),
    user ? getRunningEntry(active.tenantId, user.id) : Promise.resolve(null),
  ])

  const projectOptions = projects.map((project) => ({
    id: project.id,
    name: project.name,
  }))
  const taskOptions = tasks.map((task) => ({
    id: task.id,
    name: task.name,
    project_id: task.project?.id ?? "",
  }))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
          <ExportButton href="/app/exportar/timesheet" />
          <ManualEntryDialog projects={projectOptions} tasks={taskOptions} />
        </div>
      </div>

      <TimerWidget
        running={running}
        projects={projectOptions}
        tasks={taskOptions}
      />

      <TimeEntriesTable
        tenantId={active.tenantId}
        showUser
        page={page}
        paginationBasePath="/app/timesheet"
      />
    </div>
  )
}
