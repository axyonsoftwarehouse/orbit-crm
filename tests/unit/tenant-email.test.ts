import { describe, expect, it, vi } from "vitest"
import { createSupabaseMock } from "./supabase-mock"

vi.mock("@/lib/email", () => ({
  sendEmail: vi.fn(async () => ({ sent: true })),
}))

import { sendEmail } from "@/lib/email"
import { sendTenantEmail } from "@/server/email"

describe("sendTenantEmail", () => {
  it("escapa as variáveis e transforma quebra de linha em <br>", async () => {
    const { client } = createSupabaseMock({
      email_templates: { data: null, error: null },
    })
    await sendTenantEmail(client as never, {
      tenantId: "t1",
      templateKey: "estimate_sent",
      to: "ana@cliente.test",
      vars: {
        tenant: "A&B",
        number: "EST-1",
        total: "R$ 1,00",
        date: "20/12/2026",
        link: "https://crm.test/d/x",
        message: "Linha 1\nLinha <2>",
      },
    })
    const html = vi.mocked(sendEmail).mock.calls[0][0].html
    expect(html).toContain("Linha 1<br>Linha &lt;2&gt;")
    expect(html).toContain("A&amp;B")
  })

  const invite = (locale?: "de-DE" | "en", custom: unknown = null) => {
    const { client } = createSupabaseMock({
      email_templates: { data: custom, error: null },
    })
    return sendTenantEmail(client as never, {
      tenantId: "t1",
      templateKey: "member_invite",
      to: "ana@acme.test",
      vars: { tenant: "Acme", link: "https://crm.test/convite/x" },
      locale,
    })
  }

  it("e-mail de convite em en usa o assunto inglês", async () => {
    vi.mocked(sendEmail).mockClear()
    await invite("en")
    const sent = vi.mocked(sendEmail).mock.calls[0][0]
    expect(sent.subject).toBe("Invitation to Acme")
    expect(sent.html).toContain("Accept invitation")
  })

  it("e-mail de convite em de-DE usa o assunto alemão", async () => {
    vi.mocked(sendEmail).mockClear()
    await invite("de-DE")
    expect(vi.mocked(sendEmail).mock.calls[0][0].subject).toBe(
      "Einladung zu Acme",
    )
  })

  it("sem locale (ou sem tradução) usa o padrão em pt-BR", async () => {
    vi.mocked(sendEmail).mockClear()
    await invite()
    expect(vi.mocked(sendEmail).mock.calls[0][0].subject).toBe(
      "Convite para Acme",
    )
  })

  it("modelo personalizado do tenant vale como está, em qualquer idioma", async () => {
    vi.mocked(sendEmail).mockClear()
    await invite("en", { subject: "Bem-vindo à {{tenant}}", body: "<p>Oi</p>" })
    expect(vi.mocked(sendEmail).mock.calls[0][0].subject).toBe(
      "Bem-vindo à Acme",
    )
  })
})
