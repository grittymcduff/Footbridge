// Footbridge service worker: shows notifications. Each notification arrives encrypted
// for this browser and is decrypted by the browser before it reaches this code.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {};
  try {
    // A bare push (no message) only ever means: another of your devices is waiting for approval.
    if (!e.data)
      d = {
        title: 'Approve a new device?',
        body: 'Open Footbridge here to check its code and approve it.',
        tag: 'device-approval',
        url: '/',
      };
    else d = e.data.json();
  } catch {
    d = { title: 'Footbridge', body: e.data ? e.data.text() : '' };
  }
  e.waitUntil(
    self.registration.showNotification(d.title || 'Footbridge', {
      body: d.body || '',
      tag: d.tag,
      renotify: !!d.tag,
      icon: '/img/icon-192.png',
      badge: '/img/badge-72.png',
      data: { url: d.url || '/' },
    }),
  );
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href;
  e.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const w of wins)
        if (w.url.startsWith(self.location.origin)) {
          await w.focus();
          return;
        }
      await self.clients.openWindow(url);
    })(),
  );
});
