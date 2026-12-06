// Guarda la app para que abra rápido y sin señal. Los datos (láminas nuevas) se buscan primero en internet.
const V = 'pap-album-7';
const BASE = ['./', 'index.html', 'album.css', 'app.js', 'cuenta.js', 'config.js', 'manifest.webmanifest', 'icono-192.png', 'privacidad.html'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(BASE))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k))))); self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const red = () => fetch(e.request, { cache: 'no-cache' }).then((r) => { const c = r.clone(); caches.open(V).then((k) => k.put(e.request, c)); return r; });
  if (u.pathname.includes('/laminas/')) {  // imágenes: primero lo guardado
    e.respondWith(caches.match(e.request).then((r) => r || red()));
  } else {  // html, js, datos: primero internet, si no hay señal lo guardado
    e.respondWith(red().catch(() => caches.match(e.request, { ignoreSearch: true })));  // no-cache: siempre pregunta al servidor si hay versión nueva
  }
});
