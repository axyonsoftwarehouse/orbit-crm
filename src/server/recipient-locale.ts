import type { SupabaseClient } from "@supabase/supabase-js"
import { DEFAULT_LOCALE, LOCALES, type Locale } from "@/i18n/config"

/**
 * Lê apenas `profiles.locale` do destinatário (com o cliente admin) e cai para
 * `pt-BR` se o perfil não existir ou tiver valor inválido.
 */
export async function getRecipientLocale(
  admin: SupabaseClient,
  userId: string,
): Promise<Locale> {
  const { data } = await admin
    .from("profiles")
    .select("locale")
    .eq("id", userId)
    .maybeSingle()

  const raw = (data as { locale?: string | null } | null)?.locale
  if (raw && (LOCALES as readonly string[]).includes(raw)) {
    return raw as Locale
  }
  return DEFAULT_LOCALE
}
