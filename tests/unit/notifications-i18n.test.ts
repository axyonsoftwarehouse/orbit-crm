import { describe, expect, it, vi } from "vitest"
import { createSupabaseMock } from "./supabase-mock"

const state = vi.hoisted(() => ({
  sentEmails: [] as { to: string; subject: string; html: string }[],
}))

vi.mock("next/server", () => ({
  after: vi.fn(),
}))
vi.mock("@/lib/email", () => ({
  sendEmail: vi.fn(
    async (input: { to: string; subject: string; html: string }) => {
      state.sentEmails.push(input)
      return { sent: true }
    },
  ),
}))
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import { createNotification } from "@/server/notifications"
import { getRecipientLocale } from "@/server/recipient-locale"
import { sendTenantEmail } from "@/server/email"

describe("notifications & internal emails i18n", () => {
  it("aviso para usuário de-DE grava título em alemão", async () => {
    const mock = createSupabaseMock({
      profiles: { data: { locale: "de-DE" }, error: null },
      notifications: { data: null, error: null },
    })

    const ok = await createNotification(mock.client as never, {
      tenantId: "t1",
      userId: "u-de",
      type: "task_due",
      message: {
        key: "taskDue",
        params: { task: "Logo finalisieren", dueDate: "2026-12-10" },
      },
      url: "/app/tarefas/1",
    })

    expect(ok).toBe(true)
    const insertCall = mock
      .callsFor("notifications")[0]
      ?.find((c) => c.method === "insert")
    expect(insertCall?.args[0]).toMatchObject({
      title: "Aufgabe fällig: Logo finalisieren",
      body: "Frist am 2026-12-10.",
    })
  })

  it("usuário sem perfil → pt-BR", async () => {
    const mock = createSupabaseMock({
      profiles: { data: null, error: null },
    })

    const locale = await getRecipientLocale(mock.client as never, "u-missing")
    expect(locale).toBe("pt-BR")
  })

  it("parâmetros interpolados ({lead}, {time})", async () => {
    const mock = createSupabaseMock({
      profiles: { data: { locale: "en" }, error: null },
      notifications: { data: null, error: null },
    })

    await createNotification(mock.client as never, {
      tenantId: "t1",
      userId: "u-en",
      type: "lead_next_step",
      message: {
        key: "leadNextStepToday",
        params: { lead: "Acme Corp", when: "Today at 14:00", note: "Call" },
      },
      url: "/app/leads/1",
    })

    const insertCall = mock
      .callsFor("notifications")[0]
      ?.find((c) => c.method === "insert")
    expect(insertCall?.args[0]).toMatchObject({
      title: "Next step today: Acme Corp",
      body: "Today at 14:00: Call",
    })
  })

  it("e-mail de tarefa vencendo em en sem modelo personalizado sai em inglês", async () => {
    state.sentEmails = []
    const mock = createSupabaseMock({
      email_templates: { data: null, error: null },
      email_log: { data: null, error: null },
    })

    await sendTenantEmail(mock.client as never, {
      tenantId: "t1",
      templateKey: "task_due",
      to: "alice@example.com",
      locale: "en",
      vars: {
        task: "Launch site",
        due_date: "2026-12-10",
        url: "http://app/tarefas/1",
      },
    })

    expect(state.sentEmails).toHaveLength(1)
    expect(state.sentEmails[0]?.subject).toBe(
      "[Orbit CRM] Task due: Launch site",
    )
  })

  it("com modelo personalizado sai o personalizado", async () => {
    state.sentEmails = []
    const mock = createSupabaseMock({
      email_templates: {
        data: {
          subject: "Personalizado: {{task}}",
          body: "<p>Custom {{task}}</p>",
        },
        error: null,
      },
      email_log: { data: null, error: null },
    })

    await sendTenantEmail(mock.client as never, {
      tenantId: "t1",
      templateKey: "task_due",
      to: "alice@example.com",
      locale: "de-DE",
      vars: {
        task: "Launch site",
        due_date: "2026-12-10",
        url: "http://app/tarefas/1",
      },
    })

    expect(state.sentEmails).toHaveLength(1)
    expect(state.sentEmails[0]?.subject).toBe("Personalizado: Launch site")
  })

  it("push usa o mesmo título do aviso", async () => {
    const mock = createSupabaseMock({
      profiles: { data: { locale: "de-DE" }, error: null },
      notifications: { data: null, error: null },
    })

    await createNotification(mock.client as never, {
      tenantId: "t1",
      userId: "u-de",
      type: "event_soon",
      message: {
        key: "eventSoonMinutes",
        params: { title: "Kickoff", minutes: 10, time: "14:00" },
      },
      url: "/app/calendario?month=2026-12",
    })

    // O trigger do Postgres copia notifications.title/body para push_queue.
    const insertCall = mock
      .callsFor("notifications")[0]
      ?.find((c) => c.method === "insert")
    expect(insertCall?.args[0]).toMatchObject({
      title: "Kickoff in 10 Minuten",
      body: "14:00",
    })
  })
})
