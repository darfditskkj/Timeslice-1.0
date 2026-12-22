import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  config,
  ALLOWED_AUDIO_BITRATES,
  ALLOWED_AUDIO_FORMATS,
  ALLOWED_CONTAINERS,
  ALLOWED_VIDEO_QUALITIES,
  EXT_MIME
} from '../config/index.js';
import { createHttpError, translateYtDlpError } from '../utils/errors.js';
import { sanitizeFilenameStem } from '../utils/filename.js';
import { ensureDir, isUuidV4, resolveSafeChild, resolveSafeDirectEntry, safeRemove } from '../utils/fsSafe.js';
import { validateMediaUrl } from '../utils/urlValidator.js';
import { initCookies } from '../services/cookies.js';
import { repairVideoForSmoothPlayback } from '../services/ffmpeg.js';
import { sweepExpiredThumbnails } from '../services/thumbnailCache.js';
import { buildYtDlpFormatArgs, getCommonYtDlpArgs, resolveYtDlpRunner } from '../services/ytdlp.js';

const jobs = new Map();
const queue = [];
const probeRates = new Map();
const jobRates = new Map();

let activeCount = 0;
let sweeperTimer = null;

function enforceRateLimit(rateMap, clientIp, maxPerMin, errorMessage) {
  const key = String(clientIp || 'unknown').slice(0, 64);
  const now = Date.now();
  const windowMs = 60 * 1000;
  const fresh = (rateMap.get(key) || []).filter((ts) => now - ts < windowMs);
  if (fresh.length >= maxPerMin) {
    throw createHttpError(429, errorMessage);
  }
  fresh.push(now);
  rateMap.set(key, fresh);
}

function pruneRateMap(rateMap) {
  const now = Date.now();
  for (const [ip, list] of rateMap.entries()) {
    const fresh = list.filter((ts) => now - ts < 60 * 1000);
    if (fresh.length) rateMap.set(ip, fresh);
    else rateMap.delete(ip);
  }
}

export function checkProbeRateLimit(clientIp) {
  enforceRateLimit(
    probeRates,
    clientIp,
    config.limits.maxProbesPerMin,
    'Muitas consultas seguidas. Aguarde um minuto e tente novamente.'
  );
}

function checkJobRateLimit(clientIp) {
  enforceRateLimit(
    jobRates,
    clientIp,
    config.limits.maxJobsPerMin,
    'Muitos downloads solicitados em sequência. Aguarde um minuto e tente novamente.'
  );
}

function countActiveJobsForIp(clientIp) {
  let count = 0;
  for (const job of jobs.values()) {
    if (job.clientIp === clientIp && (job.status === 'pending' || job.status === 'processing')) {
      count++;
    }
  }
  return count;
}

function getQueuePosition(jobId) {
  const idx = queue.indexOf(jobId);
  return idx >= 0 ? idx + 1 : 0;
}

export function getQueueStats() {
  return {
    activeDownloads: activeCount,
    queuedDownloads: queue.length
  };
}

export function initDownloadManager() {
  ensureDir(config.dataDir);
  initCookies();

  // Remove stale download directories left over from previous runs
  try {
    for (const entry of fs.readdirSync(config.dataDir)) {
      if (entry === '.gitkeep') continue;
      const target = resolveSafeDirectEntry(config.dataDir, entry);
      if (target) safeRemove(target, config.dataDir);
    }
  } catch {
    // Ignore startup cleanup errors
  }

  if (sweeperTimer) clearInterval(sweeperTimer);
  sweeperTimer = setInterval(sweepExpired, 60 * 1000);
  if (typeof sweeperTimer.unref === 'function') sweeperTimer.unref();

  // Warm check runner without blocking server startup
  resolveYtDlpRunner().catch(() => {});
}

export function shutdownDownloadManager() {
  if (sweeperTimer) {
    clearInterval(sweeperTimer);
    sweeperTimer = null;
  }
  for (const job of jobs.values()) {
    job.cancelled = true;
    if (job.activeProc && !job.activeProc.killed) {
      try { job.activeProc.kill('SIGTERM'); } catch {}
    }
    safeRemove(job.dir, config.dataDir);
  }
  jobs.clear();
  queue.length = 0;
}

