import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

const mocks = vi.hoisted(() => ({
  createNotification: vi.fn(async () => true),
  deliverDuePush: vi.fn(),
  admin: { current: null as unknown },
}))

vi.mock("@/server/notifications", () => ({
  createNotification: mocks.createNotification,
}))
vi.mock("@/server/push/deliver", () => ({
  deliverDuePush: mocks.deliverDuePush,
}))
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => mocks.admin.current,
}))

import { GET } from "@/app/api/cron/push/route"
import { runEventReminders } from "@/server/push/event-reminders"

const NOW = new Date("2026-12-04T15:00:00.000Z")
const SECRET = "segredo-do-cron"

type EventRow = {
  id: string
  tenant_id: string
  title: string
  start_at: string
  created_by: string | null
  reminded_at: string | null
  deleted_at: string | null
}

function makeEvent(overrides: Partial<EventRow> = {}): EventRow {
  return {
    id: "ev-1",
    tenant_id: "tenant-1",
    title: "Reunião",
    start_at: "2026-12-04T15:15:00.000Z",
    created_by: "user-1",
    reminded_at: null,
    deleted_at: null,
    ...overrides,
  }
}

/** Fake do client admin que respeita os filtros da tabela calendar_events. */
function createAdmin(events: EventRow[], timeZone: string | null = null) {
  const updates: { patch: Partial<EventRow>; eqs: [string, unknown][] }[] = []
  function from(table: string) {
    if (table === "profiles") {
      const chain = {
        select: () => chain,
        in: () => chain,
        eq: () => chain,
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve({
            data: [{ id: "user-1", time_zone: timeZone, locale: "pt-BR" }],
            error: null,
          }).then(resolve),
      }
      return chain
    }
    if (table !== "calendar_events") throw new Error(`tabela ${table}`)

    const filters: ((row: EventRow) => boolean)[] = []
    let patch: Partial<EventRow> | null = null
    const chain: Record<string, unknown> = {}
    const run = () => {
      const matched = events.filter((row) => filters.every((f) => f(row)))
      if (patch) for (const row of matched) Object.assign(row, patch)
      return { data: matched, error: null }
    }
    chain.select = () => chain
    const record: { patch: Partial<EventRow>; eqs: [string, unknown][] } = {
      patch: {},
      eqs: [],
    }
    chain.update = (value: Partial<EventRow>) => {
      patch = value
      record.patch = value
      updates.push(record)
      return chain
    }
    chain.is = (col: keyof EventRow, value: null) => {
      filters.push((row) => row[col] === value)
      return chain
    }
    chain.not = (col: keyof EventRow, _op: string, value: null) => {
      filters.push((row) => row[col] !== value)
      return chain
    }
    chain.eq = (col: keyof EventRow, value: unknown) => {
      record.eqs.push([col, value])
      filters.push((row) => row[col] === value)
      return chain
    }
    chain.gt = (col: keyof EventRow, value: string) => {
      filters.push((row) => String(row[col]) > value)
      return chain
    }
    chain.lte = (col: keyof EventRow, value: string) => {
      filters.push((row) => String(row[col]) <= value)
      return chain
    }
    chain.order = () => chain
    chain.limit = () => chain
    chain.then = (resolve: (v: unknown) => unknown) =>
      Promise.resolve(run()).then(resolve)
    return chain
  }
  return { from: vi.fn(from), updates }
}

function request(auth?: string) {
  return new Request("http://localhost/api/cron/push", {
    headers: auth ? { authorization: auth } : {},
  })
}

describe("GET /api/cron/push", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ["Date"], now: NOW })
    vi.stubEnv("CRON_SECRET", SECRET)
    vi.stubEnv("VERCEL_ENV", "")
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub")
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv")
    vi.stubEnv("VAPID_SUBJECT", "mailto:a@b.test")
    mocks.admin.current = createAdmin([])
    mocks.deliverDuePush.mockResolvedValue({
      sent: 0,
      deferred: 0,
      failed: 0,
      dropped: 0,
      removedSubscriptions: 0,
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  it("401 sem o header", async () => {
    const res = await GET(request())
    expect(res.status).toBe(401)
    expect(mocks.deliverDuePush).not.toHaveBeenCalled()
  })

  it("503 sem CRON_SECRET", async () => {
    vi.stubEnv("CRON_SECRET", "")
    const res = await GET(request(`Bearer ${SECRET}`))
    expect(res.status).toBe(503)
  })

  it("preview responde skipped e não chama nada", async () => {
    vi.stubEnv("VERCEL_ENV", "preview")
    const res = await GET(request(`Bearer ${SECRET}`))
    expect(await res.json()).toEqual({ ok: true, skipped: "non_production" })
    expect(mocks.deliverDuePush).not.toHaveBeenCalled()
    expect(mocks.createNotification).not.toHaveBeenCalled()
  })

  it("roda lembretes e entrega e devolve o resultado", async () => {
    mocks.admin.current = createAdmin([makeEvent()])
    const res = await GET(request(`Bearer ${SECRET}`))
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.reminded).toBe(1)
    expect(body.push).toMatchObject({ sent: 0 })
  })

  it("sem VAPID responde push: 'disabled' e ainda lembra", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "")
    vi.stubEnv("VAPID_PRIVATE_KEY", "")
    mocks.admin.current = createAdmin([makeEvent()])
    const res = await GET(request(`Bearer ${SECRET}`))
    const body = await res.json()
    expect(body).toEqual({ ok: true, reminded: 1, push: "disabled" })
    expect(mocks.deliverDuePush).not.toHaveBeenCalled()
    expect(mocks.createNotification).toHaveBeenCalledTimes(1)
  })
})

