import { createTranslator } from "next-intl"
import type { NextStepPhrases } from "@/lib/lead-activity"
import type { Locale } from "@/lib/user-prefs"
import deDE from "@/messages/de-DE.json"
import en from "@/messages/en.json"
import ptBR from "@/messages/pt-BR.json"

const MESSAGES = { "pt-BR": ptBR, "de-DE": deDE, en } as const

/** Textos fixos do cartão "Hoje" (resumo, títulos e fatos) no idioma pedido. */
export function todayTexts(locale: Locale = "pt-BR") {
  return createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace: "home.today.briefing",
  })
}

export function statusTexts(locale: Locale = "pt-BR") {
  const t = createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace: "status",
  })
  return (group: "task" | "ticket" | "ticketPriority", value: number) => {
    const key = `${group}.${value}` as Parameters<typeof t.has>[0]
    return t.has(key) ? t(key as Parameters<typeof t>[0]) : String(value)
  }
}

export function nextStepPhrases(locale: Locale = "pt-BR"): NextStepPhrases {
  const t = createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace: "common.nextSteps",
  })
  return {
    today: (time) => t("today", { time }),
    tomorrow: (time) => t("tomorrow", { time }),
    yesterday: (time) => t("yesterday", { time }),
    dateAt: (date, time) => t("dateAt", { date, time }),
  }
}
