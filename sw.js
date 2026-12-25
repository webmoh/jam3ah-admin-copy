// ═══════════════════════════════════════════
// Jam3ah Admin – service worker (push only)
// ═══════════════════════════════════════════
//
// Deliberately does NOT intercept fetches or cache anything — the panel always
// loads fresh from the network. Its only job is Web Push: show the notification
// (mandatory on iOS: every push MUST call showNotification or Safari revokes the
// permission) and deep-link into the panel on tap.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
    let d = {};
    try { d = event.data ? event.data.json() : {}; }
    catch (_) { d = { title: 'Jam3ah Admin', body: event.data ? event.data.text() : '' }; }

    event.waitUntil(self.registration.showNotification(d.title || 'Jam3ah Admin', {
        body: d.body || '',
        tag: d.tag || undefined,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        data: { url: d.url || '/' },
    }));
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
    event.waitUntil((async () => {
        const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const w of wins) {
            if (w.url.indexOf(self.location.origin) === 0 && 'focus' in w) {
                await w.focus();
                if ('navigate' in w) { try { await w.navigate(url); } catch (_) { /* ignore */ } }
                return;
            }
        }
        await self.clients.openWindow(url);
    })());
});
