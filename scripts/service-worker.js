const { base, cachePrefix, cacheName, urls } = BUILD;
const documentPaths = new Set([`${base}help`, `${base}privacy`]);
const matchOptions = { cacheName, ignoreVary: true };

self.addEventListener("install", (event) => {
  const requests = urls.map((url) => new Request(url, { cache: "reload" }));
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(requests)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(activate());
});

async function activate() {
  const keys = await caches.keys();
  const outdated = keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName);
  await Promise.all(outdated.map((key) => caches.delete(key)));
  await self.clients.claim();
}

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") event.waitUntil(self.skipWaiting());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method === "GET") event.respondWith(respond(event.request));
});

async function respond(request) {
  const cached = await caches.match(request, matchOptions);
  if (cached) return cached;

  if (request.mode === "navigate") {
    const path = new URL(request.url).pathname.replace(/\/$/u, "");
    const shell = documentPaths.has(path) ? `${path}/index.html` : `${base}index.html`;
    const fallback = await caches.match(shell, matchOptions);
    if (fallback) return fallback;
  }

  return fetch(request);
}
