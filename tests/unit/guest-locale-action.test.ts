import { beforeEach, describe, expect, it, vi } from "vitest"

const set = vi.hoisted(() => vi.fn())
vi.mock("next/headers", () => ({ cookies: async () => ({ set }) }))

import { setGuestLocaleAction } from "@/server/actions/locale"

describe("setGuestLocaleAction", () => {
  beforeEach(() => set.mockClear())

  it("grava o cookie orbit_locale por um ano, sameSite lax", async () => {
    await setGuestLocaleAction("de-DE")
    expect(set).toHaveBeenCalledWith(
      "orbit_locale",
      "de-DE",
      expect.objectContaining({ maxAge: 31536000, sameSite: "lax", path: "/" }),
    )
  })

  it("ignora idioma inválido", async () => {
    await setGuestLocaleAction("fr-FR" as never)
    expect(set).not.toHaveBeenCalled()
  })
})
