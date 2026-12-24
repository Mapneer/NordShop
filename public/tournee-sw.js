/* Page équipe /tournee : garde la page, son style et ses polices pour l'ouvrir sans réseau. Rien d'autre n'est mis en cache. */
'use strict';
const CACHE = 'ns-tournee-1';
const garde = url => url.origin === location.origin && (url.pathname === '/tournee' || /^\/(css\/tournee\.css|js\/tournee\.js|fonts\/poppins-[45]00\.woff|favicon\.svg)$/.test(url.pathname));
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('ns-tournee-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !garde(url)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(url.pathname, c)); } return r; })
    .catch(() => caches.open(CACHE).then(x => x.match(url.pathname)).then(r => r || Response.error())));
});
