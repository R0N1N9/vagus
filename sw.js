// Offline support. Fetches fresh files when online and falls back to the saved copy when not,
// so updates arrive without any version juggling.
const CACHE = 'vagus';
const FILES = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'icons/icon-192.png', 'fonts/cormorant.woff2', 'fonts/figtree.woff2',
  'js/app.js', 'js/exercises.js', 'js/heart.js', 'js/help.js', 'js/mic.js', 'js/pitch.js', 'js/store.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
