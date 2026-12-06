"use client"

import { useEffect, useState, useTransition } from "react"
import { useLocale, useTranslations } from "next-intl"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { urlBase64ToUint8Array } from "@/lib/push/client"
import {
  removeDeviceAction,
  sendTestPushAction,
  subscribePushAction,
  unsubscribePushAction,
} from "@/server/actions/push"

type Device = {
  id: string
  endpoint: string
  label: string
  createdAt: string
}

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

function formatDate(iso: string, timeZone: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone,
    }).format(new Date(iso))
  } catch {
    return new Intl.DateTimeFormat(locale).format(new Date(iso))
  }
}

async function detect(
  vapidPublicKey: string | null,
): Promise<{ status: Status; endpoint: string | null }> {
  // No iOS Safari fora da tela inicial o PushManager nem existe.
  if (isIos() && !isStandalone())
    return { status: "ios-install", endpoint: null }
  if (
    !("serviceWorker" in navigator) ||
    typeof window === "undefined" ||
    !("PushManager" in window) ||
    typeof Notification === "undefined"
  ) {
    return { status: "unsupported", endpoint: null }
  }
  if (!vapidPublicKey) return { status: "unavailable", endpoint: null }
  if (Notification.permission === "denied") {
    return { status: "denied", endpoint: null }
  }
  if (Notification.permission === "granted") {
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      const subscription = await registration?.pushManager.getSubscription()
      if (subscription) return { status: "on", endpoint: subscription.endpoint }
    } catch {
      // cai em "off"
    }
  }
  return { status: "off", endpoint: null }
}

export function PushSection({
  vapidPublicKey,
  devices: initialDevices,
  timeZone,
}: {
  vapidPublicKey: string | null
  devices: Device[]
  timeZone: string
}) {
  const t = useTranslations("settings.push")
  const locale = useLocale()
  const [detected, setStatus] = useState<Status>("checking")
  // Endpoint da inscrição deste navegador e o último confirmado pelo servidor.
  const [localEndpoint, setLocalEndpoint] = useState<string | null>(null)
  const [confirmed, setConfirmed] = useState<string | null>(null)
  const [devices, setDevices] = useState(initialDevices)
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    let cancelled = false
    void detect(vapidPublicKey).then((next) => {
      if (cancelled) return
      setStatus(next.status)
      setLocalEndpoint(next.endpoint)
    })
    return () => {
      cancelled = true
    }
  }, [vapidPublicKey])

  useEffect(() => setDevices(initialDevices), [initialDevices])

  // "Ativado" exige a inscrição local E uma linha do servidor com o mesmo
  // endpoint (outra conta pode ter assumido este navegador).
  const status: Status =
    detected === "on" &&
    !(
      localEndpoint &&
      (confirmed === localEndpoint ||
        devices.some((d) => d.endpoint === localEndpoint))
    )
      ? "off"
      : detected

  function enable() {
    if (!vapidPublicKey) return
    startTransition(async () => {
      let subscription: PushSubscription | null = null
      try {
        const permission = await Notification.requestPermission()
        if (permission === "denied") {
          setStatus("denied")
          return
        }
        if (permission !== "granted") return

        const registration = await navigator.serviceWorker.ready
        subscription = await registration.pushManager.subscribe({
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
        setLocalEndpoint(subscription.endpoint)
        setConfirmed(subscription.endpoint)
        toast.success(t("enabled"))
      } catch {
        // A action pode ter falhado (rede) depois de o navegador assinar.
        await subscription?.unsubscribe().catch(() => false)
        toast.error(t("enableFailed"))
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
        setLocalEndpoint(null)
        setConfirmed(null)
        toast.success(t("disabled"))
      } catch {
        toast.error(t("disableFailed"))
      }
    })
  }

  function sendTest() {
    startTransition(async () => {
      const result = await sendTestPushAction()
      if ("error" in result) toast.error(result.error)
      else if (result.sent === 0) {
        toast.error(t("noneReceived"))
      } else toast.success(t("testSent"))
    })
  }

  function remove(device: Device) {
    startTransition(async () => {
      const result = await removeDeviceAction({ id: device.id })
      if ("error" in result) {
        toast.error(result.error)
        return
      }
      setDevices((current) => current.filter((d) => d.id !== device.id))
      if (device.endpoint === localEndpoint) {
        // Era este navegador: cancela também a inscrição local.
        try {
          const registration = await navigator.serviceWorker.getRegistration()
          const local = await registration?.pushManager.getSubscription()
          await local?.unsubscribe()
        } catch {
          // ignora
        }
        setLocalEndpoint(null)
        setConfirmed(null)
        setStatus("off")
      }
    })
  }

  return (
    <section className="space-y-4 rounded-2xl border p-5">
      <div>
        <h2 className="font-heading text-sm font-semibold">{t("title")}</h2>
        <p className="text-muted-foreground text-xs">{t("description")}</p>
      </div>

      {status === "checking" ? null : status === "off" ? (
        <Button size="lg" onClick={enable} disabled={isPending}>
          {t("enable")}
        </Button>
      ) : status === "on" ? (
        <div className="space-y-3">
          <p className="text-sm font-medium">{t("on")}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="lg"
              variant="outline"
              onClick={disable}
              disabled={isPending}
            >
              {t("disable")}
            </Button>
            <Button size="lg" onClick={sendTest} disabled={isPending}>
              {t("sendTest")}
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-sm">{t(`status.${status}`)}</p>
      )}

      <p className="text-muted-foreground text-xs">
        {t("quiet", { timeZone })}
      </p>

      {devices.length > 0 ? (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">{t("devices")}</h3>
          <ul className="divide-y rounded-lg border">
            {devices.map((device) => (
              <li
                key={device.id}
                className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
              >
                <span>
                  {t("deviceRow", {
                    label: device.label,
                    date: formatDate(device.createdAt, timeZone, locale),
                  })}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => remove(device)}
                  disabled={isPending}
                >
                  {t("remove")}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
