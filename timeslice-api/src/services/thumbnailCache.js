import crypto from 'crypto';
import { config } from '../config/index.js';
import { isHexToken32 } from '../utils/fsSafe.js';
import { assertThumbnailDnsSafe } from '../utils/urlValidator.js';

const thumbCache = new Map();

export function sweepExpiredThumbnails() {
  const now = Date.now();
  for (const [token, entry] of thumbCache.entries()) {
    if (now > entry.expiresAt) {
      thumbCache.delete(token);
    }
  }
}

export async function cacheThumbnail(rawUrl) {
  let currentUrl = await assertThumbnailDnsSafe(rawUrl);
  if (!currentUrl) return null;

  try {
    let res = null;
    for (let redirects = 0; redirects < 3; redirects++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        res = await fetch(currentUrl, {
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'User-Agent': 'TimeSliceAPI/1.0' }
        });
      } finally {
        clearTimeout(timer);
      }

      if (res.status >= 300 && res.status < 400) {
        const nextLoc = res.headers.get('location');
        if (!nextLoc) return null;
        const resolvedNext = new URL(nextLoc, currentUrl).href;
        const checked = await assertThumbnailDnsSafe(resolvedNext);
        if (!checked) return null;
        currentUrl = checked;
        continue;
      }
      break;
    }

    if (!res || !res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
    if (!ct.startsWith('image/') || ct === 'image/svg+xml') return null;

    const lenHeader = Number(res.headers.get('content-length'));
    if (Number.isFinite(lenHeader) && lenHeader > config.limits.maxThumbBytes) return null;

    const reader = res.body ? res.body.getReader() : null;
    let buffer;
    if (reader) {
      const chunks = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > config.limits.maxThumbBytes) {
          try { await reader.cancel(); } catch {}
          return null;
        }
        chunks.push(Buffer.from(value));
      }
      buffer = Buffer.concat(chunks);
    } else {
      const ab = await res.arrayBuffer();
      if (ab.byteLength > config.limits.maxThumbBytes) return null;
      buffer = Buffer.from(ab);
    }

    if (!buffer.length) return null;

    if (thumbCache.size >= config.limits.maxThumbEntries) {
      const firstKey = thumbCache.keys().next().value;
      if (firstKey) thumbCache.delete(firstKey);
    }

    const token = crypto.randomBytes(16).toString('hex');
    thumbCache.set(token, {
      buffer,
      contentType: ct,
      expiresAt: Date.now() + config.limits.thumbTtlMs
    });
    return `/api/download/thumb/${token}`;
  } catch {
    return null;
  }
}

export function getCachedThumbnail(token) {
  if (!isHexToken32(token)) return null;
  const entry = thumbCache.get(token);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    thumbCache.delete(token);
    return null;
  }
  return entry;
}