function sweepExpired() {
  sweepExpiredThumbnails();
  pruneRateMap(probeRates);
  pruneRateMap(jobRates);

  const now = Date.now();
  for (const [id, job] of jobs.entries()) {
    const age = now - job.updatedAt;
    const isTerminal = job.status === 'completed' || job.status === 'error' || job.status === 'cancelled';
    const expired = isTerminal && age > config.limits.jobTtlMs;
    const graceDone = Boolean(job.downloadedAt && now - job.downloadedAt > config.limits.downloadedGraceMs);
    if (expired || graceDone) {
      safeRemove(job.dir, config.dataDir);
      jobs.delete(id);
    }
  }
}

export function serializeJob(job) {
  return {
    jobId: job.id,
    platform: job.platform,
    platformLabel: job.platformLabel,
    mode: job.mode,
    status: job.status, // pending | processing | completed | error
    stage: job.stage,
    progress: Math.round(job.progress * 10) / 10,
    speed: job.speed,
    eta: job.eta,
    totalSizeText: job.totalSizeText,
    queuePosition: job.status === 'pending' ? getQueuePosition(job.id) : 0,
    outputSize: job.outputSize,
    downloadName: job.downloadName,
    downloadUrl: job.status === 'completed' ? `/api/download/jobs/${job.id}/file` : null,
    error: job.error
  };
}

export function getJob(id) {
  if (!isUuidV4(id)) return null;
  return jobs.get(id) || null;
}

export function markJobDownloaded(job) {
  if (!job) return;
  job.downloadedAt = Date.now();
  job.updatedAt = Date.now();
}

export function cancelJob(id) {
  const job = getJob(id);
  if (!job) return false;

  job.cancelled = true;
  job.status = 'cancelled';
  job.stage = 'Download cancelado';
  job.updatedAt = Date.now();

  const qIdx = queue.indexOf(id);
  if (qIdx >= 0) queue.splice(qIdx, 1);

  if (job.activeProc && !job.activeProc.killed) {
    const proc = job.activeProc;
    try { proc.kill('SIGTERM'); } catch {}
    const killTimer = setTimeout(() => {
      try { if (!proc.killed) proc.kill('SIGKILL'); } catch {}
    }, 1200);
    if (typeof killTimer.unref === 'function') killTimer.unref();
  }

  safeRemove(job.dir, config.dataDir);
  jobs.delete(id);
  return true;
}

export async function createDownloadJob(payload = {}, clientIp = 'unknown') {
  checkJobRateLimit(clientIp);
  const validated = await validateMediaUrl(payload.url);

  if (countActiveJobsForIp(clientIp) >= config.limits.maxActivePerIp) {
    throw createHttpError(429, 'Você já possui downloads em andamento. Aguarde concluir ou cancele um deles.');
  }
  if (queue.length >= config.limits.maxQueuedJobs) {
    throw createHttpError(429, 'A fila de downloads está cheia no momento. Tente novamente em instantes.');
  }

  const runner = await resolveYtDlpRunner();
  if (!runner) {
    throw createHttpError(503, 'Motor de download (yt-dlp) indisponível neste servidor.');
  }

  const mode = payload.mode === 'audio' ? 'audio' : 'video';
  const quality = ALLOWED_VIDEO_QUALITIES.has(String(payload.quality)) ? String(payload.quality) : 'best';
  const container = ALLOWED_CONTAINERS.has(String(payload.container)) ? String(payload.container) : 'mp4';
  const audioFormat = ALLOWED_AUDIO_FORMATS.has(String(payload.audioFormat)) ? String(payload.audioFormat) : 'mp3';
  const audioBitrate = ALLOWED_AUDIO_BITRATES.has(String(payload.audioBitrate)) ? String(payload.audioBitrate) : '192';

  const id = crypto.randomUUID();
  const dir = resolveSafeChild(config.dataDir, id);
  if (!dir) {
    throw createHttpError(500, 'Não foi possível preparar o diretório temporário.');
  }
  ensureDir(dir);

  const now = Date.now();
  const job = {
    id,
    dir,
    clientIp: String(clientIp || 'unknown').slice(0, 64),
    url: validated.url,
    platform: validated.platform,
    platformLabel: validated.platformLabel,
    title: typeof payload.title === 'string' && payload.title.trim() ? payload.title.trim().slice(0, 140) : '',
    mode,
    quality,
    container,
    audioFormat,
    audioBitrate,
    status: 'pending',
    stage: 'Na fila de download',
    progress: 0,
    speed: null,
    eta: null,
    totalSizeText: null,
    outputPath: null,
    outputSize: 0,
    outputMime: 'application/octet-stream',
    downloadName: null,
    error: null,
    activeProc: null,
    cancelled: false,
    downloadedAt: null,
    createdAt: now,
    updatedAt: now
  };

  jobs.set(id, job);
  queue.push(id);
  processQueue();

  return serializeJob(job);
}

