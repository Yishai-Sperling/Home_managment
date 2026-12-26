// Service worker להתראות בלבד. אין כאן שמירת קבצים במטמון, ולכן האתר תמיד נטען בגרסה העדכנית.
const SCREENS = ['shopping', 'car', 'announcements', 'issues'];

function pathFor(screen) {
  return SCREENS.includes(screen) ? `/${screen}` : '/';
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let msg = {};
  try { msg = event.data ? event.data.json() : {}; } catch { /* מציגים הודעה כללית */ }
  // חובה להציג התראה על כל הודעה: באייפון, הודעה בלי התראה גורמת לביטול ההרשאה
  event.waitUntil(self.registration.showNotification(msg.title || 'ניהול הבית', {
    body: msg.body || 'יש עדכון חדש בבית',
    icon: '/icon-192.png',
    lang: 'he',
    dir: 'rtl',
    data: { screen: msg.screen },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const screen = event.notification.data && event.notification.data.screen;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((w) => w.focused) || windows[0];
    if (open) {
      // האתר כבר פתוח: עוברים למסך בתוכו, בלי טעינה מחדש
      open.postMessage({ type: 'open-notification', screen });
      try { await open.focus(); return; } catch { /* פותחים חלון חדש */ }
    }
    await self.clients.openWindow(pathFor(screen));
  })());
});
