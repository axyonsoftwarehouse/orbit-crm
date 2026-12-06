import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"

const actions = vi.hoisted(() => ({
  subscribePushAction: vi.fn(async (arg?: unknown) => ({ ok: true, arg })),
  unsubscribePushAction: vi.fn(async (arg?: unknown) => ({ ok: true, arg })),
  removeDeviceAction: vi.fn(async (arg?: unknown) => ({ ok: true, arg })),
  sendTestPushAction: vi.fn(async () => ({ ok: true, sent: 1 })),
}))
vi.mock("@/server/actions/push", () => actions)
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import { PushSection } from "@/app/app/configuracoes/push-section"
import ptBR from "@/messages/pt-BR.json"

const KEY = "BNc-_abc"
const devices = [
  {
    id: "d1",
    endpoint: "https://push.example/abc",
    label: "Chrome · Windows",
    createdAt: "2026-03-05T12:00:00Z",
  },
]

const subscribe = vi.fn()
let existing: unknown = null

function setup(opts: {
  permission?: NotificationPermission
  push?: boolean
  sw?: boolean
  ua?: string
  standalone?: boolean
}) {
  const {
    permission = "default",
    push = true,
    sw = true,
    ua = "Mozilla/5.0 (Windows NT 10.0) Chrome/120",
    standalone = false,
  } = opts
  vi.stubGlobal("Notification", {
    permission,
    requestPermission: vi.fn(async () => "granted"),
  })
  if (push) vi.stubGlobal("PushManager", class {})
  else delete (window as unknown as Record<string, unknown>).PushManager
  Object.defineProperty(navigator, "userAgent", {
    value: ua,
    configurable: true,
  })
  Object.defineProperty(navigator, "standalone", {
    value: standalone,
    configurable: true,
  })
  window.matchMedia = vi.fn(() => ({ matches: false })) as never
  const registration = {
    pushManager: {
      getSubscription: vi.fn(async () => existing),
      subscribe,
    },
  }
  if (sw) {
    Object.defineProperty(navigator, "serviceWorker", {
      value: {
        ready: Promise.resolve(registration),
        getRegistration: async () => registration,
      },
      configurable: true,
    })
  } else {
    delete (navigator as unknown as Record<string, unknown>).serviceWorker
  }
}

function renderSection(
  vapid: string | null = KEY,
  list: typeof devices = devices,
) {
  return render(
    <NextIntlClientProvider locale="pt-BR" messages={ptBR}>
      <PushSection
        vapidPublicKey={vapid}
        devices={list}
        timeZone="America/Sao_Paulo"
      />
    </NextIntlClientProvider>,
  )
}

beforeEach(() => {
  existing = null
  subscribe.mockReset()
  Object.values(actions).forEach((fn) => fn.mockClear())
})
afterEach(() => vi.unstubAllGlobals())

