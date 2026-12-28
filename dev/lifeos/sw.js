// Retire nested legacy worker. Shared Life OS caches and data remain untouched.
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{if(e.request.mode==='navigate'&&new URL(e.request.url).href.startsWith(self.registration.scope)){e.respondWith(Promise.resolve(Response.redirect(new URL('../',self.registration.scope).href,302)));}});
