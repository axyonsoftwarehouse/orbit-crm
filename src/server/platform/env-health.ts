export type EnvHealthKey =
  | "supabase"
  | "email"
  | "cron"
  | "superAdmins"
  | "demoLoginSafe"
  | "ai"
  | "copilot"
  | "push"
  | "sentry"
  | "pagespeed"
  | "socialNative"

export type EnvHealthCheck = {
  key: EnvHealthKey
  ok: boolean
  required: boolean
  envVars: string[]
}

function has(
  source: Record<string, string | undefined>,
  name: string,
): boolean {
  const value = source[name]
  return typeof value === "string" && value.trim().length > 0
}

/**
 * Avalia quais integrações estão configuradas no ambiente atual.
 * Nunca expõe valores de variáveis — apenas o estado booleano de presença.
 */
export function getEnvHealth(
  source: Record<string, string | undefined> = process.env,
): EnvHealthCheck[] {
  const hasPushSubject =
    has(source, "VAPID_SUBJECT") || has(source, "SUPPORT_EMAIL")
  const hasMeta =
    has(source, "INSTAGRAM_APP_ID") && has(source, "INSTAGRAM_APP_SECRET")
  const hasLinkedIn =
    has(source, "LINKEDIN_CLIENT_ID") && has(source, "LINKEDIN_CLIENT_SECRET")

  return [
    {
      key: "supabase",
      required: true,
      ok:
        has(source, "NEXT_PUBLIC_SUPABASE_URL") &&
        has(source, "NEXT_PUBLIC_SUPABASE_ANON_KEY") &&
        has(source, "SUPABASE_SERVICE_ROLE_KEY"),
      envVars: [
        "NEXT_PUBLIC_SUPABASE_URL",
        "NEXT_PUBLIC_SUPABASE_ANON_KEY",
        "SUPABASE_SERVICE_ROLE_KEY",
      ],
    },
    {
      key: "email",
      required: true,
      ok: has(source, "RESEND_API_KEY") && has(source, "EMAIL_FROM"),
      envVars: ["RESEND_API_KEY", "EMAIL_FROM"],
    },
    {
      key: "cron",
      required: true,
      ok: has(source, "CRON_SECRET"),
      envVars: ["CRON_SECRET"],
    },
    {
      key: "superAdmins",
      required: true,
      ok: has(source, "SUPER_ADMIN_EMAILS"),
      envVars: ["SUPER_ADMIN_EMAILS"],
    },
    {
      key: "demoLoginSafe",
      required: true,
      ok: source.NEXT_PUBLIC_DEMO_LOGIN !== "true",
      envVars: ["NEXT_PUBLIC_DEMO_LOGIN"],
    },
    {
      key: "ai",
      required: false,
      ok: has(source, "OPENROUTER_API_KEY"),
      envVars: ["OPENROUTER_API_KEY"],
    },
    {
      key: "copilot",
      required: false,
      ok:
        has(source, "OPENROUTER_API_KEY") &&
        source.ASSISTANT_TENANT_ENABLED === "true",
      envVars: ["OPENROUTER_API_KEY", "ASSISTANT_TENANT_ENABLED"],
    },
    {
      key: "push",
      required: false,
      ok:
        has(source, "VAPID_PUBLIC_KEY") &&
        has(source, "VAPID_PRIVATE_KEY") &&
        hasPushSubject,
      envVars: ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"],
    },
    {
      key: "sentry",
      required: false,
      ok: has(source, "NEXT_PUBLIC_SENTRY_DSN"),
      envVars: ["NEXT_PUBLIC_SENTRY_DSN"],
    },
    {
      key: "pagespeed",
      required: false,
      ok: has(source, "PAGESPEED_API_KEY"),
      envVars: ["PAGESPEED_API_KEY"],
    },
    {
      key: "socialNative",
      required: false,
      ok: source.SOCIAL_NATIVE_ENABLED === "true" && (hasMeta || hasLinkedIn),
      envVars: ["SOCIAL_NATIVE_ENABLED"],
    },
  ]
}
