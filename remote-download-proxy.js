import crypto from 'crypto';
import { Readable } from 'stream';

const DEFAULT_REMOTE_API_URL = 'https://timeslice-api.onrender.com';

export const QUEUE_CONFIG = {
  MAX_ACTIVE_USERS: 5,
  MAX_WAITING_USERS: 50,
  SLOT_IDLE_MS: 2 * 60 * 1000,
  WAIT_IDLE_MS: 45 * 1000,
  WRAPPER_TTL_MS: 20 * 60 * 1000,
  CAPABILITIES_TIMEOUT_MS: 15 * 1000,
  REQUEST_TIMEOUT_MS: 55 * 1000,
  FILE_TIMEOUT_MS: 10 * 60 * 1000
};

const PLATFORM_LABELS = {
  youtube: 'YouTube',
  instagram: 'Instagram',
  twitter: 'Twitter / X'
};

// Active slots: clientId -> { lastSeen: number, activeJobs: Set<string> }
const activeSlots = new Map();
// FIFO waiting list: [{ clientId: string, joinedAt: number, lastSeen: number }]
const waitingQueue = [];
// Queued wrapper jobs waiting for a slot (or promoted to a real remote job)
const wrapperJobs = new Map();
// Reverse map: realJobId -> clientId
const jobOwners = new Map();

let sweeperTimer = null;

export function getRemoteApiBaseUrl() {
  const raw = (process.env.REMOTE_DOWNLOAD_API_URL || DEFAULT_REMOTE_API_URL).trim();
  const normalized = raw.replace(/\/+$/, '');
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
    }
  } catch {
    // Fall back to default
  }
  return DEFAULT_REMOTE_API_URL;
}

export function initRemoteDownloadProxy() {
  if (!sweeperTimer) {
    sweeperTimer = setInterval(() => {
      sweepQueue();
      void processWaitingQueue();
    }, 15 * 1000);
    if (typeof sweeperTimer.unref === 'function') sweeperTimer.unref();
  }
}

export function getClientKey(req) {
  const rawHeader = req.headers['x-queue-client-id'];
  if (typeof rawHeader === 'string') {
    const cleaned = rawHeader.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    if (cleaned.length >= 8) return `cid:${cleaned}`;
  }
  const ip = String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
  return `ip:${ip}`;
}

function unwrapData(payload) {
  if (payload && typeof payload === 'object' && !Array.isArray(payload) && payload.data && typeof payload.data === 'object') {
    return payload.data;
  }
  return payload;
}

