"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useChat } from "@ai-sdk/react"
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithToolCalls,
} from "ai"
import { Send } from "lucide-react"
import { EmailDraftCard } from "@/components/app/assistant/email-draft-card"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import type { CardOutput, CardToolName } from "@/lib/ai/copilot-schemas"
import { ASSISTANT_MODELS, type AssistantModelId } from "@/lib/ai/models"
import type { UserPrefs } from "@/lib/user-prefs"
import type { BudgetStatus } from "@/server/ai/usage"
import type { CopilotUIMessage } from "@/server/ai/assistant/copilot/tools-cards"
import { CalendarEventCard } from "./cards/calendar-event-card"
import type { CardBaseProps } from "./cards/card-frame"
import { LeadActivityCard } from "./cards/lead-activity-card"
import { LeadCard } from "./cards/lead-card"
import { LeadStatusCard } from "./cards/lead-status-card"
import { TaskCard } from "./cards/task-card"
import { SafeText } from "./safe-text"

export type CopilotChatProps = {
  threadId: string | null
  initialMessages: CopilotUIMessage[]
  defaultModel: AssistantModelId
  prefs: UserPrefs
  budget: BudgetStatus
  canSeeBudget: boolean
}

const API = "/api/ai/assistente"
const BASE_PATH = "/app/assistente"
const BLOCKED_MESSAGE = "O limite mensal do assistente foi atingido."

/** Avisa uma única vez que o rascunho foi exibido (fecha a chamada da ferramenta). */
function Shown({
  children,
  onShown,
}: {
  children: React.ReactNode
  onShown?: () => void
}) {
  const reported = useRef(false)
  useEffect(() => {
    if (onShown && !reported.current) {
      reported.current = true
      onShown()
    }
  }, [onShown])
  return <>{children}</>
}

