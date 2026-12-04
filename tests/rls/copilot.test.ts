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
  describe("RLS: Copiloto", () => {
    it.skip("pulado: NEXT_PUBLIC_SUPABASE_URL não é local (127.0.0.1/localhost); exporte as variáveis do `npx supabase status -o env` ou use RLS_ALLOW_REMOTE=1 para rodar de propósito contra o remoto", () => {})
  })
}

describe.runIf(canRun)("RLS: Copiloto", () => {
  const admin = createClient(url!, serviceKey!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const suffix = randomUUID().slice(0, 8)
  const password = "Senha!teste123"
  const emailA1 = `rls-copilot-a1-${suffix}@orbit.test`
  const emailA2 = `rls-copilot-a2-${suffix}@orbit.test`
  const emailB1 = `rls-copilot-b1-${suffix}@orbit.test`

  let tenantA = ""
  let tenantB = ""
  let a1Id = ""
  let a2Id = ""
  let b1Id = ""
  let threadA1 = ""
  let threadA2 = ""
  let messageA1 = ""
  let messageA2 = ""
  let a1: SupabaseClient
  let a2: SupabaseClient
  let b1: SupabaseClient

  beforeAll(async () => {
    const tA = await admin
      .from("tenants")
      .insert({ name: `Copiloto A ${suffix}`, slug: `copilot-a-${suffix}` })
      .select("id")
      .single()
    const tB = await admin
      .from("tenants")
      .insert({ name: `Copiloto B ${suffix}`, slug: `copilot-b-${suffix}` })
      .select("id")
      .single()
    if (tA.error || tB.error) throw tA.error ?? tB.error
    tenantA = tA.data!.id
    tenantB = tB.data!.id

    const uA1 = await admin.auth.admin.createUser({
      email: emailA1,
      password,
      email_confirm: true,
    })
    const uA2 = await admin.auth.admin.createUser({
      email: emailA2,
      password,
      email_confirm: true,
    })
    const uB1 = await admin.auth.admin.createUser({
      email: emailB1,
      password,
      email_confirm: true,
    })
    if (uA1.error || uA2.error || uB1.error) {
      throw uA1.error ?? uA2.error ?? uB1.error
    }
    a1Id = uA1.data.user!.id
    a2Id = uA2.data.user!.id
    b1Id = uB1.data.user!.id

    const members = await admin.from("memberships").insert([
      { tenant_id: tenantA, user_id: a1Id, role: "owner", status: "active" },
      { tenant_id: tenantA, user_id: a2Id, role: "member", status: "active" },
      { tenant_id: tenantB, user_id: b1Id, role: "owner", status: "active" },
    ])
    if (members.error) throw members.error

    const threads = await admin
      .from("assistant_threads")
      .insert([
        { tenant_id: tenantA, user_id: a1Id, title: "Conversa A1" },
        { tenant_id: tenantA, user_id: a2Id, title: "Conversa A2" },
      ])
      .select("id, user_id")
    if (threads.error) throw threads.error
    threadA1 = threads.data!.find((t) => t.user_id === a1Id)!.id
    threadA2 = threads.data!.find((t) => t.user_id === a2Id)!.id

    messageA1 = `msg-a1-${suffix}`
    messageA2 = `msg-a2-${suffix}`
    const messages = await admin.from("assistant_messages").insert([
      {
        id: messageA1,
        thread_id: threadA1,
        tenant_id: tenantA,
        role: "user",
        parts: [{ type: "text", text: "olá A1" }],
      },
      {
        id: messageA2,
        thread_id: threadA2,
        tenant_id: tenantA,
        role: "user",
        parts: [{ type: "text", text: "olá A2" }],
      },
    ])
    if (messages.error) throw messages.error

    a1 = createClient(url!, anonKey!)
    a2 = createClient(url!, anonKey!)
    b1 = createClient(url!, anonKey!)
    const sA1 = await a1.auth.signInWithPassword({ email: emailA1, password })
    const sA2 = await a2.auth.signInWithPassword({ email: emailA2, password })
    const sB1 = await b1.auth.signInWithPassword({ email: emailB1, password })
    if (sA1.error || sA2.error || sB1.error) {
      throw sA1.error ?? sA2.error ?? sB1.error
    }
  })

  afterAll(async () => {
    if (tenantA && tenantB) {
      await admin.from("tenants").delete().in("id", [tenantA, tenantB])
    }
    if (a1Id) await admin.auth.admin.deleteUser(a1Id)
    if (a2Id) await admin.auth.admin.deleteUser(a2Id)
    if (b1Id) await admin.auth.admin.deleteUser(b1Id)
  })

  it("A1 lê a própria thread e mensagens", async () => {
    const t = await a1.from("assistant_threads").select("id")
    expect(t.data?.map((r) => r.id)).toEqual([threadA1])
    const m = await a1.from("assistant_messages").select("id")
    expect(m.data?.map((r) => r.id)).toEqual([messageA1])
  })

  it("A2 não lê thread nem mensagens de A1", async () => {
    const t = await a2.from("assistant_threads").select("id").eq("id", threadA1)
    const m = await a2
      .from("assistant_messages")
      .select("id")
      .eq("thread_id", threadA1)
    expect(t.data).toEqual([])
    expect(m.data).toEqual([])
  })

  it("B1 não lê thread de A1", async () => {
    const t = await b1.from("assistant_threads").select("id").eq("id", threadA1)
    expect(t.data).toEqual([])
  })

  it("A1 não insere mensagem em thread de A2", async () => {
    const { error } = await a1.from("assistant_messages").insert({
      id: `msg-x-${suffix}`,
      thread_id: threadA2,
      tenant_id: tenantA,
      role: "user",
      parts: [],
    })
    expect(error).not.toBeNull()
  })

  it("A1 insere mensagem na própria thread", async () => {
    const { error } = await a1.from("assistant_messages").insert({
      id: `msg-ok-${suffix}`,
      thread_id: threadA1,
      tenant_id: tenantA,
      role: "user",
      parts: [{ type: "text", text: "ok" }],
    })
    expect(error).toBeNull()
  })

  it("parts acima de 64 KB é recusado", async () => {
    const { error } = await admin.from("assistant_messages").insert({
      id: `msg-big-${suffix}`,
      thread_id: threadA1,
      tenant_id: tenantA,
      role: "user",
      parts: [{ type: "text", text: "x".repeat(70000) }],
    })
    expect(error).not.toBeNull()
  })

  it("ninguém lê, altera ou apaga assistant_usage", async () => {
    const ins = await a1.from("assistant_usage").insert({
      tenant_id: tenantA,
      user_id: a1Id,
      purpose: "copilot",
      cost_usd: 0.5,
    })
    expect(ins.error).toBeNull()

    const sel = await a1.from("assistant_usage").select("id")
    expect(sel.data ?? []).toEqual([])

    const upd = await a1
      .from("assistant_usage")
      .update({ cost_usd: 0 })
      .eq("tenant_id", tenantA)
      .select("id")
    expect(upd.data ?? []).toEqual([])

    const del = await a1
      .from("assistant_usage")
      .delete()
      .eq("tenant_id", tenantA)
      .select("id")
    expect(del.data ?? []).toEqual([])

    const { count } = await admin
      .from("assistant_usage")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantA)
    expect(count).toBeGreaterThanOrEqual(1)
  })

  it("A1 não insere usage como outro usuário nem em outro tenant", async () => {
    const asOther = await a1.from("assistant_usage").insert({
      tenant_id: tenantA,
      user_id: a2Id,
      purpose: "copilot",
      cost_usd: 1,
    })
    const otherTenant = await a1.from("assistant_usage").insert({
      tenant_id: tenantB,
      user_id: a1Id,
      purpose: "copilot",
      cost_usd: 1,
    })
    expect(asOther.error).not.toBeNull()
    expect(otherTenant.error).not.toBeNull()
  })

  it("uso com custo ou tokens negativos é recusado", async () => {
    const base = { tenant_id: tenantA, user_id: a1Id, purpose: "copilot" }
    const cost = await a1
      .from("assistant_usage")
      .insert({ ...base, cost_usd: -1 })
    const input = await a1
      .from("assistant_usage")
      .insert({ ...base, cost_usd: 0, input_tokens: -1 })
    const output = await a1
      .from("assistant_usage")
      .insert({ ...base, cost_usd: 0, output_tokens: -1 })
    expect(cost.error).not.toBeNull()
    expect(input.error).not.toBeNull()
    expect(output.error).not.toBeNull()
  })

  it("apagar a thread não muda assistant_month_cost", async () => {
    const t = await a1
      .from("assistant_threads")
      .insert({ tenant_id: tenantA, user_id: a1Id, title: "Efêmera" })
      .select("id")
      .single()
    expect(t.error).toBeNull()
    const threadId = t.data!.id

    const ins = await a1.from("assistant_usage").insert({
      tenant_id: tenantA,
      user_id: a1Id,
      purpose: "copilot",
      thread_id: threadId,
      cost_usd: 1.25,
    })
    expect(ins.error).toBeNull()

    const before = await a1.rpc("assistant_month_cost", { p_tenant: tenantA })
    expect(before.error).toBeNull()
    expect(Number(before.data)).toBeGreaterThanOrEqual(1.25)

    const del = await a1.from("assistant_threads").delete().eq("id", threadId)
    expect(del.error).toBeNull()

    const after = await a1.rpc("assistant_month_cost", { p_tenant: tenantA })
    expect(Number(after.data)).toBe(Number(before.data))
  })

  it("assistant_month_cost recusa não-membro", async () => {
    const { error } = await b1.rpc("assistant_month_cost", {
      p_tenant: tenantA,
    })
    expect(error).not.toBeNull()
  })

  it("A1 atualiza o próprio locale/time_zone/assistant_text_scale; não atualiza de A2", async () => {
    const own = await a1
      .from("profiles")
      .update({
        locale: "de-DE",
        time_zone: "Europe/Berlin",
        assistant_text_scale: 125,
      })
      .eq("id", a1Id)
      .select("locale, time_zone, assistant_text_scale")
    expect(own.error).toBeNull()
    expect(own.data).toEqual([
      {
        locale: "de-DE",
        time_zone: "Europe/Berlin",
        assistant_text_scale: 125,
      },
    ])

    const other = await a1
      .from("profiles")
      .update({ locale: "de-DE" })
      .eq("id", a2Id)
      .select("id")
    expect(other.data ?? []).toEqual([])
    const { data: row } = await admin
      .from("profiles")
      .select("locale")
      .eq("id", a2Id)
      .single()
    expect(row?.locale).toBe("pt-BR")
  })

  it("locale e escala inválidos são recusados", async () => {
    const badLocale = await a1
      .from("profiles")
      .update({ locale: "fr-FR" })
      .eq("id", a1Id)
    const badScale = await a1
      .from("profiles")
      .update({ assistant_text_scale: 110 })
      .eq("id", a1Id)
    expect(badLocale.error).not.toBeNull()
    expect(badScale.error).not.toBeNull()
  })

  it("A1 não cria tool_call em mensagem de A2", async () => {
    const { error } = await a1.from("assistant_tool_calls").insert({
      tool_call_id: `tc-x-${suffix}`,
      message_id: messageA2,
      tenant_id: tenantA,
      user_id: a1Id,
      tool: "createActivity",
      status: "pending",
    })
    expect(error).not.toBeNull()
  })

  it("A1 cria e lê tool_call na própria mensagem; A2 não lê", async () => {
    const ins = await a1.from("assistant_tool_calls").insert({
      tool_call_id: `tc-ok-${suffix}`,
      message_id: messageA1,
      tenant_id: tenantA,
      user_id: a1Id,
      tool: "createActivity",
      status: "pending",
    })
    expect(ins.error).toBeNull()
    const own = await a1.from("assistant_tool_calls").select("tool_call_id")
    expect(own.data?.length).toBe(1)
    const other = await a2.from("assistant_tool_calls").select("tool_call_id")
    expect(other.data ?? []).toEqual([])
  })
})
