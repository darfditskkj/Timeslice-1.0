// PhotoCraft service worker: serves cached boot files, app glue, and split WASM parts
// directly from local Cache Storage so repeat visits work fast and offline.
const VERSION = "0.24.6-v1";
const SHELL_CACHE = `photocraft-${VERSION}`;
const PARTS_CACHE = "photocraft-parts-546203b0e836c332";

const SHELL_FILES = [
  "./",
  "./index.html",
  "./cache.js",
  "./photocraft-web-boot-a84ceaca6ab37a7e.js",
  "./photocraft-web-boot-a84ceaca6ab37a7e_bg.wasm",
  "./snippets/eframe-d31a8450ea12dfc1/inline0.js",
  "./app/parts.txt",
  "./app/photocraft-web.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((c) => c.addAll(SHELL_FILES.map((f) => new Request(f, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("photocraft-") && k !== SHELL_CACHE && k !== PARTS_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;

  const isPart = /\/app\/photocraft-web-[a-f0-9]+\.part-[a-z]{2}$/.test(url.pathname);
  if (isPart) {
    event.respondWith(
      (async () => {
        const partsCache = await caches.open(PARTS_CACHE).catch(() => null);
        if (partsCache) {
          const hit = await partsCache.match(req.url).catch(() => null);
          if (hit) return hit;
        }
        const res = await fetch(req);
        if (partsCache && res.ok && res.type === "basic") {
          void partsCache.put(req.url, res.clone()).catch(() => {});
        }
        return res;
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(SHELL_CACHE).catch(() => null);
      if (cache) {
        const key = req.mode === "navigate" ? new URL("./", self.registration.scope).href : req.url;
        const hit = await cache.match(key, { ignoreSearch: req.mode === "navigate" }).catch(() => null);
        if (hit) return hit;
      }
      const res = await fetch(req);
      if (cache && res.ok && res.type === "basic") {
        void cache.put(req.url, res.clone()).catch(() => {});
      }
      return res;
    })(),
  );
});
