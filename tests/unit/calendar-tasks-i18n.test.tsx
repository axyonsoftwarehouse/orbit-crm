import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import type { ReactNode } from "react"
import { createSupabaseMock } from "./supabase-mock"

const state = vi.hoisted(() => ({
  supabase: null as unknown,
  createdNotifications: [] as Record<string, unknown>[],
}))

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.supabase,
}))
vi.mock("@/server/queries/lead-next-steps", () => ({
  listOpenNextSteps: async () => [],
}))
vi.mock("@/server/notifications", () => ({
  createNotification: vi.fn(
    async (_admin: unknown, input: Record<string, unknown>) => {
      state.createdNotifications.push(input)
      return true
    },
  ),
}))
vi.mock("@/server/actions/tasks", () => ({
  updateTaskStatusAction: vi.fn(),
}))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  redirect: vi.fn(),
}))
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import { listCalendarItems } from "@/server/queries/calendar"
import { runEventReminders } from "@/server/push/event-reminders"
import { TaskDetailDialog } from "@/app/app/tarefas/task-detail-dialog"
import { formatCalendarMonth } from "@/app/app/calendario/calendar-utils"
import type { TaskListRow } from "@/server/queries/tasks"
import ptBR from "@/messages/pt-BR.json"
import deDE from "@/messages/de-DE.json"
import en from "@/messages/en.json"

const MESSAGES = { "pt-BR": ptBR, "de-DE": deDE, en } as const

function wrap(
  locale: keyof typeof MESSAGES,
  timeZone: string,
  now: Date,
  children: ReactNode,
) {
  return (
    <NextIntlClientProvider
      locale={locale}
      timeZone={timeZone}
      now={now}
      messages={MESSAGES[locale]}
    >
      {children}
    </NextIntlClientProvider>
  )
}

describe("calendar & tasks i18n", () => {
  it("evento às 23:30 de Berlim aparece no dia certo para usuário Europe/Berlin", async () => {
    // 2026-12-05T23:30:00+01:00 === 2026-12-05T22:30:00Z
    // Em São Paulo (UTC-3), ainda é 2026-12-05 19:30; em 2026-12-05T23:30Z é 2026-12-06 00:30 em Berlim!
    // Vamos testar 2026-12-05T22:30:00Z = 23:30 em Europe/Berlin (dia 05), e 2026-12-05T23:30:00Z = 00:30 do dia 06 em Europe/Berlin!
    const mock = createSupabaseMock({
      calendar_events: {
        data: [
          {
            id: "ev-1",
            title: "Später Termin",
            start_at: "2026-12-05T22:30:00.000Z", // 23:30 em Europe/Berlin (05/12)
          },
          {
            id: "ev-2",
            title: "Mitternacht",
            start_at: "2026-12-05T23:30:00.000Z", // 00:30 em Europe/Berlin (06/12)
          },
        ],
        error: null,
      },
      tasks: { data: [], error: null },
      invoices: { data: [], error: null },
      contracts: { data: [], error: null },
    })
    state.supabase = mock.client

    const items = await listCalendarItems(
      "t1",
      "2026-12-01",
      "2026-12-31",
      "Europe/Berlin",
      "de-DE",
    )

    const ev1 = items.find((i) => i.id === "event-ev-1")
    const ev2 = items.find((i) => i.id === "event-ev-2")
    expect(ev1?.date).toBe("2026-12-05")
    expect(ev1?.time).toBe("23:30")
    expect(ev2?.date).toBe("2026-12-06")
    expect(ev2?.time).toBe("00:30")
  })

  it("tarefa com vencimento hoje (Berlim, 00:30) não aparece como vencida", () => {
    // 2026-12-04T23:30:00Z === 2026-12-05 00:30 em Europe/Berlin
    const nowBerlin = new Date("2026-12-04T23:30:00.000Z")
    const task: TaskListRow = {
      id: "task-1",
      name: "Präsentation",
      description: null,
      status: 1,
      priority: 2,
      start_date: null,
      due_date: "2026-12-05",
      project: { id: "p1", name: "Website" },
      assignee_name: "Max",
    } as unknown as TaskListRow

    render(
      wrap(
        "de-DE",
        "Europe/Berlin",
        nowBerlin,
        <TaskDetailDialog task={task} variant="card" />,
      ),
    )

    // Hoje (0 dias restantes), não atrasada!
    expect(screen.queryByText(/überfällig/i)).not.toBeInTheDocument()
    expect(screen.getByText(/0T übrig|Heute/i)).toBeInTheDocument()
  })

  it("cabeçalho do calendário em de-DE mostra 'Dezember'", () => {
    expect(formatCalendarMonth(2026, 12, "de-DE")).toContain("Dezember")
    expect(formatCalendarMonth(2026, 12, "en")).toContain("December")
  })

  it("URL do lembrete usa o mês no fuso do criador", async () => {
    state.createdNotifications = []
    // 2026-12-31T23:30:00Z é 2027-01-01 00:30 em Europe/Berlin!
    const now = new Date("2026-12-31T23:20:00.000Z")
    const mock = createSupabaseMock({
      calendar_events: (calls) => {
        if (calls.some((c) => c.method === "update")) {
          return { data: [{ id: "ev-nye" }], error: null }
        }
        return {
          data: [
            {
              id: "ev-nye",
              tenant_id: "t1",
              title: "Neujahr",
              start_at: "2026-12-31T23:30:00.000Z",
              created_by: "u-berlin",
            },
          ],
          error: null,
        }
      },
      profiles: {
        data: [{ id: "u-berlin", time_zone: "Europe/Berlin", locale: "de-DE" }],
        error: null,
      },
    })

    await runEventReminders(mock.client as never, now)

    expect(state.createdNotifications).toHaveLength(1)
    expect(state.createdNotifications[0]?.url).toBe(
      "/app/calendario?month=2027-01",
    )
  })
})
