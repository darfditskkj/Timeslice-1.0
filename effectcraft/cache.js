// Persistent browser cache manager for EffectCraft Web v0.27.0.
// Stores the already-decompressed WebAssembly module in Cache Storage so it can
// be stream-compiled directly from disk on every launch without re-downloading
// or decompressing 100 MB into RAM again (leaving more memory for heavy projects).

export const EC_SHELL_VERSION = "ec95d7f5e25e484c-gz2";
export const EC_SHELL_CACHE = `effectcraft-${EC_SHELL_VERSION}`;
export const EC_WASM_VERSION = "ec95d7f5e25e484c-gz1";
export const EC_WASM_CACHE = `effectcraft-wasm-${EC_WASM_VERSION}`;

export const EC_COMPRESSED_BYTES = 32692092;
export const EC_UNCOMPRESSED_BYTES = 105697454;

export const EC_SHELL_FILES = [
  "./",
  "./audio-worklet.js",
  "./cache.js",
  "./effectcraft_web.js",
  "./favicon.svg",
  "./icon-256.png",
  "./icon-512.png",
  "./index.html",
  "./manifest.webmanifest",
  "./snippets/effectcraft-web-211805cb72659440/js/host.js",
  "./snippets/eframe-d31a8450ea12dfc1/inline0.js",
  "./worker.js",
];

const EC_BASE_URL = new URL("./", import.meta.url).href;
const WASM_KEY_URL = new URL("effectcraft_web_bg.wasm", EC_BASE_URL).href;
const WASM_GZ_URL = new URL("effectcraft_web_bg.wasm.gz", EC_BASE_URL).href;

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
    // Some browsers deny or throw in private browsing.
  }
  return false;
}

async function getPersistedFlag() {
  try {
    if (navigator.storage && typeof navigator.storage.persisted === "function") {
      return await navigator.storage.persisted();
    }
  } catch {
    // Ignore storage API errors.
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
    // Ignore estimate errors.
  }
  return { quotaBytes: 0, usageBytes: 0 };
}

async function getValidCachedWasmResponse() {
  if (!isCacheStorageSupported()) return null;
  try {
    const cache = await caches.open(EC_WASM_CACHE);
    const hit = await cache.match(WASM_KEY_URL);
    if (!hit || !hit.ok) return null;
    const ver = hit.headers.get("X-EC-Cache-Version");
    if (ver && ver !== EC_WASM_VERSION) return null;
    return hit;
  } catch {
    return null;
  }
}

async function cleanupOldWasmCaches() {
  if (!isCacheStorageSupported()) return;
  try {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith("effectcraft-wasm-") && k !== EC_WASM_CACHE)
        .map((k) => caches.delete(k))
    );
  } catch {
    // Non-fatal cleanup error.
  }
}

async function cacheShellFiles(onProgress) {
  if (!isCacheStorageSupported()) return { count: 0, total: EC_SHELL_FILES.length };
  const cache = await caches.open(EC_SHELL_CACHE);
  let done = 0;
  for (const rel of EC_SHELL_FILES) {
    const absUrl = new URL(rel, EC_BASE_URL).href;
    try {
      const existing = await cache.match(absUrl);
      if (!existing) {
        const req = new Request(absUrl, { cache: "reload" });
        const res = await fetch(req);
        if (res.ok && res.type === "basic") {
          await cache.put(absUrl, res.clone());
        }
      }
    } catch {
      // Keep going if one optional asset fails temporarily.
    }
    done += 1;
    onProgress?.({
      phase: "files",
      label: `Salvando arquivos do editor (${done}/${EC_SHELL_FILES.length})…`,
      percent: Math.round((done / EC_SHELL_FILES.length) * 12),
      receivedBytes: done,
      totalBytes: EC_SHELL_FILES.length,
    });
  }
  return { count: done, total: EC_SHELL_FILES.length };
}