function processQueue() {
  while (activeCount < config.limits.maxConcurrentDownloads && queue.length > 0) {
    const nextId = queue.shift();
    const job = jobs.get(nextId);
    if (!job || job.cancelled || job.status !== 'pending') continue;
    activeCount++;
    runJob(job)
      .catch(() => {})
      .finally(() => {
        activeCount = Math.max(0, activeCount - 1);
        processQueue();
      });
  }
}

function findFinishedFile(jobDir) {
  let entries;
  try {
    entries = fs.readdirSync(jobDir);
  } catch {
    return null;
  }

  const candidates = [];
  for (const name of entries) {
    if (name.endsWith('.part') || name.endsWith('.ytdl') || name.endsWith('.temp') || name.endsWith('.json')) {
      continue;
    }
    const full = resolveSafeChild(jobDir, name);
    if (!full) continue;
    let stat;
    try {
      stat = fs.statSync(full);
    } catch {
      continue;
    }
    if (stat.isFile() && stat.size > 0) {
      candidates.push({ name, full, size: stat.size, isFragment: /\.f\d{1,5}\.[^.]+$/i.test(name) });
    }
  }
  const merged = candidates.filter((c) => !c.isFragment);
  const pool = merged.length > 0 ? merged : candidates;
  pool.sort((a, b) => b.size - a.size);
  return pool[0] || null;
}

function handleProgressLine(job, rawLine) {
  const line = rawLine.trim();
  if (!line) return;

  if (line.startsWith('TSPROG|')) {
    const parts = line.split('|');
    const pctNum = parseFloat((parts[1] || '').replace('%', '').trim());
    if (Number.isFinite(pctNum)) {
      job.progress = Math.max(job.progress, Math.min(95, pctNum * 0.94));
    }
    const speed = (parts[2] || '').trim();
    const eta = (parts[3] || '').trim();
    const total = (parts[4] || '').trim();
    job.speed = speed && speed !== 'NA' && speed !== 'Unknown' ? speed : job.speed;
    job.eta = eta && eta !== 'NA' && eta !== 'Unknown' ? eta : null;
    job.totalSizeText = total && total !== 'NA' && total !== 'Unknown' ? total : job.totalSizeText;
    job.stage = job.mode === 'audio' ? 'Baixando faixa de áudio...' : 'Baixando vídeo...';
    job.status = 'processing';
    job.updatedAt = Date.now();
    return;
  }

  if (
    line.includes('[Merger]') ||
    line.includes('[ExtractAudio]') ||
    line.includes('[VideoConvertor]') ||
    line.includes('[Fixup')
  ) {
    job.status = 'processing';
    job.progress = Math.max(job.progress, 96);
    job.stage = job.mode === 'audio' ? 'Convertendo áudio com FFmpeg...' : 'Mesclando vídeo e áudio...';
    job.updatedAt = Date.now();
  }
}

