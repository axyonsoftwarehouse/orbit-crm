import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { z } from "zod"
import { CopilotChat } from "@/components/app/copilot/copilot-chat"
import type { CopilotUIMessage } from "@/server/ai/assistant/copilot/tools-cards"
import { getThread, loadMessages } from "@/server/queries/assistant-threads"
import { loadChatEnvironment, requireCopilotContext } from "../context"

const MESSAGE_LIMIT = 100

export default async function ConversaPage({
  params,
}: {
  params: Promise<{ threadId: string }>
}) {
  const { threadId } = await params
  const ctx = await requireCopilotContext()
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
        Voltar
      </Link>
      <CopilotChat
        threadId={thread.id}
        initialMessages={messages as CopilotUIMessage[]}
        {...environment}
      />
    </section>
  )
}
