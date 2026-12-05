import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createSupabaseMock, hasCall } from "./supabase-mock"

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

vi.mock("next/server", () => ({ after: vi.fn() }))

const adminMock = vi.hoisted(() => ({ current: null as unknown }))
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => adminMock.current,
}))

import { after } from "next/server"
import { logger } from "@/lib/logger"
import { createNotification } from "@/server/notifications"
import { getVapidConfig } from "@/server/push/config"
import { deliverDuePush, type PushSender } from "@/server/push/deliver"

const USER = "22222222-2222-4222-8222-222222222222"
const NOTIF = "33333333-3333-4333-8333-333333333333"
const ITEM = "44444444-4444-4444-8444-444444444444"
const SUB = "55555555-5555-4555-8555-555555555555"
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/segredo-do-aparelho"

// Meio-dia em São Paulo (fora do silêncio).
const NOON = new Date("2026-12-04T15:00:00.000Z")

type Overrides = {
  attempts?: number
  timeZone?: string | null
  url?: string | null
  subs?: unknown[] | null
  failureCount?: number
}

function setup(o: Overrides = {}) {
  const item = {
    id: ITEM,
    tenant_id: "11111111-1111-4111-8111-111111111111",
    user_id: USER,
    notification_id: NOTIF,
    send_after: NOON.toISOString(),
    attempts: o.attempts ?? 1,
    claimed_at: NOON.toISOString(),
    last_error: null,
    created_at: NOON.toISOString(),
  }
  const subs = o.subs ?? [
    {
      id: SUB,
      endpoint: ENDPOINT,
      p256dh: "p256dh-key",
      auth: "auth-key",
      failure_count: o.failureCount ?? 0,
    },
  ]
  const mock = createSupabaseMock(
    {
      notifications: {
        data: {
          id: NOTIF,
          title: "Título secreto",
          body: "Corpo secreto",
          url: o.url === undefined ? "/app/agenda" : o.url,
        },
        error: null,
      },
      profiles: {
        data: { time_zone: o.timeZone ?? "America/Sao_Paulo" },
        error: null,
      },
      push_subscriptions: (calls) =>
        calls[0]?.method === "select"
          ? { data: subs, error: null }
          : { data: null, error: null },
    },
    { claim_push_queue: { data: [item], error: null } },
  )
  return mock
}

function sender(statusCode: number) {
  return vi.fn<PushSender>(async () => ({ statusCode }))
}

function opsOn(
  mock: ReturnType<typeof setup>,
  table: string,
  method: string,
): unknown[][] {
  return mock
    .callsFor(table)
    .filter((calls) => calls[0]?.method === method)
    .map((calls) => calls.map((c) => c.args))
}

