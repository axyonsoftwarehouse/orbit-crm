import type { Metadata } from "next"
import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { z } from "zod"
import { CopilotChat } from "@/components/app/copilot/copilot-chat"
import type { CopilotUIMessage } from "@/server/ai/assistant/copilot/tools-cards"
import { getThread, loadMessages } from "@/server/queries/assistant-threads"
import { loadChatEnvironment, requireCopilotContext } from "../context"

const MESSAGE_LIMIT = 100

/** Título da aba: o da conversa (só se for do tenant ativo) ou "Assistente". */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ threadId: string }>
}): Promise<Metadata> {
  const t = await getTranslations("copilot")
  const fallback = { title: t("metaTitle") }
  try {
    const { threadId } = await params
    if (!z.string().uuid().safeParse(threadId).success) return fallback
    const ctx = await requireCopilotContext()
    const thread = await getThread(ctx.supabase, threadId)
    if (!thread || thread.tenant_id !== ctx.membership.tenantId) return fallback
    return { title: thread.title?.trim() || fallback.title }
  } catch {
    return fallback
  }
}

export default async function ConversaPage({
  params,
}: {
  params: Promise<{ threadId: string }>
}) {
  const { threadId } = await params
  const [ctx, t] = await Promise.all([
    requireCopilotContext(),
    getTranslations("copilot"),
  ])
  if (!z.string().uuid().safeParse(threadId).success) notFound()

  const thread = await getThread(ctx.supabase, threadId)
  if (!thread || thread.tenant_id !== ctx.membership.tenantId) notFound()

  const [messages, environment] = await Promise.all([
    loadMessages(ctx.supabase, threadId, MESSAGE_LIMIT),
    loadChatEnvironment(ctx),
  ])

  return (
    <section className="flex min-w-0 flex-1 flex-col gap-3">
      <Link
        href="/app/assistente"
        className="text-muted-foreground inline-flex items-center gap-1 text-sm md:hidden"
      >
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <CopilotChat
        threadId={thread.id}
        initialMessages={messages as CopilotUIMessage[]}
        {...environment}
      />
    </section>
  )
}
