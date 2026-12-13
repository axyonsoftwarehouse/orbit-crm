import { env } from "@/lib/env"
import { LEGAL_PATHS } from "@/lib/legal"

export type EmailAttachment = {
  filename: string
  /** Conteúdo em base64. */
  content: string
}

type SendEmailInput = {
  to: string
  subject: string
  html: string
  attachments?: EmailAttachment[]
  /** Evita entrega duplicada se o mesmo envio for repetido em até 24 h. */
  idempotencyKey?: string
  /** Remetente do tenant ("Nome <endereço>"); sem ele, vale o EMAIL_FROM. */
  from?: string
}

/**
 * Cabeçalho de remetente a partir do que a plataforma cadastrou no tenant, ou
 * `undefined` sem endereço. O banco já barra < > " e quebra de linha no nome;
 * a limpeza aqui é a segunda trava, para nunca montar um cabeçalho quebrado.
 */
export function formatSender(
  name: string | null | undefined,
  address: string | null | undefined,
): string | undefined {
  const email = address?.trim()
  if (!email) return undefined
  const display = name?.replace(/[<>"\r\n]/g, "").trim()
  return display ? `${display} <${email}>` : email
}

/** Rodapé com o link da Política de privacidade, em todo e-mail enviado. */
export function emailFooterHtml(siteUrl: string): string {
  const base = siteUrl.replace(/\/$/, "")
  return (
    '<p style="margin-top:32px;padding-top:12px;border-top:1px solid #e5e7eb;' +
    'font-size:12px;color:#6b7280">Enviado pelo Orbit CRM · ' +
    `<a href="${base}${LEGAL_PATHS.privacy}" style="color:#6b7280">` +
    "Política de privacidade</a></p>"
  )
}

export async function sendEmail({
  to,
  subject,
  html,
  attachments,
  idempotencyKey,
  from: tenantFrom,
}: SendEmailInput): Promise<{
  sent: boolean
  skipped?: boolean
  error?: string
}> {
  const { RESEND_API_KEY: key, EMAIL_FROM, NEXT_PUBLIC_SITE_URL } = env()
  const from =
    tenantFrom ?? EMAIL_FROM ?? "Orbit CRM <nao-responda@orbitcrm.app>"

  if (!key) {
    console.log("[email] RESEND_API_KEY ausente; envio ignorado")
    return { sent: false, skipped: true }
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from,
        to,
        subject,
        html: html + emailFooterHtml(NEXT_PUBLIC_SITE_URL),
        ...(attachments?.length ? { attachments } : {}),
      }),
    })

    if (!response.ok) {
      const text = await response.text()
      console.error(`[email] falha ao enviar: ${text}`)
      return { sent: false, error: text }
    }
    return { sent: true }
  } catch (error) {
    console.error("[email] erro", error)
    return { sent: false, error: "network" }
  }
}
