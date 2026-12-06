import { cache } from "react"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { createClient } from "@/lib/supabase/server"
import {
  DEFAULT_PREFS,
  LOCALES,
  TEXT_SCALES,
  isValidTimeZone,
  type Locale,
  type TextScale,
  type UserPrefs,
} from "@/lib/user-prefs"

export async function getUserPrefs(
  userId: string,
  client?: SupabaseClient<Database>,
): Promise<UserPrefs> {
  const supabase = client ?? (await createClient())
  const { data } = await supabase
    .from("profiles")
    .select("locale, time_zone, assistant_text_scale")
    .eq("id", userId)
    .maybeSingle()

  if (!data) return DEFAULT_PREFS

  const locale = data.locale as Locale
  const textScale = data.assistant_text_scale as TextScale
  return {
    locale: LOCALES.includes(locale) ? locale : DEFAULT_PREFS.locale,
    timeZone:
      data.time_zone && isValidTimeZone(data.time_zone)
        ? data.time_zone
        : DEFAULT_PREFS.timeZone,
    textScale: TEXT_SCALES.includes(textScale)
      ? textScale
      : DEFAULT_PREFS.textScale,
  }
}

/** Preferências do usuário logado, uma consulta por requisição. */
export const getCurrentUserPrefs = cache((userId: string) =>
  getUserPrefs(userId),
)
