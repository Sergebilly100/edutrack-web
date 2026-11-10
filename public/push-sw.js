// Handlers Web Push, chargés dans le Service Worker généré par Workbox via
// workbox.importScripts (vite.config). On garde ainsi tout le cache offline
// auto-généré et on n'ajoute QUE la couche push.

// Réception d'une notification push : affiche la notification système.
self.addEventListener("push", (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch (_e) {
    data = { title: "IvoirEdu", body: event.data ? event.data.text() : "" }
  }

  const title = data.title || "IvoirEdu"
  const options = {
    body: data.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: data.tag || undefined,
    data: { url: data.url || "/" },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

// Clic sur la notification : focus l'onglet existant ou ouvre l'app sur l'URL.
self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const targetUrl = (event.notification.data && event.notification.data.url) || "/"

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          client.navigate(targetUrl)
          return client.focus()
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl)
      }
      return undefined
    })
  )
})

// Audit T5 (F-T5-05) : les anciennes versions mettaient en cache des réponses
// d'API (listes d'élèves avec téléphones des parents, salaires, validations…)
// sans distinction de compte. Ces caches survivent à la mise à jour du Service
// Worker (cleanupOutdatedCaches ne nettoie que le précache) : on les supprime
// à l'activation pour ne rien laisser sur les appareils partagés.
const LEGACY_API_CACHES = [
  "attendance-history-v1-cache", "attendance-teacher-me-cache", "attendance-today-cache",
  "attendance-today-v1-cache", "classes-cache", "dashboard-cache", "notifications-log-v1-cache",
  "notifications-templates-cache", "permissions-cache", "rooms-cache", "salaries-cache",
  "schedule-cache", "school-info-cache", "settings-cache", "settings-public-cache",
  "students-cache", "subscriptions-cache", "teacher-compliance-cache", "teachers-cache",
  "validations-cache",
]

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((name) => LEGACY_API_CACHES.includes(name)).map((name) => caches.delete(name)))
    )
  )
})