export async function getCacheStatus() {
  const supported = isCacheStorageSupported();
  if (!supported) {
    return {
      supported: false,
      wasmCached: false,
      wasmBytes: 0,
      shellCached: false,
      shellCount: 0,
      shellTotal: EC_SHELL_FILES.length,
      persisted: false,
      quotaBytes: 0,
      usageBytes: 0,
    };
  }

  let wasmCached = false;
  let wasmBytes = 0;
  let shellCount = 0;

  try {
    const hit = await getValidCachedWasmResponse();
    if (hit) {
      wasmCached = true;
      wasmBytes = Number(hit.headers.get("Content-Length")) || EC_UNCOMPRESSED_BYTES;
    }
  } catch {
    // Ignore read error.
  }

  try {
    const shellCache = await caches.open(EC_SHELL_CACHE);
    const checks = await Promise.all(
      EC_SHELL_FILES.map((rel) => shellCache.match(new URL(rel, EC_BASE_URL).href))
    );
    shellCount = checks.filter(Boolean).length;
  } catch {
    // Ignore read error.
  }

  const [persisted, estimate] = await Promise.all([getPersistedFlag(), getStorageEstimate()]);

  return {
    supported: true,
    wasmCached,
    wasmBytes,
    shellCached: shellCount === EC_SHELL_FILES.length,
    shellCount,
    shellTotal: EC_SHELL_FILES.length,
    persisted,
    quotaBytes: estimate.quotaBytes,
    usageBytes: estimate.usageBytes,
  };
}

async function readStreamToBlob(stream, { contentType, onChunk }) {
  const reader = stream.getReader();
  const chunks = [];
  let received = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value && value.byteLength) {
        chunks.push(value);
        received += value.byteLength;
        onChunk?.(received);
      }
    }
  } finally {
    reader.releaseLock();
  }
  const blob = new Blob(chunks, { type: contentType });
  chunks.length = 0;
  return blob;
}

async function fetchWasmBlob(onProgress) {
  // Prefer direct /effectcraft_web_bg.wasm (Express streams pre-gzipped bytes seamlessly).
  const wasmRes = await fetch(WASM_KEY_URL, { cache: "no-store" }).catch(() => null);
  if (wasmRes && wasmRes.ok && wasmRes.body) {
    const encoding = (wasmRes.headers.get("content-encoding") || "").toLowerCase();
    const expectedTotal = encoding.includes("gzip")
      ? EC_UNCOMPRESSED_BYTES
      : Number(wasmRes.headers.get("content-length")) || EC_UNCOMPRESSED_BYTES;

    const blob = await readStreamToBlob(wasmRes.body, {
      contentType: "application/wasm",
      onChunk: (received) => {
        const ratio = Math.min(1, received / Math.max(1, expectedTotal));
        onProgress?.({
          phase: "download",
          label: `Baixando motor do EffectCraft… ${formatMB(received)} / ~${formatMB(expectedTotal)}`,
          percent: Math.round(12 + ratio * 76),
          receivedBytes: received,
          totalBytes: expectedTotal,
        });
      },
    });
    return blob;
  }

  // Fallback for static hosts (e.g. GitHub Pages): download .wasm.gz and decompress once.
  const gzRes = await fetch(WASM_GZ_URL, { cache: "no-store" });
  if (!gzRes.ok || !gzRes.body) {
    throw new Error(`Não foi possível baixar o módulo do EffectCraft (HTTP ${gzRes.status}).`);
  }
  if (typeof DecompressionStream !== "function") {
    throw new Error(
      "Seu navegador não suporta DecompressionStream('gzip') para descompactar o EffectCraft nesta hospedagem estática."
    );
  }

  const totalCompressed = Number(gzRes.headers.get("content-length")) || EC_COMPRESSED_BYTES;
  let downloadedCompressed = 0;
  let lastReport = 0;

  const progressStream = new ReadableStream({
    async start(controller) {
      const reader = gzRes.body.getReader();
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) {
            controller.close();
            break;
          }
          if (value && value.byteLength) {
            downloadedCompressed += value.byteLength;
            const now = performance.now();
            if (now - lastReport > 80 || downloadedCompressed >= totalCompressed) {
              lastReport = now;
              const ratio = Math.min(1, downloadedCompressed / Math.max(1, totalCompressed));
              onProgress?.({
                phase: "decompress",
                label: `Baixando e descompactando… ${formatMB(downloadedCompressed)} / ${formatMB(totalCompressed)}`,
                percent: Math.round(12 + ratio * 76),
                receivedBytes: downloadedCompressed,
                totalBytes: totalCompressed,
              });
            }
            controller.enqueue(value);
          }
        }
      } catch (err) {
        controller.error(err);
      } finally {
        reader.releaseLock();
      }
    },
  });

  const decompressedStream = progressStream.pipeThrough(new DecompressionStream("gzip"));
  const blob = await readStreamToBlob(decompressedStream, {
    contentType: "application/wasm",
  });
  return blob;
}