describe("runEventReminders", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.createNotification.mockResolvedValue(true)
  })

  it("evento em 15 min gera 1 notificação event_soon", async () => {
    const admin = createAdmin([makeEvent()])
    const result = await runEventReminders(admin as never, NOW)
    expect(result).toEqual({ reminded: 1 })
    expect(mocks.createNotification).toHaveBeenCalledTimes(1)
    expect(mocks.createNotification).toHaveBeenCalledWith(
      admin,
      expect.objectContaining({
        tenantId: "tenant-1",
        userId: "user-1",
        type: "event_soon",
        message: expect.objectContaining({
          key: "eventSoonMinutes",
          params: expect.objectContaining({ title: "Reunião", minutes: 15 }),
        }),
        url: "/app/calendario?month=2026-12",
      }),
    )
  })

  it("usa o horário no fuso do criador no corpo", async () => {
    const admin = createAdmin([makeEvent()], "America/Sao_Paulo")
    await runEventReminders(admin as never, NOW)
    expect(mocks.createNotification).toHaveBeenCalledWith(
      admin,
      expect.objectContaining({
        message: expect.objectContaining({
          params: expect.objectContaining({ time: "12:15" }),
        }),
      }),
    )
  })

  it("evento a 1 minuto ou menos diz 'começa agora'", async () => {
    const admin = createAdmin([
      makeEvent({ start_at: "2026-12-04T15:00:30.000Z" }),
    ])
    await runEventReminders(admin as never, NOW)
    expect(mocks.createNotification).toHaveBeenCalledWith(
      admin,
      expect.objectContaining({
        message: expect.objectContaining({
          key: "eventSoonNow",
          params: expect.objectContaining({ title: "Reunião" }),
        }),
      }),
    )
  })

  it("evento já lembrado não repete", async () => {
    const admin = createAdmin([
      makeEvent({ reminded_at: "2026-12-04T14:50:00.000Z" }),
    ])
    const result = await runEventReminders(admin as never, NOW)
    expect(result).toEqual({ reminded: 0 })
    expect(mocks.createNotification).not.toHaveBeenCalled()
  })

  it("evento que já começou não é lembrado", async () => {
    const admin = createAdmin([
      makeEvent({ start_at: "2026-12-04T14:55:00.000Z" }),
    ])
    const result = await runEventReminders(admin as never, NOW)
    expect(result).toEqual({ reminded: 0 })
    expect(mocks.createNotification).not.toHaveBeenCalled()
  })

  it("evento fora da janela de 20 min não é lembrado", async () => {
    const admin = createAdmin([
      makeEvent({ start_at: "2026-12-04T15:30:00.000Z" }),
    ])
    expect(await runEventReminders(admin as never, NOW)).toEqual({
      reminded: 0,
    })
  })

  it("evento remarcado (reminded_at nulo de novo) lembra outra vez", async () => {
    const events = [makeEvent()]
    const admin = createAdmin(events)
    await runEventReminders(admin as never, NOW)
    await runEventReminders(admin as never, NOW)
    expect(mocks.createNotification).toHaveBeenCalledTimes(1)

    // O trigger do banco zera reminded_at quando start_at muda.
    events[0].reminded_at = null
    events[0].start_at = "2026-12-04T15:10:00.000Z"
    await runEventReminders(admin as never, NOW)
    expect(mocks.createNotification).toHaveBeenCalledTimes(2)
  })

  it("falha em um evento não interrompe o lote", async () => {
    const admin = createAdmin([
      makeEvent({ id: "ev-1" }),
      makeEvent({ id: "ev-2", title: "Café" }),
    ])
    mocks.createNotification.mockRejectedValueOnce(new Error("boom"))
    const result = await runEventReminders(admin as never, NOW)
    expect(mocks.createNotification).toHaveBeenCalledTimes(2)
    expect(result).toEqual({ reminded: 1 })
  })

  it("aviso que retorna false devolve a reivindicação", async () => {
    const events = [makeEvent()]
    const admin = createAdmin(events)
    mocks.createNotification.mockResolvedValueOnce(false)
    const result = await runEventReminders(admin as never, NOW)
    expect(result).toEqual({ reminded: 0 })
    expect(admin.updates).toHaveLength(2)
    expect(admin.updates[1].patch).toEqual({ reminded_at: null })
    expect(admin.updates[1].eqs).toEqual([
      ["id", "ev-1"],
      ["reminded_at", NOW.toISOString()],
    ])
    expect(events[0].reminded_at).toBeNull()
  })

  it("aviso que lança devolve a reivindicação e segue o lote", async () => {
    const events = [
      makeEvent({ id: "ev-1" }),
      makeEvent({ id: "ev-2", title: "Café" }),
    ]
    const admin = createAdmin(events)
    mocks.createNotification.mockRejectedValueOnce(new Error("boom"))
    const result = await runEventReminders(admin as never, NOW)
    expect(result).toEqual({ reminded: 1 })
    expect(mocks.createNotification).toHaveBeenCalledTimes(2)
    expect(
      admin.updates.some(
        (u) =>
          u.patch.reminded_at === null &&
          u.eqs.some(([c, v]) => c === "id" && v === "ev-1") &&
          u.eqs.some(
            ([c, v]) => c === "reminded_at" && v === NOW.toISOString(),
          ),
      ),
    ).toBe(true)
    expect(events[0].reminded_at).toBeNull()
    expect(events[1].reminded_at).toBe(NOW.toISOString())
  })
})