function friendlyYtDlpError(rawMsg) {
  const msg = String(rawMsg || '').trim();
  if (!msg) return '';
  if (/height<=\s*best|Invalid filter specification/i.test(msg)) {
    return 'A API remota rejeitou o filtro de qualidade "Máxima". Selecione uma resolução (ex: 1080p ou 720p) e tente novamente.';
  }
  if (/sign in to confirm you['’]?re not a bot/i.test(msg)) {
    return 'O YouTube bloqueou o servidor da API remota no Render pedindo verificação/cookies. Configure YTDLP_COOKIES_BASE64 nas variáveis do Render ou conecte sua própria API abaixo.';
  }
  if (/instagram sent an empty media response|login required|requires login/i.test(msg)) {
    return 'O Instagram exigiu login/cookies na API remota do Render (ou o post é privado/indisponível). Configure YTDLP_COOKIES_BASE64 no Render ou tente outro link público.';
  }
  if (/http error 429|too many requests|rate[- ]limit/i.test(msg)) {
    return 'A plataforma limitou temporariamente as requisições do IP compartilhado do Render (HTTP 429). Aguarde alguns minutos, configure cookies (YTDLP_COOKIES_BASE64) no Render ou conecte sua própria API abaixo.';
  }
  if (/no video could be found in this tweet/i.test(msg)) {
    return 'Nenhum vídeo foi encontrado neste post do X / Twitter.';
  }
  if (/video unavailable|this video is unavailable|removed by the uploader/i.test(msg)) {
    return 'Este vídeo está indisponível ou foi removido.';
  }
  if (/private video|this video is private/i.test(msg)) {
    return 'Este vídeo é privado e não pode ser baixado.';
  }
  if (/age-restricted|confirm your age/i.test(msg)) {
    return 'Este vídeo tem restrição de idade e exige cookies configurados na API remota.';
  }
  return msg;
}

function normalizeOutboundJobPayload(payload) {
  const src = payload && typeof payload === 'object' ? payload : {};
  const copy = { ...src };
  if (copy.mode !== 'audio') {
    const q = String(copy.quality || '').trim().toLowerCase();
    if (!q || q === 'best' || q === 'max' || !/^\d{3,4}$/.test(q)) {
      copy.quality = '2160';
    } else {
      copy.quality = q;
    }
  }
  return copy;
}

function extractErrorMessage(payload, fallback) {
  if (!payload || typeof payload !== 'object') return fallback;
  if (typeof payload.error === 'string' && payload.error.trim()) return friendlyYtDlpError(payload.error);
  if (payload.error && typeof payload.error === 'object' && typeof payload.error.message === 'string' && payload.error.message.trim()) {
    return friendlyYtDlpError(payload.error.message);
  }
  if (typeof payload.message === 'string' && payload.message.trim()) return friendlyYtDlpError(payload.message);
  return fallback;
}

function normalizePlatforms(platforms) {
  if (!Array.isArray(platforms)) {
    return [
      { id: 'youtube', label: 'YouTube' },
      { id: 'instagram', label: 'Instagram' },
      { id: 'twitter', label: 'Twitter / X' }
    ];
  }
  return platforms.map((item) => {
    if (typeof item === 'string') {
      const id = item.toLowerCase();
      return { id, label: PLATFORM_LABELS[id] || item };
    }
    if (item && typeof item === 'object') {
      const id = String(item.id || '').toLowerCase();
      return { id, label: item.label || PLATFORM_LABELS[id] || id };
    }
    return null;
  }).filter(Boolean);
}

function rewriteThumbUrl(raw) {
  if (typeof raw !== 'string') return null;
  const m = raw.match(/\/api\/download\/thumb\/([a-f0-9]{16,64})$/i);
  if (m) return `/api/remote-download/thumb/${m[1]}`;
  return raw;
}

function rewriteJobDownloadUrl(rawUrl, jobId) {
  if (typeof rawUrl === 'string') {
    const m = rawUrl.match(/\/api\/download\/jobs\/([a-zA-Z0-9-]+)\/file$/);
    if (m) return `/api/remote-download/jobs/${m[1]}/file`;
  }
  if (jobId) {
    return `/api/remote-download/jobs/${encodeURIComponent(jobId)}/file`;
  }
  return null;
}

function normalizeJobPayload(raw, overrideJobId = null) {
  const data = unwrapData(raw);
  if (!data || typeof data !== 'object') return null;

  const jobId = overrideJobId || data.jobId || data.id || null;
  const rawStatus = String(data.status || 'queued').toLowerCase();
  let status = rawStatus;
  if (rawStatus === 'pending') status = 'queued';
  else if (rawStatus === 'done') status = 'completed';
  else if (rawStatus === 'failed') status = 'error';
  else if (rawStatus === 'canceled') status = 'cancelled';

  const progress = Number.isFinite(Number(data.progress)) ? Number(data.progress) : (status === 'completed' ? 100 : 0);
  const downloadUrl = status === 'completed' ? rewriteJobDownloadUrl(data.downloadUrl, jobId) : null;

  return {
    jobId,
    id: jobId,
    platform: data.platform || null,
    platformLabel: data.platformLabel || PLATFORM_LABELS[String(data.platform || '').toLowerCase()] || null,
    mode: data.mode || null,
    status,
    stage: data.stage || (status === 'completed' ? 'Download pronto' : status === 'queued' ? 'Na fila da API remota...' : 'Processando...'),
    progress,
    speed: data.speed || null,
    eta: data.eta || null,
    totalSizeText: data.totalSizeText || null,
    queuePosition: Number.isFinite(Number(data.queuePosition)) ? Number(data.queuePosition) : 0,
    outputSize: Number.isFinite(Number(data.outputSize)) ? Number(data.outputSize) : 0,
    downloadName: data.downloadName || null,
    downloadUrl,
    error: data.error
      ? friendlyYtDlpError(typeof data.error === 'string' ? data.error : data.error.message || 'Falha no download.')
      : null
  };
}

function getWaitingPosition(clientId) {
  const idx = waitingQueue.findIndex((entry) => entry.clientId === clientId);
  return idx >= 0 ? idx + 1 : 0;
}

function touchWaitingEntry(clientId) {
  const entry = waitingQueue.find((item) => item.clientId === clientId);
  if (entry) entry.lastSeen = Date.now();
}

function ensureSlotOrQueue(clientId, { enqueueIfFull = false } = {}) {
  sweepQueue();
  const now = Date.now();

  if (activeSlots.has(clientId)) {
    activeSlots.get(clientId).lastSeen = now;
    return { allowed: true, position: 0 };
  }

  if (activeSlots.size < QUEUE_CONFIG.MAX_ACTIVE_USERS && waitingQueue.length === 0) {
    activeSlots.set(clientId, { lastSeen: now, activeJobs: new Set() });
    return { allowed: true, position: 0 };
  }

  const existingPos = getWaitingPosition(clientId);
  if (existingPos > 0) {
    touchWaitingEntry(clientId);
    return { allowed: false, position: existingPos };
  }

  if (enqueueIfFull) {
    if (waitingQueue.length >= QUEUE_CONFIG.MAX_WAITING_USERS) {
      throw Object.assign(
        new Error('A fila compartilhada está cheia no momento. Aguarde alguns instantes ou conecte sua própria API remota sem fila.'),
        { status: 429 }
      );
    }
    waitingQueue.push({ clientId, joinedAt: now, lastSeen: now });
    return { allowed: false, position: waitingQueue.length };
  }

  return { allowed: false, position: waitingQueue.length + 1 };
}

function releaseJobFromSlot(jobId) {
  const owner = jobOwners.get(jobId);
  if (!owner) return;
  jobOwners.delete(jobId);
  const slot = activeSlots.get(owner);
  if (!slot) return;
  slot.activeJobs.delete(jobId);
  slot.lastSeen = Date.now();
  if (slot.activeJobs.size === 0) {
    activeSlots.delete(owner);
    void processWaitingQueue();
  }
}

function sweepQueue() {
  const now = Date.now();

  // Drop stale waiting users
  for (let i = waitingQueue.length - 1; i >= 0; i--) {
    const entry = waitingQueue[i];
    if (now - entry.lastSeen > QUEUE_CONFIG.WAIT_IDLE_MS) {
      waitingQueue.splice(i, 1);
    }
  }

  // Drop idle active slots with no recent activity
  for (const [cid, slot] of activeSlots.entries()) {
    const maxIdle = slot.activeJobs.size > 0 ? QUEUE_CONFIG.SLOT_IDLE_MS * 3 : QUEUE_CONFIG.SLOT_IDLE_MS;
    if (now - slot.lastSeen > maxIdle) {
      for (const jid of slot.activeJobs) jobOwners.delete(jid);
      activeSlots.delete(cid);
    }
  }

  // Drop expired queued wrapper jobs
  for (const [wid, wrap] of wrapperJobs.entries()) {
    if (now - wrap.updatedAt > QUEUE_CONFIG.WRAPPER_TTL_MS) {
      wrapperJobs.delete(wid);
      const qIdx = waitingQueue.findIndex((entry) => entry.clientId === wrap.clientId);
      if (qIdx >= 0) waitingQueue.splice(qIdx, 1);
    }
  }
}

export function getSharedQueueStats(clientId = null) {
  sweepQueue();
  const pos = clientId ? getWaitingPosition(clientId) : 0;
  return {
    queueActive: activeSlots.size,
    queueMax: QUEUE_CONFIG.MAX_ACTIVE_USERS,
    queueWaiting: waitingQueue.length,
    queuePosition: pos,
    hasActiveSlot: clientId ? activeSlots.has(clientId) : false
  };
}

async function fetchRemoteJson(remotePath, { method = 'GET', body = null, timeoutMs = QUEUE_CONFIG.REQUEST_TIMEOUT_MS } = {}) {
  const baseUrl = getRemoteApiBaseUrl();
  const url = `${baseUrl}${remotePath}`;
  const headers = { Accept: 'application/json' };
  const opts = {
    method,
    headers,
    signal: AbortSignal.timeout(timeoutMs)
  };
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(url, opts);
  } catch (err) {
    const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    throw Object.assign(
      new Error(
        isTimeout
          ? 'A API remota padrão está acordando ou demorou para responder. Tente novamente em alguns segundos (ou conecte sua própria API abaixo para não ter fila).'
          : 'Não foi possível alcançar a API remota padrão agora. Tente novamente em instantes.'
      ),
      { status: 504 }
    );
  }

  const rawText = await res.text();
  let parsed = null;
  try {
    parsed = rawText ? JSON.parse(rawText) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    const msg = extractErrorMessage(parsed, `Erro na API remota (HTTP ${res.status}).`);
    throw Object.assign(new Error(msg), { status: res.status });
  }

  return { res, parsed, unwrapped: unwrapData(parsed) };
}

