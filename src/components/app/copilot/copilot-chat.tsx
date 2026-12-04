"use client"

import type { AssistantModelId } from "@/lib/ai/models"
import type { UserPrefs } from "@/lib/user-prefs"
import type { BudgetStatus } from "@/server/ai/usage"
import type { CopilotUIMessage } from "@/server/ai/assistant/copilot/tools-cards"

export type CopilotChatProps = {
  threadId: string | null
  initialMessages: CopilotUIMessage[]
  defaultModel: AssistantModelId
  prefs: UserPrefs
  budget: BudgetStatus
  canSeeBudget: boolean
}

/**
 * Esqueleto (Task 7): mostra o texto da conversa em leitura e uma caixa
 * desativada. A Task 8 troca o corpo pelo chat de verdade, mantendo as props.
 */
export function CopilotChat({ initialMessages }: CopilotChatProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex-1 space-y-3 overflow-y-auto">
        {initialMessages.map((message) => (
          <div
            key={message.id}
            className={
              message.role === "user"
                ? "bg-muted ml-auto max-w-[85%] rounded-lg px-3 py-2 text-sm"
                : "max-w-[85%] text-sm"
            }
          >
            {message.parts.map((part, index) =>
              part.type === "text" ? (
                <p key={index} className="whitespace-pre-wrap">
                  {part.text}
                </p>
              ) : null,
            )}
          </div>
        ))}
      </div>
      <textarea
        disabled
        rows={2}
        placeholder="Escreva sua mensagem…"
        aria-label="Mensagem"
        className="bg-muted w-full resize-none rounded-lg border px-3 py-2 text-sm"
      />
    </div>
  )
}
