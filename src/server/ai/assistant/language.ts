import type { Locale } from "@/lib/user-prefs"

/** Regra de idioma dos prompts do briefing e dos assistentes de entidade. */
export function languageRule(locale: Locale = "pt-BR"): string {
  if (locale === "de-DE") {
    return "- Responda sempre em alemão (Antworte auf Deutsch, mit 'Sie'), de forma direta e objetiva."
  }
  if (locale === "en") {
    return "- Responda sempre em inglês (Always reply in English), de forma direta e objetiva."
  }
  return "- Responda sempre em português do Brasil, de forma direta e objetiva."
}
