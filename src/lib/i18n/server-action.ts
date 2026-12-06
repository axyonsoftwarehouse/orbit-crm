import { createTranslator } from "next-intl"
import { getLocale, getTranslations } from "next-intl/server"
import type { Locale } from "@/i18n/config"
import ptBR from "@/messages/pt-BR.json"

/**
 * Resolve tradutor (`serverActions`) e locale para Server Actions.
 * Em testes unitários que chamam actions sem request context nem mock de
 * `next-intl/server`, faz fallback seguro para `pt-BR`.
 */
export async function getActionI18n() {
  try {
    const [t, rawLocale] = await Promise.all([
      getTranslations("serverActions"),
      getLocale(),
    ])
    return { t, locale: rawLocale as Locale }
  } catch {
    const t = createTranslator({
      locale: "pt-BR",
      messages: ptBR,
      namespace: "serverActions",
    })
    return { t, locale: "pt-BR" as Locale }
  }
}
