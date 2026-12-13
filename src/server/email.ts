import type { SupabaseClient } from "@supabase/supabase-js"
import type { Locale } from "@/lib/user-prefs"
import { sendEmail, type EmailAttachment } from "@/lib/email"
import {
  emailTemplateDefault,
  escapeHtml,
  renderTemplate,
} from "@/lib/email-templates"
import { getTenantSender } from "@/server/tenant-sender"

export async function sendTenantEmail(
  supabase: SupabaseClient,
  params: {
    tenantId: string
    templateKey: string
    to: string
    vars: Record<string, string>
    attachments?: EmailAttachment[]
    /** Idioma do modelo padrão (o modelo personalizado do tenant vale como está). */
    locale?: Locale
  },
): Promise<{ sent: boolean; skipped?: boolean }> {
  const { tenantId, templateKey, to, vars, attachments, locale } = params

  const { data: custom } = await supabase
    .from("email_templates")
    .select("subject, body")
    .eq("tenant_id", tenantId)
    .eq("key", templateKey)
    .maybeSingle()

  const fallback = emailTemplateDefault(templateKey, locale ?? "pt-BR")
  const subject = renderTemplate(
    custom?.subject ?? fallback?.subject ?? "",
    vars,
  )
  const htmlVars = Object.fromEntries(
    Object.entries(vars).map(([key, value]) => [
      key,
      escapeHtml(value).replace(/\r?\n/g, "<br>"),
    ]),
  )
  const html = renderTemplate(custom?.body ?? fallback?.body ?? "", htmlVars)

  const from = await getTenantSender(supabase, tenantId)
  const result = await sendEmail({ to, subject, html, attachments, from })
  const status = result.sent ? "sent" : result.skipped ? "skipped" : "error"

  await supabase.from("email_log").insert({
    tenant_id: tenantId,
    to_email: to,
    subject,
    template_key: templateKey,
    status,
    error: result.error ?? null,
  })

  return { sent: result.sent, skipped: result.skipped }
}
