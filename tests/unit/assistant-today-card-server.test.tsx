import { beforeEach, describe, expect, it, vi } from "vitest"
import type { TodayBriefing, TodayBriefingResponse } from "@/lib/ai/today"
import { todayIso } from "@/lib/format"
import type { TodaySignal } from "@/server/ai/assistant/tenant/signals"
import type { AssistantBriefingRow } from "@/server/queries/assistant-briefings"

const supabaseClient = { tag: "ssr" }

const {
  getCachedBriefingMock,
  listDismissedItemKeysMock,
  collectTodaySignalsMock,
  buildFallbackBriefingMock,
  loggerWarn,
} = vi.hoisted(() => ({
  getCachedBriefingMock: vi.fn(),
  listDismissedItemKeysMock: vi.fn(),
  collectTodaySignalsMock: vi.fn(),
  buildFallbackBriefingMock: vi.fn(),
  loggerWarn: vi.fn(),
}))

vi.mock("next-intl/server", () => ({
  getLocale: async () => "pt-BR",
  getTimeZone: async () => "America/Sao_Paulo",
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => supabaseClient,
}))
vi.mock("@/server/queries/assistant-briefings", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/server/queries/assistant-briefings")
    >()
  return {
    ...actual,
    getCachedBriefing: getCachedBriefingMock,
    listDismissedItemKeys: listDismissedItemKeysMock,
  }
})
vi.mock("@/server/ai/assistant/tenant/signals", () => ({
  collectTodaySignals: collectTodaySignalsMock,
}))
vi.mock("@/server/ai/assistant/tenant/briefing", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/server/ai/assistant/tenant/briefing")
    >()
  return { ...actual, buildFallbackBriefing: buildFallbackBriefingMock }
})
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: loggerWarn, error: vi.fn() },
}))
vi.mock("@/components/app/assistant/today-card-client", () => ({
  TodayCardClient: () => null,
}))

import { TodayCard } from "@/components/app/assistant/today-card"

const cachedBriefing: TodayBriefing = {
  summary: "Resumo do dia",
  items: [
    {
      signalId: "signal-1",
      kind: "invoice",
      title: "Fatura INV-104",
      facts: ["Vence hoje"],
      why: "Está atrasada.",
      nextStep: "Cobrar o cliente.",
      url: "/app/faturas/f1",
    },
    {
      signalId: "signal-2",
      kind: "task",
      title: "Tarefa urgente",
      facts: ["Vence amanhã"],
      why: "Perto do prazo.",
      nextStep: "Planejar a entrega.",
      url: "/app/tarefas/t1",
    },
  ],
}

const cachedRow: AssistantBriefingRow = {
  id: "b1",
  payload: cachedBriefing,
  role: "member",
  source: "ai",
  generatedAt: "2026-12-01T12:00:00.000Z",
}

const signal: TodaySignal = {
  id: "signal-2",
  kind: "task",
  title: "Tarefa urgente",
  facts: ["Vence amanhã"],
  severity: 80,
  url: "/app/tarefas/t1",
}

const fallbackBriefing: TodayBriefing = {
  summary: "1 item pede atenção hoje.",
  items: [cachedBriefing.items[1]!],
}

async function renderCard() {
  const element = await TodayCard({
    tenantId: "t1",
    userId: "u1",
    role: "member",
  })
  return {
    element,
    initial: element.props.initial as TodayBriefingResponse | null,
  }
}

describe("TodayCard", () => {
  beforeEach(() => {
    getCachedBriefingMock.mockReset()
    getCachedBriefingMock.mockResolvedValue(null)
    listDismissedItemKeysMock.mockReset()
    listDismissedItemKeysMock.mockResolvedValue([])
    collectTodaySignalsMock.mockReset()
    collectTodaySignalsMock.mockResolvedValue([])
    buildFallbackBriefingMock.mockReset()
    buildFallbackBriefingMock.mockReturnValue(fallbackBriefing)
    loggerWarn.mockReset()
  })

  it("cache com dispensas entrega o briefing filtrado ao client", async () => {
    getCachedBriefingMock.mockResolvedValue(cachedRow)
    listDismissedItemKeysMock.mockResolvedValue(["signal-1"])

    const { element, initial } = await renderCard()

    expect(listDismissedItemKeysMock).toHaveBeenCalledWith({
      tenantId: "t1",
      userId: "u1",
      briefingId: "b1",
      client: supabaseClient,
    })
    expect(initial).toMatchObject({
      briefingId: "b1",
      source: "ai",
      summary: "1 item pede atenção hoje.",
    })
    expect(initial?.items.map((item) => item.signalId)).toEqual(["signal-2"])
    expect(collectTodaySignalsMock).not.toHaveBeenCalled()
    expect(element.key).toBe(`t1:${todayIso()}:member:pt-BR`)
  })

  it("cache de outro papel não é usado e cai no fallback dos sinais", async () => {
    getCachedBriefingMock.mockResolvedValue({ ...cachedRow, role: "owner" })
    collectTodaySignalsMock.mockResolvedValue([signal])

    const { element, initial } = await renderCard()

    expect(listDismissedItemKeysMock).not.toHaveBeenCalled()
    expect(buildFallbackBriefingMock).toHaveBeenCalledWith([signal], "pt-BR")
    expect(initial).toMatchObject({
      briefingId: null,
      source: "fallback",
      summary: fallbackBriefing.summary,
      items: fallbackBriefing.items,
    })
    expect(element.key).toBe(`t1:${todayIso()}:member:pt-BR`)
  })

  it("sem cache entrega o fallback determinístico sem briefingId", async () => {
    collectTodaySignalsMock.mockResolvedValue([signal])

    const { element, initial } = await renderCard()

    expect(buildFallbackBriefingMock).toHaveBeenCalledWith([signal], "pt-BR")
    expect(listDismissedItemKeysMock).not.toHaveBeenCalled()
    expect(initial).toMatchObject({
      briefingId: null,
      source: "fallback",
      summary: fallbackBriefing.summary,
      items: fallbackBriefing.items,
      generatedAt: expect.any(String),
    })
    expect(element.key).toBe(`t1:${todayIso()}:member:pt-BR`)
  })

  it("falha na coleta entrega initial nulo e registra o erro", async () => {
    collectTodaySignalsMock.mockRejectedValue(new Error("boom"))

    const { initial } = await renderCard()

    expect(initial).toBeNull()
    expect(buildFallbackBriefingMock).not.toHaveBeenCalled()
    expect(loggerWarn).toHaveBeenCalledWith(
      "assistant.today_card_fallback_failed",
      { error: "Error: boom" },
    )
  })
})
