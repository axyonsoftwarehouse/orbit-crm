import { randomUUID } from "node:crypto"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { expect, test } from "@playwright/test"

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""
const isLocal =
  url.startsWith("http://127.0.0.1") || url.startsWith("http://localhost")

// O .env.local aponta para a produção: este teste cria e apaga dados, então só
// roda contra o Supabase local, com as variáveis exportadas no shell.
test.skip(
  !isLocal || !serviceKey,
  "E2E de tradução só roda contra o Supabase local (NEXT_PUBLIC_SUPABASE_URL em 127.0.0.1/localhost e SUPABASE_SERVICE_ROLE_KEY exportadas)",
)

const FORBIDDEN_PT = ["Salvar", "Cancelar", "Novo lead", "Clientes", "Tarefas"]

test.describe.configure({ mode: "serial" })

test.describe("Tradução (de-DE e en)", () => {
  const suffix = randomUUID().slice(0, 8)
  const email = `e2e-i18n-${suffix}@orbit.test`
  const password = `Pw-${randomUUID()}`
  let admin: SupabaseClient
  let tenantId = ""
  let userId = ""

  test.beforeAll(async () => {
    admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const tenant = await admin
      .from("tenants")
      .insert({ name: `E2E i18n ${suffix}`, slug: `e2e-i18n-${suffix}` })
      .select("id")
      .single()
    if (tenant.error) throw tenant.error
    tenantId = tenant.data.id

    const user = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    })
    if (user.error) throw user.error
    userId = user.data.user.id

    const member = await admin.from("memberships").insert({
      tenant_id: tenantId,
      user_id: userId,
      role: "owner",
      status: "active",
    })
    if (member.error) throw member.error

    const profile = await admin
      .from("profiles")
      .update({ locale: "de-DE", time_zone: "Europe/Berlin" })
      .eq("id", userId)
    if (profile.error) throw profile.error

    const settings = await admin
      .from("assistant_settings")
      .upsert({ tenant_id: tenantId, enabled: true, chat_enabled: true })
    if (settings.error) throw settings.error
  })

  test.afterAll(async () => {
    if (!admin) return
    if (tenantId) await admin.from("tenants").delete().eq("id", tenantId)
    if (userId) await admin.auth.admin.deleteUser(userId)
  })

  test("login sem sessão com Accept-Language: de-DE mostra botão em alemão", async ({
    browser,
  }) => {
    test.setTimeout(60_000)
    const context = await browser.newContext({
      // O locale do playwright.config (pt-BR) venceria o cabeçalho abaixo.
      locale: "de-DE",
      extraHTTPHeaders: { "Accept-Language": "de-DE,de;q=0.9" },
    })
    const page = await context.newPage()
    await page.goto("/login", { waitUntil: "networkidle" })
    await expect(page.getByRole("button", { name: "Anmelden" })).toBeVisible()
    await context.close()
  })

  test("telas do escopo em alemão e troca para inglês sem recarregar manualmente", async ({
    page,
  }) => {
    test.setTimeout(180_000)
    await page.goto("/login", { waitUntil: "networkidle" })
    await page.getByLabel(/E-?mail/i).fill(email)
    await page.locator('input[type="password"]').fill(password)
    await page.locator('button[type="submit"]').click()
    await page.waitForURL(/\/app/)

    const routes: { path: string; heading: RegExp }[] = [
      { path: "/app", heading: /Übersicht|Heute/i },
      { path: "/app/leads", heading: /Leads/i },
      { path: "/app/clientes", heading: /Kunden/i },
      { path: "/app/calendario", heading: /Kalender/i },
      { path: "/app/tarefas", heading: /Aufgaben/i },
    ]

    for (const route of routes) {
      await page.goto(route.path, { waitUntil: "networkidle" })
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        route.heading,
      )
      await expect(page.getByText("Übersicht").first()).toBeVisible()
      const text = await page.locator("body").innerText()
      for (const word of FORBIDDEN_PT) {
        expect(text).not.toContain(word)
      }
    }

    if (process.env.ASSISTANT_TENANT_ENABLED === "true") {
      await page.goto("/app", { waitUntil: "networkidle" })
      await expect(
        page.getByText("Heute steht nichts Dringendes an."),
      ).toBeVisible()
      await page.goto("/app/assistente", { waitUntil: "networkidle" })
      await expect(page.getByText("Neues Gespräch").first()).toBeVisible()
    }

    // Troca de idioma para inglês em Configurações → Perfil
    await page.goto("/app/configuracoes?tab=perfil", {
      waitUntil: "networkidle",
    })
    await page.getByRole("combobox", { name: "Sprache" }).selectOption("en")
    await page.getByRole("button", { name: "Speichern" }).click()

    await expect(page.getByRole("button", { name: "Save" })).toBeVisible({
      timeout: 15_000,
    })
    await expect(page.getByText("Clients").first()).toBeVisible()

    // Seletor do cabeçalho, visível em qualquer tela
    await page.getByRole("button", { name: "DE", exact: true }).click()
    await expect(page.getByText("Kunden").first()).toBeVisible({
      timeout: 15_000,
    })
  })
})
