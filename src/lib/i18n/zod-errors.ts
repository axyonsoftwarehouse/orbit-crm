import "server-only"
import { createTranslator } from "next-intl"
import type { Locale } from "@/i18n/config"
import ptBR from "@/messages/pt-BR.json"
import deDE from "@/messages/de-DE.json"
import en from "@/messages/en.json"

const VALIDATION = { "pt-BR": ptBR, "de-DE": deDE, en } as const

type Issue = {
  code: string
  origin?: string
  minimum?: number | bigint
  maximum?: number | bigint
  format?: string
  input?: unknown
}

/**
 * Customizador de erros do Zod 4: traduz só os erros genéricos (obrigatório,
 * tamanho mínimo/máximo de texto, e-mail e URL). Devolve `undefined` para o
 * resto, então mensagens próprias dos schemas continuam valendo.
 *
 * Uso: `schema.safeParse(input, { error: zodErrorMap(locale) })`.
 */
export function zodErrorMap(locale: Locale) {
  const t = createTranslator({
    locale,
    messages: VALIDATION[locale],
    namespace: "validation",
  })

  return (issue: Issue): string | undefined => {
    switch (issue.code) {
      case "invalid_type":
        return issue.input === undefined || issue.input === null
          ? t("required")
          : undefined
      case "too_small":
        if (issue.origin !== "string") return undefined
        return Number(issue.minimum) <= 1
          ? t("required")
          : t("tooShort", { min: Number(issue.minimum) })
      case "too_big":
        if (issue.origin !== "string") return undefined
        return t("tooLong", { max: Number(issue.maximum) })
      case "invalid_format":
        if (issue.format === "email") return t("invalidEmail")
        if (issue.format === "url") return t("invalidUrl")
        return undefined
      default:
        return undefined
    }
  }
}