export function CopilotChat({
  threadId: initialThreadId,
  initialMessages,
  defaultModel,
  prefs,
  budget,
  canSeeBudget,
}: CopilotChatProps) {
  const router = useRouter()
  const [input, setInput] = useState("")
  const [model, setModel] = useState<AssistantModelId>(defaultModel)
  const modelRef = useRef<AssistantModelId>(defaultModel)
  const threadIdRef = useRef<string | null>(initialThreadId)
  const [threadId, setThreadId] = useState<string | null>(initialThreadId)
  const refreshList = useRef(false)
  const scroller = useRef<HTMLDivElement>(null)

  const [transport] = useState(
    () =>
      new DefaultChatTransport<CopilotUIMessage>({
        api: API,
        // O servidor guarda o histórico: só a última mensagem vai no corpo.
        prepareSendMessagesRequest: ({ messages }) => ({
          body: {
            threadId: threadIdRef.current ?? undefined,
            message: messages[messages.length - 1],
            model: modelRef.current,
          },
        }),
        fetch: async (url, init) => {
          const response = await globalThis.fetch(url, init)
          const created = response.headers.get("x-thread-id")
          if (created && !threadIdRef.current) {
            threadIdRef.current = created
            setThreadId(created)
            refreshList.current = true
            // Troca só a URL: navegar de verdade remontaria o chat e perderia
            // a resposta em andamento.
            window.history.replaceState(null, "", `${BASE_PATH}/${created}`)
          }
          return response
        },
      }),
  )

  const { messages, status, error, sendMessage, addToolOutput, regenerate } =
    useChat<CopilotUIMessage>({
      id: initialThreadId ?? "new",
      messages: initialMessages,
      transport,
      sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
      onFinish: () => {
        if (refreshList.current) {
          refreshList.current = false
          router.refresh()
        }
      },
    })

  const busy = status === "submitted" || status === "streaming"
  const blocked = budget.state === "blocked"

  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, status])

  function changeModel(next: AssistantModelId) {
    modelRef.current = next
    setModel(next)
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const text = input.trim()
    if (!text || busy || blocked) return
    sendMessage({ text })
    setInput("")
  }

  function cardProps(
    tool: CardToolName,
    messageId: string,
    part: {
      toolCallId: string
      state: CardBaseProps["state"]
      output?: CardOutput
      errorText?: string
    },
  ): CardBaseProps {
    return {
      tool,
      threadId,
      messageId,
      toolCallId: part.toolCallId,
      state: part.state,
      output: part.output,
      errorText: part.errorText,
      onResolved: (output) =>
        void addToolOutput({
          tool,
          toolCallId: part.toolCallId,
          output,
        } as Parameters<typeof addToolOutput>[0]),
    }
  }

  const percent =
    budget.budgetUsd > 0
      ? Math.round((budget.spentUsd / budget.budgetUsd) * 100)
      : 100

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-3"
      style={{ zoom: prefs.textScale / 100 }}
    >
      <div className="flex items-center justify-end">
        <label className="flex items-center gap-2 text-xs">
          <span className="text-muted-foreground">Modelo</span>
          <select
            aria-label="Modelo"
            value={model}
            disabled={busy}
            onChange={(event) =>
              changeModel(event.target.value as AssistantModelId)
            }
            className="border-input bg-background h-8 rounded-md border px-2 text-xs"
          >
            {ASSISTANT_MODELS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {budget.state === "warn" && canSeeBudget && (
        <p
          role="status"
          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-900"
        >
          O assistente já usou {percent}% do limite mensal (US${" "}
          {budget.spentUsd.toFixed(2)} de US$ {budget.budgetUsd.toFixed(2)}).
        </p>
      )}

      <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto">
        {messages.map((message) => (
          <div
            key={message.id}
            className={
              message.role === "user"
                ? "bg-muted ml-auto max-w-[85%] rounded-lg px-3 py-2 text-sm"
                : "max-w-[85%] space-y-2 text-sm"
            }
          >
            {message.parts.map((part, index) => {
              const key = `${message.id}-${index}`
              if (part.type === "text") {
                return message.role === "user" ? (
                  <p key={key} className="whitespace-pre-wrap">
                    {part.text}
                  </p>
                ) : (
                  <SafeText key={key} text={part.text} />
                )
              }
              if (part.type === "tool-proposeLead") {
                return (
                  <LeadCard
                    key={key}
                    input={part.input ?? {}}
                    {...cardProps("proposeLead", message.id, part)}
                  />
                )
              }
              if (part.type === "tool-proposeLeadActivity") {
                return (
                  <LeadActivityCard
                    key={key}
                    input={part.input ?? {}}
                    {...cardProps("proposeLeadActivity", message.id, part)}
                  />
                )
              }
              if (part.type === "tool-proposeLeadStatusChange") {
                return (
                  <LeadStatusCard
                    key={key}
                    input={part.input ?? {}}
                    {...cardProps("proposeLeadStatusChange", message.id, part)}
                  />
                )
              }
              if (part.type === "tool-proposeTask") {
                return (
                  <TaskCard
                    key={key}
                    input={part.input ?? {}}
                    {...cardProps("proposeTask", message.id, part)}
                  />
                )
              }
              if (part.type === "tool-proposeCalendarEvent") {
                return (
                  <CalendarEventCard
                    key={key}
                    input={part.input ?? {}}
                    {...cardProps("proposeCalendarEvent", message.id, part)}
                  />
                )
              }
              if (part.type === "tool-draftEmail") {
                if (
                  part.state === "input-available" ||
                  part.state === "output-available"
                ) {
                  return (
                    <Shown
                      key={key}
                      onShown={
                        part.state === "input-available"
                          ? () =>
                              void addToolOutput({
                                tool: "draftEmail",
                                toolCallId: part.toolCallId,
                                output: { status: "shown" },
                              })
                          : undefined
                      }
                    >
                      <EmailDraftCard input={part.input} />
                    </Shown>
                  )
                }
              }
              return null
            })}
          </div>
        ))}
        {busy && <p className="text-muted-foreground text-sm">Pensando…</p>}
      </div>

      {error && (
        <div className="flex items-center justify-between gap-2 text-sm">
          <p className="text-destructive">{error.message}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => regenerate()}
          >
            Tentar novamente
          </Button>
        </div>
      )}

      {blocked && (
        <p role="alert" className="text-destructive text-sm">
          {BLOCKED_MESSAGE}
        </p>
      )}

      <form onSubmit={submit} className="flex items-end gap-2">
        <Textarea
          value={input}
          disabled={blocked}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) submit(e)
          }}
          placeholder="Escreva sua mensagem…"
          rows={2}
          aria-label="Mensagem"
        />
        <Button
          type="submit"
          size="icon"
          disabled={blocked || busy || !input.trim()}
          aria-label="Enviar"
        >
          <Send />
        </Button>
      </form>
    </div>
  )
}
