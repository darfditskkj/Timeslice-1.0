import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

const TEMP_ROOT = path.resolve(path.join(os.tmpdir(), 'timeslice-downloads'));
const BIN_DIR = path.resolve(path.join(os.tmpdir(), 'timeslice-bin'));
const MANAGED_YTDLP_PATH = path.join(BIN_DIR, 'yt-dlp');

const YTDLP_RELEASE_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp';
const YTDLP_SUMS_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS';

export const DOWNLOAD_LIMITS = {
  MAX_CONCURRENT_DOWNLOADS: 2,
  MAX_ACTIVE_PER_IP: 3,
  MAX_FILE_SIZE_BYTES: Math.floor(1.5 * 1024 * 1024 * 1024), // 1.5 GB
  MAX_FILE_SIZE_ARG: '1536M',
  MAX_DURATION_SEC: 3 * 3600, // 3 hours
  MAX_PROBES_PER_MIN: 15,
  PROBE_TIMEOUT_MS: 35 * 1000,
  JOB_TIMEOUT_MS: 10 * 60 * 1000,
  JOB_TTL_MS: 20 * 60 * 1000,
  DOWNLOADED_GRACE_MS: 2 * 60 * 1000,
  MAX_THUMB_BYTES: 2 * 1024 * 1024,
  THUMB_TTL_MS: 10 * 60 * 1000,
  MAX_THUMB_ENTRIES: 80
};

const PLATFORM_RULES = [
  {
    id: 'youtube',
    label: 'YouTube',
    hosts: ['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'youtube-nocookie.com']
  },
  {
    id: 'instagram',
    label: 'Instagram',
    hosts: ['instagram.com', 'm.instagram.com']
  },
  {
    id: 'twitter',
    label: 'Twitter / X',
    hosts: ['twitter.com', 'mobile.twitter.com', 'x.com', 'mobile.x.com']
  }
];

const THUMB_HOST_SUFFIXES = [
  'ytimg.com',
  'ggpht.com',
  'googleusercontent.com',
  'cdninstagram.com',
  'fbcdn.net',
  'twimg.com',
  'instagram.com'
];

const ALLOWED_VIDEO_QUALITIES = new Set(['best', '2160', '1440', '1080', '720', '480', '360']);
const ALLOWED_CONTAINERS = new Set(['mp4', 'mkv', 'webm']);
const ALLOWED_AUDIO_FORMATS = new Set(['mp3', 'm4a', 'wav', 'opus']);
const ALLOWED_AUDIO_BITRATES = new Set(['320', '256', '192', '128', '96']);

const EXT_MIME = {
  '.mp4': 'video/mp4',
  '.mkv': 'video/x-matroska',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.opus': 'audio/ogg; codecs=opus',
  '.ogg': 'audio/ogg'
};

const jobs = new Map();
const queue = [];
const probeRates = new Map();
const thumbCache = new Map();

let activeCount = 0;
let cachedRunner = null;
let bootstrapPromise = null;

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function resolveSafeTempPath(relName) {
  if (!relName || typeof relName !== 'string') return null;
  if (relName.includes('\0') || relName.includes('/') || relName.includes('\\')) return null;
  const target = path.resolve(TEMP_ROOT, relName);
  if (!target.startsWith(TEMP_ROOT + path.sep)) return null;
  return target;
}

function resolveSafeChild(baseDir, filename) {
  if (!filename || typeof filename !== 'string' || filename.includes('\0')) return null;
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, filename);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) return null;
  return resolvedTarget;
}

function safeRm(target) {
  try {
    if (target && fs.existsSync(target)) {
      fs.rmSync(target, { recursive: true, force: true });
    }
  } catch {
    // ignore cleanup error
  }
}

function isIpLiteral(host) {
  if (!host) return true;
  const cleaned = host.replace(/^\[|\]$/g, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(cleaned)) return true;
  if (cleaned.includes(':')) return true;
  return false;
}

function hostMatchesDomain(hostname, domain) {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

export function validateSupportedMediaUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    throw Object.assign(new Error('Informe um link válido.'), { status: 400 });
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw Object.assign(new Error('O link informado está vazio ou é grande demais.'), { status: 400 });
  }
  if (trimmed.startsWith('-') || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    throw Object.assign(new Error('O link contém caracteres inválidos.'), { status: 400 });
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw Object.assign(new Error('Formato de URL inválido. Cole um link completo começando com https://'), { status: 400 });
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw Object.assign(new Error('Apenas links HTTP e HTTPS são permitidos.'), { status: 400 });
  }
  if (parsed.username || parsed.password) {
    throw Object.assign(new Error('Links com credenciais embutidas não são permitidos.'), { status: 400 });
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw Object.assign(new Error('Porta não permitida neste link.'), { status: 400 });
  }

  const host = parsed.hostname.toLowerCase();
  if (isIpLiteral(host) || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw Object.assign(new Error('Este endereço não é suportado.'), { status: 400 });
  }

  for (const rule of PLATFORM_RULES) {
    if (rule.hosts.some((allowed) => hostMatchesDomain(host, allowed))) {
      return {
        url: parsed.href,
        platform: rule.id,
        platformLabel: rule.label,
        hostname: host
      };
    }
  }

  throw Object.assign(
    new Error('Plataforma não suportada. Use links do YouTube, Instagram ou Twitter / X.'),
    { status: 400 }
  );
}

function isAllowedThumbUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.port && parsed.port !== '443') return null;
  const host = parsed.hostname.toLowerCase();
  if (isIpLiteral(host) || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return null;
  }
  if (!THUMB_HOST_SUFFIXES.some((suffix) => hostMatchesDomain(host, suffix))) {
    return null;
  }
  return parsed.href;
}

async function cacheThumbnail(rawUrl) {
  const safeUrl = isAllowedThumbUrl(rawUrl);
  if (!safeUrl) return null;

  try {
    let currentUrl = safeUrl;
    let res = null;
    for (let redirects = 0; redirects < 3; redirects++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        res = await fetch(currentUrl, {
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'User-Agent': 'TimeSliceStudio/1.0' }
        });
      } finally {
        clearTimeout(timer);
      }

      if (res.status >= 300 && res.status < 400) {
        const nextLoc = res.headers.get('location');
        if (!nextLoc) return null;
        const resolvedNext = new URL(nextLoc, currentUrl).href;
        const checked = isAllowedThumbUrl(resolvedNext);
        if (!checked) return null;
        currentUrl = checked;
        continue;
      }
      break;
    }

    if (!res || !res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
    if (!ct.startsWith('image/')) return null;

    const lenHeader = Number(res.headers.get('content-length'));
    if (Number.isFinite(lenHeader) && lenHeader > DOWNLOAD_LIMITS.MAX_THUMB_BYTES) return null;

    const reader = res.body ? res.body.getReader() : null;
    let buffer;
    if (reader) {
      const chunks = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > DOWNLOAD_LIMITS.MAX_THUMB_BYTES) {
          try { await reader.cancel(); } catch {}
          return null;
        }
        chunks.push(Buffer.from(value));
      }
      buffer = Buffer.concat(chunks);
    } else {
      const ab = await res.arrayBuffer();
      if (ab.byteLength > DOWNLOAD_LIMITS.MAX_THUMB_BYTES) return null;
      buffer = Buffer.from(ab);
    }

    if (!buffer.length || ct === 'image/svg+xml') return null;

    // Evict oldest if full
    if (thumbCache.size >= DOWNLOAD_LIMITS.MAX_THUMB_ENTRIES) {
      const firstKey = thumbCache.keys().next().value;
      if (firstKey) thumbCache.delete(firstKey);
    }

    const token = crypto.randomBytes(16).toString('hex');
    thumbCache.set(token, {
      buffer,
      contentType: ct,
      expiresAt: Date.now() + DOWNLOAD_LIMITS.THUMB_TTL_MS
    });
    return `/api/download/thumb/${token}`;
  } catch {
    return null;
  }
}

export function getCachedThumbnail(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{32}$/.test(token)) return null;
  const entry = thumbCache.get(token);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    thumbCache.delete(token);
    return null;
  }
  return entry;
}

function checkCommandExists(cmd, args = ['--version']) {
  return new Promise((resolve) => {
    const proc = spawn(cmd, args, { shell: false, stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    const timer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch {}
      resolve({ ok: false, version: null });
    }, 5000);
    proc.stdout.on('data', (d) => {
      if (out.length < 128) out += d.toString('utf8');
    });
    proc.on('error', () => {
      clearTimeout(timer);
      resolve({ ok: false, version: null });
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, version: out.trim() || null });
    });
  });
}

async function downloadManagedYtDlp() {
  ensureDir(BIN_DIR);
  const sumsRes = await fetch(YTDLP_SUMS_URL, { signal: AbortSignal.timeout(20000) });
  if (!sumsRes.ok) {
    throw new Error(`Falha ao baixar somas de verificação (HTTP ${sumsRes.status}).`);
  }
  const sumsText = await sumsRes.text();
  const match = sumsText.match(/^([a-f0-9]{64})\s+yt-dlp$/m);
  if (!match) {
    throw new Error('Assinatura SHA-256 oficial não encontrada.');
  }
  const expectedHash = match[1].toLowerCase();

  const binRes = await fetch(YTDLP_RELEASE_URL, { signal: AbortSignal.timeout(45000) });
  if (!binRes.ok) {
    throw new Error(`Falha ao baixar yt-dlp (HTTP ${binRes.status}).`);
  }
  const binBuffer = Buffer.from(await binRes.arrayBuffer());
  const actualHash = crypto.createHash('sha256').update(binBuffer).digest('hex').toLowerCase();
  if (actualHash !== expectedHash) {
    throw new Error('Verificação de integridade SHA-256 do downloader falhou.');
  }

  const tmpPath = `${MANAGED_YTDLP_PATH}.tmp-${crypto.randomBytes(6).toString('hex')}`;
  fs.writeFileSync(tmpPath, binBuffer, { mode: 0o755 });
  fs.renameSync(tmpPath, MANAGED_YTDLP_PATH);
}

