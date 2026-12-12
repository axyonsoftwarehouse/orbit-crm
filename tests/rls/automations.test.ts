// @vitest-environment node
import { existsSync } from "node:fs"
import { randomUUID } from "node:crypto"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"

const loadEnvFile = (
  process as unknown as { loadEnvFile?: (p: string) => void }
).loadEnvFile
if (existsSync(".env.local")) loadEnvFile?.(".env.local")

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

const hasEnv = Boolean(url && anonKey && serviceKey)

const isLocal =
  Boolean(url?.startsWith("http://127.0.0.1")) ||
  Boolean(url?.startsWith("http://localhost"))
const allowRemote = process.env.RLS_ALLOW_REMOTE === "1"
const canRun = hasEnv && (isLocal || allowRemote)

if (hasEnv && !canRun) {
  describe("RLS: Automações", () => {
    it.skip("pulado: NEXT_PUBLIC_SUPABASE_URL não é local (127.0.0.1/localhost); exporte as variáveis do `npx supabase status -o env` ou use RLS_ALLOW_REMOTE=1 para rodar de propósito contra o remoto", () => {})
  })
}

const definition = {
  version: 1,
  trigger: "invoice.overdue",
  conditions: [],
  actions: [{ action: "notify_user", params: { to: "owner" } }],
}

