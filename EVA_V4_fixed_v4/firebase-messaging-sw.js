/* ═══════════════════════════════════════════════════════════
   EVA V1 — Service Worker Push Notifications
   Handler brut d'abord (Edge/Firefox/Safari compat) pour afficher
   les notifications Agenda, Rappels Live et CloudWorks sur mobile/web.
   ═══════════════════════════════════════════════════════════ */

/* ─── Activation immédiate sans attente ─── */
self.addEventListener('install', function(event) {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', function(event) {
  event.waitUntil(clients.claim());
});

/* ─── Handler brut PUSH (prioritaire, tous navigateurs) ─── */
self.addEventListener('push', function(event) {
  var payload = {};

  /* Essai de lecture du payload (brut ou Firebase formaté) */
  try {
    if (event.data) {
      var raw = event.data.text();
      payload = JSON.parse(raw);
    }
  } catch(e) {}

  /* Les données peuvent être à la racine ou dans .data (format FCM) */
  var d     = payload.data || payload.notification || payload;
  var title = d.title || payload.title || 'E.V.A';
  var body  = d.body  || payload.body  || 'Nouvelle notification';
  var type  = d.type  || d.category || 'general';
  var icon  = '/assets/images/eva-icon.png';
  var badge = '/assets/images/eva-icon.png';

  var actions = [{ action: 'open', title: 'Ouvrir E.V.A' }];

  var options = {
    body:    body,
    icon:    icon,
    badge:   badge,
    tag:     d.tag || ('eva-' + type + '-' + Date.now()),
    data:    d,
    actions: actions,
    requireInteraction: type === 'reminder',
    vibrate: [180, 80, 180]
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

/* ─── Clic sur notification ─── */
self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  var data = event.notification.data || {};

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(list) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].url && 'focus' in list[i]) {
          list[i].focus();
          list[i].postMessage({ type: 'EVA_NOTIFICATION_CLICK', data: data });
          return;
        }
      }
      if (clients.openWindow) return clients.openWindow('/chat.html');
    })
  );
});

/* ─── Firebase SDK en complément (déchiffrement FCM) ─── */
/* Supprimé pour des raisons de sécurité : le raw handler ci-dessus suffit 
   pour intercepter et afficher les notifications push, pas besoin d'exposer 
   les clés Firebase en dur dans le Service Worker ! */
