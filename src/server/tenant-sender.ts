import type { SupabaseClient } from "@supabase/supabase-js"
import { formatSender } from "@/lib/email"

/**
 * Remetente que a plataforma cadastrou para o tenant, já no formato do
 * cabeçalho, ou `undefined` (vale o EMAIL_FROM). Erro de leitura também cai no
 * padrão: melhor sair pelo remetente da plataforma do que não sair.
 */
export async function getTenantSender(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<string | undefined> {
  const { data, error } = await supabase
    .from("tenants")
    .select("email_from_name, email_from_address")
    .eq("id", tenantId)
    .maybeSingle()
  if (error || !data) return undefined
  return formatSender(data.email_from_name, data.email_from_address)
}
