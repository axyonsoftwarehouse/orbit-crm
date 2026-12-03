import { describe, expect, it } from "vitest"
import {
  addDaysIso,
  formatInZone,
  startOfDayUtc,
  todayInZone,
  zonedTimeToUtc,
} from "@/lib/timezone"

describe("todayInZone", () => {
  const now = new Date("2026-12-03T23:30:00Z")
  it("respeita o fuso de cada pessoa", () => {
    expect(todayInZone("Europe/Berlin", now)).toBe("2026-12-04")
    expect(todayInZone("America/Sao_Paulo", now)).toBe("2026-12-03")
  })
})

describe("startOfDayUtc", () => {
  it("devolve a meia-noite local em UTC", () => {
    expect(startOfDayUtc("2026-12-04", "Europe/Berlin").toISOString()).toBe(
      "2026-12-03T23:00:00.000Z",
    )
  })
  it("lida com a troca de horário", () => {
    expect(startOfDayUtc("2026-03-29", "Europe/Berlin").toISOString()).toBe(
      "2026-03-28T23:00:00.000Z",
    )
  })
})

describe("zonedTimeToUtc", () => {
  it("converte hora local para UTC", () => {
    expect(
      zonedTimeToUtc("2026-12-04T10:00", "Europe/Berlin")?.toISOString(),
    ).toBe("2026-12-04T09:00:00.000Z")
  })
})

describe("addDaysIso", () => {
  it("soma e subtrai dias", () => {
    expect(addDaysIso("2026-12-31", 1)).toBe("2027-01-01")
    expect(addDaysIso("2026-03-01", -1)).toBe("2026-02-28")
  })
})

describe("formatInZone", () => {
  it("formata data e hora curtas no fuso e idioma", () => {
    const text = formatInZone("2026-12-03T23:30:00Z", "Europe/Berlin", "de-DE")
    expect(text).toContain("04.12.26")
    expect(text).toContain("00:30")
    const br = formatInZone(
      "2026-12-03T23:30:00Z",
      "America/Sao_Paulo",
      "pt-BR",
    )
    expect(br).toContain("03/12/2026")
    expect(br).toContain("20:30")
  })
})
