import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import { CopilotChat } from "@/components/app/copilot/copilot-chat"
import { loadChatEnvironment, requireCopilotContext } from "../context"

export const metadata = { title: "Nova conversa" }

/** Conversa nova; no celular ocupa a tela, com botão para voltar à lista. */
export default async function NovaConversaPage() {
  const ctx = await requireCopilotContext()
  const environment = await loadChatEnvironment(ctx)
  return (
    <section className="flex min-w-0 flex-1 flex-col gap-3">
      <Link
        href="/app/assistente"
        className="text-muted-foreground inline-flex items-center gap-1 text-sm md:hidden"
      >
        <ArrowLeft className="size-4" />
        Voltar
      </Link>
      <CopilotChat threadId={null} initialMessages={[]} {...environment} />
    </section>
  )
}
