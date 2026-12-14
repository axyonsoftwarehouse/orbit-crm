import { describe, expect, it } from "vitest"
import { getEnvHealth } from "@/server/platform/env-health"

describe("platform env health", () => {
  it("marca obrigatórios como pendentes em ambiente vazio (exceto demoLoginSafe)", () => {
    const checks = getEnvHealth({})
    const byKey = Object.fromEntries(checks.map((c) => [c.key, c]))

    expect(byKey.supabase.ok).toBe(false)
    expect(byKey.email.ok).toBe(false)
    expect(byKey.cron.ok).toBe(false)
    expect(byKey.superAdmins.ok).toBe(false)
    expect(byKey.demoLoginSafe.ok).toBe(true)
    expect(byKey.ai.ok).toBe(false)
    expect(byKey.copilot.ok).toBe(false)
    expect(byKey.push.ok).toBe(false)
    expect(byKey.sentry.ok).toBe(false)
    expect(byKey.pagespeed.ok).toBe(false)
    expect(byKey.pagespeed.required).toBe(false)
    expect(byKey.socialNative.ok).toBe(false)
  })

  it("marca tudo ok quando configurado e alerta se NEXT_PUBLIC_DEMO_LOGIN=true", () => {
    const checks = getEnvHealth({
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
      SUPABASE_SERVICE_ROLE_KEY: "service",
      RESEND_API_KEY: "re_123",
      EMAIL_FROM: "Orbit <no-reply@example.com>",
      CRON_SECRET: "secret",
      SUPER_ADMIN_EMAILS: "admin@example.com",
      NEXT_PUBLIC_DEMO_LOGIN: "true",
      OPENROUTER_API_KEY: "or_123",
      ASSISTANT_TENANT_ENABLED: "true",
      VAPID_PUBLIC_KEY: "pub",
      VAPID_PRIVATE_KEY: "priv",
      SUPPORT_EMAIL: "support@example.com",
      NEXT_PUBLIC_SENTRY_DSN: "https://sentry.example/1",
      SOCIAL_NATIVE_ENABLED: "true",
      INSTAGRAM_APP_ID: "ig",
      INSTAGRAM_APP_SECRET: "ig-sec",
    })
    const byKey = Object.fromEntries(checks.map((c) => [c.key, c]))

    expect(byKey.supabase.ok).toBe(true)
    expect(byKey.email.ok).toBe(true)
    expect(byKey.cron.ok).toBe(true)
    expect(byKey.superAdmins.ok).toBe(true)
    expect(byKey.demoLoginSafe.ok).toBe(false)
    expect(byKey.ai.ok).toBe(true)
    expect(byKey.copilot.ok).toBe(true)
    expect(byKey.push.ok).toBe(true)
    expect(byKey.sentry.ok).toBe(true)
    expect(byKey.socialNative.ok).toBe(true)
  })
})
