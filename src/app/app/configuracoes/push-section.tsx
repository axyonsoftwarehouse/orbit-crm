"use client"

import { useEffect, useState, useTransition } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { urlBase64ToUint8Array } from "@/lib/push/client"
import {
  removeDeviceAction,
  sendTestPushAction,
  subscribePushAction,
  unsubscribePushAction,
} from "@/server/actions/push"

type Device = { id: string; label: string; createdAt: string }

type Status =
  | "checking"
  | "unsupported"
  | "ios-install"
  | "unavailable"
  | "denied"
  | "off"
  | "on"

function isIos(): boolean {
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod/.test(ua)) return true
  // iPadOS reporta "Macintosh" mas tem toque.
  return /Macintosh/.test(ua) && navigator.maxTouchPoints > 1
}

function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean }
  return (
    nav.standalone === true ||
    (typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches)
  )
}

function formatDate(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone,
    }).format(new Date(iso))
  } catch {
    return new Intl.DateTimeFormat("pt-BR").format(new Date(iso))
  }
}

async function detect(vapidPublicKey: string | null): Promise<Status> {
  // No iOS Safari fora da tela inicial o PushManager nem existe.
  if (isIos() && !isStandalone()) return "ios-install"
  if (
    !("serviceWorker" in navigator) ||
    typeof window === "undefined" ||
    !("PushManager" in window) ||
    typeof Notification === "undefined"
  ) {
    return "unsupported"
  }
  if (!vapidPublicKey) return "unavailable"
  if (Notification.permission === "denied") return "denied"
  if (Notification.permission === "granted") {
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      const subscription = await registration?.pushManager.getSubscription()
      if (subscription) return "on"
    } catch {
      // cai em "off"
    }
  }
  return "off"
}

const MESSAGES = {
  unsupported: "Este navegador não recebe notificações.",
  "ios-install":
    "No iPhone, primeiro instale o Orbit: toque em Compartilhar → Adicionar à Tela de Início. Depois abra o Orbit pelo ícone e ative aqui.",
  unavailable: "Notificações indisponíveis no momento.",
  denied:
    "As notificações estão bloqueadas neste navegador. Libere nas configurações do site (ícone de cadeado ao lado do endereço) e tente de novo.",
} as const

export function PushSection({
  vapidPublicKey,
  devices: initialDevices,
  timeZone,
}: {
  vapidPublicKey: string | null
  devices: Device[]
  timeZone: string
}) {
  const [status, setStatus] = useState<Status>("checking")
  const [devices, setDevices] = useState(initialDevices)
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    let cancelled = false
    void detect(vapidPublicKey).then((next) => {
      if (!cancelled) setStatus(next)
    })
    return () => {
      cancelled = true
    }
  }, [vapidPublicKey])

  useEffect(() => setDevices(initialDevices), [initialDevices])

  function enable() {
    if (!vapidPublicKey) return
    startTransition(async () => {
      try {
        const permission = await Notification.requestPermission()
        if (permission === "denied") {
          setStatus("denied")
          return
        }
        if (permission !== "granted") return

        const registration = await navigator.serviceWorker.ready
        const subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        })
        const json = subscription.toJSON()
        const result = await subscribePushAction({
          endpoint: subscription.endpoint,
          keys: {
            p256dh: json.keys?.p256dh ?? "",
            auth: json.keys?.auth ?? "",
          },
          userAgent: navigator.userAgent,
        })
        if ("error" in result) {
          await subscription.unsubscribe().catch(() => false)
          toast.error(result.error)
          return
        }
        setStatus("on")
        toast.success("Notificações ativadas neste aparelho.")
      } catch {
        toast.error("Não foi possível ativar as notificações.")
      }
    })
  }

  function disable() {
    startTransition(async () => {
      try {
        const registration = await navigator.serviceWorker.getRegistration()
        const subscription = await registration?.pushManager.getSubscription()
        if (subscription) {
          const endpoint = subscription.endpoint
          await subscription.unsubscribe()
          await unsubscribePushAction({ endpoint })
        }
        setStatus("off")
        toast.success("Notificações desativadas neste aparelho.")
      } catch {
        toast.error("Não foi possível desativar as notificações.")
      }
    })
  }

  function sendTest() {
    startTransition(async () => {
      const result = await sendTestPushAction()
      if ("error" in result) toast.error(result.error)
      else if (result.sent === 0) {
        toast.error("Nenhum aparelho recebeu o teste. Ative e tente de novo.")
      } else toast.success("Teste enviado. Veja se a notificação chegou.")
    })
  }

  function remove(id: string) {
    startTransition(async () => {
      const result = await removeDeviceAction({ id })
      if ("error" in result) toast.error(result.error)
      else setDevices((current) => current.filter((d) => d.id !== id))
    })
  }

  return (
    <section className="space-y-4 rounded-2xl border p-5">
      <div>
        <h2 className="font-heading text-sm font-semibold">
          Notificações no aparelho
        </h2>
        <p className="text-muted-foreground text-xs">
          Receba os avisos do Orbit mesmo com o app fechado.
        </p>
      </div>

      {status === "checking" ? null : status === "off" ? (
        <Button size="lg" onClick={enable} disabled={isPending}>
          Ativar notificações neste aparelho
        </Button>
      ) : status === "on" ? (
        <div className="space-y-3">
          <p className="text-sm font-medium">Ativado ✓</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="lg"
              variant="outline"
              onClick={disable}
              disabled={isPending}
            >
              Desativar neste aparelho
            </Button>
            <Button size="lg" onClick={sendTest} disabled={isPending}>
              Enviar notificação de teste
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-sm">{MESSAGES[status]}</p>
      )}

      <p className="text-muted-foreground text-xs">
        {`Silêncio: 22h–7h no seu fuso (${timeZone}). Avisos desse horário chegam às 7h.`}
      </p>

      {devices.length > 0 ? (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Seus aparelhos</h3>
          <ul className="divide-y rounded-lg border">
            {devices.map((device) => (
              <li
                key={device.id}
                className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
              >
                <span>
                  {device.label} — ativado em{" "}
                  {formatDate(device.createdAt, timeZone)}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => remove(device.id)}
                  disabled={isPending}
                >
                  Remover
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
