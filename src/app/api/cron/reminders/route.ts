import { NextResponse } from "next/server"
import { safeEqual } from "@/server/cron-auth"
import { runReminders } from "@/server/reminders"
import { runSocialPublishReminders } from "@/server/social/reminders"
import { runRecurringInvoices } from "@/server/recurring-invoices"
import { runLeadNextStepReminders } from "@/server/lead-next-step-reminders"
import { runAutomations } from "@/server/automations/run-daily"
import { createAdminClient } from "@/lib/supabase/admin"
import { logger } from "@/lib/logger"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    logger.error("cron.reminders.missing_secret")
    return NextResponse.json({ error: "server_misconfigured" }, { status: 503 })
  }

  const auth = request.headers.get("authorization") ?? ""
  if (!safeEqual(auth, `Bearer ${secret}`)) {
    logger.warn("cron.reminders.unauthorized")
    return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  }

  try {
    // Gera as recorrentes antes dos lembretes de vencidas.
    const recurring = await runRecurringInvoices(createAdminClient())
    const [result, social, nextSteps, automations] = await Promise.all([
      runReminders(),
      runSocialPublishReminders(),
      runLeadNextStepReminders(createAdminClient()),
      runAutomations(createAdminClient()),
    ])
    logger.info("cron.reminders", {
      result,
      social,
      recurring,
      nextSteps,
      automations,
    })
    return NextResponse.json({
      ok: true,
      ...result,
      social,
      recurring,
      nextSteps,
      automations,
    })
  } catch (error) {
    logger.error("cron.reminders.failed", {
      error: error instanceof Error ? error.message : String(error),
    })
    return NextResponse.json({ error: "internal" }, { status: 500 })
  }
}
