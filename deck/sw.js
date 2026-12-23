/* Douglas Desk — service worker mínimo: permite "instalar" o painel e guarda arquivos estáticos para abrir mais rápido. */
const CACHE = 'dd-static-v3';
const ASSETS = ['/deck.css', '/scenes.css', '/pet.css', '/deck.js', '/scenes.js', '/widgets.js', '/pet.js', '/glyphs.js', '/icon.svg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || !ASSETS.includes(u.pathname)) return;   // a página (com o token) nunca vem do cache
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
