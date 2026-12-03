import { beforeEach, describe, expect, it, vi } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { createSupabaseMock, hasCall } from "./supabase-mock"

const state = vi.hoisted(() => ({
  global: false,
  membership: null as { tenantId: string; role: string } | null,
  user: { id: "u1" } as { id: string } | null,
  supabase: null as unknown,
}))

vi.mock("@/lib/env", () => ({
  assistantGlobalEnabled: () => state.global,
}))
vi.mock("@/lib/tenant", () => ({
  getActiveMembership: async () => state.membership,
}))
vi.mock("@/lib/auth", () => ({
  getUser: async () => state.user,
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.supabase,
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import {
  getAssistantSettings,
  isAssistantEnabled,
} from "@/server/queries/assistant-settings"
import { updateAssistantEnabledAction } from "@/server/actions/assistant-settings"
import { revalidatePath } from "next/cache"

function form(values: Record<string, string>) {
  const data = new FormData()
  for (const [key, value] of Object.entries(values)) data.set(key, value)
  return data
}

type Mock = ReturnType<typeof createSupabaseMock>
const db = (mock: Mock) => mock.client as unknown as SupabaseClient<Database>

const ROW = {
  tenant_id: "t1",
  enabled: true,
  briefing_enabled: true,
  chat_enabled: false,
  autonomy_enabled: true,
  monthly_budget_usd: 30,
}

describe("assistant settings", () => {
  beforeEach(() => {
    state.global = true
    state.membership = { tenantId: "t1", role: "owner" }
    state.user = { id: "u1" }
    vi.mocked(revalidatePath).mockClear()
  })

  it("getAssistantSettings filtra o tenant e mapeia para camelCase", async () => {
    const mock = createSupabaseMock({
      assistant_settings: { data: ROW, error: null },
    })

    await expect(getAssistantSettings("t1", db(mock))).resolves.toEqual({
      tenantId: "t1",
      enabled: true,
      briefingEnabled: true,
      chatEnabled: false,
      autonomyEnabled: true,
      monthlyBudgetUsd: 30,
    })

    const calls = mock.callsFor("assistant_settings")[0]!
    expect(
      hasCall(
        calls,
        "select",
        "tenant_id, enabled, briefing_enabled, chat_enabled, autonomy_enabled, monthly_budget_usd",
      ),
    ).toBe(true)
    expect(hasCall(calls, "eq", "tenant_id", "t1")).toBe(true)
  })

  it("getAssistantSettings devolve null sem linha ou com erro", async () => {
    const empty = createSupabaseMock({
      assistant_settings: { data: null, error: null },
    })
    await expect(getAssistantSettings("t1", db(empty))).resolves.toBeNull()

    const failed = createSupabaseMock({
      assistant_settings: { data: null, error: { message: "boom" } },
    })
    await expect(getAssistantSettings("t1", db(failed))).resolves.toBeNull()
  })

  it("isAssistantEnabled é false sem a flag global, sem consultar o banco", async () => {
    state.global = false
    const mock = createSupabaseMock()
    state.supabase = mock.client
    await expect(isAssistantEnabled("t1")).resolves.toBe(false)
    expect(mock.client.from).not.toHaveBeenCalled()
  })

  it("isAssistantEnabled é false sem linha ou com enabled=false", async () => {
    state.global = true
    const empty = createSupabaseMock({
      assistant_settings: { data: null, error: null },
    })
    state.supabase = empty.client
    await expect(isAssistantEnabled("t1", db(empty))).resolves.toBe(false)

    const disabled = createSupabaseMock({
      assistant_settings: { data: { enabled: false }, error: null },
    })
    await expect(isAssistantEnabled("t1", db(disabled))).resolves.toBe(false)
  })

  it("isAssistantEnabled é true com linha enabled=true", async () => {
    state.global = true
    const mock = createSupabaseMock({
      assistant_settings: { data: { enabled: true }, error: null },
    })
    await expect(isAssistantEnabled("t1", db(mock))).resolves.toBe(true)
  })

  it("member não altera; owner faz upsert", async () => {
    const mock = createSupabaseMock({
      assistant_settings: { data: null, error: null },
    })
    state.supabase = mock.client

    state.membership = { tenantId: "t1", role: "member" }
    expect(
      await updateAssistantEnabledAction(undefined, form({ enabled: "on" })),
    ).toEqual({ error: "Você não tem permissão para alterar o assistente." })
    expect(mock.callsFor("assistant_settings")).toHaveLength(0)

    state.membership = { tenantId: "t1", role: "owner" }
    const result = await updateAssistantEnabledAction(
      undefined,
      form({ enabled: "on" }),
    )
    expect(result).toEqual({ success: "Assistente ativado." })

    const calls = mock.callsFor("assistant_settings")[0]!
    expect(
      hasCall(
        calls,
        "upsert",
        {
          tenant_id: "t1",
          enabled: true,
          chat_enabled: false,
          updated_by: "u1",
        },
        { onConflict: "tenant_id" },
      ),
    ).toBe(true)
    expect(revalidatePath).toHaveBeenCalledWith("/app", "layout")
    expect(revalidatePath).toHaveBeenCalledWith("/app/configuracoes")
  })

  it("owner grava chat_enabled e o teto mensal", async () => {
    const mock = createSupabaseMock({
      assistant_settings: { data: null, error: null },
    })
    state.supabase = mock.client

    const result = await updateAssistantEnabledAction(
      undefined,
      form({ enabled: "on", chat_enabled: "on", monthly_budget_usd: "50" }),
    )
    expect(result).toEqual({ success: "Assistente ativado." })

    const calls = mock.callsFor("assistant_settings")[0]!
    expect(
      hasCall(
        calls,
        "upsert",
        {
          tenant_id: "t1",
          enabled: true,
          chat_enabled: true,
          monthly_budget_usd: 50,
          updated_by: "u1",
        },
        { onConflict: "tenant_id" },
      ),
    ).toBe(true)
  })

  it("member não altera o teto", async () => {
    const mock = createSupabaseMock()
    state.supabase = mock.client
    state.membership = { tenantId: "t1", role: "member" }

    const result = await updateAssistantEnabledAction(
      undefined,
      form({ enabled: "on", monthly_budget_usd: "50" }),
    )
    expect(result?.error).toBeDefined()
    expect(mock.callsFor("assistant_settings")).toHaveLength(0)
  })

  it.each(["-1", "abc", "10.999", "100000000"])(
    "recusa teto inválido (%s)",
    async (value) => {
      const mock = createSupabaseMock()
      state.supabase = mock.client

      const result = await updateAssistantEnabledAction(
        undefined,
        form({ enabled: "on", monthly_budget_usd: value }),
      )
      expect(result).toEqual({
        error: "Informe um teto mensal válido (US$ 0 a 99999999,99).",
      })
      expect(mock.callsFor("assistant_settings")).toHaveLength(0)
    },
  )

  it("desativa o assistente com sucesso", async () => {
    const mock = createSupabaseMock({
      assistant_settings: { data: null, error: null },
    })
    state.supabase = mock.client

    await expect(
      updateAssistantEnabledAction(undefined, form({})),
    ).resolves.toEqual({ success: "Assistente desativado." })

    const calls = mock.callsFor("assistant_settings")[0]!
    expect(
      hasCall(
        calls,
        "upsert",
        {
          tenant_id: "t1",
          enabled: false,
          chat_enabled: false,
          updated_by: "u1",
        },
        { onConflict: "tenant_id" },
      ),
    ).toBe(true)
  })

  it("exige empresa ativa", async () => {
    state.membership = null
    await expect(
      updateAssistantEnabledAction(undefined, form({ enabled: "on" })),
    ).resolves.toEqual({ error: "Nenhuma empresa ativa." })
  })

  it("devolve mensagem genérica em erro do banco", async () => {
    const mock = createSupabaseMock({
      assistant_settings: { data: null, error: { message: "boom" } },
    })
    state.supabase = mock.client

    await expect(
      updateAssistantEnabledAction(undefined, form({ enabled: "on" })),
    ).resolves.toEqual({
      error: "Não foi possível concluir a operação. Tente novamente.",
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})