async function processWaitingQueue() {
  sweepQueue();
  while (activeSlots.size < QUEUE_CONFIG.MAX_ACTIVE_USERS && waitingQueue.length > 0) {
    const next = waitingQueue.shift();
    if (!next) break;
    if (activeSlots.has(next.clientId)) continue;

    // Find oldest pending wrapper job for this client
    let pendingWrapper = null;
    for (const wrap of wrapperJobs.values()) {
      if (wrap.clientId === next.clientId && wrap.status === 'waiting') {
        pendingWrapper = wrap;
        break;
      }
    }

    if (!pendingWrapper) {
      continue;
    }

    const slot = { lastSeen: Date.now(), activeJobs: new Set([pendingWrapper.id]) };
    activeSlots.set(next.clientId, slot);
    pendingWrapper.status = 'starting';
    pendingWrapper.updatedAt = Date.now();

    try {
      const { parsed } = await fetchRemoteJson('/api/download/jobs', {
        method: 'POST',
        body: normalizeOutboundJobPayload(pendingWrapper.payload),
        timeoutMs: QUEUE_CONFIG.REQUEST_TIMEOUT_MS
      });
      const normalized = normalizeJobPayload(parsed);
      if (!normalized || !normalized.jobId) {
        throw new Error('A API remota não retornou o ID do download.');
      }
      pendingWrapper.realJobId = normalized.jobId;
      pendingWrapper.status = 'promoted';
      pendingWrapper.updatedAt = Date.now();

      slot.activeJobs.delete(pendingWrapper.id);
      slot.activeJobs.add(normalized.jobId);
      jobOwners.set(normalized.jobId, next.clientId);
    } catch (err) {
      pendingWrapper.status = 'error';
      pendingWrapper.error = err.message || 'Erro ao iniciar download na API remota.';
      pendingWrapper.updatedAt = Date.now();
      slot.activeJobs.delete(pendingWrapper.id);
      if (slot.activeJobs.size === 0) activeSlots.delete(next.clientId);
    }
  }
}

