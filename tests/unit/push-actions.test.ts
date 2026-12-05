import { beforeEach, describe, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({
  locale: "pt-BR" as "pt-BR" | "de-DE" | "en",
  user: null as { id: string } | null,
  membership: null as { tenantId: string } | null,
  vapid: { publicKey: "k", privateKey: "p", subject: "mailto:a@b.c" } as {
    publicKey: string
    privateKey: string
    subject: string
  } | null,
  upsert: vi.fn<(row: unknown, opts: unknown) => Promise<{ error: null }>>(),
  deleteCalls: [] as Array<Array<[string, string]>>,
  send: vi.fn<
    (...args: unknown[]) => Promise<{ sent: number; removed: number }>
  >(),
}))

vi.mock("@/lib/auth", () => ({ getUser: async () => state.user }))
vi.mock("@/lib/tenant", () => ({
  getActiveMembership: async () => state.membership,
}))
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      upsert: (row: unknown, opts: unknown) => state.upsert(row, opts),
    }),
  }),
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({
      delete: () => {
        const filters: Array<[string, string]> = []
        const chain = {
          eq(column: string, value: string) {
            filters.push([column, value])
            if (filters.length === 2) {
              state.deleteCalls.push(filters)
              return Promise.resolve({ error: null })
            }
            return chain
          },
        }
        return chain
      },
    }),
  }),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl")
  const all = {
    "pt-BR": (await import("@/messages/pt-BR.json")).default,
    "de-DE": (await import("@/messages/de-DE.json")).default,
    en: (await import("@/messages/en.json")).default,
  }
  return {
    getLocale: async () => state.locale,
    getTranslations: async (namespace: string) =>
      createTranslator({
        locale: state.locale,
        messages: all[state.locale],
        namespace: namespace as never,
      }),
  }
})
vi.mock("@/server/push/config", () => ({ getVapidConfig: () => state.vapid }))
vi.mock("@/server/push/deliver", () => ({
  sendPushToUser: (...args: unknown[]) => state.send(...args),
}))

import {
  removeDeviceAction,
  sendTestPushAction,
  subscribePushAction,
  unsubscribePushAction,
} from "@/server/actions/push"
import { resetPushTestLimit } from "@/server/push/test-limit"
import { deviceLabel } from "@/lib/push/device-label"

const valid = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc",
  keys: { p256dh: "BNc-_abc123", auth: "xyz-_789" },
  userAgent: "Mozilla/5.0",
}

beforeEach(() => {
  state.user = { id: "u1" }
  state.membership = { tenantId: "t1" }
  state.vapid = { publicKey: "k", privateKey: "p", subject: "mailto:a@b.c" }
  state.upsert.mockReset().mockResolvedValue({ error: null })
  state.send.mockReset().mockResolvedValue({ sent: 1, removed: 0 })
  state.deleteCalls.length = 0
  resetPushTestLimit()
})

describe("subscribePushAction", () => {
  it("rejeita endpoint http e chaves longas", async () => {
    const http = await subscribePushAction({
      ...valid,
      endpoint: "http://fcm.googleapis.com/x",
    })
    expect(http).toHaveProperty("error")
    const long = await subscribePushAction({
      ...valid,
      keys: { p256dh: "a".repeat(201), auth: "b" },
    })
    expect(long).toHaveProperty("error")
    expect(state.upsert).not.toHaveBeenCalled()
  })

  it("sem sessão → erro", async () => {
    state.user = null
    expect(await subscribePushAction(valid)).toHaveProperty("error")
    expect(state.upsert).not.toHaveBeenCalled()
  })

  it("sem empresa → erro", async () => {
    state.membership = null
    expect(await subscribePushAction(valid)).toHaveProperty("error")
  })

  it("de outro usuário no mesmo endpoint reatribui user_id", async () => {
    await subscribePushAction(valid)
    state.user = { id: "u2" }
    expect(await subscribePushAction(valid)).toEqual({ ok: true })
    expect(state.upsert).toHaveBeenCalledTimes(2)
    const [row, opts] = state.upsert.mock.calls[1] as [
      { user_id: string; endpoint: string },
      { onConflict: string },
    ]
    expect(row.user_id).toBe("u2")
    expect(row.endpoint).toBe(valid.endpoint)
    expect(opts.onConflict).toBe("endpoint")
  })

  it("corta o userAgent em 200 caracteres", async () => {
    await subscribePushAction({ ...valid, userAgent: "x".repeat(500) })
    const row = state.upsert.mock.calls[0][0] as { user_agent: string }
    expect(row.user_agent).toHaveLength(200)
  })
})

