import { describe, expect, it } from "vitest"
import { buildPushPayload, safePushUrl } from "@/lib/push/payload"
import { QUIET_HOURS, nextSendTime } from "@/lib/push/quiet-hours"

const iso = (date: Date | null) => (date ? date.toISOString() : null)

describe("QUIET_HOURS", () => {
  it("vai das 22h às 7h", () => {
    expect(QUIET_HOURS).toEqual({ start: 22, end: 7 })
  })
})

describe("nextSendTime", () => {
  it("São Paulo à noite adia para as 7h locais", () => {
    const now = new Date("2026-12-04T23:30:00-03:00")
    expect(iso(nextSendTime(now, "America/Sao_Paulo"))).toBe(
      "2026-12-05T10:00:00.000Z",
    )
  })

  it("São Paulo ao meio-dia pode enviar", () => {
    const now = new Date("2026-12-04T12:00:00-03:00")
    expect(nextSendTime(now, "America/Sao_Paulo")).toBeNull()
  })

  it("madrugada adia para as 7h do mesmo dia", () => {
    const now = new Date("2026-12-04T03:00:00-03:00")
    expect(iso(nextSendTime(now, "America/Sao_Paulo"))).toBe(
      "2026-12-04T10:00:00.000Z",
    )
  })

  it("Berlim no dia da troca de horário usa 7h de verão", () => {
    const now = new Date("2027-03-27T22:30:00+01:00")
    expect(iso(nextSendTime(now, "Europe/Berlin"))).toBe(
      "2027-03-28T05:00:00.000Z",
    )
  })

  it("Berlim às 6h59 adia para as 7h do mesmo dia", () => {
    const now = new Date("2026-12-04T06:59:00+01:00")
    expect(iso(nextSendTime(now, "Europe/Berlin"))).toBe(
      "2026-12-04T06:00:00.000Z",
    )
  })

  it("Berlim às 7h pode enviar", () => {
    const now = new Date("2026-12-04T07:00:00+01:00")
    expect(nextSendTime(now, "Europe/Berlin")).toBeNull()
  })

  it("21h59 locais ainda pode enviar", () => {
    const now = new Date("2026-12-04T21:59:00-03:00")
    expect(nextSendTime(now, "America/Sao_Paulo")).toBeNull()
  })

  it("22h locais adia para as 7h do dia seguinte", () => {
    const now = new Date("2026-12-04T22:00:00-03:00")
    expect(iso(nextSendTime(now, "America/Sao_Paulo"))).toBe(
      "2026-12-05T10:00:00.000Z",
    )
  })

  it("fuso inválido ou nulo vira America/Sao_Paulo", () => {
    const now = new Date("2026-12-04T23:30:00-03:00")
    const expected = "2026-12-05T10:00:00.000Z"
    expect(iso(nextSendTime(now, "Mars/Base"))).toBe(expected)
    expect(iso(nextSendTime(now, null))).toBe(expected)
    expect(iso(nextSendTime(now, undefined))).toBe(expected)
    expect(iso(nextSendTime(now, ""))).toBe(expected)
  })
})

describe("safePushUrl", () => {
  it("mantém caminhos /app/ válidos", () => {
    expect(safePushUrl("/app/leads/1")).toBe("/app/leads/1")
  })

  it.each([
    "https://x",
    "/app/../login",
    "/portal",
    "/app/%2e%2e/x",
    "/app//x",
    "/app/\\x",
    "/app",
    "",
    null,
    undefined,
  ])("troca %j por /app", (url) => {
    expect(safePushUrl(url)).toBe("/app")
  })
})

describe("buildPushPayload", () => {
  const base = { id: "n1", title: "Título", url: "/app/leads/1" }

  it("corta o corpo em 120 caracteres terminando em reticências", () => {
    const payload = buildPushPayload({ ...base, body: "a".repeat(200) })
    expect(payload.body).toHaveLength(120)
    expect(payload.body.endsWith("…")).toBe(true)
  })

  it("mantém corpo curto e usa o id como tag", () => {
    const payload = buildPushPayload({ ...base, body: "curto" })
    expect(payload).toEqual({
      title: "Título",
      body: "curto",
      url: "/app/leads/1",
      tag: "n1",
    })
  })

  it("corpo nulo vira vazio e url insegura vira /app", () => {
    const payload = buildPushPayload({
      ...base,
      body: null,
      url: "https://x",
    })
    expect(payload.body).toBe("")
    expect(payload.url).toBe("/app")
  })
})
