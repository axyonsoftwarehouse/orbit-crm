import { beforeEach, describe, expect, it, vi } from "vitest"
import { createSupabaseMock, hasCall } from "./supabase-mock"

const state = vi.hoisted(() => ({
  user: null as { id: string } | null,
  client: null as unknown,
}))

vi.mock("@/lib/auth", () => ({ getUser: async () => state.user }))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.client,
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl")
  const messages = (await import("@/messages/pt-BR.json")).default
  return {
    getLocale: async () => "pt-BR",
    getTranslations: async (namespace: "settings") =>
      createTranslator({ locale: "pt-BR", messages, namespace }),
  }
})

import { DEFAULT_PREFS, isValidTimeZone } from "@/lib/user-prefs"
import { updateUserPrefsAction } from "@/server/actions/profile"
import { getUserPrefs } from "@/server/queries/user-prefs"

describe("isValidTimeZone", () => {
  it("aceita fusos IANA e recusa o resto", () => {
    expect(isValidTimeZone("Europe/Berlin")).toBe(true)
    expect(isValidTimeZone("Mars/Base")).toBe(false)
  })
})

describe("updateUserPrefsAction", () => {
  let mock: ReturnType<typeof createSupabaseMock>
  beforeEach(() => {
    state.user = { id: "u1" }
    mock = createSupabaseMock({ profiles: { data: null, error: null } })
    state.client = mock.client
  })

  it("sem sessão, recusa", async () => {
    state.user = null
    expect((await updateUserPrefsAction({ locale: "de-DE" })).ok).toBe(false)
    expect(mock.client.from).not.toHaveBeenCalled()
  })

  it("recusa idioma, escala e fuso inválidos", async () => {
    for (const input of [
      { locale: "en-US" },
      { textScale: 110 },
      { timeZone: "Mars/Base" },
    ]) {
      const result = await updateUserPrefsAction(input as never)
      expect(result.ok).toBe(false)
    }
    expect(mock.client.from).not.toHaveBeenCalled()
  })

  it("grava só a coluna enviada, do próprio usuário", async () => {
    await expect(updateUserPrefsAction({ locale: "de-DE" })).resolves.toEqual({
      ok: true,
    })
    const calls = mock.callsFor("profiles")[0]
    expect(hasCall(calls, "update", { locale: "de-DE" })).toBe(true)
    expect(hasCall(calls, "eq", "id", "u1")).toBe(true)
  })

  it("mapeia fuso e escala para as colunas", async () => {
    await updateUserPrefsAction({ timeZone: "Europe/Berlin", textScale: 125 })
    const calls = mock.callsFor("profiles")[0]
    expect(
      hasCall(calls, "update", {
        time_zone: "Europe/Berlin",
        assistant_text_scale: 125,
      }),
    ).toBe(true)
  })

  it("sem nenhum campo, recusa", async () => {
    expect((await updateUserPrefsAction({})).ok).toBe(false)
  })
})

describe("getUserPrefs", () => {
  it("lê o perfil e cai no padrão para valores inválidos", async () => {
    const ok = createSupabaseMock({
      profiles: {
        data: {
          locale: "de-DE",
          time_zone: "Europe/Berlin",
          assistant_text_scale: 150,
        },
        error: null,
      },
    })
    await expect(getUserPrefs("u1", ok.client as never)).resolves.toEqual({
      locale: "de-DE",
      timeZone: "Europe/Berlin",
      textScale: 150,
    })
    const bad = createSupabaseMock({
      profiles: {
        data: { locale: "xx", time_zone: "Mars/Base", assistant_text_scale: 7 },
        error: null,
      },
    })
    await expect(getUserPrefs("u1", bad.client as never)).resolves.toEqual(
      DEFAULT_PREFS,
    )
  })
})
