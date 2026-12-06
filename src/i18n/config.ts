import {
  createTranslator,
  IntlErrorCode,
  type AbstractIntlMessages,
  type IntlError,
} from "next-intl"
import { LOCALES, type Locale } from "@/lib/user-prefs"
import { logger } from "@/lib/logger"

export { LOCALES, type Locale }
export const DEFAULT_LOCALE: Locale = "pt-BR"
export const LOCALE_COOKIE = "orbit_locale"
export const DEFAULT_TIME_ZONE = "America/Sao_Paulo"

export type Messages = AbstractIntlMessages

/** Carrega o arquivo de mensagens do idioma (só o do idioma pedido). */
export async function getMessagesFor(locale: Locale): Promise<Messages> {
  return (await import(`../messages/${locale}.json`)).default as Messages
}

function lookup(messages: Messages, path: string): string | undefined {
  let node: unknown = messages
  for (const part of path.split(".")) {
    if (node && typeof node === "object" && part in node) {
      node = (node as Record<string, unknown>)[part]
    } else {
      return undefined
    }
  }
  return typeof node === "string" ? node : undefined
}

/**
 * Texto de reserva para chave ausente: o texto de pt-BR da mesma chave; se
 * também faltar lá, a última parte da chave. Função pura (testável).
 */
export function messageFallback(
  info: { namespace?: string; key: string },
  ptMessages: Messages,
): string {
  const path = info.namespace ? `${info.namespace}.${info.key}` : info.key
  return lookup(ptMessages, path) ?? info.key.split(".").pop() ?? info.key
}

/** Registra erros do next-intl: chave ausente vira `i18n.missing`, o resto `i18n.error`. */
export function logIntlError(error: IntlError, locale: Locale) {
  if (error.code === IntlErrorCode.MISSING_MESSAGE) {
    const key = error.originalMessage?.match(/`([^`]+)`/)?.[1] ?? "unknown"
    logger.error("i18n.missing", { key, locale })
  } else {
    logger.error("i18n.error", { code: error.code, locale })
  }
}

/**
 * Tradutor para fora de uma requisição (avisos, cron, e-mail).
 * `source` permite injetar mensagens (testes); por padrão lê os arquivos.
 */
export async function translatorFor(
  locale: Locale,
  namespace: string,
  source?: Partial<Record<Locale, Messages>>,
) {
  const [messages, pt] = await Promise.all([
    source?.[locale] ?? getMessagesFor(locale),
    source?.["pt-BR"] ?? getMessagesFor("pt-BR"),
  ])
  return createTranslator({
    locale,
    messages,
    namespace,
    getMessageFallback: (info: { namespace?: string; key: string }) =>
      messageFallback(info, pt),
    onError: (error: IntlError) => logIntlError(error, locale),
  } as Parameters<typeof createTranslator>[0]) as ReturnType<
    typeof createTranslator
  >
}