async function resolveYtDlpRunner({ allowBootstrap = true } = {}) {
  if (cachedRunner && fs.existsSync(cachedRunner.checkPath || cachedRunner.command)) {
    return cachedRunner;
  }

  // 1. Explicit operator env path
  const envPath = (process.env.YTDLP_PATH || '').trim();
  if (envPath && fs.existsSync(envPath)) {
    const chk = await checkCommandExists(envPath);
    if (chk.ok) {
      cachedRunner = { command: envPath, prefixArgs: [], version: chk.version, checkPath: envPath };
      return cachedRunner;
    }
  }

  // 2. System yt-dlp in PATH
  const sysCheck = await checkCommandExists('yt-dlp');
  if (sysCheck.ok) {
    cachedRunner = { command: 'yt-dlp', prefixArgs: [], version: sysCheck.version, checkPath: null };
    return cachedRunner;
  }

  // 3. Managed zipapp run via python3
  const pyCheck = await checkCommandExists('python3');
  if (!pyCheck.ok) {
    throw Object.assign(new Error('O servidor não possui yt-dlp nem python3 instalados.'), { status: 503 });
  }

  if (fs.existsSync(MANAGED_YTDLP_PATH)) {
    const localChk = await checkCommandExists('python3', [MANAGED_YTDLP_PATH, '--version']);
    if (localChk.ok) {
      cachedRunner = { command: 'python3', prefixArgs: [MANAGED_YTDLP_PATH], version: localChk.version, checkPath: MANAGED_YTDLP_PATH };
      return cachedRunner;
    }
  }

  if (!allowBootstrap) return null;

  if (!bootstrapPromise) {
    bootstrapPromise = downloadManagedYtDlp().finally(() => {
      bootstrapPromise = null;
    });
  }
  await bootstrapPromise;

  const postChk = await checkCommandExists('python3', [MANAGED_YTDLP_PATH, '--version']);
  if (!postChk.ok) {
    throw Object.assign(new Error('Não foi possível inicializar o motor de download.'), { status: 503 });
  }
  cachedRunner = { command: 'python3', prefixArgs: [MANAGED_YTDLP_PATH], version: postChk.version, checkPath: MANAGED_YTDLP_PATH };
  return cachedRunner;
}

function getCommonYtDlpArgs() {
  const args = [
    '--no-playlist',
    '--no-exec',
    '--no-warnings',
    '--socket-timeout', '20',
    '--js-runtimes', 'node'
  ];

  const cookiesPath = (process.env.YTDLP_COOKIES_PATH || '').trim();
  if (cookiesPath && fs.existsSync(cookiesPath)) {
    args.push('--cookies', cookiesPath);
  }
  return args;
}

function hasServerCookies() {
  const cookiesPath = (process.env.YTDLP_COOKIES_PATH || '').trim();
  return Boolean(cookiesPath && fs.existsSync(cookiesPath));
}

function translateYtDlpError(stderr, platformLabel) {
  const msg = String(stderr || '').toLowerCase();
  if (msg.includes('sign in to confirm') || msg.includes('not a bot')) {
    return `${platformLabel} pediu verificação anti-robô para o IP deste servidor. Em servidores na nuvem, configure cookies do servidor ou execute localmente para baixar este vídeo.`;
  }
  if (msg.includes('login required') || msg.includes('empty media response') || msg.includes('cookies')) {
    return `${platformLabel} exigiu login ou bloqueou o acesso anônimo a este conteúdo. Verifique se o link é público.`;
  }
  if (msg.includes('private') || msg.includes('protected')) {
    return `Este vídeo ou publicação do ${platformLabel} é privado ou restrito.`;
  }
  if (msg.includes('unavailable') || msg.includes('does not exist') || msg.includes('not found') || msg.includes('404')) {
    return `Publicação não encontrada ou indisponível no ${platformLabel}.`;
  }
  if (msg.includes('no video could be found') || msg.includes('no video formats found') || msg.includes('there is no video')) {
    return `Nenhum vídeo foi encontrado neste link do ${platformLabel}.`;
  }
  if (msg.includes('age') && msg.includes('restrict')) {
    return `Este conteúdo do ${platformLabel} possui restrição de idade e requer autenticação.`;
  }
  if (msg.includes('rate-limit') || msg.includes('too many requests') || msg.includes('429')) {
    return `${platformLabel} limitou temporariamente as requisições deste servidor. Tente novamente em alguns minutos.`;
  }
  if (msg.includes('geo') || msg.includes('country')) {
    return `Este vídeo está bloqueado na região do servidor.`;
  }
  if (msg.includes('file is larger than max-filesize') || msg.includes('max-filesize')) {
    return `O arquivo excede o limite máximo de 1,5 GB deste servidor.`;
  }
  if (msg.includes('does not pass filter') && msg.includes('duration')) {
    return `Este vídeo ultrapassa o limite máximo de 3 horas.`;
  }
  if (msg.includes('does not pass filter') && msg.includes('is_live')) {
    return `Transmissões ao vivo não são suportadas neste modo. Aguarde o término da live.`;
  }
  if (msg.includes('unavailable fragment') || msg.includes('fragment') && msg.includes('failed')) {
    return `A conexão falhou ao baixar um trecho completo do vídeo. Tente novamente para evitar travamentos ou perda de quadros.`;
  }
  if (msg.includes('timed out') || msg.includes('timeout')) {
    return `Tempo esgotado ao acessar o ${platformLabel}. Tente novamente.`;
  }
  return `Não foi possível processar este link do ${platformLabel}. Confirme se ele é público e contém vídeo.`;
}

