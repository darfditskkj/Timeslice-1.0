// EffectCraft service worker: the app works offline once loaded, and installs as an app.
//
// `cargo xtask web` fills in the build's file list and version. Every file is precached into a
// cache named after the version, served cache-first (responses keep the server's headers, so
// the page stays cross-origin isolated: COOP/COEP), and old versions are dropped once the new
// one activates. Anything else same-origin is fetched from the network and cached for next time,
// except the config file, which must stay live.
const VERSION = "ec95d7f5e25e484c-gz2";
const WASM_CACHE = "effectcraft-wasm-ec95d7f5e25e484c-gz1";
const FILES = ["./", "./audio-worklet.js", "./cache.js", "./effectcraft_web.js", "./favicon.svg", "./icon-256.png", "./icon-512.png", "./index.html", "./manifest.webmanifest", "./snippets/effectcraft-web-211805cb72659440/js/host.js", "./snippets/eframe-d31a8450ea12dfc1/inline0.js", "./worker.js"];
const CACHE = `effectcraft-${VERSION}`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))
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
            .filter((k) => k.startsWith("effectcraft-") && k !== CACHE && k !== WASM_CACHE)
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
  if (url.pathname.endsWith("/effectcraft-config.json")) return;
  // Never duplicate the 31 MB compressed archive inside the app-shell cache;
  // cache.js stores the already-decompressed .wasm in WASM_CACHE instead.
  if (url.pathname.endsWith("/effectcraft_web_bg.wasm.gz")) return;

  if (url.pathname.endsWith("/effectcraft_web_bg.wasm")) {
    event.respondWith(
      (async () => {
        const wasmCache = await caches.open(WASM_CACHE).catch(() => null);
        if (wasmCache) {
          const canonicalKey = new URL("./effectcraft_web_bg.wasm", self.registration.scope).href;
          const hit = (await wasmCache.match(canonicalKey).catch(() => null)) || (await wasmCache.match(req).catch(() => null));
          if (hit) return hit;
        }
        return fetch(req);
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE).catch(() => null);
      if (cache) {
        // The page itself regardless of its query (?empty, ?demo…).
        const key = req.mode === "navigate" ? new URL("./", self.registration.scope).href : req;
        const hit = await cache.match(key, { ignoreSearch: req.mode === "navigate" }).catch(() => null);
        if (hit) return hit;
      }
      const res = await fetch(req);
      if (cache && res.ok && res.type === "basic") void cache.put(req, res.clone()).catch(() => {});
      return res;
    })(),
  );
});
