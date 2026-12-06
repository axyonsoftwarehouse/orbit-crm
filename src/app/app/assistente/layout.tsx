import { ThreadList } from "@/components/app/copilot/thread-list"
import { listThreads } from "@/server/queries/assistant-threads"
import { requireCopilotContext } from "./context"

const PAGE_SIZE = 50

export default async function AssistenteLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const { supabase, membership, prefs } = await requireCopilotContext()
  const [active, archived] = await Promise.all([
    listThreads(supabase, {
      tenantId: membership.tenantId,
      archived: false,
      limit: PAGE_SIZE,
    }),
    listThreads(supabase, {
      tenantId: membership.tenantId,
      archived: true,
      limit: PAGE_SIZE,
    }),
  ])

  return (
    <div
      data-tour="assistant-header"
      className="flex h-[calc(100svh-8rem)] min-h-96 gap-6"
    >
      <ThreadList
        threads={active.items}
        archivedThreads={archived.items}
        timeZone={prefs.timeZone}
      />
      {children}
    </div>
  )
}
