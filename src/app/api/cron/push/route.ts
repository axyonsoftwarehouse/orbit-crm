import { NextResponse } from "next/server"
import { logger } from "@/lib/logger"
import { createAdminClient } from "@/lib/supabase/admin"
import { safeEqual } from "@/server/cron-auth"
import { getVapidConfig } from "@/server/push/config"
import { deliverDuePush } from "@/server/push/deliver"
import { runEventReminders } from "@/server/push/event-reminders"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    logger.error("cron.push.missing_secret")
    return NextResponse.json({ error: "server_misconfigured" }, { status: 503 })
  }

  const auth = request.headers.get("authorization") ?? ""
  if (!safeEqual(auth, `Bearer ${secret}`)) {
    logger.warn("cron.push.unauthorized")
    return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  }

  // Previews usam o banco de produção: não fazem nada.
  const vercelEnv = process.env.VERCEL_ENV
  if (vercelEnv && vercelEnv !== "production") {
    return NextResponse.json({ ok: true, skipped: "non_production" })
  }

  try {
    const admin = createAdminClient()
    const { reminded } = await runEventReminders(admin)
    const push = getVapidConfig() ? await deliverDuePush(admin) : "disabled"
    logger.info("cron.push", { reminded, push })
    return NextResponse.json({ ok: true, reminded, push })
  } catch (error) {
    logger.error("cron.push.failed", {
      error: error instanceof Error ? error.message : String(error),
    })
    return NextResponse.json({ error: "internal" }, { status: 500 })
  }
}
