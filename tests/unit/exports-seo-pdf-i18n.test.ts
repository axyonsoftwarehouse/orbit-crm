import { describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { createTranslator } from "next-intl"
import deMessages from "@/messages/de-DE.json"
import enMessages from "@/messages/en.json"

const localeState = { locale: "de-DE" as "de-DE" | "en" }

vi.mock("next-intl/server", () => ({
  getLocale: async () => localeState.locale,
  getTimeZone: async () => "Europe/Berlin",
  getTranslations: async (namespace: string) => {
    const messages = localeState.locale === "de-DE" ? deMessages : enMessages
    return createTranslator({
      locale: localeState.locale,
      messages,
      namespace: namespace as never,
    })
  },
}))

vi.mock("@/lib/auth", () => ({
  getMemberships: async () => [{ tenantId: "t1", role: "owner" }],
}))

vi.mock("@/lib/tenant", () => ({
  getActiveTenant: async () => ({
    tenantId: "t1",
    role: "owner",
    tenant: {
      id: "t1",
      name: "Orbit Studio",
      primaryColor: "#0062FF",
    },
  }),
}))

vi.mock("@/server/queries/companies", () => ({
  listCompanies: async () => [
    {
      name: "Acme GmbH",
      phone: "+49 30 1234",
      website: "https://acme.de",
      city: "Berlin",
      country: "DE",
    },
  ],
}))

vi.mock("@/server/queries/seo", () => ({
  listSeoAuditsForExport: async () => [],
  getSeoSite: async () => ({
    id: "s1",
    label: "Acme Website",
    url: "https://acme.de",
  }),
  getLatestSeoAudit: async () => ({
    id: "a1",
    status: 2,
    score: 88,
    checks_total: 10,
    issues_total: 1,
    major_issues: 1,
    moderate_issues: 0,
    minor_issues: 0,
    ai_summary: "Gute technische Basis.",
    created_at: "2026-12-06T12:00:00Z",
    result: {
      checks: [
        {
          id: "c1",
          category: "Técnico",
          label: "Meta description",
          status: "fail",
          severity: "major",
          message: "Missing meta description",
        },
      ],
    },
  }),
}))

import { GET as exportGet } from "@/app/app/exportar/[entity]/route"
import { GET as seoPdfGet } from "@/app/app/seo/[id]/relatorio/route"

describe("exportações CSV e relatório PDF de SEO i18n", () => {
  it("exportação de clientes gera cabeçalhos em de-DE e en", async () => {
    localeState.locale = "de-DE"
    const resDe = await exportGet(
      new NextRequest("http://localhost/app/exportar/clientes"),
      { params: Promise.resolve({ entity: "clientes" }) },
    )
    const csvDe = await resDe.text()
    expect(csvDe).toContain("Name;Telefon;Website;Stadt;Land")

    localeState.locale = "en"
    const resEn = await exportGet(
      new NextRequest("http://localhost/app/exportar/clientes"),
      { params: Promise.resolve({ entity: "clientes" }) },
    )
    const csvEn = await resEn.text()
    expect(csvEn).toContain("Name;Phone;Website;City;Country")
  })

  it("relatório PDF de SEO gera PDF válido em de-DE e en sem erro de encoding", async () => {
    localeState.locale = "de-DE"
    const resDe = await seoPdfGet(
      new Request("http://localhost/app/seo/s1/relatorio"),
      { params: Promise.resolve({ id: "s1" }) },
    )
    expect(resDe.status).toBe(200)
    expect(resDe.headers.get("Content-Type")).toBe("application/pdf")
    const bytesDe = new Uint8Array(await resDe.arrayBuffer())
    expect(Buffer.from(bytesDe.slice(0, 5)).toString("ascii")).toBe("%PDF-")

    localeState.locale = "en"
    const resEn = await seoPdfGet(
      new Request("http://localhost/app/seo/s1/relatorio"),
      { params: Promise.resolve({ id: "s1" }) },
    )
    expect(resEn.status).toBe(200)
    const bytesEn = new Uint8Array(await resEn.arrayBuffer())
    expect(Buffer.from(bytesEn.slice(0, 5)).toString("ascii")).toBe("%PDF-")
  })
})
