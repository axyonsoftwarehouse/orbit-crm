// @vitest-environment node
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { describe, expect, it, vi } from "vitest"
import manifest from "@/app/manifest"

const root = process.cwd()
const swSource = () => readFileSync(path.join(root, "public/sw.js"), "utf8")

type Handler = (event: Record<string, unknown>) => void

function loadSw(opts: { windows?: Record<string, unknown>[] } = {}) {
  const handlers: Record<string, Handler> = {}
  const showNotification = vi.fn(() => Promise.resolve())
  const openWindow = vi.fn(() => Promise.resolve())
  const claim = vi.fn(() => Promise.resolve())
  const fetchMock = vi.fn(() => Promise.resolve({ ok: true }))
  const self = {
    location: { origin: "https://orbit.test" },
    addEventListener: (type: string, fn: Handler) => {
      handlers[type] = fn
    },
    registration: { showNotification },
    clients: {
      matchAll: vi.fn(() => Promise.resolve(opts.windows ?? [])),
      openWindow,
      claim,
    },
    skipWaiting: vi.fn(),
  }
  vm.runInNewContext(swSource(), { self, fetch: fetchMock, URL, JSON })
  return { handlers, showNotification, openWindow, fetchMock, self, claim }
}

describe("manifest", () => {
  const m = manifest()

  it("tem start_url /app, display standalone e ícones 192/512/maskable", () => {
    expect(m.name).toBe("Orbit CRM")
    expect(m.short_name).toBe("Orbit")
    expect(m.start_url).toBe("/app")
    expect(m.scope).toBe("/")
    expect(m.display).toBe("standalone")
    expect(m.lang).toBe("pt-BR")
    expect(m.theme_color).toBe("#0062ff")
    const sizes = (m.icons ?? []).map((i) => `${i.sizes}:${i.purpose}`)
    expect(sizes).toContain("192x192:any")
    expect(sizes).toContain("512x512:any")
    expect(sizes).toContain("512x512:maskable")
  })

  it("os arquivos de ícone existem em public/icons", () => {
    for (const icon of m.icons ?? []) {
      expect(existsSync(path.join(root, "public", icon.src))).toBe(true)
    }
    expect(m.icons?.length).toBe(3)
  })
})