function sanitizeFilenameStem(raw) {
  const cleaned = String(raw || 'video')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._ -]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 72);
  return cleaned || 'video';
}

function checkProbeRate(clientIp) {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const list = (probeRates.get(clientIp) || []).filter((ts) => now - ts < windowMs);
  if (list.length >= DOWNLOAD_LIMITS.MAX_PROBES_PER_MIN) {
    throw Object.assign(new Error('Muitas consultas seguidas. Aguarde um minuto e tente novamente.'), { status: 429 });
  }
  list.push(now);
  probeRates.set(clientIp, list);
}

function extractAvailableQualities(formats) {
  const standard = [2160, 1440, 1080, 720, 480, 360];
  const found = new Set();
  for (const f of Array.isArray(formats) ? formats : []) {
    if (!f || f.vcodec === 'none') continue;
    const h = Number(f.height);
    if (!Number.isFinite(h) || h <= 0) continue;
    for (const s of standard) {
      if (h >= s - 20 && h <= s + 60) found.add(String(s));
    }
    if (h >= 240 && h < 340) found.add('360');
  }
  const ordered = ['2160', '1440', '1080', '720', '480', '360'].filter((q) => found.has(q));
  return ordered.length ? ordered : ['1080', '720', '480', '360'];
}

export function initDownloaderStorage() {
  ensureDir(TEMP_ROOT);
  try {
    for (const entry of fs.readdirSync(TEMP_ROOT)) {
      const target = resolveSafeTempPath(entry);
      if (target) safeRm(target);
    }
  } catch {
    // ignore startup cleanup error
  }

  const sweeper = setInterval(sweepExpired, 60 * 1000);
  sweeper.unref();

  // Warm check runner in background without blocking startup
  resolveYtDlpRunner({ allowBootstrap: false }).catch(() => {});
}

function sweepExpired() {
  const now = Date.now();
  for (const [token, entry] of thumbCache.entries()) {
    if (now > entry.expiresAt) thumbCache.delete(token);
  }
  for (const [ip, list] of probeRates.entries()) {
    const fresh = list.filter((ts) => now - ts < 60 * 1000);
    if (fresh.length) probeRates.set(ip, fresh);
    else probeRates.delete(ip);
  }
  for (const [id, job] of jobs.entries()) {
    const age = now - job.updatedAt;
    const expired = (job.status === 'completed' || job.status === 'error' || job.status === 'cancelled') && age > DOWNLOAD_LIMITS.JOB_TTL_MS;
    const graceDone = job.downloadedAt && (now - job.downloadedAt > DOWNLOAD_LIMITS.DOWNLOADED_GRACE_MS);
    if (expired || graceDone) {
      safeRm(job.dir);
      jobs.delete(id);
    }
  }
}

export async function getDownloaderCapabilities() {
  let runnerInfo = null;
  try {
    runnerInfo = await resolveYtDlpRunner({ allowBootstrap: false });
  } catch {
    runnerInfo = null;
  }

  return {
    platforms: PLATFORM_RULES.map((p) => ({ id: p.id, label: p.label })),
    engineReady: Boolean(runnerInfo),
    engineVersion: runnerInfo ? runnerInfo.version : null,
    cookiesConfigured: hasServerCookies(),
    limits: {
      maxFileSizeBytes: DOWNLOAD_LIMITS.MAX_FILE_SIZE_BYTES,
      maxDurationSec: DOWNLOAD_LIMITS.MAX_DURATION_SEC,
      maxConcurrent: DOWNLOAD_LIMITS.MAX_CONCURRENT_DOWNLOADS
    },
    activeDownloads: activeCount,
    queuedDownloads: queue.length
  };
}

