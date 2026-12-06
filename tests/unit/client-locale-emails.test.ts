import { describe, expect, it } from "vitest"
import {
  DEFAULT_CLIENT_LOCALE,
  resolveClientLocale,
} from "@/lib/i18n/client-locale"
import { companySchema, contactSchema } from "@/lib/validations/clients"
import { EMAIL_TEMPLATES, emailTemplateDefault } from "@/lib/email-templates"

describe("resolveClientLocale", () => {
  it("prioriza o idioma explícito do contato sobre o da empresa", () => {
    expect(
      resolveClientLocale({ contactLocale: "de-DE", companyLocale: "pt-BR" }),
    ).toBe("de-DE")
  })

  it("usa o idioma da empresa quando o contato não tem idioma próprio", () => {
    expect(
      resolveClientLocale({ contactLocale: null, companyLocale: "pt-BR" }),
    ).toBe("pt-BR")
  })

  it("cai para inglês (padrão externo) quando nenhum idioma válido é informado", () => {
    expect(resolveClientLocale()).toBe(DEFAULT_CLIENT_LOCALE)
    expect(
      resolveClientLocale({ contactLocale: "fr-FR", companyLocale: "xx" }),
    ).toBe("en")
  })
})

describe("validações de locale em clientes e contatos", () => {
  it("companySchema assume 'en' por padrão e aceita os três idiomas", () => {
    const def = companySchema.safeParse({ name: "Acme" })
    expect(def.success).toBe(true)
    if (def.success) expect(def.data.locale).toBe("en")

    const de = companySchema.safeParse({ name: "Acme GmbH", locale: "de-DE" })
    expect(de.success).toBe(true)
    if (de.success) expect(de.data.locale).toBe("de-DE")
  })

  it("contactSchema transforma vazio em null (herdar da empresa)", () => {
    const inherit = contactSchema.safeParse({ first_name: "Max", locale: "" })
    expect(inherit.success).toBe(true)
    if (inherit.success) expect(inherit.data.locale).toBeNull()

    const explicit = contactSchema.safeParse({
      first_name: "Max",
      locale: "de-DE",
    })
    expect(explicit.success).toBe(true)
    if (explicit.success) expect(explicit.data.locale).toBe("de-DE")
  })
})

describe("templates de e-mail externos nos três idiomas", () => {
  const EXTERNAL_KEYS = [
    "portal_invite",
    "estimate_sent",
    "invoice_sent",
    "contract_sent",
    "social_approval_requested",
    "ticket_reply_client",
  ] as const

  it("todos os 15 modelos têm tradução em pt-BR, de-DE e en", () => {
    for (const [key, entry] of Object.entries(EMAIL_TEMPLATES)) {
      expect(entry["pt-BR"], `${key} pt-BR`).toBeDefined()
      expect(entry["de-DE"], `${key} de-DE`).toBeDefined()
      expect(entry.en, `${key} en`).toBeDefined()
    }
  })

  it("os 6 modelos externos em de-DE e en são traduzidos e não vazios", () => {
    for (const key of EXTERNAL_KEYS) {
      const pt = emailTemplateDefault(key, "pt-BR")!
      const de = emailTemplateDefault(key, "de-DE")!
      const en = emailTemplateDefault(key, "en")!

      expect(de.subject.length).toBeGreaterThan(0)
      expect(de.body.length).toBeGreaterThan(0)
      expect(de.subject).not.toBe(pt.subject)
      expect(de.body).not.toBe(pt.body)

      expect(en.subject.length).toBeGreaterThan(0)
      expect(en.body.length).toBeGreaterThan(0)
      expect(en.subject).not.toBe(pt.subject)
      expect(en.body).not.toBe(pt.body)
    }
  })
})
