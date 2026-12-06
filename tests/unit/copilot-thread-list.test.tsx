import { describe, expect, it, vi } from "vitest"
import { render as rtlRender, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"
import type { ReactElement } from "react"
import ptBR from "@/messages/pt-BR.json"

function render(ui: ReactElement) {
  return rtlRender(
    <NextIntlClientProvider
      locale="pt-BR"
      timeZone="America/Sao_Paulo"
      messages={ptBR}
    >
      {ui}
    </NextIntlClientProvider>,
  )
}

const pathname = vi.hoisted(() => ({ value: "/app/assistente" }))
const actions = vi.hoisted(() => ({
  renameThreadAction: vi.fn(async () => ({ ok: true })),
  archiveThreadAction: vi.fn(async () => ({ ok: true })),
  deleteThreadAction: vi.fn(async () => ({ ok: true })),
}))
const push = vi.hoisted(() => vi.fn())

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.value,
  useRouter: () => ({ push, refresh: vi.fn() }),
}))
vi.mock("@/server/actions/copilot-threads", () => actions)

import { ThreadList, groupThreads } from "@/components/app/copilot/thread-list"
import { NAV_ITEMS, visibleNavItems } from "@/components/app/nav-items"

const NOW = new Date("2026-12-03T12:00:00Z")
const thread = (id: string, title: string, updated: string) => ({
  id,
  title,
  archived_at: null,
  created_at: updated,
  updated_at: updated,
})

describe("groupThreads", () => {
  it("agrupa Hoje/Ontem/Últimos 7 dias/Mais antigas no fuso de Berlim", () => {
    const groups = groupThreads(
      [
        thread("a", "A", "2026-12-03T10:00:00Z"),
        thread("b", "B", "2026-12-02T10:00:00Z"),
        thread("c", "C", "2026-11-30T10:00:00Z"),
        thread("d", "D", "2026-10-01T10:00:00Z"),
      ],
      "Europe/Berlin",
      NOW,
    )
    expect(groups.map((g) => [g.label, g.threads.map((t) => t.id)])).toEqual([
      ["Hoje", ["a"]],
      ["Ontem", ["b"]],
      ["Últimos 7 dias", ["c"]],
      ["Mais antigas", ["d"]],
    ])
  })

  it("usa a data local: 23:30 UTC de ontem já é hoje em Berlim", () => {
    const groups = groupThreads(
      [thread("a", "A", "2026-12-02T23:30:00Z")],
      "Europe/Berlin",
      NOW,
    )
    expect(groups[0].label).toBe("Hoje")
  })
})

describe("ThreadList", () => {
  it("renderiza os rótulos dos grupos e apaga só após confirmação", async () => {
    const user = userEvent.setup()
    render(
      <ThreadList
        threads={[
          thread("a", "Conversa de hoje", "2026-12-03T10:00:00Z"),
          thread("b", "Conversa de ontem", "2026-12-02T10:00:00Z"),
        ]}
        archivedThreads={[]}
        timeZone="Europe/Berlin"
        now={NOW.toISOString()}
      />,
    )
    expect(screen.getByText("Hoje")).toBeTruthy()
    expect(screen.getByText("Ontem")).toBeTruthy()

    await user.click(
      screen.getByRole("button", { name: /apagar conversa de hoje/i }),
    )
    expect(actions.deleteThreadAction).not.toHaveBeenCalled()
    const dialog = await screen.findByRole("dialog")
    await user.click(within(dialog).getByRole("button", { name: /apagar/i }))
    expect(actions.deleteThreadAction).toHaveBeenCalledWith("a")
  })
})

describe("menu", () => {
  it("omite o Assistente com copilotEnabled=false", () => {
    expect(
      visibleNavItems({ copilotEnabled: false }).some(
        (i) => i.href === "/app/assistente",
      ),
    ).toBe(false)
    const on = visibleNavItems({ copilotEnabled: true })
    expect(on.find((i) => i.href === "/app/assistente")?.key).toBe("assistant")
    expect(NAV_ITEMS.some((i) => i.href === "/app/assistente")).toBe(false)
  })
})
