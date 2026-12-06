import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import { getTranslations } from "next-intl/server"
import { CopilotChat } from "@/components/app/copilot/copilot-chat"
import { loadChatEnvironment, requireCopilotContext } from "../context"

export async function generateMetadata() {
  const t = await getTranslations("copilot")
  return { title: t("newThreadMetaTitle") }
}

/** Conversa nova; no celular ocupa a tela, com botão para voltar à lista. */
export default async function NovaConversaPage() {
  const [ctx, t] = await Promise.all([
    requireCopilotContext(),
    getTranslations("copilot"),
  ])
  const environment = await loadChatEnvironment(ctx)
  return (
    <section className="flex min-w-0 flex-1 flex-col gap-3">
      <Link
        href="/app/assistente"
        className="text-muted-foreground inline-flex items-center gap-1 text-sm md:hidden"
      >
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <CopilotChat threadId={null} initialMessages={[]} {...environment} />
    </section>
  )
}
