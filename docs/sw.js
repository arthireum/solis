// Keeps the app shell available offline and lets alerts show as system notifications.
// Market data is never stored here: every /api/ request goes straight to the network.
// All addresses are relative to this file, so the site also works inside a folder.
const NAME = 'solis-ffc148b8f0', FILES = ["./","assets/app.aabc3261db.css","assets/chart.c46c8cf0ec.js","assets/app.27e8b34f74.js","assets/practice.8cbea5192f.js","assets/archivo.8c61b16637.woff2","assets/avatars.26a55c59aa.webp","icon.svg","icon-192.png"], HOME = new URL('./', self.location), at = u => u.pathname.slice(HOME.pathname.length);
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => /^(solis|memelab)-/.test(k) && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== HOME.origin || !u.pathname.startsWith(HOME.pathname) || at(u).startsWith('api/')) return;
  if (e.request.mode === 'navigate') { e.respondWith(fetch(e.request).catch(() => caches.match(HOME.href))); return; }
  if (at(u).startsWith('assets/')) e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const hash = e.notification.data?.hash || '';
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => { const w = list[0]; if (w) { w.postMessage({ go: hash }); return w.focus(); } return self.clients.openWindow(HOME.href + hash); }));
});