export async function probeMediaUrl(rawUrl, clientIp = 'unknown') {
  checkProbeRate(clientIp);
  const validated = validateSupportedMediaUrl(rawUrl);
  const runner = await resolveYtDlpRunner({ allowBootstrap: true });

  const args = [
    ...runner.prefixArgs,
    ...getCommonYtDlpArgs(),
    '--dump-single-json',
    '--no-download',
    '--',
    validated.url
  ];

  const { code, stdout, stderr } = await new Promise((resolve) => {
    const proc = spawn(runner.command, args, {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const outChunks = [];
    const errChunks = [];
    let outBytes = 0;
    let errBytes = 0;
    let finished = false;

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      try { proc.kill('SIGKILL'); } catch {}
      resolve({ code: -1, stdout: '', stderr: 'timeout' });
    }, DOWNLOAD_LIMITS.PROBE_TIMEOUT_MS);

    proc.stdout.on('data', (d) => {
      outBytes += d.length;
      if (outBytes <= 8 * 1024 * 1024) outChunks.push(d);
    });
    proc.stderr.on('data', (d) => {
      errBytes += d.length;
      if (errBytes <= 128 * 1024) errChunks.push(d);
    });
    proc.on('error', (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve({ code: -1, stdout: '', stderr: err.message });
    });
    proc.on('close', (c) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve({
        code: c ?? -1,
        stdout: Buffer.concat(outChunks).toString('utf8'),
        stderr: Buffer.concat(errChunks).toString('utf8')
      });
    });
  });

  if (code !== 0 || !stdout.trim()) {
    throw Object.assign(new Error(translateYtDlpError(stderr, validated.platformLabel)), { status: 422 });
  }

  let info;
  try {
    info = JSON.parse(stdout);
  } catch {
    throw Object.assign(new Error('Resposta inesperada ao ler os metadados do vídeo.'), { status: 502 });
  }

  // Handle multi-entry posts (e.g. Instagram carousel / tweet with multiple videos): inspect first entry
  const item = Array.isArray(info.entries) && info.entries.length ? info.entries[0] : info;
  const durationSec = Number(item.duration);
  if (Number.isFinite(durationSec) && durationSec > DOWNLOAD_LIMITS.MAX_DURATION_SEC) {
    throw Object.assign(new Error('Este vídeo ultrapassa o limite máximo de 3 horas.'), { status: 400 });
  }

  const thumbPath = await cacheThumbnail(item.thumbnail || info.thumbnail || null);
  const qualities = extractAvailableQualities(item.formats);

  return {
    url: validated.url,
    platform: validated.platform,
    platformLabel: validated.platformLabel,
    title: String(item.title || info.title || 'Vídeo sem título').slice(0, 200),
    author: String(item.uploader || item.channel || item.creator || '').slice(0, 120),
    durationSec: Number.isFinite(durationSec) && durationSec > 0 ? Math.round(durationSec) : null,
    isLive: Boolean(item.is_live),
    thumbnailUrl: thumbPath,
    qualities,
    hasMultipleItems: Array.isArray(info.entries) && info.entries.length > 1,
    itemCount: Array.isArray(info.entries) ? info.entries.length : 1
  };
}

function buildFormatArgs(opts) {
  if (opts.mode === 'audio') {
    const audioFormat = ALLOWED_AUDIO_FORMATS.has(opts.audioFormat) ? opts.audioFormat : 'mp3';
    const audioBitrate = ALLOWED_AUDIO_BITRATES.has(String(opts.audioBitrate)) ? String(opts.audioBitrate) : '192';
    const args = ['-x', '--audio-format', audioFormat];
    if (audioFormat !== 'wav') {
      args.push('--audio-quality', `${audioBitrate}K`);
    }
    return args;
  }

  const quality = ALLOWED_VIDEO_QUALITIES.has(String(opts.quality)) ? String(opts.quality) : 'best';
  const container = ALLOWED_CONTAINERS.has(opts.container) ? opts.container : 'mp4';

  const hFilter = quality === 'best' ? '' : `[height<=${quality}]`;
  const selector = quality === 'best'
    ? 'bestvideo+bestaudio/best'
    : `bestvideo${hFilter}+bestaudio/best${hFilter}/best`;

  // Sort strictly by highest resolution, fps, video bitrate, audio bitrate, and prefer direct HTTPS over HLS when tied
  const sortExpr = quality === 'best'
    ? 'res,fps,vbr,abr,proto:https'
    : `res:${quality},fps,vbr,abr,proto:https`;

  if (container === 'mp4') {
    return ['-S', sortExpr, '-f', selector, '--merge-output-format', 'mp4'];
  }
  if (container === 'webm') {
    return ['-S', sortExpr, '-f', selector, '--merge-output-format', 'webm'];
  }
  return ['-S', sortExpr, '-f', selector, '--merge-output-format', 'mkv'];
}

