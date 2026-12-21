// Persistent browser cache manager for PhotoCraft Web v0.24.6.
// Stores the boot files, app glue, and split gzipped WASM parts (~33.2 MB total)
// in Cache Storage so repeat visits open directly from local disk without
// re-downloading and with persistent storage protection when available.

export const PC_SHELL_VERSION = "0.24.6-v1";
export const PC_SHELL_CACHE = `photocraft-${PC_SHELL_VERSION}`;
export const PC_PARTS_VERSION = "546203b0e836c332";
export const PC_PARTS_CACHE = `photocraft-parts-${PC_PARTS_VERSION}`;

export const PC_TOTAL_PARTS_BYTES = 34846124;
export const PC_UNCOMPRESSED_BYTES = 86378101;

export const PC_SHELL_FILES = [
  "./",
  "./index.html",
  "./cache.js",
  "./photocraft-web-boot-a84ceaca6ab37a7e.js",
  "./photocraft-web-boot-a84ceaca6ab37a7e_bg.wasm",
  "./snippets/eframe-d31a8450ea12dfc1/inline0.js",
  "./app/parts.txt",
  "./app/photocraft-web.js",
];

export const PC_PART_FILES = [
  "./app/photocraft-web-546203b0e836c332.part-aa",
  "./app/photocraft-web-546203b0e836c332.part-ab",
];

export const PC_PART_SIZES = {
  "./app/photocraft-web-546203b0e836c332.part-aa": 20971520,
  "./app/photocraft-web-546203b0e836c332.part-ab": 13874604,
};

const PC_BASE_URL = new URL("./", import.meta.url).href;

let inFlightInstall = null;

