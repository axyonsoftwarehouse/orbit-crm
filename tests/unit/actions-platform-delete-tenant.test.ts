import { describe, expect, it, vi } from "vitest"
import { createSupabaseMock } from "./supabase-mock"

const state = vi.hoisted(() => ({ supabase: null as unknown }))

vi.mock("@/lib/auth", () => ({
  getUser: async () => ({ id: "u1" }),
  getProfile: async () => ({ id: "u1", is_super_admin: true }),
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.supabase,
}))
vi.mock("next-intl/server", () => ({
  getLocale: async () => "pt-BR",
  getTranslations: async () => (key: string) => key,
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import { deleteTenantAction } from "@/server/actions/platform"

function form() {
  const data = new FormData()
  data.set("id", "t1")
  return data
}

describe("deleteTenantAction", () => {
  it("devolve o erro quando o banco recusa a exclusão", async () => {
    state.supabase = createSupabaseMock({
      tenants: { data: null, error: { message: "fk" } },
    }).client
    expect((await deleteTenantAction(form()))?.error).toBeTruthy()
  })

  it("sem erro quando exclui", async () => {
    state.supabase = createSupabaseMock().client
    expect((await deleteTenantAction(form()))?.error).toBeUndefined()
  })
})