describe.runIf(canRun)("RLS: Automações", () => {
  const admin = createClient(url!, serviceKey!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const suffix = randomUUID().slice(0, 8)
  const password = "Senha!teste123"
  const emailA1 = `rls-auto-a1-${suffix}@orbit.test`
  const emailA2 = `rls-auto-a2-${suffix}@orbit.test`
  const emailB1 = `rls-auto-b1-${suffix}@orbit.test`

  let tenantA = ""
  let tenantB = ""
  let tenantC = ""
  let a1Id = ""
  let a2Id = ""
  let b1Id = ""
  let ruleTenant = ""
  let ruleUser = ""
  let runId = ""
  let a1: SupabaseClient
  let a2: SupabaseClient
  let b1: SupabaseClient

  beforeAll(async () => {
    const tA = await admin
      .from("tenants")
      .insert({ name: `Auto A ${suffix}`, slug: `auto-a-${suffix}` })
      .select("id")
      .single()
    const tB = await admin
      .from("tenants")
      .insert({ name: `Auto B ${suffix}`, slug: `auto-b-${suffix}` })
      .select("id")
      .single()
    if (tA.error || tB.error) throw tA.error ?? tB.error
    const tC = await admin
      .from("tenants")
      .insert({ name: `Auto C ${suffix}`, slug: `auto-c-${suffix}` })
      .select("id")
      .single()
    if (tC.error) throw tC.error
    tenantA = tA.data!.id
    tenantB = tB.data!.id
    tenantC = tC.data!.id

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
      { tenant_id: tenantC, user_id: a2Id, role: "member", status: "active" },
    ])
    if (members.error) throw members.error

    const settings = await admin
      .from("automation_settings")
      .insert({ tenant_id: tenantA, enabled: true })
    if (settings.error) throw settings.error

    const rules = await admin
      .from("automation_rules")
      .insert([
        {
          tenant_id: tenantA,
          created_by: a1Id,
          scope: "tenant",
          name: "Fatura vencida",
          description: "Avisa quando uma fatura vence sem pagamento",
          definition,
        },
        {
          tenant_id: tenantA,
          created_by: a1Id,
          scope: "user",
          user_id: a1Id,
          name: "Minha cobrança",
          description: "Regra pessoal do dono para cobrar faturas",
          definition,
        },
      ])
      .select("id, scope")
    if (rules.error) throw rules.error
    ruleTenant = rules.data!.find((r) => r.scope === "tenant")!.id
    ruleUser = rules.data!.find((r) => r.scope === "user")!.id

    const run = await admin
      .from("automation_runs")
      .insert({
        tenant_id: tenantA,
        rule_id: ruleTenant,
        event_id: `evt-${suffix}`,
        entity_type: "invoice",
        entity_id: randomUUID(),
        mode: "suggest",
      })
      .select("id")
      .single()
    if (run.error) throw run.error
    runId = run.data!.id

    const suggestion = await admin.from("automation_suggestions").insert({
      tenant_id: tenantA,
      rule_id: ruleTenant,
      run_id: runId,
      entity_type: "invoice",
      entity_id: randomUUID(),
      action: "notify_user",
    })
    if (suggestion.error) throw suggestion.error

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
      await admin.from("tenants").delete().in("id", [tenantA, tenantB, tenantC])
    }
    if (a1Id) await admin.auth.admin.deleteUser(a1Id)
    if (a2Id) await admin.auth.admin.deleteUser(a2Id)
    if (b1Id) await admin.auth.admin.deleteUser(b1Id)
  })

  it("dono vê as duas regras do tenant", async () => {
    const rules = await a1.from("automation_rules").select("id").order("id")
    expect(rules.error).toBeNull()
    expect(rules.data?.map((r) => r.id).sort()).toEqual(
      [ruleTenant, ruleUser].sort(),
    )
  })

  it("membro não vê a regra pessoal de outro membro", async () => {
    const rules = await a2.from("automation_rules").select("id")
    expect(rules.error).toBeNull()
    expect(rules.data?.map((r) => r.id)).toEqual([ruleTenant])
  })

  it("membro não insere regra de escopo tenant", async () => {
    const insert = await a2.from("automation_rules").insert({
      tenant_id: tenantA,
      created_by: a2Id,
      scope: "tenant",
      name: "Tentativa",
      description: "Regra de escopo da empresa criada por membro comum",
      definition,
    })
    expect(insert.error).not.toBeNull()
  })

  it("membro não cria regra pessoal já em act", async () => {
    const insert = await a2.from("automation_rules").insert({
      tenant_id: tenantA,
      created_by: a2Id,
      scope: "user",
      user_id: a2Id,
      mode: "act",
      name: "Ação sozinha",
      description: "Regra pessoal tentando nascer em modo act",
      definition,
    })
    expect(insert.error).not.toBeNull()
  })

  it("membro não promove a própria regra a escopo tenant nem a act", async () => {
    const promoted = await a2
      .from("automation_rules")
      .update({ scope: "tenant", user_id: null, mode: "act" })
      .eq("id", ruleTenant)
      .select("id")
    expect(promoted.error).toBeNull()
    expect(promoted.data).toEqual([])
  })

  it("membro não altera automation_settings", async () => {
    const update = await a2
      .from("automation_settings")
      .update({ enabled: false })
      .eq("tenant_id", tenantA)
      .select("tenant_id")
    expect(update.error).toBeNull()
    expect(update.data).toEqual([])
  })

  it("membro não cria a linha de settings", async () => {
    const insert = await a2
      .from("automation_settings")
      .insert({ tenant_id: tenantC, enabled: true })
    expect(insert.error).not.toBeNull()
  })

  it("dono altera automation_settings", async () => {
    const update = await a1
      .from("automation_settings")
      .update({ enabled: true })
      .eq("tenant_id", tenantA)
      .select("tenant_id")
    expect(update.error).toBeNull()
    expect(update.data).toHaveLength(1)
  })

  it("dono de outro tenant não lê runs nem sugestões", async () => {
    const runs = await b1.from("automation_runs").select("id")
    expect(runs.error).toBeNull()
    expect(runs.data).toEqual([])

    const suggestions = await b1.from("automation_suggestions").select("id")
    expect(suggestions.error).toBeNull()
    expect(suggestions.data).toEqual([])
  })

  it("mesma regra não aceita o mesmo event_id duas vezes", async () => {
    const duplicate = await admin.from("automation_runs").insert({
      tenant_id: tenantA,
      rule_id: ruleTenant,
      event_id: `evt-${suffix}`,
      entity_type: "invoice",
      entity_id: randomUUID(),
      mode: "suggest",
    })
    expect(duplicate.error).not.toBeNull()
  })
})
