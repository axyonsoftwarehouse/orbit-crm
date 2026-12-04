import { beforeEach, describe, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  membership: { tenantId: "t1", role: "member" } as {
    tenantId: string
    role: "member" | "admin" | "owner"
  } | null,
  enabled: true,
  error: null as { message: string } | null,
  rows: [{ id: "th1" }] as { id: string }[],
  calls: [] as {
    op: string
    table: string
    payload?: unknown
    eq: unknown[]
  }[],
}))

function builder(op: string, table: string, payload?: unknown) {
  const call = { op, table, payload, eq: [] as unknown[] }
  state.calls.push(call)
  const chain = {
    eq(column: string, value: unknown) {
      call.eq.push([column, value])
      return chain
    },
    select() {
      return chain
    },
    then(resolve: (value: unknown) => unknown) {
      return Promise.resolve({
        data: state.error ? null : state.rows,
        error: state.error,
      }).then(resolve)
    },
  }
  return chain
}

const client = {
  from: (table: string) => ({
    update: (payload: unknown) => builder("update", table, payload),
    delete: () => builder("delete", table),
  }),
}

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth", () => ({ getUser: async () => state.user }))
vi.mock("@/lib/tenant", () => ({
  getActiveMembership: async () => state.membership,
}))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => client }))
vi.mock("@/server/queries/copilot-gate", () => ({
  isCopilotEnabled: async () => state.enabled,
}))
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import {
  archiveThreadAction,
  deleteThreadAction,
  renameThreadAction,
} from "@/server/actions/copilot-threads"

const ID = "7b0f3c0e-1b3a-4a52-9d36-2d1d6a1f0a11"

describe("copilot-threads actions", () => {
  beforeEach(() => {
    state.user = { id: "u1" }
    state.membership = { tenantId: "t1", role: "member" }
    state.enabled = true
    state.error = null
    state.rows = [{ id: ID }]
    state.calls = []
  })

  it("renomear rejeita título vazio ou com 121 caracteres", async () => {
    expect(await renameThreadAction(ID, "   ")).toEqual({
      ok: false,
      error: expect.any(String),
    })
    expect(await renameThreadAction(ID, "a".repeat(121))).toEqual({
      ok: false,
      error: expect.any(String),
    })
    expect(state.calls).toHaveLength(0)
  })

  it("renomear grava o título aparado, filtrando por id", async () => {
    expect(await renameThreadAction(ID, "  Meu título  ")).toEqual({ ok: true })
    expect(state.calls[0]).toMatchObject({
      op: "update",
      table: "assistant_threads",
      payload: { title: "Meu título" },
    })
    expect(state.calls[0].eq).toContainEqual(["id", ID])
  })

  it("arquivar grava archived_at e desarquivar zera", async () => {
    await archiveThreadAction(ID, true)
    await archiveThreadAction(ID, false)
    expect(
      (state.calls[0].payload as { archived_at: string }).archived_at,
    ).toEqual(expect.any(String))
    expect(state.calls[1].payload).toEqual({ archived_at: null })
  })

  it("apagar chama delete em assistant_threads com eq id", async () => {
    expect(await deleteThreadAction(ID)).toEqual({ ok: true })
    expect(state.calls[0]).toMatchObject({
      op: "delete",
      table: "assistant_threads",
    })
    expect(state.calls[0].eq).toContainEqual(["id", ID])
  })

  it("gate desligado devolve erro e não toca o banco", async () => {
    state.enabled = false
    expect(await deleteThreadAction(ID)).toMatchObject({ ok: false })
    expect(await renameThreadAction(ID, "x")).toMatchObject({ ok: false })
    expect(await archiveThreadAction(ID, true)).toMatchObject({ ok: false })
    expect(state.calls).toHaveLength(0)
  })

  it("sem sessão ou membership devolve erro", async () => {
    state.user = null
    expect(await deleteThreadAction(ID)).toMatchObject({ ok: false })
    state.user = { id: "u1" }
    state.membership = null
    expect(await deleteThreadAction(ID)).toMatchObject({ ok: false })
  })

  it("id que não é uuid é rejeitado", async () => {
    expect(await deleteThreadAction("nope")).toMatchObject({ ok: false })
    expect(state.calls).toHaveLength(0)
  })

  it("conversa que não é do usuário (RLS não afeta linhas) vira erro", async () => {
    state.rows = []
    expect(await deleteThreadAction(ID)).toMatchObject({ ok: false })
  })

  it("erro do banco devolve mensagem genérica", async () => {
    state.error = { message: "boom secret" }
    const result = await deleteThreadAction(ID)
    expect(result).toMatchObject({ ok: false })
    expect(JSON.stringify(result)).not.toContain("secret")
  })
})
