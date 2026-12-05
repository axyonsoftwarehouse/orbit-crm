"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { addDaysIso, todayInZone } from "@/lib/timezone"
import { cn } from "@/lib/utils"
import {
  archiveThreadAction,
  deleteThreadAction,
  renameThreadAction,
} from "@/server/actions/copilot-threads"
import type { AssistantThreadSummary } from "@/server/queries/assistant-threads"

const BASE_PATH = "/app/assistente"
const NEW_PATH = `${BASE_PATH}/nova`

export type ThreadGroup = {
  label: "Hoje" | "Ontem" | "Últimos 7 dias" | "Mais antigas"
  threads: AssistantThreadSummary[]
}

/**
 * Agrupa as conversas (já ordenadas, mais recentes primeiro) pela data de
 * `updated_at` no fuso da pessoa. Grupos vazios não aparecem.
 */
export function groupThreads(
  threads: AssistantThreadSummary[],
  timeZone: string,
  now: Date = new Date(),
): ThreadGroup[] {
  const today = todayInZone(timeZone, now)
  const yesterday = addDaysIso(today, -1)
  const weekStart = addDaysIso(today, -7)
  const groups: ThreadGroup[] = [
    { label: "Hoje", threads: [] },
    { label: "Ontem", threads: [] },
    { label: "Últimos 7 dias", threads: [] },
    { label: "Mais antigas", threads: [] },
  ]
  for (const thread of threads) {
    const day = todayInZone(timeZone, new Date(thread.updated_at))
    const index =
      day >= today ? 0 : day === yesterday ? 1 : day >= weekStart ? 2 : 3
    groups[index].threads.push(thread)
  }
  return groups.filter((group) => group.threads.length > 0)
}

type Props = {
  threads: AssistantThreadSummary[]
  archivedThreads: AssistantThreadSummary[]
  timeZone: string
  /** Instante de referência (ISO); padrão: agora. Existe para os testes. */
  now?: string
}

const GROUP_KEYS: Record<
  ThreadGroup["label"],
  "today" | "yesterday" | "last7Days" | "older"
> = {
  Hoje: "today",
  Ontem: "yesterday",
  "Últimos 7 dias": "last7Days",
  "Mais antigas": "older",
}

export function ThreadList({ threads, archivedThreads, timeZone, now }: Props) {
  const t = useTranslations("copilot.threads")
  const tc = useTranslations("common")
  const pathname = usePathname()
  const router = useRouter()
  const [showArchived, setShowArchived] = useState(false)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [draft, setDraft] = useState("")
  const [deleting, setDeleting] = useState<AssistantThreadSummary | null>(null)
  const [pending, startTransition] = useTransition()

  const segment = pathname.startsWith(`${BASE_PATH}/`)
    ? pathname.slice(BASE_PATH.length + 1).split("/")[0]
    : null
  const inChat = segment !== null
  const activeId = segment === "nova" ? null : segment
  const reference = now ? new Date(now) : new Date()
  const visible = showArchived ? archivedThreads : threads
  const groups = groupThreads(visible, timeZone, reference)

  function run(
    action: () => Promise<{ ok: true } | { ok: false; error: string }>,
    after?: () => void,
  ) {
    startTransition(async () => {
      const result = await action()
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      after?.()
      router.refresh()
    })
  }

  function startRename(thread: AssistantThreadSummary) {
    setRenaming(thread.id)
    setDraft(thread.title ?? "")
  }

  function submitRename(thread: AssistantThreadSummary) {
    const title = draft.trim()
    setRenaming(null)
    if (!title || title === thread.title) return
    run(() => renameThreadAction(thread.id, title))
  }

  function confirmDelete() {
    const thread = deleting
    if (!thread) return
    setDeleting(null)
    run(
      () => deleteThreadAction(thread.id),
      () => {
        if (thread.id === activeId) router.push(BASE_PATH)
      },
    )
  }

  return (
    <aside
      className={cn(
        "w-full flex-col gap-3 md:flex md:w-72 md:shrink-0",
        // No celular: a lista e o chat se alternam.
        inChat ? "hidden" : "flex",
      )}
    >
      <Button nativeButton={false} render={<Link href={NEW_PATH} />}>
        <Plus />
        {t("new")}
      </Button>

      <div className="flex gap-1 text-sm">
        <Button
          type="button"
          size="sm"
          variant={showArchived ? "ghost" : "secondary"}
          onClick={() => setShowArchived(false)}
        >
          {t("active")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={showArchived ? "secondary" : "ghost"}
          onClick={() => setShowArchived(true)}
        >
          {t("archived")}
        </Button>
      </div>

      <div className="flex flex-col gap-4 overflow-y-auto">
        {groups.length === 0 && (
          <p className="text-muted-foreground text-sm">
            {showArchived ? t("emptyArchived") : t("empty")}
          </p>
        )}
        {groups.map((group) => (
          <section key={group.label} className="flex flex-col gap-1">
            <h2 className="text-muted-foreground px-2 text-[11px] font-semibold tracking-wider uppercase">
              {t(`groups.${GROUP_KEYS[group.label]}`)}
            </h2>
            {group.threads.map((thread) => {
              const title = thread.title?.trim() || t("untitled")
              return (
                <div
                  key={thread.id}
                  className={cn(
                    "group hover:bg-muted flex items-center gap-1 rounded-md pr-1",
                    thread.id === activeId && "bg-muted",
                  )}
                >
                  {renaming === thread.id ? (
                    <form
                      className="flex-1 p-1"
                      onSubmit={(event) => {
                        event.preventDefault()
                        submitRename(thread)
                      }}
                    >
                      <Input
                        autoFocus
                        value={draft}
                        maxLength={120}
                        aria-label={t("renameInputLabel")}
                        onChange={(event) => setDraft(event.target.value)}
                        onBlur={() => submitRename(thread)}
                        onKeyDown={(event) => {
                          if (event.key === "Escape") setRenaming(null)
                        }}
                      />
                    </form>
                  ) : (
                    <Link
                      href={`${BASE_PATH}/${thread.id}`}
                      className="min-w-0 flex-1 truncate px-2 py-2 text-sm"
                      aria-current={thread.id === activeId ? "page" : undefined}
                    >
                      {title}
                    </Link>
                  )}
                  <div className="flex shrink-0 opacity-100 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("rename", { title })}
                      disabled={pending}
                      onClick={() => startRename(thread)}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={
                        thread.archived_at
                          ? t("unarchive", { title })
                          : t("archive", { title })
                      }
                      disabled={pending}
                      onClick={() =>
                        run(() =>
                          archiveThreadAction(thread.id, !thread.archived_at),
                        )
                      }
                    >
                      {thread.archived_at ? <ArchiveRestore /> : <Archive />}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("delete", { title })}
                      disabled={pending}
                      onClick={() => setDeleting(thread)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
              )
            })}
          </section>
        ))}
      </div>

      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("deleteDialogTitle")}</DialogTitle>
            <DialogDescription>{t("deleteDialogDesc")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleting(null)}
            >
              {tc("cancel")}
            </Button>
            <Button type="button" variant="destructive" onClick={confirmDelete}>
              {t("deleteConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </aside>
  )
}
