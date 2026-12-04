import { describe, expect, it, vi } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { createSupabaseMock, hasCall } from "./supabase-mock"

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import {
  createThread,
  findMessageRole,
  getThread,
  insertUserMessage,
  listThreads,
  loadMessages,
  titleFromText,
  touchThread,
  upsertAssistantMessage,
} from "@/server/queries/assistant-threads"

const TENANT = "11111111-1111-4111-8111-111111111111"
const USER = "22222222-2222-4222-8222-222222222222"
const THREAD = "33333333-3333-4333-8333-333333333333"

type Call = { method: string; args: unknown[] }

function client(mock: ReturnType<typeof createSupabaseMock>) {
  return mock.client as unknown as SupabaseClient<Database>
}

function card(toolCallId: string, over: Record<string, unknown> = {}) {
  return {
    type: "tool-proposeLead",
    toolCallId,
    state: "input-available",
    input: { name: "Ana" },
    ...over,
  }
}

const doneA = { status: "done", id: "lead-a", url: "/app/leads/lead-a" }
const doneB = { status: "done", id: "lead-b", url: "/app/leads/lead-b" }

describe("titleFromText", () => {
  it("corta em 60 caracteres com reticências", () => {
    const title = titleFromText("  " + "a".repeat(80))
    expect(title).toHaveLength(60)
    expect(title.endsWith("…")).toBe(true)
  })

  it("texto curto fica como está (sem espaços nas pontas)", () => {
    expect(titleFromText("  Oi, tudo bem?  ")).toBe("Oi, tudo bem?")
  })

  it("junta quebras de linha e espaços repetidos", () => {
    expect(titleFromText("linha 1\n\n  linha 2")).toBe("linha 1 linha 2")
  })
})

describe("threads", () => {
  it("createThread grava tenant, usuário e título", async () => {
    const mock = createSupabaseMock({
      assistant_threads: { data: { id: THREAD }, error: null },
    })
    const result = await createThread(client(mock), {
      tenantId: TENANT,
      userId: USER,
      title: "Olá",
    })
    expect(result).toEqual({ id: THREAD })
    const calls = mock.callsFor("assistant_threads")[0]!
    expect(
      hasCall(calls, "insert", {
        tenant_id: TENANT,
        user_id: USER,
        title: "Olá",
      }),
    ).toBe(true)
  })

  it("createThread lança quando o banco falha", async () => {
    const mock = createSupabaseMock({
      assistant_threads: { data: null, error: { message: "x" } },
    })
    await expect(
      createThread(client(mock), { tenantId: TENANT, userId: USER, title: "" }),
    ).rejects.toThrow()
  })

  it("getThread devolve null quando a RLS não acha", async () => {
    const mock = createSupabaseMock({
      assistant_threads: { data: null, error: null },
    })
    expect(await getThread(client(mock), THREAD)).toBeNull()
    expect(
      hasCall(mock.callsFor("assistant_threads")[0]!, "eq", "id", THREAD),
    ).toBe(true)
  })

  it("listThreads filtra arquivadas, tenant e cursor", async () => {
    const rows = Array.from({ length: 3 }, (_, i) => ({
      id: `t${i}`,
      title: `T${i}`,
      archived_at: null,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: `2026-12-0${3 - i}T00:00:00Z`,
    }))
    const mock = createSupabaseMock({
      assistant_threads: { data: rows, error: null },
    })
    const result = await listThreads(client(mock), {
      tenantId: TENANT,
      archived: false,
      cursor: "2026-12-04T00:00:00Z",
      limit: 2,
    })
    const calls = mock.callsFor("assistant_threads")[0]!
    expect(hasCall(calls, "eq", "tenant_id", TENANT)).toBe(true)
    expect(hasCall(calls, "is", "archived_at", null)).toBe(true)
    expect(hasCall(calls, "lt", "updated_at", "2026-12-04T00:00:00Z")).toBe(
      true,
    )
    expect(hasCall(calls, "limit", 3)).toBe(true)
    expect(result.items.map((t) => t.id)).toEqual(["t0", "t1"])
    expect(result.nextCursor).toBe("2026-12-02T00:00:00Z")
  })

  it("touchThread atualiza updated_at", async () => {
    const mock = createSupabaseMock()
    await touchThread(client(mock), THREAD)
    const calls = mock.callsFor("assistant_threads")[0]!
    expect(calls.some((c) => c.method === "update")).toBe(true)
    expect(hasCall(calls, "eq", "id", THREAD)).toBe(true)
  })
})