describe("sw.js", () => {
  it("não registra listener de fetch", () => {
    const { handlers } = loadSw()
    expect(handlers.fetch).toBeUndefined()
    expect(swSource()).not.toMatch(/caches\./)
  })

  it("push mostra a notificação com tag", async () => {
    const { handlers, showNotification } = loadSw()
    let pending: Promise<unknown> | undefined
    handlers.push({
      data: {
        json: () => ({
          title: "Oi",
          body: "Corpo",
          url: "/app/tarefas",
          tag: "n1",
        }),
      },
      waitUntil: (p: Promise<unknown>) => {
        pending = p
      },
    })
    await pending
    expect(showNotification).toHaveBeenCalledWith("Oi", {
      body: "Corpo",
      tag: "n1",
      data: { url: "/app/tarefas" },
      icon: "/icons/icon-192.png",
    })
  })

  it("o clique com url externa abre /app", async () => {
    const { handlers, openWindow } = loadSw()
    const close = vi.fn()
    let pending: Promise<unknown> | undefined
    handlers.notificationclick({
      notification: { close, data: { url: "https://evil.example/x" } },
      waitUntil: (p: Promise<unknown>) => {
        pending = p
      },
    })
    await pending
    expect(close).toHaveBeenCalled()
    expect(openWindow).toHaveBeenCalledWith("/app")
  })

  it("o clique foca e navega numa janela aberta da mesma origem", async () => {
    const focus = vi.fn(() => Promise.resolve())
    const navigate = vi.fn(() => Promise.resolve())
    const { handlers, openWindow } = loadSw({
      windows: [
        { url: "https://orbit.test/app/x", focus, navigate },
        { url: "https://outro.test/", focus: vi.fn(), navigate: vi.fn() },
      ],
    })
    let pending: Promise<unknown> | undefined
    handlers.notificationclick({
      notification: { close: vi.fn(), data: { url: "/app/tarefas" } },
      waitUntil: (p: Promise<unknown>) => {
        pending = p
      },
    })
    await pending
    expect(focus).toHaveBeenCalled()
    expect(navigate).toHaveBeenCalledWith("/app/tarefas")
    expect(openWindow).not.toHaveBeenCalled()
  })

  it("activate assume o controle das janelas abertas", async () => {
    const { handlers, claim } = loadSw()
    let pending: Promise<unknown> | undefined
    handlers.activate({
      waitUntil: (p: Promise<unknown>) => {
        pending = p
      },
    })
    await pending
    expect(claim).toHaveBeenCalled()
  })

  it("o clique abre uma janela nova se navigate rejeitar", async () => {
    const focus = vi.fn(() => Promise.resolve())
    const navigate = vi.fn(() => Promise.reject(new TypeError("uncontrolled")))
    const { handlers, openWindow } = loadSw({
      windows: [{ url: "https://orbit.test/app/x", focus, navigate }],
    })
    let pending: Promise<unknown> | undefined
    handlers.notificationclick({
      notification: { close: vi.fn(), data: { url: "/app/tarefas" } },
      waitUntil: (p: Promise<unknown>) => {
        pending = p
      },
    })
    await pending
    expect(navigate).toHaveBeenCalledWith("/app/tarefas")
    expect(openWindow).toHaveBeenCalledWith("/app/tarefas")
  })

  it("o clique ignora janelas fora de /app e abre uma nova", async () => {
    const portal = {
      url: "https://orbit.test/portal/x",
      focus: vi.fn(),
      navigate: vi.fn(),
    }
    const { handlers, openWindow } = loadSw({ windows: [portal] })
    let pending: Promise<unknown> | undefined
    handlers.notificationclick({
      notification: { close: vi.fn(), data: { url: "/app/tarefas" } },
      waitUntil: (p: Promise<unknown>) => {
        pending = p
      },
    })
    await pending
    expect(portal.focus).not.toHaveBeenCalled()
    expect(openWindow).toHaveBeenCalledWith("/app/tarefas")
  })

  it("o clique prefere a janela /app a uma do portal", async () => {
    const focus = vi.fn(() => Promise.resolve())
    const navigate = vi.fn(() => Promise.resolve())
    const portal = {
      url: "https://orbit.test/portal",
      focus: vi.fn(),
      navigate: vi.fn(),
    }
    const { handlers, openWindow } = loadSw({
      windows: [portal, { url: "https://orbit.test/app", focus, navigate }],
    })
    let pending: Promise<unknown> | undefined
    handlers.notificationclick({
      notification: { close: vi.fn(), data: { url: "/app/tarefas" } },
      waitUntil: (p: Promise<unknown>) => {
        pending = p
      },
    })
    await pending
    expect(focus).toHaveBeenCalled()
    expect(portal.focus).not.toHaveBeenCalled()
    expect(openWindow).not.toHaveBeenCalled()
  })

  it("pushsubscriptionchange reinscreve e avisa o servidor", async () => {
    const { handlers, fetchMock, self } = loadSw()
    const newSub = { toJSON: () => ({ endpoint: "new" }) }
    const subscribe = vi.fn(() => Promise.resolve(newSub))
    ;(self.registration as Record<string, unknown>).pushManager = { subscribe }
    let pending: Promise<unknown> | undefined
    handlers.pushsubscriptionchange({
      oldSubscription: {
        options: { applicationServerKey: "k", userVisibleOnly: true },
        toJSON: () => ({ endpoint: "old" }),
      },
      waitUntil: (p: Promise<unknown>) => {
        pending = p
      },
    })
    await pending
    expect(subscribe).toHaveBeenCalled()
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      { method: string; body: string },
    ]
    expect(url).toBe("/api/push/resubscribe")
    expect(init.method).toBe("POST")
    expect(JSON.parse(init.body)).toEqual({
      old: { endpoint: "old" },
      new: { endpoint: "new" },
    })
  })
})
