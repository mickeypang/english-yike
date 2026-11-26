// Offline support. The app's own files are fetched fresh when online and served from the cache
// when not; audio and dictionary files never change, so they are served from the cache first.
const SHELL = 'shell-v1';
const MEDIA = 'media-v1';
const CORE = [
  './', 'css/app.css', 'manifest.webmanifest', 'icons/icon.svg',
  'js/app.js', 'js/audio.js', 'js/dict.js', 'js/lessons.js', 'js/srs.js', 'js/store.js', 'js/text.js', 'js/ui.js', 'js/util.js',
  'js/views/today.js', 'js/views/review.js', 'js/views/lesson.js', 'js/views/library.js', 'js/views/cards.js', 'js/views/me.js',
  'data/lessons.json', 'data/words.json', 'data/dict/index.json',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== MEDIA).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()));
});

async function cacheFirst(req) {
  const cache = await caches.open(MEDIA);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.status === 200) cache.put(req, res.clone());
  return res;
}

async function networkFirst(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req);
    if (res.status === 200) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const media = /\/audio\/|\/data\/dict\/[^/]+\.json$/.test(url.pathname) && !url.pathname.endsWith('/index.json');
  e.respondWith(media ? cacheFirst(e.request) : networkFirst(e.request));
});
