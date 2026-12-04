import { getUser } from "@/lib/auth"
import { dbError } from "@/lib/db-error"
import { deviceLabel } from "@/lib/push/device-label"
import { createClient } from "@/lib/supabase/server"

export type MyDevice = {
  id: string
  endpoint: string
  label: string
  createdAt: string
}

/** Aparelhos com push ativado da própria pessoa (RLS: só as suas linhas). */
export async function listMyDevices(): Promise<MyDevice[]> {
  const user = await getUser()
  if (!user) return []

  const supabase = await createClient()
  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, user_agent, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })

  if (error) {
    dbError("push.list_devices", error)
    return []
  }
  return (data ?? []).map((row) => ({
    id: row.id,
    endpoint: row.endpoint,
    label: deviceLabel(row.user_agent),
    createdAt: row.created_at,
  }))
}