export async function handleRemoteCapabilities(req, res) {
  const clientId = getClientKey(req);
  const queueStats = getSharedQueueStats(clientId);

  try {
    const { unwrapped } = await fetchRemoteJson('/api/download/capabilities', {
      timeoutMs: QUEUE_CONFIG.CAPABILITIES_TIMEOUT_MS
    });
    const caps = unwrapped && typeof unwrapped === 'object' ? unwrapped : {};
    return res.json({
      platforms: normalizePlatforms(caps.platforms),
      engineReady: caps.engineReady !== false,
      engineVersion: caps.engineVersion || null,
      cookiesConfigured: Boolean(caps.cookiesConfigured),
      limits: caps.limits || {
        maxFileSizeBytes: 500 * 1024 * 1024,
        maxDurationSec: 3 * 3600,
        maxConcurrent: QUEUE_CONFIG.MAX_ACTIVE_USERS
      },
      apiUrlConfigured: true,
      apiLabel: 'API padrão (Render)',
      waking: false,
      ...queueStats
    });
  } catch (err) {
    return res.json({
      platforms: normalizePlatforms(null),
      engineReady: false,
      engineVersion: null,
      cookiesConfigured: false,
      limits: {
        maxFileSizeBytes: 500 * 1024 * 1024,
        maxDurationSec: 3 * 3600,
        maxConcurrent: QUEUE_CONFIG.MAX_ACTIVE_USERS
      },
      apiUrlConfigured: true,
      apiLabel: 'API padrão (Render)',
      waking: true,
      warning: err.message,
      ...queueStats
    });
  }
}

