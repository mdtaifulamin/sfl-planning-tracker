// sw.js — lets the site install as an app (Android "Install app", desktop Chrome/Edge) and open without a connection.
// Rule: always ask the network first, so every new zip upload shows straight away; the saved copy is only used offline.
// Data (Supabase) is never cached here: it always comes live from the database.
const CACHE = 'planning-shell-v1';
const SHELL = ['./', 'index.html', 'styles.css', 'manifest.json', 'vendor/supabase.umd.js', 'src/browser/app.js', 'icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;   // database, uploads and other sites go straight through
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))),
  );
});