function countActiveJobsForIp(clientIp) {
  let count = 0;
  for (const job of jobs.values()) {
    if (job.clientIp === clientIp && (job.status === 'queued' || job.status === 'downloading' || job.status === 'processing')) {
      count++;
    }
  }
  return count;
}

export async function createDownloadJob(payload = {}, clientIp = 'unknown') {
  const validated = validateSupportedMediaUrl(payload.url);
  if (countActiveJobsForIp(clientIp) >= DOWNLOAD_LIMITS.MAX_ACTIVE_PER_IP) {
    throw Object.assign(new Error('Você já possui downloads em andamento. Aguarde concluir ou cancele um deles.'), { status: 429 });
  }

  // Ensure engine is ready before queueing
  await resolveYtDlpRunner({ allowBootstrap: true });

  const mode = payload.mode === 'audio' ? 'audio' : 'video';
  const quality = ALLOWED_VIDEO_QUALITIES.has(String(payload.quality)) ? String(payload.quality) : 'best';
  const container = ALLOWED_CONTAINERS.has(payload.container) ? payload.container : 'mp4';
  const audioFormat = ALLOWED_AUDIO_FORMATS.has(payload.audioFormat) ? payload.audioFormat : 'mp3';
  const audioBitrate = ALLOWED_AUDIO_BITRATES.has(String(payload.audioBitrate)) ? String(payload.audioBitrate) : '192';

  const id = crypto.randomUUID();
  const dir = resolveSafeTempPath(id);
  if (!dir) {
    throw Object.assign(new Error('Falha ao criar pasta temporária.'), { status: 500 });
  }
  ensureDir(dir);

  const now = Date.now();
  const job = {
    id,
    dir,
    clientIp,
    url: validated.url,
    platform: validated.platform,
    platformLabel: validated.platformLabel,
    title: typeof payload.title === 'string' && payload.title.trim() ? payload.title.trim().slice(0, 140) : '',
    mode,
    quality,
    container,
    audioFormat,
    audioBitrate,
    status: 'queued',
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

  return serializeDownloadJob(job);
}

function getQueuePosition(jobId) {
  const idx = queue.indexOf(jobId);
  return idx >= 0 ? idx + 1 : 0;
}

export function serializeDownloadJob(job) {
  return {
    jobId: job.id,
    platform: job.platform,
    platformLabel: job.platformLabel,
    mode: job.mode,
    status: job.status,
    stage: job.stage,
    progress: Math.round(job.progress * 10) / 10,
    speed: job.speed,
    eta: job.eta,
    totalSizeText: job.totalSizeText,
    queuePosition: job.status === 'queued' ? getQueuePosition(job.id) : 0,
    outputSize: job.outputSize,
    downloadName: job.downloadName,
    downloadUrl: job.status === 'completed' ? `/api/download/jobs/${job.id}/file` : null,
    error: job.error
  };
}

export function getDownloadJob(id) {
  if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) return null;
  return jobs.get(id) || null;
}

export function cancelDownloadJob(id) {
  const job = getDownloadJob(id);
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
    setTimeout(() => {
      try { if (!proc.killed) proc.kill('SIGKILL'); } catch {}
    }, 1200).unref();
  }

  safeRm(job.dir);
  jobs.delete(id);
  return true;
}

export function markDownloadDownloaded(job) {
  if (!job) return;
  job.downloadedAt = Date.now();
  job.updatedAt = Date.now();
}

function processQueue() {
  while (activeCount < DOWNLOAD_LIMITS.MAX_CONCURRENT_DOWNLOADS && queue.length > 0) {
    const nextId = queue.shift();
    const job = jobs.get(nextId);
    if (!job || job.cancelled || job.status !== 'queued') continue;
    activeCount++;
    runDownloadJob(job)
      .catch(() => {})
      .finally(() => {
        activeCount = Math.max(0, activeCount - 1);
        processQueue();
      });
  }
}

function findFinishedFile(jobDir) {
  const entries = fs.readdirSync(jobDir);
  const candidates = [];
  for (const name of entries) {
    if (name.endsWith('.part') || name.endsWith('.ytdl') || name.endsWith('.temp') || name.endsWith('.json')) continue;
    const full = resolveSafeChild(jobDir, name);
    if (!full) continue;
    let stat;
    try {
      stat = fs.statSync(full);
    } catch {
      continue;
    }
    if (stat.isFile() && stat.size > 0) {
      candidates.push({ name, full, size: stat.size });
    }
  }
  candidates.sort((a, b) => b.size - a.size);
  return candidates[0] || null;
}

