const APP_VERSION = '2.1.2.3'
const BUILD_ID = 'dev'

const CACHE_PREFIX = 'easy-accounting'
const STATIC_CACHE = `${CACHE_PREFIX}-static-v${APP_VERSION}-${BUILD_ID}`
const RUNTIME_CACHE = `${CACHE_PREFIX}-runtime-v${APP_VERSION}-${BUILD_ID}`
const ALLOWED_CACHES = [STATIC_CACHE, RUNTIME_CACHE]

const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.json'
]

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then(cache => cache.addAll(APP_SHELL.map(url => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
      .catch(error => {
        console.error('Service worker install failed:', error)
        return self.skipWaiting()
      })
  )
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(cacheNames => Promise.all(
        cacheNames.map(cacheName => {
          if (cacheName.startsWith(CACHE_PREFIX) && !ALLOWED_CACHES.includes(cacheName)) {
            return caches.delete(cacheName)
          }
          return undefined
        })
      ))
      .then(() => self.clients.claim())
      .then(() => notifyClients('SW_UPDATED'))
  )
})

self.addEventListener('fetch', event => {
  const { request } = event

  if (request.method !== 'GET' || !request.url.startsWith('http')) {
    return
  }

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) {
    return
  }

  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(networkFirst(request, '/index.html'))
    return
  }

  if (isFreshAsset(request, url.pathname)) {
    event.respondWith(networkFirst(request))
    return
  }

  if (isStaticAsset(request, url.pathname)) {
    event.respondWith(cacheFirst(request))
    return
  }

  event.respondWith(networkFirst(request))
})

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting()
    return
  }

  if (event.data?.type === 'GET_VERSION') {
    const payload = {
      type: 'VERSION_INFO',
      version: APP_VERSION,
      buildId: BUILD_ID
    }

    if (event.ports?.[0]) {
      event.ports[0].postMessage(payload)
    } else {
      event.source?.postMessage(payload)
    }
    return
  }

  if (event.data?.type === 'SCHEDULE_REMINDER') {
    scheduleReminder(event.data.payload)
    return
  }

  if (event.data?.type === 'CANCEL_REMINDER') {
    cancelReminder()
  }
})

self.addEventListener('push', event => {
  if (!event.data) return

  event.waitUntil(
    self.registration.showNotification('輕鬆記帳', {
      body: event.data.text(),
      icon: '/icon/icon.png',
      badge: '/icon/icon.png',
      vibrate: [100, 50, 100],
      data: {
        dateOfArrival: Date.now(),
        primaryKey: 1
      }
    })
  )
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil(clients.openWindow('/'))
})

function isFreshAsset(request, pathname) {
  return request.destination === 'script' ||
    request.destination === 'style' ||
    pathname === '/index.html' ||
    pathname === '/serviceWorker.js' ||
    pathname.endsWith('.js') ||
    pathname.endsWith('.css') ||
    pathname.endsWith('.json')
}

function isStaticAsset(request, pathname) {
  return request.destination === 'image' ||
    request.destination === 'font' ||
    pathname.startsWith('/icon/') ||
    pathname.endsWith('.png') ||
    pathname.endsWith('.jpg') ||
    pathname.endsWith('.jpeg') ||
    pathname.endsWith('.svg') ||
    pathname.endsWith('.ico') ||
    pathname.endsWith('.woff') ||
    pathname.endsWith('.woff2')
}

async function networkFirst(request, fallbackUrl) {
  try {
    const response = await fetch(request)

    if (response && response.ok) {
      const cache = await caches.open(RUNTIME_CACHE)
      cache.put(request, response.clone())
    }

    return response
  } catch (error) {
    const cachedResponse = await caches.match(request)
    if (cachedResponse) return cachedResponse

    if (fallbackUrl) {
      const fallbackResponse = await caches.match(fallbackUrl)
      if (fallbackResponse) return fallbackResponse
    }

    throw error
  }
}

async function cacheFirst(request) {
  const cachedResponse = await caches.match(request)
  if (cachedResponse) return cachedResponse

  const response = await fetch(request)
  if (response && response.ok) {
    const cache = await caches.open(RUNTIME_CACHE)
    cache.put(request, response.clone())
  }
  return response
}

function notifyClients(type) {
  return self.clients.matchAll({ includeUncontrolled: true }).then(clientList => {
    clientList.forEach(client => {
      client.postMessage({
        type,
        version: APP_VERSION,
        buildId: BUILD_ID
      })
    })
  })
}

function scheduleReminder(payload = {}) {
  const { title, body, timestamp } = payload

  if ('showTrigger' in Notification.prototype) {
    self.registration.showNotification(title, {
      tag: 'daily-reminder',
      body,
      icon: '/icon/icon.png',
      showTrigger: new TimestampTrigger(timestamp)
    }).catch(error => console.error('Failed to schedule reminder:', error))
    return
  }

  const delay = timestamp - Date.now()
  if (delay <= 0) return

  if (self.reminderTimeout) clearTimeout(self.reminderTimeout)
  self.reminderTimeout = setTimeout(() => {
    self.registration.showNotification(title, {
      tag: 'daily-reminder',
      body,
      icon: '/icon/icon.png'
    })
  }, delay)
}

function cancelReminder() {
  self.registration.getNotifications({ tag: 'daily-reminder' }).then(notifications => {
    notifications.forEach(notification => notification.close())
  })

  if (self.reminderTimeout) {
    clearTimeout(self.reminderTimeout)
    self.reminderTimeout = null
  }
}
