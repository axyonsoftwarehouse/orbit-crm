// @vitest-environment node
import { existsSync } from "node:fs"
import { randomUUID } from "node:crypto"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"

// Carrega .env.local (Node >= 20.12) para rodar contra o projeto real.
const loadEnvFile = (
  process as unknown as { loadEnvFile?: (p: string) => void }
).loadEnvFile
if (existsSync(".env.local")) loadEnvFile?.(".env.local")

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

const hasEnv = Boolean(url && anonKey && serviceKey)

// O .env.local aponta para a produção e este teste cria tenants e usuários:
// só roda contra o Supabase local, ou com RLS_ALLOW_REMOTE=1 (opt-in explícito).
const isLocal =
  Boolean(url?.startsWith("http://127.0.0.1")) ||
  Boolean(url?.startsWith("http://localhost"))
const allowRemote = process.env.RLS_ALLOW_REMOTE === "1"
const canRun = hasEnv && (isLocal || allowRemote)

if (hasEnv && !canRun) {
  describe("RLS: Push", () => {
    it.skip("pulado: NEXT_PUBLIC_SUPABASE_URL não é local (127.0.0.1/localhost); exporte as variáveis do `npx supabase status -o env` ou use RLS_ALLOW_REMOTE=1 para rodar de propósito contra o remoto", () => {})
  })
}