export function handleQueueStatus(req, res) {
  const clientId = getClientKey(req);
  return res.json(getSharedQueueStats(clientId));
}

export async function handleRemoteProbe(req, res) {
  const clientId = getClientKey(req);
  const slotCheck = ensureSlotOrQueue(clientId, { enqueueIfFull: false });
  if (!slotCheck.allowed) {
    const stats = getSharedQueueStats(clientId);
    return res.status(429).json({
      error: `Fila compartilhada cheia (${stats.queueActive}/${stats.queueMax} pessoas usando agora). Aguarde um instante ou conecte sua própria API abaixo para usar sem fila.`,
      ...stats
    });
  }

  try {
    const rawUrl = req.body && typeof req.body.url === 'string' ? req.body.url : '';
    const { unwrapped } = await fetchRemoteJson('/api/download/probe', {
      method: 'POST',
      body: { url: rawUrl },
      timeoutMs: QUEUE_CONFIG.REQUEST_TIMEOUT_MS
    });

    if (!unwrapped || typeof unwrapped !== 'object') {
      throw Object.assign(new Error('Resposta inesperada da API remota ao analisar o link.'), { status: 502 });
    }

    const slot = activeSlots.get(clientId);
    if (slot) slot.lastSeen = Date.now();

    return res.json({
      ...unwrapped,
      durationSec: Number.isFinite(Number(unwrapped.durationSec)) ? Number(unwrapped.durationSec) : (Number.isFinite(Number(unwrapped.duration)) ? Number(unwrapped.duration) : null),
      thumbnailUrl: rewriteThumbUrl(unwrapped.thumbnailUrl),
      ...getSharedQueueStats(clientId)
    });
  } catch (err) {
    const slot = activeSlots.get(clientId);
    if (slot && slot.activeJobs.size === 0) {
      activeSlots.delete(clientId);
      void processWaitingQueue();
    }
    return res.status(err.status || 502).json({ error: err.message || 'Erro ao analisar o link na API remota.' });
  }
}

export async function handleRemoteThumb(req, res) {
  const token = String(req.params.token || '');
  if (!/^[a-f0-9]{16,64}$/i.test(token)) {
    return res.status(404).end();
  }
  const remoteUrl = `${getRemoteApiBaseUrl()}/api/download/thumb/${token}`;
  try {
    const upstream = await fetch(remoteUrl, { signal: AbortSignal.timeout(15000) });
    if (!upstream.ok) return res.status(upstream.status).end();
    const ct = upstream.headers.get('content-type') || 'image/jpeg';
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', ct);
    res.setHeader('Content-Length', String(buf.length));
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.end(buf);
  } catch {
    return res.status(502).end();
  }
}