async function runDownloadJob(job) {
  job.status = 'downloading';
  job.stage = `Conectando ao ${job.platformLabel}...`;
  job.progress = 1;
  job.updatedAt = Date.now();

  let runner;
  try {
    runner = await resolveYtDlpRunner({ allowBootstrap: true });
  } catch (err) {
    job.status = 'error';
    job.stage = 'Falha no motor de download';
    job.error = err.message || 'Downloader indisponível no momento.';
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
    '--max-filesize', DOWNLOAD_LIMITS.MAX_FILE_SIZE_ARG,
    '--match-filter', `duration <=? ${DOWNLOAD_LIMITS.MAX_DURATION_SEC} & !is_live`,
    '--abort-on-unavailable-fragment',
    '--retries', '15',
    '--fragment-retries', '15',
    '--file-access-retries', '5',
    '--retry-sleep', 'fragment:linear=1::2',
    '--concurrent-fragments', '1',
    '--restrict-filenames',
    '--no-mtime',
    '--playlist-items', '1',
    '-o', outputTemplate,
    ...buildFormatArgs(job),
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
    }, DOWNLOAD_LIMITS.JOB_TIMEOUT_MS);

    let lineRemainder = '';
    proc.stdout.on('data', (chunk) => {
      lineRemainder += chunk.toString('utf8');
      const lines = lineRemainder.split(/\r?\n/);
      lineRemainder = lines.pop() || '';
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

    proc.on('error', (err) => {
      clearTimeout(timer);
      stderrBuf += `\n${err.message}`;
      resolve(-1);
    });

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (lineRemainder.trim()) {
        if (!lineRemainder.trim().startsWith('TSPROG|') && diagBuf.length < 16 * 1024) {
          diagBuf += `${lineRemainder}\n`;
        }
        handleProgressLine(job, lineRemainder);
      }
      job.activeProc = null;
      resolve(code ?? -1);
    });
  });

  if (job.cancelled) {
    safeRm(job.dir);
    return;
  }

  if (timedOut) {
    safeRm(job.dir);
    job.status = 'error';
    job.stage = 'Tempo esgotado';
    job.error = 'O download demorou mais de 10 minutos e foi interrompido.';
    job.updatedAt = Date.now();
    return;
  }

  const combinedLog = `${stderrBuf}\n${diagBuf}`;

  if (exitCode !== 0) {
    safeRm(job.dir);
    job.status = 'error';
    job.stage = 'Falha no download';
    job.error = translateYtDlpError(combinedLog, job.platformLabel);
    job.updatedAt = Date.now();
    return;
  }

  const finished = findFinishedFile(job.dir);
  if (!finished) {
    safeRm(job.dir);
    job.status = 'error';
    job.stage = 'Arquivo não gerado';
    const lowerLog = combinedLog.toLowerCase();
    if (
      lowerLog.includes('does not pass filter') ||
      lowerLog.includes('file is larger than max-filesize') ||
      lowerLog.includes('max-filesize') ||
      lowerLog.includes('sign in') ||
      lowerLog.includes('login required') ||
      lowerLog.includes('no video')
    ) {
      job.error = translateYtDlpError(combinedLog, job.platformLabel);
    } else {
      job.error = 'Nenhum arquivo foi salvo. O vídeo pode estar indisponível ou exceder os limites.';
    }
    job.updatedAt = Date.now();
    return;
  }

  if (finished.size > DOWNLOAD_LIMITS.MAX_FILE_SIZE_BYTES) {
    safeRm(job.dir);
    job.status = 'error';
    job.stage = 'Limite excedido';
    job.error = 'O arquivo baixado excede o limite máximo de 1,5 GB.';
    job.updatedAt = Date.now();
    return;
  }

  let finalFile = finished;
  if (job.mode === 'video' && !job.cancelled) {
    job.status = 'processing';
    job.progress = Math.max(job.progress, 97);
    job.stage = 'Sincronizando áudio e quadros...';
    job.speed = null;
    job.eta = null;
    job.updatedAt = Date.now();
    try {
      const repaired = await repairVideoForSmoothPlayback(job, finished);
      if (repaired && repaired.size > 0 && repaired.size <= DOWNLOAD_LIMITS.MAX_FILE_SIZE_BYTES) {
        finalFile = repaired;
      }
    } catch {
      // Keep original downloaded file if repair fails on an unusual codec/container
    }
  }

  if (job.cancelled) {
    safeRm(job.dir);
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

function probeStreamsLocal(filePath) {
  return new Promise((resolve) => {
    const proc = spawn('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=format_name,duration:stream=codec_type,codec_name,start_time',
      '-of', 'json',
      filePath
    ], { shell: false, stdio: ['ignore', 'pipe', 'ignore'] });

    const chunks = [];
    let total = 0;
    const timer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch {}
      resolve(null);
    }, 15000);

    proc.stdout.on('data', (d) => {
      total += d.length;
      if (total <= 512 * 1024) chunks.push(d);
    });
    proc.on('error', () => {
      clearTimeout(timer);
      resolve(null);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return resolve(null);
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        resolve(null);
      }
    });
  });
}