describe("mensagens", () => {
  it("loadMessages devolve em ordem cronológica e respeita o limite", async () => {
    const mock = createSupabaseMock({
      assistant_messages: {
        data: [
          { id: "m2", role: "assistant", parts: [{ type: "text", text: "b" }] },
          { id: "m1", role: "user", parts: [{ type: "text", text: "a" }] },
        ],
        error: null,
      },
      assistant_tool_calls: { data: [], error: null },
    })
    const messages = await loadMessages(client(mock), THREAD, 30)
    expect(messages.map((m) => m.id)).toEqual(["m1", "m2"])
    const calls = mock.callsFor("assistant_messages")[0]!
    expect(hasCall(calls, "eq", "thread_id", THREAD)).toBe(true)
    expect(hasCall(calls, "limit", 30)).toBe(true)
  })

  it("loadMessages aplica o resultado de assistant_tool_calls aos dois cartões", async () => {
    const mock = createSupabaseMock({
      assistant_messages: {
        data: [
          {
            id: "m1",
            role: "assistant",
            parts: [
              card("call-a", { state: "output-available", output: doneA }),
              card("call-b"),
              card("call-c"),
              card("call-d"),
            ],
          },
        ],
        error: null,
      },
      assistant_tool_calls: {
        data: [
          {
            message_id: "m1",
            tool_call_id: "call-a",
            status: "done",
            result: doneA,
          },
          {
            message_id: "m1",
            tool_call_id: "call-b",
            status: "done",
            result: doneB,
          },
          {
            message_id: "m1",
            tool_call_id: "call-c",
            status: "error",
            result: { status: "error", message: "Falhou." },
          },
          {
            message_id: "m1",
            tool_call_id: "call-d",
            status: "pending",
            result: null,
          },
        ],
        error: null,
      },
    })

    const [message] = await loadMessages(client(mock), THREAD, 30)
    const parts = message!.parts as Record<string, unknown>[]
    expect(parts[0]).toMatchObject({ state: "output-available", output: doneA })
    expect(parts[1]).toMatchObject({ state: "output-available", output: doneB })
    expect(parts[2]).toMatchObject({
      state: "output-error",
      errorText: "Falhou.",
    })
    expect(parts[2]).not.toHaveProperty("output")
    expect(parts[3]).toMatchObject({ state: "input-available" })
    const toolCalls = mock.callsFor("assistant_tool_calls")[0]!
    expect(hasCall(toolCalls, "in", "message_id", ["m1"])).toBe(true)
  })

  it("findMessageRole procura o id dentro da thread", async () => {
    const mock = createSupabaseMock({
      assistant_messages: { data: { role: "assistant" }, error: null },
    })
    expect(await findMessageRole(client(mock), THREAD, "m9")).toBe("assistant")
    const calls = mock.callsFor("assistant_messages")[0]!
    expect(hasCall(calls, "eq", "thread_id", THREAD)).toBe(true)
    expect(hasCall(calls, "eq", "id", "m9")).toBe(true)
  })

  it("insertUserMessage grava role user", async () => {
    const mock = createSupabaseMock()
    await insertUserMessage(client(mock), {
      id: "u1",
      threadId: THREAD,
      tenantId: TENANT,
      parts: [{ type: "text", text: "oi" }],
    })
    const calls = mock.callsFor("assistant_messages")[0]!
    expect(
      hasCall(calls, "insert", {
        id: "u1",
        thread_id: THREAD,
        tenant_id: TENANT,
        role: "user",
        parts: [{ type: "text", text: "oi" }],
      }),
    ).toBe(true)
  })

  it("upsertAssistantMessage com parte velha não regride resultado salvo", async () => {
    const mock = createSupabaseMock({
      assistant_tool_calls: {
        data: [
          {
            message_id: "m1",
            tool_call_id: "call-a",
            status: "done",
            result: doneA,
          },
        ],
        error: null,
      },
    })
    await upsertAssistantMessage(client(mock), {
      id: "m1",
      threadId: THREAD,
      tenantId: TENANT,
      parts: [{ type: "text", text: "ok" }, card("call-a")],
      model: "anthropic/claude-opus-5.5",
    })
    const upsert = mock
      .callsFor("assistant_messages")[0]!
      .find((c: Call) => c.method === "upsert")!
    const row = upsert.args[0] as { parts: Record<string, unknown>[] }
    expect(row).toMatchObject({
      id: "m1",
      thread_id: THREAD,
      tenant_id: TENANT,
      role: "assistant",
      model: "anthropic/claude-opus-5.5",
    })
    expect(row.parts[1]).toMatchObject({
      state: "output-available",
      output: doneA,
    })
    expect(upsert.args[1]).toMatchObject({ onConflict: "id" })
  })

  it("upsertAssistantMessage não grava partes acima de 64 KB", async () => {
    const mock = createSupabaseMock({
      assistant_tool_calls: { data: [], error: null },
    })
    const ok = await upsertAssistantMessage(client(mock), {
      id: "m1",
      threadId: THREAD,
      tenantId: TENANT,
      parts: [{ type: "text", text: "x".repeat(70_000) }],
      model: "m",
    })
    expect(ok).toBe(false)
    expect(mock.callsFor("assistant_messages")).toHaveLength(0)
  })
})