async function runJob(job) {
  job.status = 'processing';
  job.stage = `Conectando a ${job.platformLabel}...`;
  job.progress = 1;
  job.updatedAt = Date.now();

  let runner;
  try {
    runner = await resolveYtDlpRunner();
    if (!runner) throw new Error('yt-dlp indisponível');
  } catch {
    safeRemove(job.dir, config.dataDir);
    job.status = 'error';
    job.stage = 'Falha no motor de download';
    job.error = 'Motor de download (yt-dlp) indisponível neste servidor.';
    job.updatedAt = Date.now();
    return;
  }

  const outputTemplate = path.join(job.dir, 'media_%(id)s.%(ext)s');
  const args = [
    ...runner.prefixArgs,
    ...getCommonYtDlpArgs(),
    '--newline',
    '--progress',
    '--progress-template', 'download:TSPROG|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s|%(progress._total_bytes_str)s',
    '--max-filesize', config.limits.maxFileSizeArg,
    '--match-filter', `duration <=? ${config.limits.maxDurationSec} & !is_live`,
    '--abort-on-unavailable-fragment',
    '--retries', '10',
    '--fragment-retries', '10',
    '--file-access-retries', '5',
    '--retry-sleep', 'fragment:linear=1::2',
    '--concurrent-fragments', '1',
    '--restrict-filenames',
    '--no-mtime',
    '--playlist-items', '1',
    '-o', outputTemplate,
    ...buildYtDlpFormatArgs(job),
    '--',
    job.url
  ];

  let stderrBuf = '';
  let diagBuf = '';
  let timedOut = false;

  const exitCode = await new Promise((resolve) => {
    const proc = spawn(runner.command, args, {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    job.activeProc = proc;

    const timer = setTimeout(() => {
      timedOut = true;
      try { proc.kill('SIGKILL'); } catch {}
    }, config.limits.jobTimeoutMs);

    let remainder = '';
    proc.stdout.on('data', (chunk) => {
      remainder += chunk.toString('utf8');
      const lines = remainder.split(/\r?\n/);
      remainder = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim().startsWith('TSPROG|') && diagBuf.length < 16 * 1024) {
          diagBuf += `${line}\n`;
        }
        handleProgressLine(job, line);
      }
    });

    proc.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      if (stderrBuf.length < 32 * 1024) stderrBuf += text;
      for (const line of text.split(/\r?\n/)) {
        if (line.includes('TSPROG|')) handleProgressLine(job, line);
      }
    });

    proc.on('error', () => {
      clearTimeout(timer);
      if (job.activeProc === proc) job.activeProc = null;
      resolve(-1);
    });

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (remainder.trim()) {
        if (!remainder.trim().startsWith('TSPROG|') && diagBuf.length < 16 * 1024) {
          diagBuf += `${remainder}\n`;
        }
        handleProgressLine(job, remainder);
      }
      if (job.activeProc === proc) job.activeProc = null;
      resolve(code ?? -1);
    });
  });

  if (job.cancelled) {
    safeRemove(job.dir, config.dataDir);
    return;
  }

  if (timedOut) {
    safeRemove(job.dir, config.dataDir);
    job.status = 'error';
    job.stage = 'Tempo esgotado';
    job.error = 'O download ultrapassou o tempo máximo permitido e foi interrompido.';
    job.updatedAt = Date.now();
    return;
  }

  const combinedLog = `${stderrBuf}\n${diagBuf}`;
  if (exitCode !== 0) {
    safeRemove(job.dir, config.dataDir);
    job.status = 'error';
    job.stage = 'Falha no download';
    job.error = translateYtDlpError(combinedLog, job.platformLabel);
    job.updatedAt = Date.now();
    return;
  }

  const finished = findFinishedFile(job.dir);
  if (!finished) {
    safeRemove(job.dir, config.dataDir);
    job.status = 'error';
    job.stage = 'Arquivo não gerado';
    job.error = translateYtDlpError(combinedLog, job.platformLabel);
    job.updatedAt = Date.now();
    return;
  }

  if (finished.size > config.limits.maxFileSizeBytes) {
    safeRemove(job.dir, config.dataDir);
    job.status = 'error';
    job.stage = 'Limite excedido';
    job.error = 'O arquivo baixado excede o limite máximo permitido pelo servidor.';
    job.updatedAt = Date.now();
    return;
  }

  let finalFile = finished;
  if (job.mode === 'video' && !job.cancelled) {
    job.status = 'processing';
    job.progress = Math.max(job.progress, 97);
    job.stage = 'Sincronizando áudio e vídeo...';
    job.speed = null;
    job.eta = null;
    job.updatedAt = Date.now();
    try {
      const repaired = await repairVideoForSmoothPlayback(job, finished);
      if (repaired && repaired.size > 0 && repaired.size <= config.limits.maxFileSizeBytes) {
        finalFile = repaired;
      }
    } catch {
      // Keep original downloaded file if remux/repair is skipped
    }
  }

  if (job.cancelled) {
    safeRemove(job.dir, config.dataDir);
    return;
  }

  const ext = path.extname(finalFile.name).toLowerCase() || (job.mode === 'audio' ? `.${job.audioFormat}` : `.${job.container}`);
  const safeStem = sanitizeFilenameStem(job.title || path.basename(finalFile.name, ext));
  const suffix = job.mode === 'audio' ? '_audio' : '';

  job.outputPath = finalFile.full;
  job.outputSize = finalFile.size;
  job.outputMime = EXT_MIME[ext] || 'application/octet-stream';
  job.downloadName = `${safeStem}${suffix}${ext}`;
  job.progress = 100;
  job.status = 'completed';
  job.stage = 'Download pronto';
  job.speed = null;
  job.eta = null;
  job.updatedAt = Date.now();
}