async function repairVideoForSmoothPlayback(job, finished) {
  const probe = await probeStreamsLocal(finished.full);
  const streams = Array.isArray(probe && probe.streams) ? probe.streams : [];
  const vStream = streams.find((s) => s.codec_type === 'video');
  if (!vStream) return finished;

  const aStream = streams.find((s) => s.codec_type === 'audio');
  const duration = Number(probe && probe.format && probe.format.duration);
  const vStart = Number(vStream.start_time) || 0;
  const aStart = aStream ? (Number(aStream.start_time) || 0) : vStart;
  const drift = Math.abs(vStart - aStart);

  const container = ALLOWED_CONTAINERS.has(job.container) ? job.container : 'mp4';
  const outName = `synced_${crypto.randomBytes(4).toString('hex')}.${container}`;
  const outPath = resolveSafeChild(job.dir, outName);
  if (!outPath) return finished;

  const vCodec = String(vStream.codec_name || '').toLowerCase();
  const aCodec = aStream ? String(aStream.codec_name || '').toLowerCase() : '';
  const canTranscodeVideo = !Number.isFinite(duration) || duration <= 900; // <= 15 min

  const mp4VideoIncompatible = container === 'mp4' && !['h264', 'hevc'].includes(vCodec);
  const mp4AudioIncompatible = container === 'mp4' && aStream && !['aac', 'mp3', 'alac'].includes(aCodec);
  const webmVideoIncompatible = container === 'webm' && !['vp9', 'vp8', 'av1'].includes(vCodec);
  const webmAudioIncompatible = container === 'webm' && aStream && !['opus', 'vorbis'].includes(aCodec);
  const needsVideoTranscode = (mp4VideoIncompatible || webmVideoIncompatible) && canTranscodeVideo;
  const needsAudioTranscode = Boolean(aStream && (mp4AudioIncompatible || webmAudioIncompatible || drift > 0.12));

  // Build FFmpeg command WITHOUT +genpts / avoid_negative_ts make_zero / first_pts=0
  // because those flags drop initial audio packets and shift video start_time on B-frame MP4s.
  const ffArgs = [
    '-hide_banner',
    '-loglevel', 'error',
    '-y',
    '-i', finished.full,
    '-map', '0:v:0',
    '-map', '0:a:0?'
  ];

  if (needsVideoTranscode) {
    job.stage = container === 'webm'
      ? 'Convertendo vídeo em alta qualidade (VP9)...'
      : 'Convertendo vídeo em alta qualidade (H.264)...';
    job.updatedAt = Date.now();
    if (container === 'webm') {
      ffArgs.push('-c:v', 'libvpx-vp9', '-crf', '20', '-b:v', '0', '-row-mt', '1');
    } else {
      ffArgs.push('-c:v', 'libx264', '-preset', 'fast', '-crf', '16', '-pix_fmt', 'yuv420p', '-vsync', 'cfr');
    }
  } else {
    ffArgs.push('-c:v', 'copy');
  }

  if (aStream) {
    if (needsVideoTranscode || needsAudioTranscode) {
      if (container === 'webm') {
        ffArgs.push('-c:a', 'libopus', '-b:a', '192k', '-ar', '48000');
      } else {
        ffArgs.push('-c:a', 'aac', '-b:a', '256k', '-ar', '48000');
      }
    } else {
      ffArgs.push('-c:a', 'copy');
    }
  }

  ffArgs.push('-max_muxing_queue_size', '1024');
  if (container === 'mp4') {
    ffArgs.push('-movflags', '+faststart');
  }
  ffArgs.push(outPath);

  const ok = await new Promise((resolve) => {
    const proc = spawn('ffmpeg', ffArgs, { shell: false, stdio: ['ignore', 'ignore', 'pipe'] });
    job.activeProc = proc;
    const timer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch {}
      resolve(false);
    }, 6 * 60 * 1000);

    proc.on('error', () => {
      clearTimeout(timer);
      job.activeProc = null;
      resolve(false);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      job.activeProc = null;
      resolve(code === 0);
    });
  });

  if (!ok || job.cancelled) {
    safeRm(outPath);
    return finished;
  }

  let stat;
  try {
    stat = fs.statSync(outPath);
  } catch {
    safeRm(outPath);
    return finished;
  }
  if (!stat.isFile() || stat.size === 0) {
    safeRm(outPath);
    return finished;
  }

  safeRm(finished.full);
  return { name: outName, full: outPath, size: stat.size };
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
    job.status = 'downloading';
    job.updatedAt = Date.now();
    return;
  }

  if (line.includes('[Merger]') || line.includes('[ExtractAudio]') || line.includes('[VideoConvertor]') || line.includes('[Fixup')) {
    job.status = 'processing';
    job.progress = Math.max(job.progress, 96);
    job.stage = job.mode === 'audio' ? 'Convertendo áudio com FFmpeg...' : 'Mesclando vídeo e áudio...';
    job.updatedAt = Date.now();
  }
}
