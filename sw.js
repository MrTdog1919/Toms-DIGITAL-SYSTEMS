// CentPilot Service Worker: App läuft offline. Version erhöhen, wenn sich Dateien ändern.
const V = 'mp-v0.46.32';
const FILES = ['./', 'index.html', 'app.css', 'wissen-db.js', 'core.js', 'license.js', 'konto.js', 'profil.js', 'feedback.js', 'assistent.js', 'shopping-list.js', 'app.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/logo.svg', 'icons/pawvi.png', 'fonts/b612-700.woff2', 'lifeos/core.js', 'wartung.html'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== 'cp-logos').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // Never forward or cache the OAuth query. The callback document runs before any app code.
  if (new URL(e.request.url).pathname.endsWith('/ha-callback.html')) {
    e.respondWith(fetch(new URL('ha-callback.html',self.registration.scope),{cache:'no-store',referrerPolicy:'no-referrer',redirect:'error'}));
    return;
  }
  // Authentifizierte API-Anfragen (u.a. Smart Home) nie über Cache oder Offline-Fallback führen.
  if (e.request.headers.has('authorization') && new URL(e.request.url).origin !== self.location.origin) return;
  // Firmenlogos: einmal laden, dann dauerhaft aus dem Gerätespeicher (kein erneutes Nachfragen beim Anbieter)
  if (new URL(e.request.url).hostname === 'icons.duckduckgo.com') { e.respondWith(caches.open('cp-logos').then(async c => (await c.match(e.request)) || fetch(e.request, { mode: 'no-cors', referrerPolicy: 'no-referrer', credentials: 'omit' }).then(r => { c.put(e.request, r.clone()); return r; }))); return; }
  if (new URL(e.request.url).pathname.endsWith('wartung.json')) return; // Wartungs-Schalter immer frisch vom Netz
  // Netzwerk zuerst (für Updates, max. 8 s), sonst Cache (offline). Nur gute Antworten speichern, keine Fehlerseiten.
  const net = Promise.race([fetch(e.request, { cache: 'no-cache' }), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 8000))]);
  e.respondWith(net.then(r => {
    if (r.ok && r.type === 'basic') { const copy = r.clone(); caches.open(V).then(c => c.put(e.request, copy)); return r; }
    if (r.status >= 500) throw new Error('server');
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true }))
    || (e.request.mode === 'navigate' ? caches.match('wartung.html') : Response.error())));
});
