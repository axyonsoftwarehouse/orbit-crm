import { describe, expect, it, vi } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { createSupabaseMock, hasCall } from "./supabase-mock"

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import { claimToolCall, finishToolCall } from "@/server/assistant/tool-calls"

const TENANT = "11111111-1111-4111-8111-111111111111"
const USER = "22222222-2222-4222-8222-222222222222"
const THREAD = "33333333-3333-4333-8333-333333333333"

type Call = { method: string; args: unknown[] }
type Row = { status: string; result: unknown } | null

const claimInput = {
  tenantId: TENANT,
  userId: USER,
  threadId: THREAD,
  messageId: "msg-1",
  toolCallId: "call-1",
  tool: "proposeLead" as const,
}

function leadPart(over: Record<string, unknown> = {}) {
  return {
    type: "tool-proposeLead",
    toolCallId: "call-1",
    state: "input-available",
    input: { name: "Ana" },
    ...over,
  }
}

/**
 * `message`: o que a leitura da mensagem devolve (null = outra thread/usuário).
 * `row`: linha já existente em `assistant_tool_calls` (null = nenhuma).
 */
function setup(opts: {
  message?: unknown
  row?: Row
  reclaim?: boolean
  insertError?: { code: string; message: string } | null
}) {
  const mock = createSupabaseMock({
    assistant_messages: (calls: Call[]) =>
      calls.some((c) => c.method === "update")
        ? { data: null, error: null }
        : {
            data: "message" in opts ? opts.message : null,
            error: null,
          },
    assistant_tool_calls: (calls: Call[]) => {
      if (calls.some((c) => c.method === "insert")) {
        const conflict = opts.row !== undefined && opts.row !== null
        return {
          data: null,
          error:
            opts.insertError ??
            (conflict ? { code: "23505", message: "duplicate key" } : null),
        }
      }
      if (calls.some((c) => c.method === "update")) {
        const isReclaim = calls.some(
          (c) => c.method === "eq" && c.args[0] === "status",
        )
        if (isReclaim) {
          return {
            data: opts.reclaim ? [{ tool_call_id: "call-1" }] : [],
            error: null,
          }
        }
        return { data: null, error: null }
      }
      return { data: opts.row ?? null, error: null }
    },
  })
  return {
    mock,
    supabase: mock.client as unknown as SupabaseClient<Database>,
  }
}

function inserts(mock: ReturnType<typeof createSupabaseMock>) {
  return mock
    .callsFor("assistant_tool_calls")
    .filter((calls) => calls.some((c) => c.method === "insert"))
}

describe("claimToolCall", () => {
  it("mensagem de outra thread ou usuário → not_found, sem gravar", async () => {
    const { mock, supabase } = setup({ message: null })

    const result = await claimToolCall(supabase, claimInput)

    expect(result).toEqual({ kind: "not_found" })
    const query = mock.callsFor("assistant_messages")[0]!
    expect(hasCall(query, "eq", "id", "msg-1")).toBe(true)
    expect(hasCall(query, "eq", "thread_id", THREAD)).toBe(true)
    expect(hasCall(query, "eq", "tenant_id", TENANT)).toBe(true)
    expect(inserts(mock)).toHaveLength(0)
  })

  it("toolCallId inexistente na mensagem → not_found", async () => {
    const { mock, supabase } = setup({
      message: { id: "msg-1", parts: [leadPart({ toolCallId: "outro" })] },
    })

    expect(await claimToolCall(supabase, claimInput)).toEqual({
      kind: "not_found",
    })
    expect(inserts(mock)).toHaveLength(0)
  })

  it("parte de outra ferramenta com o mesmo id → not_found", async () => {
    const { supabase } = setup({
      message: {
        id: "msg-1",
        parts: [leadPart({ type: "tool-proposeTask" })],
      },
    })

    expect(await claimToolCall(supabase, claimInput)).toEqual({
      kind: "not_found",
    })
  })

  it("parte ainda em streaming → not_found", async () => {
    const { supabase } = setup({
      message: { id: "msg-1", parts: [leadPart({ state: "input-streaming" })] },
    })

    expect(await claimToolCall(supabase, claimInput)).toEqual({
      kind: "not_found",
    })
  })

  it("parte input-available sem linha → insere pending e devolve claimed", async () => {
    const { mock, supabase } = setup({
      message: { id: "msg-1", parts: [leadPart()] },
      row: null,
    })

    expect(await claimToolCall(supabase, claimInput)).toEqual({
      kind: "claimed",
    })
    const [insert] = inserts(mock)
    expect(insert).toContainEqual({
      method: "insert",
      args: [
        {
          message_id: "msg-1",
          tool_call_id: "call-1",
          tenant_id: TENANT,
          user_id: USER,
          tool: "proposeLead",
          status: "pending",
        },
      ],
    })
  })

  it("segunda chamada depois de done → done com o mesmo resultado", async () => {
    const saved = { status: "done", id: "lead-9", url: "/app/leads/lead-9" }
    const { supabase } = setup({
      message: { id: "msg-1", parts: [leadPart()] },
      row: { status: "done", result: saved },
    })

    expect(await claimToolCall(supabase, claimInput)).toEqual({
      kind: "done",
      result: saved,
    })
  })

  it("parte já output-available → done sem tentar inserir", async () => {
    const saved = { status: "discarded" }
    const { mock, supabase } = setup({
      message: {
        id: "msg-1",
        parts: [leadPart({ state: "output-available", output: saved })],
      },
    })

    expect(await claimToolCall(supabase, claimInput)).toEqual({
      kind: "done",
      result: saved,
    })
    expect(inserts(mock)).toHaveLength(0)
  })

  it("linha pending → busy", async () => {
    const { supabase } = setup({
      message: { id: "msg-1", parts: [leadPart()] },
      row: { status: "pending", result: null },
    })

    expect(await claimToolCall(supabase, claimInput)).toEqual({
      kind: "busy",
    })
  })

  it("linha error → retoma com update condicional (claimed)", async () => {
    const { mock, supabase } = setup({
      message: {
        id: "msg-1",
        parts: [leadPart({ state: "output-error", errorText: "falhou" })],
      },
      row: { status: "error", result: { status: "error", message: "x" } },
      reclaim: true,
    })

    expect(await claimToolCall(supabase, claimInput)).toEqual({
      kind: "claimed",
    })
    const update = mock
      .callsFor("assistant_tool_calls")
      .find((calls) => calls.some((c) => c.method === "update"))!
    expect(hasCall(update, "eq", "status", "error")).toBe(true)
    expect(hasCall(update, "eq", "message_id", "msg-1")).toBe(true)
    expect(hasCall(update, "eq", "tool_call_id", "call-1")).toBe(true)
  })

  it("linha error retomada por outro clique ao mesmo tempo → busy", async () => {
    const { supabase } = setup({
      message: { id: "msg-1", parts: [leadPart({ state: "output-error" })] },
      row: { status: "error", result: null },
      reclaim: false,
    })

    expect(await claimToolCall(supabase, claimInput)).toEqual({
      kind: "busy",
    })
  })

  it("nunca apaga linhas de assistant_tool_calls", async () => {
    const { mock, supabase } = setup({
      message: { id: "msg-1", parts: [leadPart()] },
      row: { status: "pending", result: null },
    })
    await claimToolCall(supabase, claimInput)
    const deletes = mock
      .callsFor("assistant_tool_calls")
      .filter((calls) => calls.some((c) => c.method === "delete"))
    expect(deletes).toHaveLength(0)
  })
})