describe("unsubscribe/remove", () => {
  it("unsubscribe só apaga com o user_id da sessão", async () => {
    await unsubscribePushAction({ endpoint: valid.endpoint })
    expect(state.deleteCalls[0]).toEqual([
      ["endpoint", valid.endpoint],
      ["user_id", "u1"],
    ])
  })

  it("remove por id também filtra pelo user_id da sessão", async () => {
    await removeDeviceAction({ id: "d1" })
    expect(state.deleteCalls[0]).toEqual([
      ["id", "d1"],
      ["user_id", "u1"],
    ])
  })

  it("sem sessão não apaga nada", async () => {
    state.user = null
    expect(await unsubscribePushAction({ endpoint: "x" })).toHaveProperty(
      "error",
    )
    expect(await removeDeviceAction({ id: "d1" })).toHaveProperty("error")
    expect(state.deleteCalls).toHaveLength(0)
  })
})

describe("sendTestPushAction", () => {
  it("sem VAPID → erro", async () => {
    state.vapid = null
    expect(await sendTestPushAction()).toHaveProperty("error")
    expect(state.send).not.toHaveBeenCalled()
  })

  it("envia o payload de teste ao próprio usuário", async () => {
    expect(await sendTestPushAction()).toEqual({ ok: true, sent: 1 })
    const [, userId, payload] = state.send.mock.calls[0] as [
      unknown,
      string,
      Record<string, string>,
    ]
    expect(userId).toBe("u1")
    expect(payload).toEqual({
      title: "Orbit: notificação de teste",
      body: "Se você está vendo isto, as notificações estão funcionando neste aparelho.",
      url: "/app/configuracoes?tab=notificacoes",
      tag: "test",
    })
  })

  it("4º teste no mesmo minuto → erro de limite", async () => {
    for (let i = 0; i < 3; i++) {
      expect(await sendTestPushAction()).toHaveProperty("ok", true)
    }
    expect(await sendTestPushAction()).toHaveProperty("error")
    expect(state.send).toHaveBeenCalledTimes(3)
  })
})

describe("mensagens por idioma", () => {
  it("de-DE devolve erros e payload de teste em alemão", async () => {
    state.locale = "de-DE"
    try {
      state.user = null
      expect(await removeDeviceAction({ id: "d1" })).toEqual({
        error: "Sitzung abgelaufen. Bitte melden Sie sich erneut an.",
      })
      state.user = { id: "u1" }
      expect(await subscribePushAction({} as never)).toEqual({
        error: "Ungültige Anmeldung.",
      })
      await sendTestPushAction()
      const payload = state.send.mock.calls[0][2] as { title: string }
      expect(payload.title).toBe("Orbit: Testbenachrichtigung")
    } finally {
      state.locale = "pt-BR"
    }
  })
})

describe("deviceLabel", () => {
  it("reconhece Chrome/Windows, Safari/iPhone, Edge e cai em Navegador", () => {
    expect(
      deviceLabel(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      ),
    ).toBe("Chrome · Windows")
    expect(
      deviceLabel(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("Safari · iPhone")
    expect(
      deviceLabel(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0",
      ),
    ).toBe("Edge · Windows")
    expect(deviceLabel(null)).toBe("Navegador")
    expect(deviceLabel("???")).toBe("Navegador")
  })
})
