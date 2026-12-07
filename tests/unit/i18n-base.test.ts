import { describe, expect, it, vi } from "vitest"
import { z } from "zod"
import { createTranslator } from "next-intl"

const logged = vi.hoisted(() => ({ error: vi.fn(), warn: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { error: logged.error, warn: logged.warn, info: vi.fn() },
}))

import { resolveLocale } from "@/i18n/resolve-locale"
import { messageFallback, translatorFor } from "@/i18n/config"
import { formatDate, formatMoney } from "@/lib/format"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import ptBR from "@/messages/pt-BR.json"
import deDE from "@/messages/de-DE.json"
import en from "@/messages/en.json"

function flatten(obj: unknown, prefix = ""): Record<string, unknown> {
  if (obj === null || typeof obj !== "object") return { [prefix]: obj }
  return Object.entries(obj as Record<string, unknown>).reduce<
    Record<string, unknown>
  >(
    (acc, [k, v]) => ({
      ...acc,
      ...flatten(v, prefix ? `${prefix}.${k}` : k),
    }),
    {},
  )
}

describe("resolveLocale", () => {
  it("perfil vence cookie e navegador", () => {
    expect(
      resolveLocale({
        profileLocale: "en",
        cookie: "de-DE",
        acceptLanguage: "pt-BR",
      }),
    ).toBe("en")
  })
  it("cookie inválido é ignorado", () => {
    expect(resolveLocale({ cookie: "fr", acceptLanguage: "de-AT" })).toBe(
      "de-DE",
    )
  })
  it("mapeia Accept-Language", () => {
    expect(resolveLocale({ acceptLanguage: "de-AT,de;q=0.9" })).toBe("de-DE")
    expect(resolveLocale({ acceptLanguage: "pt-PT" })).toBe("pt-BR")
    expect(resolveLocale({ acceptLanguage: "fr-FR,en;q=0.5" })).toBe("en")
  })
  it("nada informado dá pt-BR", () => {
    expect(resolveLocale({})).toBe("pt-BR")
  })
  it("profileLocale inválido cai para o cookie", () => {
    expect(resolveLocale({ profileLocale: "xx", cookie: "de-DE" })).toBe(
      "de-DE",
    )
  })
})

describe("arquivos de mensagens", () => {
  const ref = Object.keys(flatten(ptBR)).sort()
  it("os três arquivos têm exatamente as mesmas chaves", () => {
    for (const [name, file] of [
      ["de-DE", deDE],
      ["en", en],
    ] as const) {
      const keys = Object.keys(flatten(file))
      expect(
        ref.filter((k) => !keys.includes(k)),
        `faltam em ${name}`,
      ).toEqual([])
      expect(
        keys.filter((k) => !ref.includes(k)),
        `sobram em ${name}`,
      ).toEqual([])
    }
  })
  it("nenhuma mensagem vazia", () => {
    for (const file of [ptBR, deDE, en]) {
      const empty = Object.entries(flatten(file))
        .filter(([, v]) => typeof v !== "string" || v.trim() === "")
        .map(([k]) => k)
      expect(empty).toEqual([])
    }
  })
  it("toda mensagem é ICU válida (chaves literais entre aspas simples)", () => {
    for (const [locale, messages] of [
      ["pt-BR", ptBR],
      ["de-DE", deDE],
      ["en", en],
    ] as const) {
      const invalid: string[] = []
      let current = ""
      const t = createTranslator({
        locale,
        messages: messages as Record<string, unknown>,
        // Falta de argumento (FORMATTING_ERROR) é esperada aqui.
        onError: (error) => {
          if (error.code === "INVALID_MESSAGE") invalid.push(current)
        },
        getMessageFallback: () => "",
      }) as unknown as (key: string) => string
      for (const key of Object.keys(flatten(messages))) {
        current = key
        t(key)
      }
      expect(invalid, locale).toEqual([])
    }
  })
  it("a dica do contrato mostra os marcadores {{...}}", async () => {
    const t = (await translatorFor(
      "pt-BR",
      "commercial.contracts" as never,
    )) as (key: string) => string
    expect(t("form.contentPlaceholder")).toContain("{{cliente.nome}}")
    expect(t("detail.emptyContent")).toContain("({{cliente.nome}}, ")
  })
})

describe("formatos", () => {
  it("formatMoney por idioma", () => {
    expect(formatMoney(1234.56, "EUR", "de-DE").replace(/\u00a0/g, " ")).toBe(
      "1.234,56 €",
    )
  })
  it("formatDate", () => {
    expect(formatDate("2026-12-05", undefined, "de-DE")).toBe("05.12.2026")
    expect(formatDate("2026-12-05", undefined, "en")).toBe("12/5/2026")
    expect(formatDate("2026-12-05")).toBe("05/12/2026")
    expect(formatDate("2026-12-05T12:00:00Z", "UTC", "de-DE")).toBe(
      "05.12.2026",
    )
  })
})

describe("fallback e Zod", () => {
  it("messageFallback usa pt-BR e depois a última parte da chave", () => {
    const pt = { common: { save: "Salvar" } }
    expect(messageFallback({ namespace: "common", key: "save" }, pt)).toBe(
      "Salvar",
    )
    expect(messageFallback({ namespace: "common", key: "nope" }, pt)).toBe(
      "nope",
    )
    expect(messageFallback({ key: "a.b.last" }, pt)).toBe("last")
  })
  it("translatorFor devolve pt-BR quando falta em de-DE", async () => {
    const t = await translatorFor("de-DE", "common", {
      "pt-BR": { common: { onlyPt: "Só em português" } },
      "de-DE": { common: {} },
    })
    expect(t("onlyPt")).toBe("Só em português")
    expect(logged.error).toHaveBeenCalledWith("i18n.missing", {
      key: "common.onlyPt",
      locale: "de-DE",
    })
  })
  it("zodErrorMap traduz string obrigatória vazia", () => {
    const r = z
      .object({ name: z.string().min(1) })
      .safeParse({ name: "" }, { error: zodErrorMap("de-DE") })
    expect(r.success).toBe(false)
    if (!r.success)
      expect(r.error.issues[0].message).toBe(deDE.validation.required)
  })
  it("zodErrorMap não sobrescreve mensagem própria", () => {
    const r = z
      .object({ name: z.string().min(1, "Meu texto") })
      .safeParse({ name: "" }, { error: zodErrorMap("de-DE") })
    expect(r.success).toBe(false)
    if (!r.success) expect(r.error.issues[0].message).toBe("Meu texto")
  })
  it("zodErrorMap cobre chave ausente, tamanho e formatos", () => {
    const schema = z.object({
      a: z.string(),
      b: z.string().min(3),
      c: z.string().max(2),
      d: z.string().email(),
      e: z.string().url(),
    })
    const r = schema.safeParse(
      { b: "x", c: "xxx", d: "no", e: "no" },
      { error: zodErrorMap("de-DE") },
    )
    expect(r.success).toBe(false)
    const msg = (k: string) =>
      !r.success ? r.error.issues.find((i) => i.path[0] === k)?.message : ""
    expect(msg("a")).toBe(deDE.validation.required)
    expect(msg("b")).toBe("Bitte mindestens 3 Zeichen eingeben.")
    expect(msg("c")).toBe("Bitte höchstens 2 Zeichen verwenden.")
    expect(msg("d")).toBe(deDE.validation.invalidEmail)
    expect(msg("e")).toBe(deDE.validation.invalidUrl)
  })
})
