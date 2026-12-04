import { unsubscribePushAction } from "@/server/actions/push"

/** VAPID public key (base64url) -> bytes para `applicationServerKey`. */
export function urlBase64ToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (value.length % 4)) % 4)
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/")
  const raw = atob(base64)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/**
 * Ao sair: cancela a inscrição deste aparelho no navegador e no servidor.
 * Engole qualquer erro para nunca travar o logout.
 */
export async function unsubscribeCurrentDevice(): Promise<void> {
  // No máximo ~2s: um unsubscribe travado não pode atrasar o logout.
  await Promise.race([
    doUnsubscribe(),
    new Promise<void>((resolve) => setTimeout(resolve, 2000)),
  ])
}

async function doUnsubscribe(): Promise<void> {
  try {
    if (!("serviceWorker" in navigator)) return
    const registration = await navigator.serviceWorker.getRegistration()
    const subscription = await registration?.pushManager.getSubscription()
    if (!subscription) return
    const endpoint = subscription.endpoint
    await subscription.unsubscribe()
    await unsubscribePushAction({ endpoint })
  } catch {
    // ignora
  }
}
