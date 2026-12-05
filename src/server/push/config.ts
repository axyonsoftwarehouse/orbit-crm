export type VapidConfig = {
  publicKey: string
  privateKey: string
  subject: string
}

function read(name: string): string | undefined {
  const value = process.env[name]?.trim()
  return value ? value : undefined
}

/**
 * Chaves VAPID lidas do env a cada chamada. `null` desliga o push sem erro
 * (os avisos continuam no sininho). O `subject` padrão é `mailto:` +
 * `SUPPORT_EMAIL`; sem nenhum dos dois o push também fica desligado.
 */
export function getVapidConfig(): VapidConfig | null {
  const publicKey = read("VAPID_PUBLIC_KEY")
  const privateKey = read("VAPID_PRIVATE_KEY")
  if (!publicKey || !privateKey) return null

  const supportEmail = read("SUPPORT_EMAIL")
  const subject =
    read("VAPID_SUBJECT") ?? (supportEmail ? `mailto:${supportEmail}` : null)
  if (!subject) return null

  return { publicKey, privateKey, subject }
}
