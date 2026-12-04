import { beforeEach, describe, expect, it, vi } from "vitest"
import { createSupabaseMock, hasCall } from "./supabase-mock"

const TENANT = "11111111-1111-4111-8111-111111111111"
const LEAD = "44444444-4444-4444-8444-444444444444"
const STATUS = "66666666-6666-4666-8666-666666666666"

const state = vi.hoisted(() => ({
  membership: null as { tenantId: string; role: string } | null,
  user: null as { id: string } | null,
  supabase: null as unknown,
}))

vi.mock("@/lib/tenant", () => ({
  getActiveMembership: async () => state.membership,
}))
vi.mock("@/lib/auth", () => ({ getUser: async () => state.user }))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.supabase,
}))

import { getCardLabelsAction } from "@/server/actions/copilot-labels"

describe("getCardLabelsAction", () => {
  beforeEach(() => {
    state.membership = { tenantId: TENANT, role: "member" }
    state.user = { id: "u1" }
  })

  it("devolve os nomes, filtrando pelo tenant ativo", async () => {
    const mock = createSupabaseMock({
      leads: { data: { name: "Ana" }, error: null },
      lead_statuses: { data: { name: "Proposta" }, error: null },
    })
    state.supabase = mock.client
    const result = await getCardLabelsAction({
      leadId: LEAD,
      statusId: STATUS,
    })
    expect(result).toEqual({ leadName: "Ana", statusName: "Proposta" })
    for (const q of mock.queries) {
      expect(hasCall(q.calls, "eq", "tenant_id", TENANT)).toBe(true)
    }
  })

  it("uuid inválido ou não encontrado vira null, sem consultar", async () => {
    const mock = createSupabaseMock({
      leads: { data: null, error: null },
    })
    state.supabase = mock.client
    const result = await getCardLabelsAction({
      leadId: "nao-e-uuid",
      statusId: undefined,
    })
    expect(result).toEqual({ leadName: null, statusName: null })
    expect(mock.queries).toHaveLength(0)
    const missing = await getCardLabelsAction({ leadId: LEAD })
    expect(missing.leadName).toBeNull()
  })

  it("erro de banco vira null; sem sessão também", async () => {
    state.supabase = createSupabaseMock({
      leads: { data: null, error: { message: "boom" } },
    }).client
    expect(await getCardLabelsAction({ leadId: LEAD })).toEqual({
      leadName: null,
      statusName: null,
    })
    state.membership = null
    expect(await getCardLabelsAction({ leadId: LEAD })).toEqual({
      leadName: null,
      statusName: null,
    })
  })
})