export function formatMB(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(mb >= 100 ? 0 : 1).replace(".", ",")} MB`;
}

export function isCacheStorageSupported() {
  return typeof self !== "undefined" && "caches" in self && self.caches !== null;
}

export async function requestPersistentStorage() {
  try {
    if (navigator.storage && typeof navigator.storage.persisted === "function") {
      if (await navigator.storage.persisted()) return true;
    }
    if (navigator.storage && typeof navigator.storage.persist === "function") {
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore storage API restrictions (e.g. private browsing).
  }
  return false;
}

async function getPersistedFlag() {
  try {
    if (navigator.storage && typeof navigator.storage.persisted === "function") {
      return await navigator.storage.persisted();
    }
  } catch {
    // Ignore.
  }
  return false;
}

async function getStorageEstimate() {
  try {
    if (navigator.storage && typeof navigator.storage.estimate === "function") {
      const est = await navigator.storage.estimate();
      return {
        quotaBytes: Number(est.quota) || 0,
        usageBytes: Number(est.usage) || 0,
      };
    }
  } catch {
    // Ignore.
  }
  return { quotaBytes: 0, usageBytes: 0 };
}

async function cleanupOldCaches() {
  if (!isCacheStorageSupported()) return;
  try {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith("photocraft-") && k !== PC_SHELL_CACHE && k !== PC_PARTS_CACHE)
        .map((k) => caches.delete(k))
    );
  } catch {
    // Non-fatal.
  }
}

export async function getCacheStatus() {
  if (!isCacheStorageSupported()) {
    return {
      supported: false,
      partsCached: false,
      partsCount: 0,
      partsTotal: PC_PART_FILES.length,
      partsBytes: 0,
      shellCached: false,
      shellCount: 0,
      shellTotal: PC_SHELL_FILES.length,
      persisted: false,
      quotaBytes: 0,
      usageBytes: 0,
    };
  }

  let partsCount = 0;
  let partsBytes = 0;
  let shellCount = 0;

  try {
    const partsCache = await caches.open(PC_PARTS_CACHE);
    for (const rel of PC_PART_FILES) {
      const hit = await partsCache.match(new URL(rel, PC_BASE_URL).href);
      if (hit && hit.ok) {
        partsCount += 1;
        partsBytes += Number(hit.headers.get("Content-Length")) || PC_PART_SIZES[rel] || 0;
      }
    }
  } catch {
    // Ignore read error.
  }

  try {
    const shellCache = await caches.open(PC_SHELL_CACHE);
    const hits = await Promise.all(
      PC_SHELL_FILES.map((rel) => shellCache.match(new URL(rel, PC_BASE_URL).href))
    );
    shellCount = hits.filter(Boolean).length;
  } catch {
    // Ignore read error.
  }

  const [persisted, estimate] = await Promise.all([getPersistedFlag(), getStorageEstimate()]);

  return {
    supported: true,
    partsCached: partsCount === PC_PART_FILES.length,
    partsCount,
    partsTotal: PC_PART_FILES.length,
    partsBytes,
    shellCached: shellCount === PC_SHELL_FILES.length,
    shellCount,
    shellTotal: PC_SHELL_FILES.length,
    persisted,
    quotaBytes: estimate.quotaBytes,
    usageBytes: estimate.usageBytes,
  };
}

async function cacheShellFiles(onProgress, force = false) {
  const cache = await caches.open(PC_SHELL_CACHE);
  let done = 0;
  for (const rel of PC_SHELL_FILES) {
    const absUrl = new URL(rel, PC_BASE_URL).href;
    try {
      const existing = !force ? await cache.match(absUrl) : null;
      if (!existing) {
        const res = await fetch(new Request(absUrl, { cache: "reload" }));
        if (res.ok && res.type === "basic") {
          await cache.put(absUrl, res.clone());
        }
      }
    } catch {
      // Continue caching remaining shell assets.
    }
    done += 1;
    onProgress?.({
      phase: "files",
      label: `Salvando arquivos do editor (${done}/${PC_SHELL_FILES.length})…`,
      percent: Math.round((done / PC_SHELL_FILES.length) * 14),
      receivedBytes: done,
      totalBytes: PC_SHELL_FILES.length,
    });
  }
}

async function fetchPartToBlob(absUrl, expectedBytes, baseReceived, onProgress) {
  const res = await fetch(absUrl, { cache: "no-store" });
  if (!res.ok || !res.body) {
    throw new Error(`Falha ao baixar parte do PhotoCraft (HTTP ${res.status}).`);
  }
  const reader = res.body.getReader();
  const chunks = [];
  let partReceived = 0;
  let lastReport = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value && value.byteLength) {
        chunks.push(value);
        partReceived += value.byteLength;
        const now = performance.now();
        const totalDone = baseReceived + partReceived;
        if (now - lastReport > 80 || partReceived >= expectedBytes) {
          lastReport = now;
          const ratio = Math.min(1, totalDone / Math.max(1, PC_TOTAL_PARTS_BYTES));
          onProgress?.({
            phase: "download",
            label: `Baixando PhotoCraft… ${formatMB(totalDone)} / ${formatMB(PC_TOTAL_PARTS_BYTES)}`,
            percent: Math.round(14 + ratio * 80),
            receivedBytes: totalDone,
            totalBytes: PC_TOTAL_PARTS_BYTES,
          });
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  const blob = new Blob(chunks, { type: "application/octet-stream" });
  chunks.length = 0;
  return blob;
}

export async function downloadAndCache({ onProgress, force = false } = {}) {
  if (!isCacheStorageSupported()) {
    throw new Error("Este navegador não suporta Cache Storage para salvar o PhotoCraft localmente.");
  }

  if (inFlightInstall) return inFlightInstall;

  inFlightInstall = (async () => {
    await requestPersistentStorage();
    await cacheShellFiles(onProgress, force);

    const partsCache = await caches.open(PC_PARTS_CACHE);
    let accumulated = 0;

    for (const rel of PC_PART_FILES) {
      const absUrl = new URL(rel, PC_BASE_URL).href;
      const expected = PC_PART_SIZES[rel] || 0;
      const existing = !force ? await partsCache.match(absUrl) : null;
      if (existing && existing.ok) {
        accumulated += Number(existing.headers.get("Content-Length")) || expected;
        continue;
      }

      let blob = await fetchPartToBlob(absUrl, expected, accumulated, onProgress);
      accumulated += blob.size;

      onProgress?.({
        phase: "saving",
        label: `Salvando parte na memória do navegador (${formatMB(accumulated)} / ${formatMB(PC_TOTAL_PARTS_BYTES)})…`,
        percent: Math.min(97, Math.round(14 + (accumulated / PC_TOTAL_PARTS_BYTES) * 82)),
      });

      const response = new Response(blob, {
        status: 200,
        headers: {
          "Content-Type": "application/octet-stream",
          "Content-Length": String(blob.size),
          "Cross-Origin-Resource-Policy": "same-origin",
          "Cache-Control": "public, max-age=31536000, immutable",
          "X-PC-Version": PC_PARTS_VERSION,
        },
      });
      await partsCache.put(absUrl, response);
      blob = null;
    }

    await cleanupOldCaches();
    const persisted = await requestPersistentStorage();
    const status = await getCacheStatus();
    status.persisted = status.persisted || persisted;

    onProgress?.({
      phase: "done",
      label: "PhotoCraft salvo no navegador. Próximas aberturas serão instantâneas.",
      percent: 100,
    });
    return status;
  })();

  try {
    return await inFlightInstall;
  } finally {
    inFlightInstall = null;
  }
}

export async function clearPhotoCraftCache() {
  if (!isCacheStorageSupported()) return getCacheStatus();
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((k) => k.startsWith("photocraft-"))
      .map((k) => caches.delete(k))
  );
  return getCacheStatus();
}

export async function matchCachedRequest(reqUrl) {
  if (!isCacheStorageSupported()) return null;
  try {
    const parsed = new URL(reqUrl, location.href);
    if (parsed.origin !== location.origin) return null;
    const isPart = /\/app\/photocraft-web-[a-f0-9]+\.part-[a-z]{2}$/.test(parsed.pathname);
    if (isPart) {
      const partsCache = await caches.open(PC_PARTS_CACHE);
      return (await partsCache.match(parsed.href)) || null;
    }
    if (parsed.href.startsWith(PC_BASE_URL)) {
      const shellCache = await caches.open(PC_SHELL_CACHE);
      return (await shellCache.match(parsed.href)) || null;
    }
  } catch {
    return null;
  }
  return null;
}

export async function storeFetchedAsset(reqUrl, response) {
  if (!isCacheStorageSupported() || !response || !response.ok) return;
  try {
    const parsed = new URL(reqUrl, location.href);
    if (parsed.origin !== location.origin || !parsed.href.startsWith(PC_BASE_URL)) return;
    const isPart = /\/app\/photocraft-web-[a-f0-9]+\.part-[a-z]{2}$/.test(parsed.pathname);
    const cacheName = isPart ? PC_PARTS_CACHE : PC_SHELL_CACHE;
    const cache = await caches.open(cacheName);
    await cache.put(parsed.href, response.clone());
  } catch {
    // Quota or private-mode errors are non-fatal.
  }
}
