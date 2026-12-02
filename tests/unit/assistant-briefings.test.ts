import { beforeEach, describe, expect, it, vi } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { TodayBriefing } from "@/lib/ai/today"
import type { Database } from "@/lib/database.types"
import { createSupabaseMock, hasCall } from "./supabase-mock"

const loggerMock = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
}))

vi.mock("@/lib/logger", () => ({ logger: loggerMock }))

import {
  filterDismissed,
  getCachedBriefing,
  listDismissedItemKeys,
  recordBriefingFeedback,
  toBriefingResponse,
  upsertBriefing,
} from "@/server/queries/assistant-briefings"

function clientOf(mock: ReturnType<typeof createSupabaseMock>) {
  return mock.client as unknown as SupabaseClient<Database>
}

const briefingWithTwoItems: TodayBriefing = {
  summary: "Resumo do dia",
  items: [
    {
      signalId: "task:1",
      kind: "task",
      title: "Tarefa 1",
      facts: ["Vence hoje"],
      why: "Está atrasada.",
      nextStep: "Revisar o prazo.",
      url: "/app/tarefas/1",
    },
    {
      signalId: "task:2",
      kind: "task",
      title: "Tarefa 2",
      facts: ["Vence amanhã"],
      why: "Perto do prazo.",
      nextStep: "Planejar a entrega.",
      url: "/app/tarefas/2",
    },
  ],
}

