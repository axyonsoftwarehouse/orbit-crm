import { describe, expect, it, vi } from "vitest"
import { createSupabaseMock } from "./supabase-mock"

vi.mock("@/lib/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email")>()),
  sendEmail: vi.fn(async () => ({ sent: true })),
}))

import { formatSender, sendEmail } from "@/lib/email"
import { tenantSenderSchema } from "@/lib/validations/auth"
import { sendTenantEmail } from "@/server/email"
import { getTenantSender } from "@/server/tenant-sender"

describe("formatSender", () => {
  it("monta 'Nome <endereço>'", () => {
    expect(formatSender("Easy Prospect", "contato@easyprospect.com.br")).toBe(
      "Easy Prospect <contato@easyprospect.com.br>",
    )
  })

  it("sem nome, só o endereço", () => {
    expect(formatSender(null, "contato@easyprospect.com.br")).toBe(
      "contato@easyprospect.com.br",
    )
  })

  it("sem endereço, nada (vale o EMAIL_FROM)", () => {
    expect(formatSender("Easy Prospect", null)).toBeUndefined()
    expect(formatSender("Easy Prospect", "  ")).toBeUndefined()
  })

  it("tira do nome o que quebraria o cabeçalho", () => {
    expect(formatSender('Ana "<x>"\r\nBcc: y', "a@b.com")).toBe(
      "Ana xBcc: y <a@b.com>",
    )
  })
})

describe("tenantSenderSchema", () => {
  const parse = (emailFromName: string, emailFromAddress: string) =>
    tenantSenderSchema.safeParse({ emailFromName, emailFromAddress })

  it("campos vazios voltam ao remetente padrão", () => {
    const r = parse("", " ")
    expect(r.success && r.data).toEqual({
      emailFromName: null,
      emailFromAddress: null,
    })
  })

  it("aceita nome e endereço válidos", () => {
    expect(parse("Easy Prospect", "contato@easyprospect.com.br").success).toBe(
      true,
    )
  })

  it("recusa endereço inválido, nome com < > e nome sem endereço", () => {
    expect(parse("", "contato@").success).toBe(false)
    expect(parse("Ana <x>", "a@b.com").success).toBe(false)
    expect(parse("Easy Prospect", "").success).toBe(false)
  })
})

describe("remetente do tenant no envio", () => {
  it("getTenantSender lê o cadastro do tenant", async () => {
    const { client } = createSupabaseMock({
      tenants: {
        data: {
          email_from_name: "Easy Prospect",
          email_from_address: "contato@easyprospect.com.br",
        },
        error: null,
      },
    })
    expect(await getTenantSender(client as never, "t1")).toBe(
      "Easy Prospect <contato@easyprospect.com.br>",
    )
  })

  it("erro de leitura cai no remetente padrão", async () => {
    const { client } = createSupabaseMock({
      tenants: { data: null, error: { message: "falhou" } },
    })
    expect(await getTenantSender(client as never, "t1")).toBeUndefined()
  })

  it("sendTenantEmail envia com o remetente do tenant", async () => {
    vi.mocked(sendEmail).mockClear()
    const { client } = createSupabaseMock({
      email_templates: { data: null, error: null },
      tenants: {
        data: {
          email_from_name: "Easy Prospect",
          email_from_address: "contato@easyprospect.com.br",
        },
        error: null,
      },
    })
    await sendTenantEmail(client as never, {
      tenantId: "t1",
      templateKey: "member_invite",
      to: "ana@acme.test",
      vars: { tenant: "Acme", link: "https://crm.test/convite/x" },
    })
    expect(vi.mocked(sendEmail).mock.calls[0][0].from).toBe(
      "Easy Prospect <contato@easyprospect.com.br>",
    )
  })
})
