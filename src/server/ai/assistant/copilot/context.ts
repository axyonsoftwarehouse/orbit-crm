import type { SupabaseClient } from "@supabase/supabase-js"
import type { Role } from "@/lib/constants"
import type { Database } from "@/lib/database.types"
import { formatInZone, todayInZone } from "@/lib/timezone"
import type { UserPrefs } from "@/lib/user-prefs"

export type CopilotContext = {
  supabase: SupabaseClient<Database>
  tenantId: string
  userId: string
  role: Role
  prefs: UserPrefs
}

export type CopilotDate = { at: string; local: string }

/** Instante (timestamp) no formato `{ at: ISO, local: no fuso da pessoa }`. */
export function dateTimeOut(
  iso: string | null | undefined,
  ctx: CopilotContext,
): CopilotDate | null {
  if (!iso) return null
  return {
    at: iso,
    local: formatInZone(iso, ctx.prefs.timeZone, ctx.prefs.locale),
  }
}

/** Data pura (`YYYY-MM-DD`): sem conversão de fuso, só o formato do idioma. */
export function dayOut(
  day: string | null | undefined,
  ctx: CopilotContext,
): CopilotDate | null {
  if (!day) return null
  return {
    at: day,
    local: new Intl.DateTimeFormat(ctx.prefs.locale, {
      timeZone: "UTC",
      dateStyle: "short",
    }).format(new Date(`${day.slice(0, 10)}T00:00:00Z`)),
  }
}

/** Aceita "hoje" ou `YYYY-MM-DD` e devolve a data pura no fuso da pessoa. */
export function resolveDay(value: string, ctx: CopilotContext): string {
  return value === "hoje" ? todayInZone(ctx.prefs.timeZone) : value
}

export const DAY_INPUT_PATTERN = /^(hoje|\d{4}-\d{2}-\d{2})$/

/** Nomes (`full_name`) por id de usuário; falha vira mapa vazio. */
export async function profileNames(
  ctx: CopilotContext,
  ids: (string | null | undefined)[],
): Promise<Map<string, string | null>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))]
  const names = new Map<string, string | null>()
  if (unique.length === 0) return names
  const { data } = await ctx.supabase
    .from("profiles")
    .select("id, full_name")
    .in("id", unique)
  for (const row of data ?? []) names.set(row.id, row.full_name)
  return names
}