describe("finishToolCall", () => {
  const otherPart = { type: "text", text: "Vou propor um lead." }

  function messageUpdate(mock: ReturnType<typeof createSupabaseMock>) {
    const calls = mock
      .callsFor("assistant_messages")
      .find((c) => c.some((call) => call.method === "update"))
    const update = calls?.find((c) => c.method === "update")
    return update?.args[0] as { parts: Record<string, unknown>[] } | undefined
  }

  it("done: grava a linha e a parte vira output-available", async () => {
    const result = { status: "done", id: "lead-9", url: "/app/leads/lead-9" }
    const { mock, supabase } = setup({
      message: { id: "msg-1", parts: [otherPart, leadPart()] },
    })

    await finishToolCall(supabase, {
      messageId: "msg-1",
      toolCallId: "call-1",
      status: "done",
      result: result as never,
    })

    const rowUpdate = mock
      .callsFor("assistant_tool_calls")
      .find((c) => c.some((call) => call.method === "update"))!
    expect(rowUpdate).toContainEqual({
      method: "update",
      args: [{ status: "done", result }],
    })
    expect(hasCall(rowUpdate, "eq", "message_id", "msg-1")).toBe(true)
    expect(hasCall(rowUpdate, "eq", "tool_call_id", "call-1")).toBe(true)

    const parts = messageUpdate(mock)!.parts
    expect(parts[0]).toEqual(otherPart)
    expect(parts[1]).toEqual({
      type: "tool-proposeLead",
      toolCallId: "call-1",
      state: "output-available",
      input: { name: "Ana" },
      output: result,
    })
  })

  it("error: linha fica error (sem apagar) e a parte vira output-error", async () => {
    const { mock, supabase } = setup({
      message: { id: "msg-1", parts: [leadPart()] },
    })

    await finishToolCall(supabase, {
      messageId: "msg-1",
      toolCallId: "call-1",
      status: "error",
      result: { status: "error", message: "Lead não encontrado." },
    })

    const rowUpdate = mock
      .callsFor("assistant_tool_calls")
      .find((c) => c.some((call) => call.method === "update"))!
    expect(rowUpdate).toContainEqual({
      method: "update",
      args: [
        {
          status: "error",
          result: { status: "error", message: "Lead não encontrado." },
        },
      ],
    })
    expect(
      mock
        .callsFor("assistant_tool_calls")
        .some((c) => c.some((call) => call.method === "delete")),
    ).toBe(false)

    const [part] = messageUpdate(mock)!.parts
    expect(part).toEqual({
      type: "tool-proposeLead",
      toolCallId: "call-1",
      state: "output-error",
      input: { name: "Ana" },
      errorText: "Lead não encontrado.",
    })
  })

  it("discarded: parte output-available com { status: discarded }", async () => {
    const { mock, supabase } = setup({
      message: { id: "msg-1", parts: [leadPart()] },
    })

    await finishToolCall(supabase, {
      messageId: "msg-1",
      toolCallId: "call-1",
      status: "discarded",
      result: { status: "discarded" },
    })

    const [part] = messageUpdate(mock)!.parts
    expect(part).toMatchObject({
      state: "output-available",
      output: { status: "discarded" },
    })
  })

  it("retentativa depois de erro: a parte output-error volta a output-available sem errorText", async () => {
    const result = { status: "done", id: "lead-9", url: "/app/leads/lead-9" }
    const { mock, supabase } = setup({
      message: {
        id: "msg-1",
        parts: [leadPart({ state: "output-error", errorText: "falhou" })],
      },
    })

    await finishToolCall(supabase, {
      messageId: "msg-1",
      toolCallId: "call-1",
      status: "done",
      result: result as never,
    })

    const [part] = messageUpdate(mock)!.parts
    expect(part).not.toHaveProperty("errorText")
    expect(part).toMatchObject({ state: "output-available", output: result })
  })
})
