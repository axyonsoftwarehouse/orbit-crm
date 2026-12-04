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
  "E2E de push só roda contra o Supabase local (NEXT_PUBLIC_SUPABASE_URL em 127.0.0.1/localhost e SUPABASE_SERVICE_ROLE_KEY exportadas)",
)

test.describe.configure({ mode: "serial" })

test.describe("Push e app instalável", () => {
  const suffix = randomUUID().slice(0, 8)
  const email = `e2e-push-${suffix}@orbit.test`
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
      .insert({ name: `E2E Push ${suffix}`, slug: `e2e-push-${suffix}` })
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
  })

  test.afterAll(async () => {
    if (!admin) return
    // Apagar o tenant pode falhar por FK (ex.: activity_log); não derruba a suíte.
    if (tenantId) {
      const { error } = await admin.from("tenants").delete().eq("id", tenantId)
      if (error) console.warn("E2E push: tenant não apagado:", error.message)
    }
    if (userId) {
      const { error } = await admin.auth.admin.deleteUser(userId)
      if (error) console.warn("E2E push: usuário não apagado:", error.message)
    }
  })

  test("manifest e service worker são servidos", async ({ request }) => {
    const manifest = await request.get("/manifest.webmanifest")
    expect(manifest.status()).toBe(200)
    expect((await manifest.json()).start_url).toBe("/app")

    const sw = await request.get("/sw.js")
    expect(sw.status()).toBe(200)
  })

  test("aba Notificações mostra o silêncio e a indisponibilidade sem VAPID", async ({
    page,
  }) => {
    // O servidor de desenvolvimento compila cada rota na primeira visita.
    test.setTimeout(120_000)
    await page.goto("/login")
    await page.getByLabel("E-mail").fill(email)
    await page.getByLabel("Senha").fill(password)
    await page.getByRole("button", { name: /entrar/i }).click()
    await page.waitForURL(/\/app/)

    await page.goto("/app/configuracoes?tab=notificacoes", {
      waitUntil: "networkidle",
    })
    await expect(page.getByText(/Silêncio: 22h–7h/)).toBeVisible()
    test.skip(
      !!process.env.VAPID_PUBLIC_KEY,
      "Exporte VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY vazias para testar a indisponibilidade",
    )
    // Depende de VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY vazias no servidor de
    // desenvolvimento: a execução do E2E as exporta vazias.
    await expect(
      page.getByText("Notificações indisponíveis no momento."),
    ).toBeVisible()
  })
})
