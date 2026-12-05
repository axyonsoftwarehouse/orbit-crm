import { beforeEach, describe, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({
  user: null as { id: string } | null,
  existing: null as { id: string; user_agent: string | null } | null,
  filters: [] as Array<[string, unknown]>,
  update: vi.fn(),
  upsert: vi.fn(),
  del: vi.fn(),
}))

vi.mock("@/lib/auth", () => ({ getUser: async () => state.user }))
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => {
        const chain = {
          eq(column: string, value: unknown) {
            state.filters.push([column, value])
            return chain
          },
          maybeSingle: async () => ({ data: state.existing, error: null }),
        }
        return chain
      },
      update: (row: unknown) => {
        state.update(row)
        return { eq: async () => ({ error: null }) }
      },
      upsert: async (row: unknown, opts: unknown) => {
        state.upsert(row, opts)
        return { error: null }
      },
      delete: () => ({
        eq: async (column: string, value: unknown) => {
          state.del(column, value)
          return { error: null }
        },
      }),
    }),
  }),
}))

import { POST } from "@/app/api/push/resubscribe/route"

const OLD = "https://push.example/old"
const NEW = "https://push.example/new"
const keys = { p256dh: "pk-_1", auth: "ak-_1" }

function req(body: unknown) {
  return new Request("http://localhost/api/push/resubscribe", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
  })
}

beforeEach(() => {
  state.user = { id: "u1" }
  state.existing = { id: "row1", user_agent: "UA" }
  state.filters = []
  state.update.mockReset()
  state.upsert.mockReset()
  state.del.mockReset()
})

describe("POST /api/push/resubscribe", () => {
  it("401 sem sessão", async () => {
    state.user = null
    const res = await POST(
      req({ old: { endpoint: OLD }, new: { endpoint: NEW, keys } }),
    )
    expect(res.status).toBe(401)
  })

  it("400 com corpo inválido", async () => {
    expect((await POST(req("não é json"))).status).toBe(400)
    expect(
      (
        await POST(
          req({ old: { endpoint: "http://x" }, new: { endpoint: NEW, keys } }),
        )
      ).status,
    ).toBe(400)
  })

  it("endpoint antigo de outro usuário não grava nada", async () => {
    state.existing = null
    const res = await POST(
      req({ old: { endpoint: OLD }, new: { endpoint: NEW, keys } }),
    )
    expect(res.status).toBe(200)
    expect(state.filters).toContainEqual(["user_id", "u1"])
    expect(state.update).not.toHaveBeenCalled()
    expect(state.upsert).not.toHaveBeenCalled()
    expect(state.del).not.toHaveBeenCalled()
  })

  it("mesmo endpoint só atualiza as chaves", async () => {
    await POST(req({ old: { endpoint: OLD }, new: { endpoint: OLD, keys } }))
    expect(state.update).toHaveBeenCalledWith({
      p256dh: "pk-_1",
      auth: "ak-_1",
      failure_count: 0,
    })
    expect(state.upsert).not.toHaveBeenCalled()
    expect(state.del).not.toHaveBeenCalled()
  })

  it("endpoint novo faz upsert e apaga a linha antiga", async () => {
    const res = await POST(
      req({ old: { endpoint: OLD }, new: { endpoint: NEW, keys } }),
    )
    expect(res.status).toBe(200)
    expect(state.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        endpoint: NEW,
        user_id: "u1",
        user_agent: "UA",
      }),
      { onConflict: "endpoint" },
    )
    expect(state.del).toHaveBeenCalledWith("id", "row1")
  })
})
