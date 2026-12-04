import { describe, expect, it, vi } from "vitest"

// Simula falha na conversão das 7h locais (zonedTimeToUtc devolve null).
vi.mock("@/lib/timezone", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/timezone")>()),
  zonedTimeToUtc: () => null,
}))

import { nextSendTime } from "@/lib/push/quiet-hours"

describe("nextSendTime com falha na conversão", () => {
  it("no silêncio nunca devolve null; adia 1 hora", () => {
    const now = new Date("2026-12-04T23:30:00-03:00")
    expect(nextSendTime(now, "America/Sao_Paulo")?.toISOString()).toBe(
      new Date(now.getTime() + 60 * 60_000).toISOString(),
    )
  })

  it("fora do silêncio continua podendo enviar", () => {
    const now = new Date("2026-12-04T12:00:00-03:00")
    expect(nextSendTime(now, "America/Sao_Paulo")).toBeNull()
  })
})