describe.runIf(canRun)("RLS: Push", () => {
  const admin = createClient(url!, serviceKey!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const suffix = randomUUID().slice(0, 8)
  const password = "Senha!teste123"
  const emailA = `rls-push-a-${suffix}@orbit.test`
  const emailB = `rls-push-b-${suffix}@orbit.test`

  let tenantA = ""
  let aId = ""
  let bId = ""
  let subA = ""
  let subB = ""
  let a: SupabaseClient
  let b: SupabaseClient

  const notify = async (userId: string, title: string) => {
    const r = await admin
      .from("notifications")
      .insert({ tenant_id: tenantA, user_id: userId, title })
      .select("id")
      .single()
    if (r.error) throw r.error
    return r.data!.id as string
  }

  beforeAll(async () => {
    const t = await admin
      .from("tenants")
      .insert({ name: `Push A ${suffix}`, slug: `push-a-${suffix}` })
      .select("id")
      .single()
    if (t.error) throw t.error
    tenantA = t.data!.id

    const uA = await admin.auth.admin.createUser({
      email: emailA,
      password,
      email_confirm: true,
    })
    const uB = await admin.auth.admin.createUser({
      email: emailB,
      password,
      email_confirm: true,
    })
    if (uA.error || uB.error) throw uA.error ?? uB.error
    aId = uA.data.user!.id
    bId = uB.data.user!.id

    const members = await admin.from("memberships").insert([
      { tenant_id: tenantA, user_id: aId, role: "owner", status: "active" },
      { tenant_id: tenantA, user_id: bId, role: "member", status: "active" },
    ])
    if (members.error) throw members.error

    const subs = await admin
      .from("push_subscriptions")
      .insert([
        {
          user_id: aId,
          endpoint: `https://push.example.test/a-${suffix}`,
          p256dh: "p256dh-a",
          auth: "auth-a",
        },
        {
          user_id: bId,
          endpoint: `https://push.example.test/b-${suffix}`,
          p256dh: "p256dh-b",
          auth: "auth-b",
        },
      ])
      .select("id, user_id")
    if (subs.error) throw subs.error
    subA = subs.data!.find((s) => s.user_id === aId)!.id
    subB = subs.data!.find((s) => s.user_id === bId)!.id

    a = createClient(url!, anonKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    b = createClient(url!, anonKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const sA = await a.auth.signInWithPassword({ email: emailA, password })
    const sB = await b.auth.signInWithPassword({ email: emailB, password })
    if (sA.error || sB.error) throw sA.error ?? sB.error
  })

  afterAll(async () => {
    if (tenantA) await admin.from("tenants").delete().eq("id", tenantA)
    if (aId) await admin.auth.admin.deleteUser(aId)
    if (bId) await admin.auth.admin.deleteUser(bId)
  })

  it("A lê e apaga a própria inscrição; não lê nem apaga a de B", async () => {
    const own = await a.from("push_subscriptions").select("id")
    expect(own.data?.map((r) => r.id)).toEqual([subA])

    const other = await a.from("push_subscriptions").select("id").eq("id", subB)
    expect(other.data).toEqual([])

    await a.from("push_subscriptions").delete().eq("id", subB)
    const still = await admin
      .from("push_subscriptions")
      .select("id")
      .eq("id", subB)
    expect(still.data?.length).toBe(1)

    const del = await a.from("push_subscriptions").delete().eq("id", subA)
    expect(del.error).toBeNull()
    const gone = await admin
      .from("push_subscriptions")
      .select("id")
      .eq("id", subA)
    expect(gone.data).toEqual([])

    // restaura para os próximos testes
    const re = await admin
      .from("push_subscriptions")
      .insert({
        user_id: aId,
        endpoint: `https://push.example.test/a2-${suffix}`,
        p256dh: "p256dh-a",
        auth: "auth-a",
      })
      .select("id")
      .single()
    if (re.error) throw re.error
    subA = re.data!.id
  })

  it("authenticated não insere em push_subscriptions", async () => {
    const r = await a.from("push_subscriptions").insert({
      user_id: aId,
      endpoint: `https://push.example.test/x-${suffix}`,
      p256dh: "x",
      auth: "x",
    })
    expect(r.error).not.toBeNull()
    const u = await a
      .from("push_subscriptions")
      .update({ failure_count: 5 })
      .eq("id", subA)
    expect(u.error).not.toBeNull()
  })

  it("authenticated não lê push_queue", async () => {
    await notify(aId, "para a fila")
    const r = await a.from("push_queue").select("id")
    expect(r.error !== null || (r.data ?? []).length === 0).toBe(true)
    const own = await admin.from("push_queue").select("id").eq("user_id", aId)
    expect(own.data?.length).toBeGreaterThan(0)
  })

  it("notificação para usuário com inscrição entra na fila; sem inscrição não entra", async () => {
    const withSub = await notify(aId, "com inscrição")
    await admin.from("push_subscriptions").delete().eq("user_id", bId)
    const noSub = await notify(bId, "sem inscrição")

    const q = await admin
      .from("push_queue")
      .select("notification_id, tenant_id, user_id, attempts, claimed_at")
      .in("notification_id", [withSub, noSub])
    expect(q.error).toBeNull()
    expect(q.data?.map((r) => r.notification_id)).toEqual([withSub])
    expect(q.data![0]).toMatchObject({
      tenant_id: tenantA,
      user_id: aId,
      attempts: 0,
      claimed_at: null,
    })
  })

  it("claim_push_queue não é executável por authenticated", async () => {
    const r = await a.rpc("claim_push_queue", { p_user_id: aId })
    expect(r.error).not.toBeNull()
  })

  it("duas chamadas concorrentes de claim_push_queue não devolvem o mesmo id", async () => {
    for (let i = 0; i < 6; i++) await notify(aId, `concorrente ${i}`)

    const due = await admin
      .from("push_queue")
      .select("id")
      .eq("user_id", aId)
      .is("claimed_at", null)
      .lte("send_after", new Date().toISOString())
    const dueIds = (due.data ?? []).map((r) => r.id).sort()
    expect(dueIds.length).toBeGreaterThanOrEqual(6)

    const [r1, r2] = await Promise.all([
      admin.rpc("claim_push_queue", { p_user_id: aId, p_limit: 100 }),
      admin.rpc("claim_push_queue", { p_user_id: aId, p_limit: 100 }),
    ])
    expect(r1.error).toBeNull()
    expect(r2.error).toBeNull()
    const ids1 = (r1.data ?? []).map((r: { id: string }) => r.id)
    const ids2 = (r2.data ?? []).map((r: { id: string }) => r.id)
    expect(ids1.filter((id: string) => ids2.includes(id))).toEqual([])
    expect([...ids1, ...ids2].sort()).toEqual(dueIds)

    const claimed = (r1.data ?? []).concat(r2.data ?? [])
    for (const row of claimed) {
      expect(row.attempts).toBe(1)
      expect(row.claimed_at).not.toBeNull()
    }
  })

  it("mudar start_at zera reminded_at; mudar o título não zera", async () => {
    const start = new Date(Date.now() + 60 * 60 * 1000).toISOString()
    const ev = await admin
      .from("calendar_events")
      .insert({
        tenant_id: tenantA,
        created_by: aId,
        title: "Reunião",
        start_at: start,
      })
      .select("id")
      .single()
    if (ev.error) throw ev.error
    const id = ev.data!.id

    const mark = await admin
      .from("calendar_events")
      .update({ reminded_at: new Date().toISOString() })
      .eq("id", id)
    expect(mark.error).toBeNull()

    await admin
      .from("calendar_events")
      .update({ title: "Reunião 2" })
      .eq("id", id)
    const t = await admin
      .from("calendar_events")
      .select("reminded_at")
      .eq("id", id)
      .single()
    expect(t.data?.reminded_at).not.toBeNull()

    const newStart = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString()
    await admin
      .from("calendar_events")
      .update({ start_at: newStart })
      .eq("id", id)
    const s = await admin
      .from("calendar_events")
      .select("reminded_at")
      .eq("id", id)
      .single()
    expect(s.data?.reminded_at).toBeNull()
  })
})
