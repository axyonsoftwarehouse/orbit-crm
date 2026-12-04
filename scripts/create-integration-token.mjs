// Cria um token da API de integração (/api/integrations/v1/*) para um tenant.
//
// Uso:
//   node scripts/create-integration-token.mjs <slug-do-tenant> "<nome>" read,write
//
// O token em claro aparece UMA vez, nesta saída; o banco guarda só o SHA-256.
// Para revogar: update integration_tokens set revoked_at = now() where id = '...'.
import { existsSync } from "node:fs"
import { createHash, randomBytes } from "node:crypto"
import { createClient } from "@supabase/supabase-js"

if (existsSync(".env.local")) process.loadEnvFile(".env.local")

const [slug, name, scopesArg = "read"] = process.argv.slice(2)
const scopes = [...new Set(scopesArg.split(",").map((scope) => scope.trim()))]

if (
  !slug ||
  !name ||
  scopes.some((scope) => !["read", "write"].includes(scope))
) {
  console.error(
    'Uso: node scripts/create-integration-token.mjs <slug> "<nome>" read|write|read,write',
  )
  process.exit(1)
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !serviceKey) {
  console.error("Faltam NEXT_PUBLIC_SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY.")
  process.exit(1)
}

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const { data: tenant, error: tenantError } = await admin
  .from("tenants")
  .select("id, name")
  .eq("slug", slug)
  .maybeSingle()
if (tenantError || !tenant) {
  console.error(`Tenant "${slug}" não encontrado.`)
  process.exit(1)
}

// Mesmo formato de src/lib/integrations/tokens.ts.
const token = `orb_${randomBytes(32).toString("base64url")}`
const tokenHash = createHash("sha256").update(token).digest("hex")

const { data: created, error } = await admin
  .from("integration_tokens")
  .insert({ tenant_id: tenant.id, name, token_hash: tokenHash, scopes })
  .select("id")
  .single()
if (error || !created) {
  console.error("Falha ao criar o token:", error?.message)
  process.exit(1)
}

console.log(`Tenant: ${tenant.name} (${tenant.id})`)
console.log(`Token ${created.id} — escopos: ${scopes.join(", ")}`)
console.log("")
console.log(token)
console.log("")
console.log("Guarde agora: este valor não aparece de novo.")