export async function handleRemoteCreateJob(req, res) {
  const clientId = getClientKey(req);
  const payload = req.body && typeof req.body === 'object' ? req.body : {};

  let slotCheck;
  try {
    slotCheck = ensureSlotOrQueue(clientId, { enqueueIfFull: true });
  } catch (err) {
    return res.status(err.status || 429).json({ error: err.message });
  }

  if (!slotCheck.allowed) {
    const wrapperId = `q-${crypto.randomUUID()}`;
    const now = Date.now();
    wrapperJobs.set(wrapperId, {
      id: wrapperId,
      clientId,
      payload,
      status: 'waiting',
      realJobId: null,
      error: null,
      createdAt: now,
      updatedAt: now
    });
    const stats = getSharedQueueStats(clientId);
    return res.status(202).json({
      jobId: wrapperId,
      id: wrapperId,
      status: 'queued',
      stage: `Na fila compartilhada (#${slotCheck.position} — até ${QUEUE_CONFIG.MAX_ACTIVE_USERS} pessoas por vez)`,
      progress: 0,
      queuePosition: slotCheck.position,
      ...stats
    });
  }

  try {
    const { parsed } = await fetchRemoteJson('/api/download/jobs', {
      method: 'POST',
      body: normalizeOutboundJobPayload(payload),
      timeoutMs: QUEUE_CONFIG.REQUEST_TIMEOUT_MS
    });
    const normalized = normalizeJobPayload(parsed);
    if (!normalized || !normalized.jobId) {
      throw Object.assign(new Error('A API remota não retornou o ID do download.'), { status: 502 });
    }

    const slot = activeSlots.get(clientId);
    if (slot) {
      slot.lastSeen = Date.now();
      slot.activeJobs.add(normalized.jobId);
    }
    jobOwners.set(normalized.jobId, clientId);

    return res.status(201).json({
      ...normalized,
      ...getSharedQueueStats(clientId)
    });
  } catch (err) {
    const slot = activeSlots.get(clientId);
    if (slot && slot.activeJobs.size === 0) {
      activeSlots.delete(clientId);
      void processWaitingQueue();
    }
    return res.status(err.status || 502).json({ error: err.message || 'Não foi possível iniciar o download na API remota.' });
  }
}

export async function handleRemoteGetJob(req, res) {
  const clientId = getClientKey(req);
  const id = String(req.params.id || '');
  if (!id || !/^(?:q-)?[a-zA-Z0-9-]{8,64}$/.test(id)) {
    return res.status(400).json({ error: 'ID de download inválido.' });
  }

  // Handle queued wrapper job
  if (id.startsWith('q-')) {
    const wrap = wrapperJobs.get(id);
    if (!wrap) {
      return res.status(404).json({ error: 'Download na fila não encontrado ou expirado.' });
    }
    wrap.updatedAt = Date.now();
    touchWaitingEntry(wrap.clientId);
    if (wrap.status === 'waiting') {
      const pos = getWaitingPosition(wrap.clientId);
      const stats = getSharedQueueStats(clientId);
      return res.json({
        jobId: id,
        id,
        status: 'queued',
        stage: `Na fila compartilhada (#${Math.max(1, pos)} — até ${QUEUE_CONFIG.MAX_ACTIVE_USERS} pessoas por vez)`,
        progress: 0,
        queuePosition: Math.max(1, pos),
        ...stats
      });
    }
    if (wrap.status === 'starting') {
      return res.json({
        jobId: id,
        id,
        status: 'queued',
        stage: 'Sua vez chegou! Iniciando na API remota...',
        progress: 2,
        queuePosition: 0,
        ...getSharedQueueStats(clientId)
      });
    }
    if (wrap.status === 'error') {
      wrapperJobs.delete(id);
      return res.json({
        jobId: id,
        id,
        status: 'error',
        stage: 'Falha ao iniciar',
        progress: 0,
        error: wrap.error || 'Erro ao iniciar download na API remota.',
        ...getSharedQueueStats(clientId)
      });
    }
    if (wrap.status === 'promoted' && wrap.realJobId) {
      return proxyRealJobStatus(wrap.realJobId, clientId, res, id);
    }
  }

  return proxyRealJobStatus(id, clientId, res, null);
}

