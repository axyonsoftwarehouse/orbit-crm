import { getTranslations } from "next-intl/server"
import { CopilotChat } from "@/components/app/copilot/copilot-chat"
import { loadChatEnvironment, requireCopilotContext } from "./context"

export async function generateMetadata() {
  const t = await getTranslations("copilot")
  return { title: t("metaTitle") }
}

/** Computador: conversa nova ao lado da lista. Celular: só a lista. */
export default async function AssistentePage() {
  const ctx = await requireCopilotContext()
  const environment = await loadChatEnvironment(ctx)
  return (
    <section className="hidden min-w-0 flex-1 flex-col md:flex">
      <CopilotChat threadId={null} initialMessages={[]} {...environment} />
    </section>
  )
}