beforeEach(() => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub")
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv")
  vi.stubEnv("VAPID_SUBJECT", "mailto:suporte@exemplo.com")
  vi.mocked(logger.error).mockClear()
  vi.mocked(logger.warn).mockClear()
  vi.mocked(after).mockReset()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("getVapidConfig", () => {
  it("lê as chaves do env", () => {
    expect(getVapidConfig()).toEqual({
      publicKey: "pub",
      privateKey: "priv",
      subject: "mailto:suporte@exemplo.com",
    })
  })

  it("sem chave devolve null", () => {
    vi.stubEnv("VAPID_PRIVATE_KEY", "")
    expect(getVapidConfig()).toBeNull()
  })

  it("subject padrão é mailto: + SUPPORT_EMAIL", () => {
    vi.stubEnv("VAPID_SUBJECT", "")
    vi.stubEnv("SUPPORT_EMAIL", "ajuda@orbit.app")
    expect(getVapidConfig()?.subject).toBe("mailto:ajuda@orbit.app")
  })
})

describe("deliverDuePush", () => {
  it("envia e apaga o item", async () => {
    const mock = setup()
    const send = sender(201)
    const result = await deliverDuePush(mock.client as never, {
      now: NOON,
      sender: send,
    })

    expect(result).toEqual({
      sent: 1,
      deferred: 0,
      failed: 0,
      dropped: 0,
      removedSubscriptions: 0,
    })
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][0]).toEqual({
      endpoint: ENDPOINT,
      keys: { p256dh: "p256dh-key", auth: "auth-key" },
    })
    const deletes = mock
      .callsFor("push_queue")
      .filter((c) => c[0].method === "delete")
    expect(deletes).toHaveLength(1)
    expect(hasCall(deletes[0], "eq", "id", ITEM)).toBe(true)
    const subUpdate = opsOn(mock, "push_subscriptions", "update")
    expect(subUpdate[0][0]).toEqual([
      { last_success_at: NOON.toISOString(), failure_count: 0 },
    ])
  })

  it("410 remove a inscrição", async () => {
    const mock = setup()
    const result = await deliverDuePush(mock.client as never, {
      now: NOON,
      sender: sender(410),
    })

    expect(result.removedSubscriptions).toBe(1)
    const subDeletes = mock
      .callsFor("push_subscriptions")
      .filter((c) => c[0].method === "delete")
    expect(subDeletes).toHaveLength(1)
    expect(hasCall(subDeletes[0], "eq", "id", SUB)).toBe(true)
    // Sem inscrição restante: o item sai da fila como descartado.
    expect(result.dropped).toBe(1)
  })

  it("500 reagenda com recuo de 10 min × tentativas", async () => {
    const mock = setup({ attempts: 2 })
    const result = await deliverDuePush(mock.client as never, {
      now: NOON,
      sender: sender(500),
    })

    expect(result.failed).toBe(1)
    const updates = opsOn(mock, "push_queue", "update")
    expect(updates).toHaveLength(1)
    expect(updates[0][0]).toEqual([
      {
        send_after: new Date(NOON.getTime() + 20 * 60_000).toISOString(),
        claimed_at: null,
        last_error: "500",
      },
    ])
    // A inscrição soma uma falha.
    expect(opsOn(mock, "push_subscriptions", "update")[0][0]).toEqual([
      { failure_count: 1 },
    ])
  })

  it("10ª falha seguida apaga a inscrição", async () => {
    const mock = setup({ failureCount: 9 })
    const result = await deliverDuePush(mock.client as never, {
      now: NOON,
      sender: sender(500),
    })
    expect(result.removedSubscriptions).toBe(1)
    expect(opsOn(mock, "push_subscriptions", "delete")).toHaveLength(1)
  })

  it("5ª tentativa falha → descarta", async () => {
    const mock = setup({ attempts: 5 })
    const result = await deliverDuePush(mock.client as never, {
      now: NOON,
      sender: sender(500),
    })

    expect(result).toMatchObject({ failed: 0, dropped: 1 })
    expect(opsOn(mock, "push_queue", "delete")).toHaveLength(1)
    expect(opsOn(mock, "push_queue", "update")).toHaveLength(0)
  })

  it("no silêncio adia para 7h e não envia", async () => {
    const mock = setup({ attempts: 3 })
    const send = sender(201)
    // 23h em São Paulo.
    const night = new Date("2026-12-05T02:00:00.000Z")
    const result = await deliverDuePush(mock.client as never, {
      now: night,
      sender: send,
    })

    expect(send).not.toHaveBeenCalled()
    expect(result.deferred).toBe(1)
    expect(opsOn(mock, "push_queue", "update")[0][0]).toEqual([
      {
        send_after: "2026-12-05T10:00:00.000Z",
        claimed_at: null,
        attempts: 2,
      },
    ])
  })

  it("sem VAPID não envia e solta os itens", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "")
    const mock = setup()
    const send = sender(201)
    const result = await deliverDuePush(mock.client as never, {
      now: NOON,
      sender: send,
    })

    expect(result).toEqual({
      sent: 0,
      deferred: 0,
      failed: 0,
      dropped: 0,
      removedSubscriptions: 0,
    })
    expect(send).not.toHaveBeenCalled()
    // Nada é reivindicado: os itens ficam livres na fila, sem gastar tentativa.
    expect(mock.client.rpc).not.toHaveBeenCalled()
    expect(mock.callsFor("push_queue")).toHaveLength(0)
  })

  it("payload usa tag = notification_id e url segura", async () => {
    const mock = setup({ url: "https://malicioso.example/roubo" })
    const send = sender(201)
    await deliverDuePush(mock.client as never, { now: NOON, sender: send })

    const payload = JSON.parse(send.mock.calls[0][1])
    expect(payload).toEqual({
      title: "Título secreto",
      body: "Corpo secreto",
      url: "/app",
      tag: NOTIF,
    })
  })

  it("filtra a reivindicação pelo userId e nunca lê a fila sem a RPC", async () => {
    const mock = setup()
    await deliverDuePush(mock.client as never, {
      userId: USER,
      now: NOON,
      sender: sender(201),
    })
    expect(mock.client.rpc).toHaveBeenCalledWith("claim_push_queue", {
      p_user_id: USER,
      p_limit: 100,
    })
    expect(opsOn(mock, "push_queue", "select")).toHaveLength(0)
  })

  it("concorrência: só quem reivindicou o item envia", async () => {
    const mock = setup()
    // A RPC entrega o item a uma chamada só (skip locked); a outra recebe [].
    let handed = false
    mock.client.rpc.mockImplementation(async () => {
      if (handed) return { data: [], error: null }
      handed = true
      return {
        data: [
          {
            id: ITEM,
            user_id: USER,
            notification_id: NOTIF,
            attempts: 1,
          },
        ],
        error: null,
      }
    })
    const send = sender(201)
    const [a, b] = await Promise.all([
      deliverDuePush(mock.client as never, {
        userId: USER,
        now: NOON,
        sender: send,
      }),
      deliverDuePush(mock.client as never, { now: NOON, sender: send }),
    ])
    expect(send).toHaveBeenCalledTimes(1)
    expect(a.sent + b.sent).toBe(1)
  })

  it("erro de banco num item não derruba o lote", async () => {
    const mock = setup()
    let n = 0
    mock.client.rpc.mockResolvedValue({
      data: [
        { id: "item-a", user_id: USER, notification_id: "n-a", attempts: 1 },
        { id: "item-b", user_id: USER, notification_id: "n-b", attempts: 1 },
      ],
      error: null,
    })
    mock.client.from.mockImplementation(((table: string) => {
      if (table === "notifications" && n++ === 0) {
        const failing = {
          select: () => failing,
          eq: () => failing,
          maybeSingle: async () => ({
            data: null,
            error: { code: "XX000", message: "boom" },
          }),
        }
        return failing
      }
      return createSupabaseMock({
        notifications: {
          data: { id: "n-b", title: "t", body: null, url: null },
          error: null,
        },
        profiles: { data: { time_zone: "America/Sao_Paulo" }, error: null },
        push_subscriptions: (calls) =>
          calls[0]?.method === "select"
            ? {
                data: [
                  {
                    id: SUB,
                    endpoint: ENDPOINT,
                    p256dh: "p",
                    auth: "a",
                    failure_count: 0,
                  },
                ],
                error: null,
              }
            : { data: null, error: null },
      }).client.from(table)
    }) as never)
    const send = sender(201)
    const result = await deliverDuePush(mock.client as never, {
      now: NOON,
      sender: send,
    })
    expect(send).toHaveBeenCalledTimes(1)
    expect(result.sent).toBe(1)
    expect(result.failed).toBe(1)
    expect(logger.error).toHaveBeenCalled()
  })

  it("logs nunca levam título, corpo nem endpoint completo", async () => {
    const mock = setup({ attempts: 2 })
    await deliverDuePush(mock.client as never, {
      now: NOON,
      sender: sender(500),
    })
    const logged = JSON.stringify([
      ...vi.mocked(logger.warn).mock.calls,
      ...vi.mocked(logger.error).mock.calls,
    ])
    expect(logged).not.toContain("Título secreto")
    expect(logged).not.toContain("Corpo secreto")
    expect(logged).not.toContain("segredo-do-aparelho")
    expect(logged).toContain("fcm.googleapis.com")
  })
})