async function proxyRealJobStatus(realJobId, clientId, res, wrapperId) {
  const slot = activeSlots.get(jobOwners.get(realJobId) || clientId);
  if (slot) slot.lastSeen = Date.now();

  try {
    const { parsed } = await fetchRemoteJson(`/api/download/jobs/${encodeURIComponent(realJobId)}`, {
      timeoutMs: QUEUE_CONFIG.CAPABILITIES_TIMEOUT_MS
    });
    const normalized = normalizeJobPayload(parsed, realJobId);
    if (!normalized) {
      throw Object.assign(new Error('Resposta inválida ao consultar status do download.'), { status: 502 });
    }
    if (wrapperId) {
      normalized.jobId = wrapperId;
      normalized.id = wrapperId;
    }

    if (normalized.status === 'completed' || normalized.status === 'error' || normalized.status === 'cancelled') {
      releaseJobFromSlot(realJobId);
      if (wrapperId && (normalized.status === 'error' || normalized.status === 'cancelled')) {
        wrapperJobs.delete(wrapperId);
      }
    }

    return res.json({
      ...normalized,
      ...getSharedQueueStats(clientId)
    });
  } catch (err) {
    if (err.status === 404) {
      releaseJobFromSlot(realJobId);
      if (wrapperId) wrapperJobs.delete(wrapperId);
    }
    return res.status(err.status || 502).json({ error: err.message || 'Erro ao consultar progresso na API remota.' });
  }
}

export async function handleRemoteJobFile(req, res) {
  const rawId = String(req.params.id || '');
  let targetId = rawId;
  if (rawId.startsWith('q-')) {
    const wrap = wrapperJobs.get(rawId);
    if (wrap && wrap.realJobId) targetId = wrap.realJobId;
    else return res.status(404).json({ error: 'Arquivo não disponível ou expirado.' });
  }
  if (!/^[a-zA-Z0-9-]{8,64}$/.test(targetId)) {
    return res.status(400).json({ error: 'ID de arquivo inválido.' });
  }

  const remoteUrl = `${getRemoteApiBaseUrl()}/api/download/jobs/${encodeURIComponent(targetId)}/file`;
  try {
    const upstream = await fetch(remoteUrl, {
      signal: AbortSignal.timeout(QUEUE_CONFIG.FILE_TIMEOUT_MS)
    });
    if (!upstream.ok || !upstream.body) {
      return res.status(upstream.status || 404).json({ error: 'Arquivo não disponível ou expirado na API remota.' });
    }

    const ct = upstream.headers.get('content-type') || 'application/octet-stream';
    const cl = upstream.headers.get('content-length');
    const cd = upstream.headers.get('content-disposition');
    res.setHeader('Content-Type', ct);
    if (cl) res.setHeader('Content-Length', cl);
    if (cd) res.setHeader('Content-Disposition', cd);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

    const nodeStream = Readable.fromWeb(upstream.body);
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.end();
    });
    res.on('close', () => {
      if (!nodeStream.destroyed) nodeStream.destroy();
    });
    return nodeStream.pipe(res);
  } catch {
    if (!res.headersSent) {
      return res.status(502).json({ error: 'Erro ao baixar o arquivo da API remota.' });
    }
    return res.end();
  }
}

export async function handleRemoteCancelJob(req, res) {
  const id = String(req.params.id || '');
  if (!id || !/^(?:q-)?[a-zA-Z0-9-]{8,64}$/.test(id)) {
    return res.json({ removed: false });
  }

  if (id.startsWith('q-')) {
    const wrap = wrapperJobs.get(id);
    if (!wrap) return res.json({ removed: false });
    wrapperJobs.delete(id);
    const qIdx = waitingQueue.findIndex((entry) => entry.clientId === wrap.clientId);
    if (qIdx >= 0) waitingQueue.splice(qIdx, 1);

    if (wrap.realJobId) {
      releaseJobFromSlot(wrap.realJobId);
      fetch(`${getRemoteApiBaseUrl()}/api/download/jobs/${encodeURIComponent(wrap.realJobId)}`, {
        method: 'DELETE',
        signal: AbortSignal.timeout(8000)
      }).catch(() => {});
    }
    void processWaitingQueue();
    return res.json({ removed: true });
  }

  releaseJobFromSlot(id);
  try {
    await fetch(`${getRemoteApiBaseUrl()}/api/download/jobs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      signal: AbortSignal.timeout(8000)
    });
  } catch {
    // Best-effort cancellation on upstream API
  }
  return res.json({ removed: true });
}
