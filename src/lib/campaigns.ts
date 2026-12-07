import { createHmac, timingSafeEqual } from "crypto"
import { escapeHtml } from "@/lib/email-templates"

export type CampaignVars = {
  nome: string
  empresa?: string | null
}

/**
 * Substitui `{{nome}}` e `{{empresa}}` (sem diferenciar maiúsculas/minúsculas)
 * no assunto ou no corpo de uma campanha de cold mail.
 */
export function renderCampaignText(
  template: string,
  vars: CampaignVars,
): string {
  const firstName = vars.nome.trim()
  const company = (vars.empresa ?? "").trim()
  return template
    .replace(/\{\{\s*(nome|name)\s*\}\}/gi, firstName)
    .replace(/\{\{\s*(empresa|company|firma)\s*\}\}/gi, company)
}

/**
 * Monta o HTML limpo do e-mail da campanha (escapando o texto do usuário) e
 * inclui o link de descadastro de 1 clique (LGPD).
 */
export function buildCampaignEmailHtml(
  body: string,
  vars: CampaignVars,
  unsubscribeUrl: string,
  unsubscribeLabel = "Não quero mais receber estes e-mails",
): string {
  const rendered = renderCampaignText(body, vars)
  const paragraphs = rendered
    .split(/\r?\n\r?\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(
      (p) =>
        `<p style="margin:0 0 12px 0;line-height:1.6;color:#111827;font-family:sans-serif;font-size:15px">${escapeHtml(p).replace(/\r?\n/g, "<br>")}</p>`,
    )
    .join("")

  const unsub =
    `<p style="margin-top:24px;font-size:12px;color:#6b7280;font-family:sans-serif">` +
    `<a href="${escapeHtml(unsubscribeUrl)}" style="color:#6b7280;text-decoration:underline">${escapeHtml(unsubscribeLabel)}</a>` +
    `</p>`

  return `<div>${paragraphs}${unsub}</div>`
}

function unsubscribeSecret(): string {
  return (
    process.env.CRON_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "orbit-campaign-dev-secret"
  )
}

/** Gera token assinado com HMAC-SHA256 para descadastro de 1 clique (LGPD). */
export function signUnsubscribeToken(tenantId: string, email: string): string {
  const payload = Buffer.from(
    JSON.stringify({ t: tenantId, e: email.trim().toLowerCase() }),
    "utf8",
  ).toString("base64url")
  const sig = createHmac("sha256", unsubscribeSecret())
    .update(payload)
    .digest("base64url")
  return `${payload}.${sig}`
}

/** Valida token de descadastro e devolve `{ tenantId, email }` ou `null`. */
export function verifyUnsubscribeToken(
  token: string,
): { tenantId: string; email: string } | null {
  const parts = token.split(".")
  if (parts.length !== 2) return null
  const [payload, sig] = parts
  if (!payload || !sig) return null

  const expected = createHmac("sha256", unsubscribeSecret())
    .update(payload)
    .digest("base64url")

  const a = Buffer.from(sig, "utf8")
  const b = Buffer.from(expected, "utf8")
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { t?: unknown; e?: unknown }
    if (
      typeof parsed.t === "string" &&
      typeof parsed.e === "string" &&
      parsed.t.length > 0 &&
      parsed.e.includes("@")
    ) {
      return { tenantId: parsed.t, email: parsed.e.trim().toLowerCase() }
    }
    return null
  } catch {
    return null
  }
}
