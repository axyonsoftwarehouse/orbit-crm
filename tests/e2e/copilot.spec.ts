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
  "E2E do Copiloto só roda contra o Supabase local (NEXT_PUBLIC_SUPABASE_URL em 127.0.0.1/localhost e SUPABASE_SERVICE_ROLE_KEY exportadas)",
)

test.describe.configure({ mode: "serial" })

test.describe("Copiloto", () => {
  const suffix = randomUUID().slice(0, 8)
  const email = `e2e-copilot-${suffix}@orbit.test`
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
      .insert({ name: `E2E Copiloto ${suffix}`, slug: `e2e-copilot-${suffix}` })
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

  test("escala do texto persiste e envio sem IA mostra aviso", async ({
    page,
  }) => {
    // O servidor de desenvolvimento compila cada rota na primeira visita.
    test.setTimeout(120_000)
    await page.goto("/login")
    await page.getByLabel("E-mail").fill(email)
    await page.getByLabel("Senha").fill(password)
    await page.getByRole("button", { name: /entrar/i }).click()
    await page.waitForURL(/\/app/)

    await page.goto("/app/assistente", { waitUntil: "networkidle" })
    await expect(page.getByText("Nova conversa").first()).toBeVisible()

    const chat = page.locator("[data-text-scale]").first()
    await expect(chat).toHaveAttribute("data-text-scale", "100")
    // Cliques antes da hidratação não fazem nada; repete até o React assumir.
    await expect(async () => {
      await page.getByRole("button", { name: /A\+ aumentar o texto/ }).click()
      await expect(chat).toHaveAttribute("data-text-scale", "125", {
        timeout: 2000,
      })
    }).toPass({ timeout: 20_000 })

    await expect
      .poll(async () => {
        const { data } = await admin
          .from("profiles")
          .select("assistant_text_scale")
          .eq("id", userId)
          .single()
        return data?.assistant_text_scale
      })
      .toBe(125)

    await page.reload()
    await expect(page.locator("[data-text-scale]").first()).toHaveAttribute(
      "data-text-scale",
      "125",
    )

    // Sem OPENROUTER_API_KEY a rota responde 503; o E2E não chama IA.
    await page.getByLabel("Mensagem").fill("Olá")
    await page.getByRole("button", { name: "Enviar" }).click()
    await expect(page.getByText("Assistente indisponível.")).toBeVisible({
      timeout: 45_000,
    })
  })
})
