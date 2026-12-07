/** Depois disso, um envio em "sending" é considerado interrompido. */
export const CAMPAIGN_STALLED_MS = 10 * 60 * 1000

/**
 * Destinatário que ainda pode receber: pendente, com falha ou pulado porque o
 * e-mail não estava configurado. Quem já recebeu ou se descadastrou, nunca.
 */
export function isSendableRecipient(recipient: {
  status: string
  error: string | null
}): boolean {
  return (
    recipient.status === "pending" ||
    recipient.status === "failed" ||
    (recipient.status === "skipped" &&
      recipient.error === "email_not_configured")
  )
}

/** Há um envio em andamento (ainda não dá para retomar). */
export function isCampaignSending(
  campaign: { status: string; updated_at: string },
  now = Date.now(),
): boolean {
  return (
    campaign.status === "sending" &&
    now - new Date(campaign.updated_at).getTime() < CAMPAIGN_STALLED_MS
  )
}
