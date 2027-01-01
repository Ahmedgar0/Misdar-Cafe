// إشعار «طلبك جاهز» فقط. لا يحفظ صفحات ولا يعترض الشبكة.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  e.waitUntil(self.registration.showNotification('طلبك جاهز', {
    body: 'استلمه من منصة الاستلام في بن 249.', icon: '/icon-192.png', lang: 'ar', dir: 'rtl', tag: 'ready', renotify: true, vibrate: [220, 120, 220],
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((all) => {
    const open = all.find((c) => c.url.includes('/order/')) ;
    return open ? open.focus() : self.clients.openWindow('/orders');
  }));
});
