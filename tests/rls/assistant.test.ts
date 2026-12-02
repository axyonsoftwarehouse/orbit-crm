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

describe.runIf(hasEnv)("RLS: assistente do tenant", () => {
  const admin = createClient(url!, serviceKey!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const suffix = randomUUID().slice(0, 8)
  const password = "Senha!teste123"
  const emailOwnerA = `rls-assist-owner-a-${suffix}@orbit.test`
  const emailMemberA = `rls-assist-member-a-${suffix}@orbit.test`
  const emailOwnerB = `rls-assist-owner-b-${suffix}@orbit.test`

  let tenantA = ""
  let tenantB = ""
  let ownerAId = ""
  let memberAId = ""
  let ownerBId = ""
  let briefingOwnerA = ""
  let briefingMemberA = ""
  let briefingOwnerB = ""
  let feedbackOwnerA = ""
  let ownerA: SupabaseClient
  let memberA: SupabaseClient
  let ownerB: SupabaseClient

  beforeAll(async () => {
    const tA = await admin
      .from("tenants")
      .insert({ name: `Assistente A ${suffix}`, slug: `assist-a-${suffix}` })
      .select("id")
      .single()
    const tB = await admin
      .from("tenants")
      .insert({ name: `Assistente B ${suffix}`, slug: `assist-b-${suffix}` })
      .select("id")
      .single()
    if (tA.error || tB.error) throw tA.error ?? tB.error
    tenantA = tA.data!.id
    tenantB = tB.data!.id

    const uOwnerA = await admin.auth.admin.createUser({
      email: emailOwnerA,
      password,
      email_confirm: true,
    })
    const uMemberA = await admin.auth.admin.createUser({
      email: emailMemberA,
      password,
      email_confirm: true,
    })
    const uOwnerB = await admin.auth.admin.createUser({
      email: emailOwnerB,
      password,
      email_confirm: true,
    })
    if (uOwnerA.error || uMemberA.error || uOwnerB.error) {
      throw uOwnerA.error ?? uMemberA.error ?? uOwnerB.error
    }
    ownerAId = uOwnerA.data.user!.id
    memberAId = uMemberA.data.user!.id
    ownerBId = uOwnerB.data.user!.id

    const members = await admin.from("memberships").insert([
      {
        tenant_id: tenantA,
        user_id: ownerAId,
        role: "owner",
        status: "active",
      },
      {
        tenant_id: tenantA,
        user_id: memberAId,
        role: "member",
        status: "active",
      },
      {
        tenant_id: tenantB,
        user_id: ownerBId,
        role: "owner",
        status: "active",
      },
    ])
    if (members.error) throw members.error

    const settings = await admin.from("assistant_settings").insert([
      { tenant_id: tenantA, enabled: true, updated_by: ownerAId },
      { tenant_id: tenantB, enabled: false, updated_by: ownerBId },
    ])
    if (settings.error) throw settings.error

    const today = new Date().toISOString().slice(0, 10)
    const payload = { summary: "Resumo", items: [] }
    const bOwnerA = await admin
      .from("assistant_briefings")
      .insert({
        tenant_id: tenantA,
        user_id: ownerAId,
        briefing_date: today,
        payload,
        source: "ai",
      })
      .select("id")
      .single()
    const bMemberA = await admin
      .from("assistant_briefings")
      .insert({
        tenant_id: tenantA,
        user_id: memberAId,
        briefing_date: today,
        payload,
        source: "ai",
      })
      .select("id")
      .single()
    const bOwnerB = await admin
      .from("assistant_briefings")
      .insert({
        tenant_id: tenantB,
        user_id: ownerBId,
        briefing_date: today,
        payload,
        source: "ai",
      })
      .select("id")
      .single()
    if (bOwnerA.error || bMemberA.error || bOwnerB.error) {
      throw bOwnerA.error ?? bMemberA.error ?? bOwnerB.error
    }
    briefingOwnerA = bOwnerA.data!.id
    briefingMemberA = bMemberA.data!.id
    briefingOwnerB = bOwnerB.data!.id

    const fOwnerA = await admin
      .from("assistant_feedback")
      .insert({
        tenant_id: tenantA,
        user_id: ownerAId,
        briefing_id: briefingOwnerA,
        action: "viewed",
      })
      .select("id")
      .single()
    const fMemberA = await admin
      .from("assistant_feedback")
      .insert({
        tenant_id: tenantA,
        user_id: memberAId,
        briefing_id: briefingMemberA,
        action: "viewed",
      })
      .select("id")
      .single()
    if (fOwnerA.error || fMemberA.error) throw fOwnerA.error ?? fMemberA.error
    feedbackOwnerA = fOwnerA.data!.id

    ownerA = createClient(url!, anonKey!)
    memberA = createClient(url!, anonKey!)
    ownerB = createClient(url!, anonKey!)
    const sOwnerA = await ownerA.auth.signInWithPassword({
      email: emailOwnerA,
      password,
    })
    const sMemberA = await memberA.auth.signInWithPassword({
      email: emailMemberA,
      password,
    })
    const sOwnerB = await ownerB.auth.signInWithPassword({
      email: emailOwnerB,
      password,
    })
    if (sOwnerA.error || sMemberA.error || sOwnerB.error) {
      throw sOwnerA.error ?? sMemberA.error ?? sOwnerB.error
    }
  })

  afterAll(async () => {
    if (tenantA && tenantB) {
      await admin.from("tenants").delete().in("id", [tenantA, tenantB])
    }
    if (ownerAId) await admin.auth.admin.deleteUser(ownerAId)
    if (memberAId) await admin.auth.admin.deleteUser(memberAId)
    if (ownerBId) await admin.auth.admin.deleteUser(ownerBId)
  })

  it("member lê o settings do próprio tenant", async () => {
    const { data } = await memberA
      .from("assistant_settings")
      .select("tenant_id, enabled")
      .eq("tenant_id", tenantA)
    expect(data).toEqual([{ tenant_id: tenantA, enabled: true }])
  })

  it("owner de B não lê o settings do tenant A", async () => {
    const { data } = await ownerB
      .from("assistant_settings")
      .select("tenant_id")
      .eq("tenant_id", tenantA)
    expect(data).toEqual([])
  })

  it("member não atualiza settings", async () => {
    const { data } = await memberA
      .from("assistant_settings")
      .update({ enabled: false })
      .eq("tenant_id", tenantA)
      .select("tenant_id")
    expect(data).toEqual([])
    const { data: row } = await admin
      .from("assistant_settings")
      .select("enabled")
      .eq("tenant_id", tenantA)
      .single()
    expect(row?.enabled).toBe(true)
  })

  it("owner atualiza settings do próprio tenant", async () => {
    const { data } = await ownerA
      .from("assistant_settings")
      .update({ enabled: false })
      .eq("tenant_id", tenantA)
      .select("tenant_id, enabled")
    expect(data).toEqual([{ tenant_id: tenantA, enabled: false }])
  })

  it("owner lê só o briefing do próprio usuário", async () => {
    const { data } = await ownerA.from("assistant_briefings").select("id")
    expect(data?.map((row) => row.id)).toEqual([briefingOwnerA])
  })

  it("owner não lê briefing de outro usuário nem de outro tenant", async () => {
    const otherUser = await ownerA
      .from("assistant_briefings")
      .select("id")
      .eq("id", briefingMemberA)
    const otherTenant = await ownerA
      .from("assistant_briefings")
      .select("id")
      .eq("id", briefingOwnerB)
    expect(otherUser.data).toEqual([])
    expect(otherTenant.data).toEqual([])
  })

  it("feedback é visível só para o próprio usuário", async () => {
    const { data } = await ownerA.from("assistant_feedback").select("id")
    expect(data?.map((row) => row.id)).toEqual([feedbackOwnerA])
  })

  it("member não insere feedback em nome de outro usuário", async () => {
    const { error } = await memberA.from("assistant_feedback").insert({
      tenant_id: tenantA,
      user_id: ownerAId,
      briefing_id: briefingOwnerA,
      action: "viewed",
    })
    expect(error).not.toBeNull()
  })

  it("member não insere feedback em briefing de outro usuário", async () => {
    const { error } = await memberA.from("assistant_feedback").insert({
      tenant_id: tenantA,
      user_id: memberAId,
      briefing_id: briefingOwnerA,
      action: "viewed",
    })
    expect(error).not.toBeNull()
  })

  it("member insere feedback no próprio briefing", async () => {
    const { error } = await memberA
      .from("assistant_feedback")
      .insert({
        tenant_id: tenantA,
        user_id: memberAId,
        briefing_id: briefingMemberA,
        action: "clicked",
      })
      .select("id")
      .single()
    expect(error).toBeNull()
  })
})
