/* Lets Flight deck open without internet. It keeps the page itself plus the fonts, styles and
   sign-in code it loads. Planner data never passes through here: that lives in localStorage
   and Firebase. Change the number in CACHE if a file listed below changes but keeps its name. */
const CACHE = 'flight-deck-5';
const HOME = new URL('./', self.location).href;
const OWN = ['app.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'campus-data.js?v=3', 'campus.js?v=3', 'bible-data.js?v=1'].map((f) => new URL(f, HOME).href);
const CDN = [
  'https://cdn.jsdelivr.net/npm/@fontsource-variable/oxanium@5.3.1/index.css',
  'https://cdn.jsdelivr.net/npm/@fontsource/b612@5.3.1/400.css',
  'https://cdn.jsdelivr.net/npm/@fontsource/b612@5.3.1/700.css',
  'https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.5',
  ...['app', 'auth', 'firestore'].map((p) => `https://www.gstatic.com/firebasejs/13.5.1/firebase-${p}-compat.js`)
];
/* These addresses contain a version, so a saved copy never goes out of date. */
const isPinned = (u) => u.host === 'cdn.jsdelivr.net' || (u.host === 'www.gstatic.com' && u.pathname.startsWith('/firebasejs/'));
const get = (url) => fetch(url, { mode: 'cors', credentials: 'omit' });

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll([HOME, ...OWN]);
  await Promise.allSettled(CDN.map(async (url) => { const r = await get(url); if (r.ok) await cache.put(url, r); }));
  await self.skipWaiting();
})()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('flight-deck-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

/* The page: the newest one when online, the saved one if there's no internet or it takes over 4 seconds. */
function page(e) {
  const net = fetch(e.request);
  e.waitUntil(net.then(async (r) => { if (r.ok && r.type === 'basic') { const copy = r.clone(); await (await caches.open(CACHE)).put(HOME, copy); } }).catch(() => {}));
  return (async () => {
    const saved = await caches.match(HOME);
    if (!saved) return net;
    return Promise.race([net.then((r) => (r.status >= 500 ? saved : r), () => saved), new Promise((ok) => setTimeout(() => ok(saved), 4000))]);
  })();
}
async function kept(e) {
  const saved = await caches.match(e.request.url);
  if (saved) return saved;
  const r = await get(e.request.url);
  if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request.url, copy))); }
  return r;
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url), path = u.origin + u.pathname;
  if (e.request.mode === 'navigate') { if (path === HOME || path === HOME + 'index.html') e.respondWith(page(e)); return; }
  if (isPinned(u) || OWN.includes(u.href)) e.respondWith(kept(e));
});
