// Service worker: network-first для навигации, cache-first для ассетов.
// v0.9: при установке кэширует всё нужное для старта офлайн — index.html, манифест, иконки,
// а также JS/CSS сборки и файлы шрифтов (их имена с хэшем — берём из index.html и CSS).
const CACHE = 'rune-trail-v0.13.33';
// ignoreVary: сборка грузит JS/CSS с crossorigin (заголовок Origin), а предкэш — без него; Vary: Origin не должен мешать офлайну
const CORE = ['./', './index.html', './manifest.json', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png'];

async function precache() {
  const c = await caches.open(CACHE);
  await c.addAll(CORE);
  const html = await (await fetch('./index.html', { cache: 'no-cache' })).text();
  const assets = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1]);
  const extra = [];
  for (const a of assets) {
    if (!a.endsWith('.css')) continue;
    const css = await (await fetch(a)).text();
    const base = new URL(a, self.location.href);
    for (const m of css.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
      if (!m[1].startsWith('data:')) extra.push(new URL(m[1], base).href);
    }
  }
  await c.addAll([...assets, ...extra]);
}

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(precache().catch(() => undefined));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('./index.html'))),
    );
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreVary: true }).then((cached) => cached || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })),
  );
});
