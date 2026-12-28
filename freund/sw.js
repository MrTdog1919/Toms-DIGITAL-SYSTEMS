// Retires only the old variant cache. Never touches localStorage or the main cache.
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('cp-freund-'))await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('fetch',e=>{if(e.request.mode==='navigate'&&new URL(e.request.url).href.startsWith(self.registration.scope)){e.respondWith(fetch(new URL('index.html',self.registration.scope),{cache:'no-store'}));}});