async function storeWasmBlobInCache(blob) {
  const cache = await caches.open(EC_WASM_CACHE);
  const response = new Response(blob, {
    status: 200,
    headers: {
      "Content-Type": "application/wasm",
      "Content-Length": String(blob.size),
      "Cross-Origin-Resource-Policy": "same-origin",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-EC-Cache-Version": EC_WASM_VERSION,
    },
  });
  await cache.put(WASM_KEY_URL, response);
}

async function compileFromResponse(response) {
  try {
    return await WebAssembly.compileStreaming(response.clone());
  } catch {
    const bytes = await response.arrayBuffer();
    return await WebAssembly.compile(bytes);
  }
}

export async function downloadAndCache({ onProgress, force = false } = {}) {
  if (!isCacheStorageSupported()) {
    throw new Error("Este navegador não suporta Cache Storage para salvar o EffectCraft localmente.");
  }

  if (inFlightInstall) return inFlightInstall;

  inFlightInstall = (async () => {
    if (!force) {
      const existing = await getValidCachedWasmResponse();
      if (existing) {
        await cacheShellFiles();
        await requestPersistentStorage();
        const status = await getCacheStatus();
        onProgress?.({ phase: "done", label: "EffectCraft já está salvo no navegador.", percent: 100 });
        return status;
      }
    }

    // Request persistence early so the browser knows we plan to keep ~101 MB locally.
    await requestPersistentStorage();
    await cacheShellFiles(onProgress);

    let wasmBlob = await fetchWasmBlob(onProgress);
    onProgress?.({
      phase: "saving",
      label: `Salvando ${formatMB(wasmBlob.size)} na memória do navegador…`,
      percent: 92,
      receivedBytes: wasmBlob.size,
      totalBytes: wasmBlob.size,
    });

    await storeWasmBlobInCache(wasmBlob);
    wasmBlob = null;
    await cleanupOldWasmCaches();

    const persisted = await requestPersistentStorage();
    const status = await getCacheStatus();
    status.persisted = status.persisted || persisted;

    onProgress?.({
      phase: "done",
      label: "EffectCraft salvo no navegador. Próximas aberturas serão instantâneas.",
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

export async function compileWasmFromCacheOrFetch({ onProgress } = {}) {
  // Fast path: already saved locally -> stream-compile straight from disk (low peak RAM).
  const cachedRes = await getValidCachedWasmResponse();
  if (cachedRes) {
    onProgress?.({
      phase: "compile",
      label: "Abrindo da memória do navegador…",
      percent: 95,
      cached: true,
    });
    const module = await compileFromResponse(cachedRes);
    void cacheShellFiles().catch(() => {});
    return { module, fromCache: true, cacheSaved: true, cacheError: null };
  }

  // First-time load: download, decompress once, save persistently, then stream-compile from cache.
  if (isCacheStorageSupported()) {
    try {
      await downloadAndCache({ onProgress });
      const storedRes = await getValidCachedWasmResponse();
      if (storedRes) {
        onProgress?.({
          phase: "compile",
          label: "Preparando editor…",
          percent: 97,
          cached: false,
        });
        const module = await compileFromResponse(storedRes);
        return { module, fromCache: false, cacheSaved: true, cacheError: null };
      }
    } catch (err) {
      // If storage quota is full or blocked (e.g. private mode), still boot in RAM.
      console.warn("EffectCraft cache save skipped:", err);
      onProgress?.({
        phase: "download",
        label: "Armazenamento local indisponível. Carregando direto na memória…",
        percent: 50,
      });
      let fallbackBlob = await fetchWasmBlob(onProgress);
      const bytes = await fallbackBlob.arrayBuffer();
      fallbackBlob = null;
      const module = await WebAssembly.compile(bytes);
      return {
        module,
        fromCache: false,
        cacheSaved: false,
        cacheError: err && err.message ? err.message : String(err),
      };
    }
  }

  // Browser without Cache Storage API.
  let blob = await fetchWasmBlob(onProgress);
  const bytes = await blob.arrayBuffer();
  blob = null;
  const module = await WebAssembly.compile(bytes);
  return { module, fromCache: false, cacheSaved: false, cacheError: null };
}

export async function clearEffectCraftCache() {
  if (!isCacheStorageSupported()) return getCacheStatus();
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((k) => k.startsWith("effectcraft-") || k.startsWith("effectcraft-wasm-"))
      .map((k) => caches.delete(k))
  );
  return getCacheStatus();
}