describe("briefings do assistente", () => {
  beforeEach(() => {
    loggerMock.warn.mockClear()
    loggerMock.error.mockClear()
  })

  it("getCachedBriefing filtra tenant, usuário e dia", async () => {
    const mock = createSupabaseMock({
      assistant_briefings: {
        data: {
          id: "b1",
          payload: { summary: "Resumo", items: [] },
          role: "owner",
          source: "ai",
          generated_at: "2026-12-01T12:00:00.000Z",
        },
        error: null,
      },
    })

    const row = await getCachedBriefing({
      tenantId: "t1",
      userId: "u1",
      date: "2026-12-01",
      client: clientOf(mock),
    })

    expect(row).toMatchObject({
      id: "b1",
      role: "owner",
      source: "ai",
      generatedAt: "2026-12-01T12:00:00.000Z",
    })
    const calls = mock.callsFor("assistant_briefings")[0]!
    expect(hasCall(calls, "eq", "tenant_id", "t1")).toBe(true)
    expect(hasCall(calls, "eq", "user_id", "u1")).toBe(true)
    expect(hasCall(calls, "eq", "briefing_date", "2026-12-01")).toBe(true)
    expect(
      hasCall(calls, "select", "id, payload, role, source, generated_at"),
    ).toBe(true)
  })

  it("papel desconhecido no cache cai em member", async () => {
    const mock = createSupabaseMock({
      assistant_briefings: {
        data: {
          id: "b1",
          payload: { summary: "Resumo", items: [] },
          role: "super-admin",
          source: "ai",
          generated_at: "2026-12-01T12:00:00.000Z",
        },
        error: null,
      },
    })

    await expect(
      getCachedBriefing({
        tenantId: "t1",
        userId: "u1",
        date: "2026-12-01",
        client: clientOf(mock),
      }),
    ).resolves.toMatchObject({ role: "member" })
  })

  it("payload inválido vira null e loga", async () => {
    const mock = createSupabaseMock({
      assistant_briefings: {
        data: { id: "b1", payload: {}, source: "ai" },
        error: null,
      },
    })

    await expect(
      getCachedBriefing({
        tenantId: "t1",
        userId: "u1",
        date: "2026-12-01",
        client: clientOf(mock),
      }),
    ).resolves.toBeNull()
    expect(loggerMock.warn).toHaveBeenCalledWith(
      "assistant.briefing_invalid_payload",
      expect.objectContaining({ briefing_id: "b1" }),
    )
  })

  it("getCachedBriefing devolve null quando a query falha", async () => {
    const mock = createSupabaseMock({
      assistant_briefings: { data: null, error: { message: "boom" } },
    })

    await expect(
      getCachedBriefing({
        tenantId: "t1",
        userId: "u1",
        date: "2026-12-01",
        client: clientOf(mock),
      }),
    ).resolves.toBeNull()
  })

  it("upsert usa a chave do dia e grava o papel", async () => {
    const mock = createSupabaseMock({
      assistant_briefings: {
        data: {
          id: "b1",
          payload: { summary: "x", items: [] },
          role: "admin",
          source: "ai",
          generated_at: "...",
        },
        error: null,
      },
    })

    await upsertBriefing({
      tenantId: "t1",
      userId: "u1",
      date: "2026-12-01",
      payload: { summary: "x", items: [] },
      role: "admin",
      source: "ai",
      model: "m",
      inputTokens: 1,
      outputTokens: 2,
      client: clientOf(mock),
    })

    const calls = mock.callsFor("assistant_briefings")[0]!
    const upsert = calls.find((call) => call.method === "upsert")
    expect(upsert?.args[1]).toEqual({
      onConflict: "tenant_id,user_id,briefing_date",
    })
    expect(upsert?.args[0]).toMatchObject({
      tenant_id: "t1",
      user_id: "u1",
      briefing_date: "2026-12-01",
      role: "admin",
    })
    expect(
      hasCall(calls, "select", "id, payload, role, source, generated_at"),
    ).toBe(true)
  })

  it("upsert devolve null quando o banco falha", async () => {
    const mock = createSupabaseMock({
      assistant_briefings: { data: null, error: { message: "boom" } },
    })

    await expect(
      upsertBriefing({
        tenantId: "t1",
        userId: "u1",
        date: "2026-12-01",
        payload: { summary: "x", items: [] },
        role: "member",
        source: "fallback",
        model: null,
        inputTokens: 0,
        outputTokens: 0,
        client: clientOf(mock),
      }),
    ).resolves.toBeNull()
    expect(loggerMock.error).toHaveBeenCalled()
  })

  it("filterDismissed remove os itens pelo signalId", () => {
    expect(
      filterDismissed(briefingWithTwoItems, ["task:1"]).items.map(
        (item) => item.signalId,
      ),
    ).toEqual(["task:2"])
  })

  it("listDismissedItemKeys filtra e devolve só as chaves não nulas", async () => {
    const mock = createSupabaseMock({
      assistant_feedback: {
        data: [
          { item_key: "task:1" },
          { item_key: "task:1" },
          { item_key: null },
          { item_key: "task:2" },
        ],
        error: null,
      },
    })

    await expect(
      listDismissedItemKeys({
        tenantId: "t1",
        userId: "u1",
        briefingId: "b1",
        client: clientOf(mock),
      }),
    ).resolves.toEqual(["task:1", "task:2"])

    const calls = mock.callsFor("assistant_feedback")[0]!
    expect(hasCall(calls, "eq", "tenant_id", "t1")).toBe(true)
    expect(hasCall(calls, "eq", "user_id", "u1")).toBe(true)
    expect(hasCall(calls, "eq", "briefing_id", "b1")).toBe(true)
    expect(hasCall(calls, "eq", "action", "dismissed")).toBe(true)
  })

  it("recordBriefingFeedback grava e não lança em erro", async () => {
    const mock = createSupabaseMock({
      assistant_feedback: { data: null, error: { message: "boom" } },
    })

    await expect(
      recordBriefingFeedback({
        tenantId: "t1",
        userId: "u1",
        briefingId: "b1",
        itemKey: "task:1",
        action: "dismissed",
        metadata: { source: "card" },
        client: clientOf(mock),
      }),
    ).resolves.toBeUndefined()

    const insert = mock
      .callsFor("assistant_feedback")[0]!
      .find((call) => call.method === "insert")
    expect(insert?.args[0]).toEqual({
      tenant_id: "t1",
      user_id: "u1",
      briefing_id: "b1",
      item_key: "task:1",
      action: "dismissed",
      metadata: { source: "card" },
    })
    expect(loggerMock.error).toHaveBeenCalled()
  })

  it("toBriefingResponse monta a resposta e filtra os dispensados", () => {
    expect(
      toBriefingResponse(
        {
          id: "b1",
          payload: briefingWithTwoItems,
          role: "member",
          source: "ai",
          generatedAt: "2026-12-01T12:00:00.000Z",
        },
        ["task:1"],
      ),
    ).toEqual({
      briefingId: "b1",
      summary: "Resumo do dia",
      items: [briefingWithTwoItems.items[1]],
      source: "ai",
      generatedAt: "2026-12-01T12:00:00.000Z",
    })
    expect(toBriefingResponse(null, [])).toBeNull()
  })
})