describe("PushSection", () => {
  it("sem suporte", async () => {
    setup({ push: false })
    renderSection()
    expect(
      await screen.findByText("Este navegador não recebe notificações."),
    ).toBeInTheDocument()
  })

  it("iOS fora do modo standalone", async () => {
    setup({
      push: false,
      sw: true,
      ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)",
    })
    renderSection()
    expect(
      await screen.findByText(
        "No iPhone, primeiro instale o Orbit: toque em Compartilhar → Adicionar à Tela de Início. Depois abra o Orbit pelo ícone e ative aqui.",
      ),
    ).toBeInTheDocument()
  })

  it("VAPID nulo", async () => {
    setup({})
    renderSection(null)
    expect(
      await screen.findByText("Notificações indisponíveis no momento."),
    ).toBeInTheDocument()
  })

  it("permissão negada", async () => {
    setup({ permission: "denied" })
    renderSection()
    expect(
      await screen.findByText(
        "As notificações estão bloqueadas neste navegador. Libere nas configurações do site (ícone de cadeado ao lado do endereço) e tente de novo.",
      ),
    ).toBeInTheDocument()
  })

  it("não ativado mostra o botão e ativa com a chave aplicada", async () => {
    setup({})
    const sub = {
      endpoint: "https://push.example/abc",
      toJSON: () => ({ keys: { p256dh: "pk", auth: "ak" } }),
      unsubscribe: vi.fn(),
    }
    subscribe.mockResolvedValue(sub)
    renderSection()
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Ativar notificações neste aparelho",
      }),
    )
    await waitFor(() => expect(actions.subscribePushAction).toHaveBeenCalled())
    const arg = subscribe.mock.calls[0][0] as {
      userVisibleOnly: boolean
      applicationServerKey: Uint8Array
    }
    expect(arg.userVisibleOnly).toBe(true)
    expect(arg.applicationServerKey).toBeInstanceOf(Uint8Array)
    expect(Array.from(arg.applicationServerKey.slice(0, 3))).toEqual([
      0x04, 0xd7, 0x3e,
    ])
    expect(actions.subscribePushAction).toHaveBeenCalledWith({
      endpoint: "https://push.example/abc",
      keys: { p256dh: "pk", auth: "ak" },
      userAgent: navigator.userAgent,
    })
    expect(await screen.findByText("Ativado ✓")).toBeInTheDocument()
  })

  it("ativado mostra desativar e teste", async () => {
    setup({ permission: "granted" })
    existing = { endpoint: "https://push.example/abc" }
    renderSection()
    expect(await screen.findByText("Ativado ✓")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Desativar neste aparelho" }),
    ).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole("button", { name: "Enviar notificação de teste" }),
    )
    expect(actions.sendTestPushAction).toHaveBeenCalled()
  })

  it("mostra o silêncio e a lista de aparelhos; Remover chama a action", async () => {
    setup({})
    renderSection()
    expect(
      await screen.findByText(
        "Silêncio: 22h–7h no seu fuso (America/Sao_Paulo). Avisos desse horário chegam às 7h.",
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Chrome · Windows — ativado em 05\/03\/2026/),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Remover" }))
    expect(actions.removeDeviceAction).toHaveBeenCalledWith({ id: "d1" })
    await waitFor(() =>
      expect(screen.queryByText(/Chrome · Windows/)).not.toBeInTheDocument(),
    )
  })

  it("inscrição local sem linha no servidor mostra o estado não ativado", async () => {
    setup({ permission: "granted" })
    existing = { endpoint: "https://push.example/outro" }
    renderSection()
    expect(
      await screen.findByRole("button", {
        name: "Ativar notificações neste aparelho",
      }),
    ).toBeInTheDocument()
    expect(screen.queryByText("Ativado ✓")).not.toBeInTheDocument()
  })

  it("se a action lançar erro, cancela a inscrição do navegador", async () => {
    setup({})
    const unsubscribe = vi.fn(async () => true)
    subscribe.mockResolvedValue({
      endpoint: "https://push.example/abc",
      toJSON: () => ({ keys: { p256dh: "pk", auth: "ak" } }),
      unsubscribe,
    })
    actions.subscribePushAction.mockRejectedValueOnce(new Error("rede"))
    renderSection()
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Ativar notificações neste aparelho",
      }),
    )
    await waitFor(() => expect(unsubscribe).toHaveBeenCalled())
  })

  it("remover o aparelho atual cancela a inscrição local", async () => {
    setup({ permission: "granted" })
    const unsubscribe = vi.fn(async () => true)
    existing = { endpoint: "https://push.example/abc", unsubscribe }
    renderSection()
    await screen.findByText("Ativado ✓")
    await userEvent.click(screen.getByRole("button", { name: "Remover" }))
    await waitFor(() => expect(unsubscribe).toHaveBeenCalled())
    expect(
      await screen.findByRole("button", {
        name: "Ativar notificações neste aparelho",
      }),
    ).toBeInTheDocument()
  })
})
