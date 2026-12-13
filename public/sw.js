// LrDocument service worker: makes the site installable as an app (Windows, Android, macOS) and lets
// it open without a connection (çevrimdışı mod). Cached: the offline page, icons, hashed build files
// (/_next/static), the dictionaries and the app's page shells (/dashboard, /settings). The pages hold
// no personal data (it is loaded by the app); API responses are never cached here — the app keeps
// its own copy of the workspace on the device and removes it at sign-out.
const CACHE = 'lr-shell-v5';
const PAGES = 'lr-pages-v1';
const APP_PAGES = ['/dashboard', '/settings'];
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/icons/icon-192.png', '/icons/icon-512.png', '/icons/badge-96.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== PAGES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Pages: always from the network. The app's pages are kept as they arrive, so without a connection
  // the last version opens (the app then shows the workspace stored on the device); any other page
  // falls back to the offline page.
  if (req.mode === 'navigate') {
    const appPage = APP_PAGES.includes(url.pathname);
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (appPage && res.ok && !res.redirected) {
            const copy = res.clone();
            caches.open(PAGES).then((cache) => cache.put(url.pathname, copy));
          }
          return res;
        })
        .catch(async () => (appPage && (await caches.match(url.pathname, { cacheName: PAGES }))) || (await caches.match(OFFLINE_URL)))
    );
    return;
  }


  // The offline page's own files (logo, icons) come from the cache so it renders without a connection.
  if (PRECACHE.includes(url.pathname)) {
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
    return;
  }

  // Hashed build assets and versioned dictionaries never change: serve from cache, fill it on first use.
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/i18n/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((cache) => cache.put(req, copy));
            }
            return res;
          })
      )
    );
  }
  // Everything else (API, uploads, OCR files) goes straight to the network.
});

// Web Push from the server: phones and computers get notifications even while the app is closed.
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'LrDocument', body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      // LrDocument is open and shown: the window plays the person's chosen sound instead.
      const shown = windows.some((w) => w.visibilityState === 'visible');
      if (shown) windows.forEach((w) => w.postMessage({ type: 'lr-push' }));
      return self.registration.showNotification(data.title || 'LrDocument', {
        body: data.body || '',
        tag: data.tag || undefined,
        renotify: !!data.tag,
        silent: shown,
        icon: '/icons/icon-192.png',
        badge: '/icons/badge-96.png',
        data: { tab: data.tab || 'dashboard' },
      });
    })
  );
});

// The browser rotated the subscription: hand the new one to the server.
self.addEventListener('pushsubscriptionchange', (event) => {
  const options = event.oldSubscription && event.oldSubscription.options;
  if (!options) return;
  event.waitUntil(
    self.registration.pushManager.subscribe(options).then((sub) =>
      fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: sub.toJSON() }) })
    )
  );
});

// A click on a system notification focuses the app and opens the related page.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const tab = (event.notification.data && event.notification.data.tab) || 'dashboard';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const client = list.find((c) => new URL(c.url).origin === self.location.origin);
      if (client) {
        client.postMessage({ type: 'lr-open-tab', tab });
        return client.focus();
      }
      return self.clients.openWindow(`/dashboard?sekme=${encodeURIComponent(tab)}`);
    })
  );
});
