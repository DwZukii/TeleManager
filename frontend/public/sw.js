// Tele Manager's service worker. It does two things: show a notification when
// one arrives (even with the app closed) and open the right page when it is
// tapped. Messages come from supabase/functions/notify.
//
// There is no fetch handler on purpose. Pages always come from the network, so
// a saved copy can never hide a new version of the app.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let message = {}
  try {
    message = event.data?.json() ?? {}
  } catch {
    // Unreadable. Phones expect every push to show something, so show the name.
  }
  event.waitUntil(
    self.registration.showNotification(message.title || 'Tele Manager', {
      body: message.body,
      // A message with the same tag takes the place of the one before it.
      ...(message.tag && { tag: message.tag, renotify: true }),
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      data: { path: message.path || '/' },
    })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const path = event.notification.data?.path || '/'
  event.waitUntil(openApp(path))
})

async function openApp(path) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const open = windows.find((client) => client.focused) ?? windows[0]
  if (open) {
    try {
      const shown = await open.focus()
      // The app moves to the page itself (hooks/usePush.js), so nothing reloads
      // and a note being typed is saved on the way out.
      shown.postMessage({ type: 'open', path })
      return
    } catch {
      // The browser would not bring it forward: open a new window instead.
    }
  }
  await self.clients.openWindow(path)
}
