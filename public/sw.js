// Service worker do Orbit: só notificações push. Sem fetch e sem cache.

// Mesma regra de `safePushUrl` / `isInternalHref`
// (src/lib/push/payload.ts e src/lib/safe-href.ts): só `/app/...`.
function safeUrl(url) {
  if (
    typeof url === "string" &&
    url.startsWith("/app/") &&
    !url.includes("..") &&
    !url.includes("\\") &&
    !url.includes("//") &&
    !url.includes("%")
  ) {
    return url
  }
  return "/app"
}

self.addEventListener("push", (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }
  const title = data.title || "Orbit"
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      tag: data.tag,
      data: { url: safeUrl(data.url) },
      icon: "/icons/icon-192.png",
    }),
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const url = safeUrl(event.notification.data && event.notification.data.url)
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windows) => {
        const open = windows.find((w) => {
          try {
            const u = new URL(w.url)
            return (
              u.origin === self.location.origin &&
              (u.pathname === "/app" || u.pathname.startsWith("/app/"))
            )
          } catch {
            return false
          }
        })
        if (open) {
          return open
            .focus()
            .then(() => open.navigate(url))
            .catch(() => self.clients.openWindow(url))
        }
        return self.clients.openWindow(url)
      }),
  )
})

self.addEventListener("pushsubscriptionchange", (event) => {
  const old = event.oldSubscription
  if (!old) return
  event.waitUntil(
    self.registration.pushManager.subscribe(old.options).then((sub) =>
      fetch("/api/push/resubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ old: old.toJSON(), new: sub.toJSON() }),
      }),
    ),
  )
})
