import type { NextConfig } from "next"
import { withSentryConfig } from "@sentry/nextjs/config"
import createNextIntlPlugin from "next-intl/plugin"

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts")

const nextConfig: NextConfig = {
  // web-push 4 é só ESM e usa crypto do Node: fica fora do bundle do servidor.
  serverExternalPackages: ["web-push"],
}

// O upload de source maps só acontece com SENTRY_AUTH_TOKEN, SENTRY_ORG e
// SENTRY_PROJECT definidos (ex.: na Vercel). Sem eles o build segue normal.
export default withSentryConfig(withNextIntl(nextConfig), {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  telemetry: false,
})