describe("createNotification + envio imediato", () => {
  const input = {
    tenantId: "11111111-1111-4111-8111-111111111111",
    userId: USER,
    message: {
      key: "taskDue",
      params: { task: "Aviso", dueDate: "2026-12-10" },
    },
  }

  it("createNotification agenda after() com o userId", async () => {
    const { client } = createSupabaseMock({
      notifications: { data: null, error: null },
    })
    await expect(createNotification(client as never, input)).resolves.toBe(true)
    expect(after).toHaveBeenCalledTimes(1)

    // Roda a tarefa agendada: ela reivindica a fila só daquele usuário.
    const admin = setup()
    adminMock.current = admin.client
    const task = vi.mocked(after).mock.calls[0][0] as () => Promise<unknown>
    await task()
    expect(admin.client.rpc).toHaveBeenCalledWith("claim_push_queue", {
      p_user_id: USER,
      p_limit: 100,
    })
  })

  it("createNotification fora de request não lança", async () => {
    vi.mocked(after).mockImplementation(() => {
      throw new Error("`after` was called outside a request scope.")
    })
    const { client } = createSupabaseMock({
      notifications: { data: null, error: null },
    })
    await expect(createNotification(client as never, input)).resolves.toBe(true)
  })

  it("não agenda envio quando o insert falha", async () => {
    const { client } = createSupabaseMock({
      notifications: { data: null, error: { message: "rls" } },
    })
    await expect(createNotification(client as never, input)).resolves.toBe(
      false,
    )
    expect(after).not.toHaveBeenCalled()
  })
})
