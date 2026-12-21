import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { spawn } from 'child_process';

export const LIMITS = {
  MAX_VIDEO_BYTES: 5 * 1024 * 1024 * 1024, // 5 GB
  MAX_VIDEO_DURATION_SEC: 3 * 60 * 60,     // 3 hours
  MAX_IMAGE_BYTES: 400 * 1024 * 1024,      // 400 MB
  MAX_IMAGE_WIDTH: 3840,                   // 4K UHD width
  MAX_IMAGE_HEIGHT: 2160,                  // 4K UHD height
  MAX_AUDIO_BYTES: 500 * 1024 * 1024,      // 500 MB
  MAX_AUDIO_DURATION_SEC: 3 * 60 * 60,     // 3 hours
  CHUNK_SIZE_BYTES: 1024 * 1024,           // 1 MB per upload chunk (strict proxy-safe, minimal RAM)
  MAX_SINGLE_CHUNK_BYTES: 16 * 1024 * 1024,
  MIN_FREE_DISK_BUFFER: 256 * 1024 * 1024, // keep at least 256 MB headroom
  UPLOAD_IDLE_TTL_MS: 15 * 60 * 1000,      // 15 min idle upload expiry
  OUTPUT_TTL_MS: 30 * 60 * 1000,           // 30 min completed output expiry
  POST_DOWNLOAD_TTL_MS: 10 * 60 * 1000,    // 10 min after download finishes
  ERROR_TTL_MS: 5 * 60 * 1000,
  MAX_CONCURRENT_VIDEO: 1,
  MAX_CONCURRENT_IMAGE: 2,
  MAX_CONCURRENT_AUDIO: 2,
  MAX_CONCURRENT_UPSCALE: 1,
  MAX_QUEUED_JOBS: 12
};

const PRIORITY_KEY_SALT = 'timeslice-upscale-prio-v1:';
const DEFAULT_PRIORITY_KEY_HASH = '5e3921553fe37851afddce17d8e5378a335a15cca14913a87918f4d4a4537589';
const PRIORITY_MAX_FAILED_ATTEMPTS = 5;
const PRIORITY_LOCKOUT_MS = 5 * 60 * 1000;

export const TEMP_ROOT = path.resolve('/tmp/timeslice-jobs');

const ALLOWED_IMAGE_INPUT_CODERS = new Map([
  ['PNG', 'png'],
  ['JPEG', 'jpeg'],
  ['JPG', 'jpeg'],
  ['WEBP', 'webp'],
  ['AVIF', 'avif'],
  ['HEIC', 'heic'],
  ['HEIF', 'heif'],
  ['GIF', 'gif'],
  ['BMP', 'bmp'],
  ['BMP2', 'bmp'],
  ['BMP3', 'bmp'],
  ['TIFF', 'tiff'],
  ['TIFF64', 'tiff'],
  ['ICO', 'ico'],
  ['ICON', 'ico'],
  ['JP2', 'jp2'],
  ['J2K', 'jp2'],
  ['TGA', 'tga'],
  ['PPM', 'ppm'],
  ['PGM', 'pgm'],
  ['PBM', 'pbm'],
  ['PNM', 'pnm']
]);

export const IMAGE_OUTPUT_FORMATS = [
  { id: 'webp', label: 'WEBP', desc: 'Compacto para web com alta fidelidade', mime: 'image/webp', supportsQuality: true, supportsTransparency: true },
  { id: 'png', label: 'PNG', desc: 'Sem perdas e suporte a transparência', mime: 'image/png', supportsQuality: false, supportsTransparency: true },
  { id: 'jpg', label: 'JPG', desc: 'Compatibilidade universal para fotos', mime: 'image/jpeg', supportsQuality: true, supportsTransparency: false, coder: 'jpeg' },
  { id: 'avif', label: 'AVIF', desc: 'Compressão moderna de última geração', mime: 'image/avif', supportsQuality: true, supportsTransparency: true },
  { id: 'heic', label: 'HEIC', desc: 'Alta eficiência (padrão iOS/macOS)', mime: 'image/heic', supportsQuality: true, supportsTransparency: true },
  { id: 'gif', label: 'GIF', desc: 'Compatível com animações simples', mime: 'image/gif', supportsQuality: false, supportsTransparency: true },
  { id: 'bmp', label: 'BMP', desc: 'Bitmap sem compressão', mime: 'image/bmp', supportsQuality: false, supportsTransparency: false },
  { id: 'tiff', label: 'TIFF', desc: 'Qualidade de arquivo e impressão', mime: 'image/tiff', supportsQuality: true, supportsTransparency: true },
  { id: 'ico', label: 'ICO', desc: 'Ícone Windows (até 256×256)', mime: 'image/x-icon', supportsQuality: false, supportsTransparency: true },
  { id: 'jp2', label: 'JP2', desc: 'JPEG 2000 de alta definição', mime: 'image/jp2', supportsQuality: true, supportsTransparency: true },
  { id: 'tga', label: 'TGA', desc: 'Texturas e pipelines gráficos', mime: 'image/x-tga', supportsQuality: false, supportsTransparency: true },
  { id: 'ppm', label: 'PPM', desc: 'Formato bruto portátil RGB', mime: 'image/x-portable-pixmap', supportsQuality: false, supportsTransparency: false }
];

export const VIDEO_OUTPUT_FORMATS = [
  { id: 'mp4', label: 'MP4', category: 'video', desc: 'H.264 + AAC · máxima compatibilidade', mime: 'video/mp4' },
  { id: 'mkv', label: 'MKV', category: 'video', desc: 'H.264 ou H.265 + AAC · contêiner flexível', mime: 'video/x-matroska' },
  { id: 'webm', label: 'WEBM', category: 'video', desc: 'VP9 + Opus · otimizado para web', mime: 'video/webm' },
  { id: 'mov', label: 'MOV', category: 'video', desc: 'H.264 + AAC · QuickTime / macOS', mime: 'video/quicktime' },
  { id: 'avi', label: 'AVI', category: 'video', desc: 'MPEG-4 + MP3 · players legados', mime: 'video/x-msvideo' },
  { id: 'flv', label: 'FLV', category: 'video', desc: 'Flash Video + AAC', mime: 'video/x-flv' },
  { id: 'wmv', label: 'WMV', category: 'video', desc: 'Windows Media Video 8 + WMA', mime: 'video/x-ms-wmv' },
  { id: 'ogv', label: 'OGV', category: 'video', desc: 'Theora + Vorbis · código aberto', mime: 'video/ogg' },
  { id: 'gif', label: 'GIF', category: 'animated', desc: 'Animação leve (máx. 720p / 15 fps)', mime: 'image/gif' },
  { id: 'webp', label: 'WEBP Animado', category: 'animated', desc: 'Animação moderna em loop', mime: 'image/webp' },
  { id: 'apng', label: 'APNG', category: 'animated', desc: 'PNG animado sem perdas', mime: 'image/apng' },
  { id: 'mp3', label: 'MP3', category: 'audio', desc: 'Extrair áudio MP3 (LAME)', mime: 'audio/mpeg' },
  { id: 'aac', label: 'AAC', category: 'audio', desc: 'Extrair áudio AAC (.m4a)', mime: 'audio/mp4', ext: 'm4a' },
  { id: 'wav', label: 'WAV', category: 'audio', desc: 'Extrair áudio PCM sem perdas', mime: 'audio/wav' },
  { id: 'flac', label: 'FLAC', category: 'audio', desc: 'Extrair áudio FLAC sem perdas', mime: 'audio/flac' },
  { id: 'ogg', label: 'OGG', category: 'audio', desc: 'Extrair áudio Vorbis', mime: 'audio/ogg' },
  { id: 'opus', label: 'OPUS', category: 'audio', desc: 'Extrair áudio Opus de alta eficiência', mime: 'audio/opus' }
];

export const AUDIO_OUTPUT_FORMATS = [
  { id: 'mp3', label: 'MP3', desc: 'Compatibilidade universal (LAME)', mime: 'audio/mpeg', supportsBitrate: true },
  { id: 'wav', label: 'WAV', desc: 'PCM 16-bit sem perdas', mime: 'audio/wav', supportsBitrate: false },
  { id: 'flac', label: 'FLAC', desc: 'Compactação sem perdas', mime: 'audio/flac', supportsBitrate: false },
  { id: 'aac', label: 'M4A (AAC)', desc: 'Alta eficiência para Apple e web', mime: 'audio/mp4', ext: 'm4a', supportsBitrate: true },
  { id: 'ogg', label: 'OGG', desc: 'Vorbis código aberto', mime: 'audio/ogg', supportsBitrate: true },
  { id: 'opus', label: 'OPUS', desc: 'Máxima eficiência em voz e música', mime: 'audio/opus', supportsBitrate: true },
  { id: 'aiff', label: 'AIFF', desc: 'PCM de estúdio (macOS / DAW)', mime: 'audio/aiff', supportsBitrate: false }
];

const VIDEO_FORMAT_MAP = new Map(VIDEO_OUTPUT_FORMATS.map((f) => [f.id, f]));
const IMAGE_FORMAT_MAP = new Map(IMAGE_OUTPUT_FORMATS.map((f) => [f.id, f]));
const AUDIO_FORMAT_MAP = new Map(AUDIO_OUTPUT_FORMATS.map((f) => [f.id, f]));

const VIDEO_PRESET_MAP = new Map([
  ['fast', 'veryfast'],
  ['balanced', 'medium'],
  ['high', 'slow']
]);

const VIDEO_SCALE_MAP = new Map([
  ['original', null],
  ['2160p', 'scale=3840:2160:force_original_aspect_ratio=decrease:force_divisible_by=2'],
  ['1440p', 'scale=2560:1440:force_original_aspect_ratio=decrease:force_divisible_by=2'],
  ['1080p', 'scale=1920:1080:force_original_aspect_ratio=decrease:force_divisible_by=2'],
  ['720p', 'scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2'],
  ['480p', 'scale=854:480:force_original_aspect_ratio=decrease:force_divisible_by=2']
]);

const ALLOWED_VIDEO_CODECS = new Set(['h264', 'h265']);
const ALLOWED_FPS = new Set(['original', '60', '30', '24', '15', '12']);
const ALLOWED_AUDIO_BITRATES = new Set(['96k', '128k', '192k', '256k', '320k']);
const ALLOWED_AUDIO_SAMPLE_RATES = new Set(['original', '48000', '44100', '22050', '16000']);
const ALLOWED_AUDIO_CHANNELS = new Set(['original', '2', '1']);
const ALLOWED_IMAGE_SIZES = new Set(['original', '4k', '1440p', '1080p', '720p']);

const IMAGE_MAX_DIM_MAP = new Map([
  ['4k', { w: 3840, h: 2160 }],
  ['1440p', { w: 2560, h: 1440 }],
  ['1080p', { w: 1920, h: 1080 }],
  ['720p', { w: 1280, h: 720 }]
]);

const UPSCALE_PRESETS = new Set(['balanced', 'sharp', 'anime', 'denoise', 'custom']);
const UPSCALE_SCALES_VIDEO = new Set(['2x', '2160p', '1440p', '1080p', 'original']);
const UPSCALE_SCALES_IMAGE = new Set(['2x', '4k', '1440p', '1080p', 'original']);
const UPSCALE_SCALERS = new Set(['lanczos', 'spline36']);
const UPSCALE_ALLOWED_VIDEO_FORMATS = new Set(['mp4', 'mov', 'mkv', 'webm']);
const UPSCALE_ALLOWED_IMAGE_FORMATS = new Set(['png', 'webp', 'jpg', 'avif', 'tiff']);

const UPSCALE_TARGET_BOX = new Map([
  ['4k', { long: 3840, short: 2160 }],
  ['2160p', { long: 3840, short: 2160 }],
  ['1440p', { long: 2560, short: 1440 }],
  ['1080p', { long: 1920, short: 1080 }]
]);

const jobs = new Map();
const queue = [];
const failedKeyAttempts = new Map();
let activeVideoCount = 0;
let activeImageCount = 0;
let activeAudioCount = 0;
let activeUpscaleCount = 0;
let activeUpscaleJobId = null;

function isUpscaleJob(job) {
  return Boolean(job && job.options && job.options.upscale && job.options.upscale.enabled);
}

function getExpectedPriorityHashHex() {
  const envKey = typeof process.env.UPSCALE_PRIORITY_KEY === 'string'
    ? process.env.UPSCALE_PRIORITY_KEY.trim()
    : '';
  if (envKey) {
    return crypto.createHash('sha256').update(PRIORITY_KEY_SALT + envKey).digest('hex');
  }
  return DEFAULT_PRIORITY_KEY_HASH;
}

function pruneFailedKeyAttempts() {
  const now = Date.now();
  for (const [ip, rec] of failedKeyAttempts.entries()) {
    if (now > rec.resetAt) failedKeyAttempts.delete(ip);
  }
}

export function verifyPriorityKey(rawKey, clientIp = 'unknown') {
  const provided = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (!provided) {
    return { provided: false, valid: false };
  }

  const ip = String(clientIp || 'unknown').slice(0, 64);
  const now = Date.now();
  const record = failedKeyAttempts.get(ip);
  if (record && now <= record.resetAt && record.count >= PRIORITY_MAX_FAILED_ATTEMPTS) {
    throw Object.assign(new Error('Muitas tentativas incorretas de palavra secreta. Aguarde alguns minutos.'), { status: 429 });
  }

  const actualHex = crypto.createHash('sha256').update(PRIORITY_KEY_SALT + provided).digest('hex');
  const expectedHex = getExpectedPriorityHashHex();
  const actualBuf = Buffer.from(actualHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const valid = actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);

  if (!valid) {
    const nextCount = (record && now <= record.resetAt) ? record.count + 1 : 1;
    failedKeyAttempts.set(ip, { count: nextCount, resetAt: now + PRIORITY_LOCKOUT_MS });
    throw Object.assign(new Error('Palavra secreta incorreta.'), { status: 403 });
  }

  failedKeyAttempts.delete(ip);
  return { provided: true, valid: true };
}

function enqueueJob(job, { toFrontOfNormal = false } = {}) {
  const existingIdx = queue.indexOf(job.id);
  if (existingIdx >= 0) queue.splice(existingIdx, 1);

  if (job.priority) {
    // Insert right after any earlier priority jobs (ahead of all normal jobs)
    let insertIdx = 0;
    while (insertIdx < queue.length) {
      const candidate = jobs.get(queue[insertIdx]);
      if (!candidate || !candidate.priority) break;
      insertIdx++;
    }
    queue.splice(insertIdx, 0, job.id);
    return;
  }

  if (toFrontOfNormal) {
    // Place preempted normal job at the front of the normal queue (right after priority jobs)
    let insertIdx = 0;
    while (insertIdx < queue.length) {
      const candidate = jobs.get(queue[insertIdx]);
      if (!candidate || !candidate.priority) break;
      insertIdx++;
    }
    queue.splice(insertIdx, 0, job.id);
    return;
  }

  queue.push(job.id);
}

function preemptActiveUpscaleIfNormal() {
  if (!activeUpscaleJobId) return false;
  const activeJob = jobs.get(activeUpscaleJobId);
  if (!activeJob || !isUpscaleJob(activeJob)) return false;
  if (activeJob.priority || activeJob.preempted) return false;
  if (activeJob.status !== 'probing' && activeJob.status !== 'converting') return false;

  activeJob.preempted = true;
  activeJob.preemptedCount = (activeJob.preemptedCount || 0) + 1;
  activeJob.status = 'queued';
  activeJob.stage = 'Pausado para prioridade — voltará automaticamente assim que terminar';
  activeJob.progress = 0;
  activeJob.speed = null;
  activeJob.etaSec = null;
  activeJob.updatedAt = Date.now();

  safeRemoveFile(activeJob.outputPath);
  enqueueJob(activeJob, { toFrontOfNormal: true });

  if (activeJob.activeProc && !activeJob.activeProc.killed) {
    const proc = activeJob.activeProc;
    try { proc.kill('SIGTERM'); } catch {}
    setTimeout(() => {
      try { if (!proc.killed) proc.kill('SIGKILL'); } catch {}
    }, 1500).unref();
  }

  return true;
}

function ensureTempRoot() {
  fs.mkdirSync(TEMP_ROOT, { recursive: true });
}

export function initTempStorage() {
  ensureTempRoot();
  // Clean stale directories left over from any previous run
  try {
    for (const entry of fs.readdirSync(TEMP_ROOT)) {
      const target = resolveSafeTempPath(entry);
      if (target) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    }
  } catch (err) {
    console.warn('Warning cleaning temp root on startup:', err.message);
  }

  const sweeper = setInterval(sweepExpiredJobs, 60 * 1000);
  if (typeof sweeper.unref === 'function') sweeper.unref();
}

function resolveSafeTempPath(...segments) {
  const candidate = path.resolve(TEMP_ROOT, ...segments);
  if (!candidate.startsWith(TEMP_ROOT + path.sep)) {
    return null;
  }
  return candidate;
}

function safeRemoveDir(dirPath) {
  if (!dirPath || !dirPath.startsWith(TEMP_ROOT + path.sep)) return;
  try {
    fs.rmSync(dirPath, { recursive: true, force: true });
  } catch {
    // ignore cleanup error
  }
}

function safeRemoveFile(filePath) {
  if (!filePath || !filePath.startsWith(TEMP_ROOT + path.sep)) return;
  try {
    fs.unlinkSync(filePath);
  } catch {
    // ignore missing file
  }
}

export function getFreeDiskBytes() {
  ensureTempRoot();
  try {
    const stat = fs.statfsSync(TEMP_ROOT);
    return Number(stat.bavail) * Number(stat.bsize);
  } catch {
    return null;
  }
}

export function getTempUsageBytes() {
  let total = 0;
  for (const job of jobs.values()) {
    total += job.uploadedBytes || 0;
    if (job.outputSize) total += job.outputSize;
  }
  return total;
}

function sanitizeDownloadStem(rawName) {
  const base = path.basename(String(rawName || 'arquivo'));
  const dotIdx = base.lastIndexOf('.');
  const rawStem = dotIdx > 0 ? base.slice(0, dotIdx) : base;
  const cleaned = rawStem
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);
  return cleaned || 'arquivo';
}

function isValidUuid(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function computeTargetDimensions(srcW, srcH, scaleMode, maxLong = 3840, maxShort = 2160, forceEven = true) {
  const roundDim = (val) => {
    const rounded = Math.max(2, Math.round(val));
    return forceEven ? Math.max(2, rounded - (rounded % 2)) : rounded;
  };

  if (!srcW || !srcH || scaleMode === 'original') {
    return { w: roundDim(srcW || 2), h: roundDim(srcH || 2) };
  }

  const isLandscape = srcW >= srcH;
  const capW = isLandscape ? maxLong : maxShort;
  const capH = isLandscape ? maxShort : maxLong;

  let targetW = srcW;
  let targetH = srcH;

  if (scaleMode === '2x') {
    targetW = srcW * 2;
    targetH = srcH * 2;
  } else if (UPSCALE_TARGET_BOX.has(scaleMode)) {
    const box = UPSCALE_TARGET_BOX.get(scaleMode);
    const boxW = isLandscape ? box.long : box.short;
    const boxH = isLandscape ? box.short : box.long;
    const ratio = Math.min(boxW / srcW, boxH / srcH);
    targetW = srcW * ratio;
    targetH = srcH * ratio;
  }

  // Always enforce max safe 4K ceiling
  if (targetW > capW || targetH > capH) {
    const capRatio = Math.min(capW / targetW, capH / targetH);
    targetW *= capRatio;
    targetH *= capRatio;
  }

  return { w: roundDim(targetW), h: roundDim(targetH) };
}

function normalizeUpscaleOptions(kind, rawUpscale) {
  if (!rawUpscale || typeof rawUpscale !== 'object' || rawUpscale.enabled !== true) {
    return null;
  }
  const preset = UPSCALE_PRESETS.has(rawUpscale.preset) ? rawUpscale.preset : 'balanced';
  const allowedScales = kind === 'image' ? UPSCALE_SCALES_IMAGE : UPSCALE_SCALES_VIDEO;
  const scale = allowedScales.has(rawUpscale.scale) ? rawUpscale.scale : '2x';
  const scaler = UPSCALE_SCALERS.has(rawUpscale.scaler) ? rawUpscale.scaler : 'lanczos';
  return {
    enabled: true,
    preset,
    scale,
    scaler,
    sharpness: clampInt(rawUpscale.sharpness, 0, 100, 48),
    denoise: clampInt(rawUpscale.denoise, 0, 100, 22),
    deblock: rawUpscale.deblock !== false,
    deband: rawUpscale.deband === true,
    deinterlace: rawUpscale.deinterlace === true,
    colorBoost: rawUpscale.colorBoost === true,
    sampleOnly: kind === 'video' && rawUpscale.sampleOnly === true
  };
}

function normalizeOptions(kind, targetFormat, rawOptions) {
  const opts = rawOptions && typeof rawOptions === 'object' ? rawOptions : {};
  const upscale = normalizeUpscaleOptions(kind, opts.upscale);

  if (kind === 'image') {
    const quality = clampInt(opts.quality, 10, 100, upscale ? 94 : 88);
    const resize = ALLOWED_IMAGE_SIZES.has(opts.resize) ? opts.resize : 'original';
    const autoFit4k = opts.autoFit4k !== false;
    const stripMetadata = opts.stripMetadata !== false;
    return { quality, resize, autoFit4k, stripMetadata, upscale };
  }

  if (kind === 'audio') {
    const audioBitrate = ALLOWED_AUDIO_BITRATES.has(opts.audioBitrate) ? opts.audioBitrate : '192k';
    const sampleRate = ALLOWED_AUDIO_SAMPLE_RATES.has(String(opts.sampleRate || 'original')) ? String(opts.sampleRate || 'original') : 'original';
    const channels = ALLOWED_AUDIO_CHANNELS.has(String(opts.channels || 'original')) ? String(opts.channels || 'original') : 'original';
    const normalize = opts.normalize === true;
    const rawFadeIn = Number(opts.fadeIn);
    const rawFadeOut = Number(opts.fadeOut);
    const fadeIn = Number.isFinite(rawFadeIn) ? Math.min(10, Math.max(0, Number(rawFadeIn.toFixed(2)))) : 0;
    const rawTrimStart = Number(opts.trimStart);
    const rawTrimEnd = Number(opts.trimEnd);
    const trimStart = Number.isFinite(rawTrimStart) && rawTrimStart > 0 ? Number(rawTrimStart.toFixed(3)) : null;
    const trimEnd = Number.isFinite(rawTrimEnd) && rawTrimEnd > 0 ? Number(rawTrimEnd.toFixed(3)) : null;
    const fadeOut = Number.isFinite(rawFadeOut) ? Math.min(10, Math.max(0, Number(rawFadeOut.toFixed(2)))) : 0;
    return { audioBitrate, sampleRate, channels, normalize, fadeIn, fadeOut, trimStart, trimEnd, upscale: null };
  }

  const crfDefault = upscale ? 17 : 23;
  const crf = clampInt(opts.crf, 14, upscale ? 24 : 35, crfDefault);
  const qualityPreset = VIDEO_PRESET_MAP.has(opts.speed) ? opts.speed : (upscale ? 'balanced' : 'fast');
  const resolution = VIDEO_SCALE_MAP.has(opts.resolution) ? opts.resolution : 'original';
  const fps = ALLOWED_FPS.has(String(opts.fps || 'original')) ? String(opts.fps || 'original') : 'original';
  const codec = ALLOWED_VIDEO_CODECS.has(opts.codec) ? opts.codec : 'h264';
  const audioBitrate = ALLOWED_AUDIO_BITRATES.has(opts.audioBitrate) ? opts.audioBitrate : (upscale ? '256k' : '192k');
  const mute = opts.mute === true;

  const fmt = VIDEO_FORMAT_MAP.get(targetFormat);
  const finalCodec = fmt && fmt.id === 'mkv' ? codec : 'h264';
  return { crf, speed: qualityPreset, resolution, fps, codec: finalCodec, audioBitrate, mute, upscale };
}

export function getCapabilities() {
  let queuedUpscale = 0;
  let queuedPriorityUpscale = 0;
  for (const id of queue) {
    const j = jobs.get(id);
    if (j && isUpscaleJob(j)) {
      queuedUpscale++;
      if (j.priority) queuedPriorityUpscale++;
    }
  }
  return {
    limits: {
      maxVideoBytes: LIMITS.MAX_VIDEO_BYTES,
      maxVideoDurationSec: LIMITS.MAX_VIDEO_DURATION_SEC,
      maxImageBytes: LIMITS.MAX_IMAGE_BYTES,
      maxImageWidth: LIMITS.MAX_IMAGE_WIDTH,
      maxImageHeight: LIMITS.MAX_IMAGE_HEIGHT,
      maxAudioBytes: LIMITS.MAX_AUDIO_BYTES,
      maxAudioDurationSec: LIMITS.MAX_AUDIO_DURATION_SEC,
      chunkSizeBytes: LIMITS.CHUNK_SIZE_BYTES
    },
    queue: {
      activeVideo: activeVideoCount,
      activeImage: activeImageCount,
      activeAudio: activeAudioCount,
      activeUpscale: activeUpscaleCount,
      queued: queue.length,
      queuedUpscale,
      queuedPriorityUpscale,
      maxConcurrentVideo: LIMITS.MAX_CONCURRENT_VIDEO,
      maxConcurrentImage: LIMITS.MAX_CONCURRENT_IMAGE,
      maxConcurrentAudio: LIMITS.MAX_CONCURRENT_AUDIO,
      maxConcurrentUpscale: LIMITS.MAX_CONCURRENT_UPSCALE,
      priorityConfigured: true
    },
    storage: {
      freeBytes: getFreeDiskBytes(),
      activeTempBytes: getTempUsageBytes()
    },
    formats: {
      video: VIDEO_OUTPUT_FORMATS,
      image: IMAGE_OUTPUT_FORMATS,
      audio: AUDIO_OUTPUT_FORMATS
    },
    upscale: {
      engine: 'FFmpeg + ImageMagick (Lanczos/Spline36 + CAS + Denoise 3D + Deblock)',
      maxWidth: LIMITS.MAX_IMAGE_WIDTH,
      maxHeight: LIMITS.MAX_IMAGE_HEIGHT,
      sampleDurationSec: 5,
      videoFormats: Array.from(UPSCALE_ALLOWED_VIDEO_FORMATS),
      imageFormats: Array.from(UPSCALE_ALLOWED_IMAGE_FORMATS),
      maxConcurrent: LIMITS.MAX_CONCURRENT_UPSCALE
    }
  };
}

export function createJob({ kind, filename, fileSize, targetFormat, options, priorityKey }, clientIp = 'unknown') {
  if (kind !== 'video' && kind !== 'image' && kind !== 'audio') {
    throw Object.assign(new Error('Tipo de mídia inválido. Escolha vídeo, imagem ou áudio.'), { status: 400 });
  }

  const parsedSize = Number(fileSize);
  if (!Number.isFinite(parsedSize) || parsedSize <= 0 || !Number.isInteger(parsedSize)) {
    throw Object.assign(new Error('Tamanho de arquivo inválido.'), { status: 400 });
  }

  const maxBytes = kind === 'video'
    ? LIMITS.MAX_VIDEO_BYTES
    : (kind === 'audio' ? LIMITS.MAX_AUDIO_BYTES : LIMITS.MAX_IMAGE_BYTES);
  if (parsedSize > maxBytes) {
    const label = kind === 'video' ? '5 GB' : (kind === 'audio' ? '500 MB' : '400 MB');
    throw Object.assign(new Error(`O arquivo excede o limite permitido de ${label}.`), { status: 413 });
  }

  const fmtMap = kind === 'video'
    ? VIDEO_FORMAT_MAP
    : (kind === 'audio' ? AUDIO_FORMAT_MAP : IMAGE_FORMAT_MAP);
  const fmtInfo = typeof targetFormat === 'string' ? fmtMap.get(targetFormat.toLowerCase()) : null;
  if (!fmtInfo) {
    throw Object.assign(new Error('Formato de saída não permitido.'), { status: 400 });
  }

  if (queue.length + activeVideoCount + activeImageCount + activeAudioCount >= LIMITS.MAX_QUEUED_JOBS) {
    throw Object.assign(new Error('A fila de conversão está cheia no momento. Aguarde alguns instantes e tente novamente.'), { status: 429 });
  }

  const freeBytes = getFreeDiskBytes();
  const requiredBytes = Math.ceil(parsedSize * 1.15) + LIMITS.MIN_FREE_DISK_BUFFER;
  if (freeBytes !== null && freeBytes < requiredBytes) {
    throw Object.assign(new Error('Espaço temporário insuficiente no servidor para processar este arquivo agora.'), { status: 507 });
  }

  const normalizedOptions = normalizeOptions(kind, fmtInfo.id, options);
  const isUpscale = Boolean(normalizedOptions.upscale && normalizedOptions.upscale.enabled);
  if (isUpscale) {
    const allowedSet = kind === 'video' ? UPSCALE_ALLOWED_VIDEO_FORMATS : UPSCALE_ALLOWED_IMAGE_FORMATS;
    if (!allowedSet.has(fmtInfo.id)) {
      throw Object.assign(new Error('Formato de saída não permitido para Upscale Pro.'), { status: 400 });
    }
  }

  let hasPriority = false;
  if (typeof priorityKey === 'string' && priorityKey.trim()) {
    if (!isUpscale) {
      throw Object.assign(new Error('A palavra secreta de prioridade está disponível apenas para a fila de upscale.'), { status: 400 });
    }
    const check = verifyPriorityKey(priorityKey, clientIp);
    hasPriority = check.valid;
  }

  const jobId = crypto.randomUUID();
  const jobDir = resolveSafeTempPath(jobId);
  if (!jobDir) {
    throw Object.assign(new Error('Falha ao criar pasta temporária.'), { status: 500 });
  }

  fs.mkdirSync(jobDir, { recursive: true });
  const inputPath = resolveSafeTempPath(jobId, 'input.bin');
  const outExt = fmtInfo.ext || fmtInfo.id;
  const outputPath = resolveSafeTempPath(jobId, `output.${outExt}`);
  const safeStem = sanitizeDownloadStem(filename);

  const suffix = isUpscale
    ? (normalizedOptions.upscale.sampleOnly ? '_upscale_amostra5s' : '_upscale')
    : '_convertido';

  const now = Date.now();
  const job = {
    id: jobId,
    kind,
    originalName: String(filename || 'arquivo').slice(0, 140),
    downloadName: `${safeStem}${suffix}.${outExt}`,
    expectedSize: parsedSize,
    uploadedBytes: 0,
    targetFormat: fmtInfo.id,
    outputExt: outExt,
    outputMime: fmtInfo.mime,
    options: normalizedOptions,
    priority: hasPriority,
    preempted: false,
    preemptedCount: 0,
    jobDir,
    inputPath,
    outputPath,
    inputRemoved: false,
    outputSize: 0,
    status: 'uploading', // uploading | queued | probing | converting | completed | error | canceled
    stage: hasPriority ? 'Aguardando envio (prioridade ativa)' : 'Aguardando envio',
    progress: 0,
    speed: null,
    etaSec: null,
    error: null,
    mediaInfo: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    downloadedAt: null,
    activeProc: null,
    writeInProgress: false
  };

  jobs.set(jobId, job);

  return {
    jobId: job.id,
    chunkSizeBytes: LIMITS.CHUNK_SIZE_BYTES,
    maxBytes,
    maxDurationSec: kind === 'video' ? LIMITS.MAX_VIDEO_DURATION_SEC : null,
    targetFormat: job.targetFormat,
    downloadName: job.downloadName,
    priority: job.priority
  };
}

export function getJob(jobId) {
  if (!isValidUuid(jobId)) return null;
  return jobs.get(jobId) || null;
}

export function serializeJob(job) {
  const queueIndex = job.status === 'queued' ? queue.indexOf(job.id) : -1;
  let upscaleQueuePosition = 0;
  if (job.status === 'queued' && isUpscaleJob(job)) {
    let pos = 0;
    for (const id of queue) {
      const qJob = jobs.get(id);
      if (qJob && isUpscaleJob(qJob)) {
        pos++;
        if (id === job.id) {
          upscaleQueuePosition = pos;
          break;
        }
      }
    }
  }
  return {
    id: job.id,
    kind: job.kind,
    isUpscale: isUpscaleJob(job),
    priority: Boolean(job.priority),
    preemptedCount: job.preemptedCount || 0,
    status: job.status,
    stage: job.stage,
    progress: job.progress,
    speed: job.speed,
    etaSec: job.etaSec,
    uploadedBytes: job.uploadedBytes,
    expectedSize: job.expectedSize,
    targetFormat: job.targetFormat,
    downloadName: job.downloadName,
    outputSize: job.outputSize,
    mediaInfo: job.mediaInfo,
    queuePosition: queueIndex >= 0 ? queueIndex + 1 : 0,
    upscaleQueuePosition,
    activeUpscale: activeUpscaleCount,
    error: job.error,
    downloadUrl: job.status === 'completed' ? `/api/convert/jobs/${job.id}/download` : null
  };
}

export function startJob(job) {
  if (job.status !== 'uploading') {
    throw Object.assign(new Error('Este trabalho não está aguardando início.'), { status: 409 });
  }
  if (job.writeInProgress) {
    throw Object.assign(new Error('Ainda há uma parte do envio em gravação.'), { status: 409 });
  }
  if (job.uploadedBytes !== job.expectedSize) {
    throw Object.assign(new Error('Envio incompleto. Reenvie o arquivo antes de converter.'), { status: 400 });
  }

  const upscale = isUpscaleJob(job);
  job.status = 'queued';
  job.stage = job.priority
    ? 'Na fila prioritária de upscale'
    : (upscale ? 'Na fila de upscale (1 por vez para proteger o servidor)' : 'Na fila de conversão');
  job.progress = 0;
  job.updatedAt = Date.now();
  enqueueJob(job);
  if (upscale && job.priority) {
    preemptActiveUpscaleIfNormal();
  }
  processQueue();
  return serializeJob(job);
}

export function promoteJobToPriority(jobId, rawKey, clientIp = 'unknown') {
  const job = getJob(jobId);
  if (!job) {
    throw Object.assign(new Error('Trabalho não encontrado ou expirado.'), { status: 404 });
  }
  if (!isUpscaleJob(job)) {
    throw Object.assign(new Error('A prioridade está disponível apenas para a fila de upscale.'), { status: 400 });
  }
  if (job.status === 'completed' || job.status === 'error' || job.status === 'canceled') {
    throw Object.assign(new Error('Este trabalho já foi finalizado.'), { status: 409 });
  }
  if (typeof rawKey !== 'string' || !rawKey.trim()) {
    throw Object.assign(new Error('Informe a palavra secreta para pular para a vez.'), { status: 400 });
  }

  verifyPriorityKey(rawKey, clientIp);
  job.priority = true;
  job.updatedAt = Date.now();

  if (job.status === 'queued') {
    job.stage = 'Prioridade confirmada — assumindo a vez';
    enqueueJob(job);
    preemptActiveUpscaleIfNormal();
    processQueue();
  } else if (job.status === 'uploading') {
    job.stage = 'Aguardando envio (prioridade ativa)';
  }

  return serializeJob(job);
}

export function cancelJob(jobId) {
  const job = getJob(jobId);
  if (!job) return false;

  job.status = 'canceled';
  job.preempted = false;
  job.stage = 'Cancelado e arquivos temporários removidos';
  job.updatedAt = Date.now();

  const qIdx = queue.indexOf(job.id);
  if (qIdx >= 0) queue.splice(qIdx, 1);

  if (job.activeProc && !job.activeProc.killed) {
    const proc = job.activeProc;
    try { proc.kill('SIGTERM'); } catch {}
    setTimeout(() => {
      try { if (!proc.killed) proc.kill('SIGKILL'); } catch {}
    }, 1500).unref();
  }

  safeRemoveDir(job.jobDir);
  job.inputRemoved = true;
  jobs.delete(job.id);
  return true;
}

export function markJobDownloaded(job) {
  if (!job) return;
  job.downloadedAt = Date.now();
  job.updatedAt = Date.now();
}

function sweepExpiredJobs() {
  pruneFailedKeyAttempts();
  const now = Date.now();
  for (const job of Array.from(jobs.values())) {
    if (job.status === 'uploading' && now - job.updatedAt > LIMITS.UPLOAD_IDLE_TTL_MS) {
      safeRemoveDir(job.jobDir);
      jobs.delete(job.id);
      continue;
    }
    if (job.status === 'completed') {
      const refTime = job.downloadedAt || job.completedAt || job.updatedAt;
      const ttl = job.downloadedAt ? LIMITS.POST_DOWNLOAD_TTL_MS : LIMITS.OUTPUT_TTL_MS;
      if (now - refTime > ttl) {
        safeRemoveDir(job.jobDir);
        jobs.delete(job.id);
      }
      continue;
    }
    if ((job.status === 'error' || job.status === 'canceled') && now - job.updatedAt > LIMITS.ERROR_TTL_MS) {
      safeRemoveDir(job.jobDir);
      jobs.delete(job.id);
    }
  }
}

function processQueue() {
  for (let i = 0; i < queue.length; i++) {
    const job = jobs.get(queue[i]);
    if (!job || job.status !== 'queued') {
      queue.splice(i, 1);
      i--;
      continue;
    }
    if (job.preempted) {
      continue;
    }
    if (isUpscaleJob(job) && activeUpscaleCount >= LIMITS.MAX_CONCURRENT_UPSCALE) {
      continue;
    }
    if (job.kind === 'video' && activeVideoCount >= LIMITS.MAX_CONCURRENT_VIDEO) {
      continue;
    }
    if (job.kind === 'image' && activeImageCount >= LIMITS.MAX_CONCURRENT_IMAGE) {
      continue;
    }
    if (job.kind === 'audio' && activeAudioCount >= LIMITS.MAX_CONCURRENT_AUDIO) {
      continue;
    }

    queue.splice(i, 1);
    i--;
    runJob(job);
  }
}

function runCommandCapture(bin, args, job, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    if (job) job.activeProc = proc;

    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch {}
      reject(new Error('Tempo limite atingido ao analisar o arquivo.'));
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      if (stdout.length < 64 * 1024) stdout += chunk.toString('utf8');
    });
    proc.stderr.on('data', (chunk) => {
      if (stderr.length < 32 * 1024) stderr += chunk.toString('utf8');
    });
    proc.on('error', (err) => {
      clearTimeout(timer);
      if (job && job.activeProc === proc) job.activeProc = null;
      reject(err);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (job && job.activeProc === proc) job.activeProc = null;
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(stderr.trim() || `${bin} encerrou com código ${code}`));
    });
  });
}

async function runJob(job) {
  const upscale = isUpscaleJob(job);
  if (upscale) {
    activeUpscaleCount++;
    activeUpscaleJobId = job.id;
  }
  if (job.kind === 'video') activeVideoCount++;
  else if (job.kind === 'audio') activeAudioCount++;
  else activeImageCount++;

  try {
    if (job.kind === 'video') {
      await runVideoJob(job);
    } else if (job.kind === 'audio') {
      await runAudioJob(job);
    } else {
      await runImageJob(job);
    }

    if (job.status === 'canceled' || job.preempted) return;

    const stat = fs.statSync(job.outputPath);
    if (stat.size <= 0) {
      throw new Error('O arquivo convertido ficou vazio.');
    }

    // Delete temporary input right away to free disk space
    safeRemoveFile(job.inputPath);
    job.inputRemoved = true;

    job.outputSize = stat.size;
    job.status = 'completed';
    job.stage = upscale ? 'Upscale concluído' : 'Conversão concluída';
    job.progress = 100;
    job.speed = null;
    job.etaSec = 0;
    job.completedAt = Date.now();
    job.updatedAt = Date.now();
  } catch (err) {
    if (job.status === 'canceled' || job.preempted) return;
    job.status = 'error';
    job.stage = upscale ? 'Falha no upscale' : 'Falha na conversão';
    job.error = err.message || 'Erro inesperado durante o processamento.';
    job.updatedAt = Date.now();
    safeRemoveDir(job.jobDir);
    job.inputRemoved = true;
  } finally {
    if (upscale) {
      activeUpscaleCount = Math.max(0, activeUpscaleCount - 1);
      if (activeUpscaleJobId === job.id) activeUpscaleJobId = null;
    }
    if (job.kind === 'video') activeVideoCount = Math.max(0, activeVideoCount - 1);
    else if (job.kind === 'audio') activeAudioCount = Math.max(0, activeAudioCount - 1);
    else activeImageCount = Math.max(0, activeImageCount - 1);
    if (job.preempted) {
      job.preempted = false;
      job.updatedAt = Date.now();
    }
    processQueue();
  }
}

async function runImageJob(job) {
  job.status = 'probing';
  job.stage = 'Validando formato e resolução da imagem';
  job.progress = 10;
  job.updatedAt = Date.now();

  let identifyOut;
  try {
    const res = await runCommandCapture('identify', [
      '-limit', 'memory', '256MiB',
      '-limit', 'map', '512MiB',
      '-limit', 'disk', '1GiB',
      '-limit', 'time', '45',
      '-format', '%m|%w|%h\n',
      `${job.inputPath}[0]`
    ], job, 45000);
    identifyOut = res.stdout.trim().split('\n')[0] || '';
  } catch {
    throw new Error('Arquivo de imagem inválido ou formato não suportado.');
  }

  const [rawCoder, rawW, rawH] = identifyOut.split('|');
  const safeCoder = ALLOWED_IMAGE_INPUT_CODERS.get((rawCoder || '').toUpperCase());
  const width = parseInt(rawW, 10);
  const height = parseInt(rawH, 10);

  if (!safeCoder || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('Formato de imagem não permitido ou arquivo corrompido.');
  }

  const exceeds4k =
    Math.max(width, height) > LIMITS.MAX_IMAGE_WIDTH ||
    Math.min(width, height) > LIMITS.MAX_IMAGE_HEIGHT;

  if (exceeds4k && !job.options.autoFit4k) {
    throw new Error(`A imagem tem ${width}×${height} px e excede o limite de 4K (3840×2160). Ative o ajuste automático para 4K.`);
  }

  const upscale = job.options.upscale;
  const isUpscale = Boolean(upscale && upscale.enabled);
  let targetDim = null;
  if (isUpscale && job.targetFormat !== 'ico') {
    targetDim = computeTargetDimensions(width, height, upscale.scale, LIMITS.MAX_IMAGE_WIDTH, LIMITS.MAX_IMAGE_HEIGHT, false);
  }

  job.mediaInfo = {
    width,
    height,
    targetWidth: targetDim ? targetDim.w : null,
    targetHeight: targetDim ? targetDim.h : null,
    upscaled: isUpscale,
    inputFormat: safeCoder
  };
  job.status = 'converting';
  job.stage = isUpscale
    ? `Aplicando upscale (${width}×${height} → ${targetDim ? `${targetDim.w}×${targetDim.h}` : 'otimizado'})`
    : `Convertendo imagem para ${job.targetFormat.toUpperCase()}`;
  job.progress = 40;
  job.updatedAt = Date.now();

  const fmtInfo = IMAGE_FORMAT_MAP.get(job.targetFormat);
  const outCoder = fmtInfo.coder || job.targetFormat;

  const args = [
    '-limit', 'memory', '256MiB',
    '-limit', 'map', '512MiB',
    '-limit', 'disk', '1GiB',
    '-limit', 'time', '120',
    `${safeCoder}:${job.inputPath}`
  ];

  // For single-frame targets when input is animated GIF/WEBP, keep first frame unless output is GIF/WEBP
  if (job.targetFormat !== 'gif' && job.targetFormat !== 'webp') {
    args[args.length - 1] = `${safeCoder}:${job.inputPath}[0]`;
  }

  if ((safeCoder === 'gif' || safeCoder === 'webp') && (job.targetFormat === 'gif' || job.targetFormat === 'webp')) {
    args.push('-coalesce');
  }

  args.push('-auto-orient', '-colorspace', 'sRGB');

  if (job.options.stripMetadata) {
    args.push('-strip');
  }

  if (isUpscale && targetDim) {
    if (upscale.denoise >= 55) {
      args.push('-despeckle');
    } else if (upscale.denoise >= 20) {
      args.push('-enhance');
    }
    const filterName = upscale.scaler === 'spline36' ? 'Spline' : 'Lanczos';
    args.push('-filter', filterName);
    if (upscale.scale !== 'original') {
      args.push('-resize', `${targetDim.w}x${targetDim.h}`);
    }
    if (upscale.sharpness > 0) {
      const sigma = (0.7 + (upscale.sharpness / 100) * 0.8).toFixed(2);
      const amount = (0.35 + (upscale.sharpness / 100) * 0.95).toFixed(2);
      args.push('-unsharp', `0x${sigma}+${amount}+0.02`);
    }
    if (upscale.colorBoost) {
      args.push('-modulate', '100,108,100', '-sigmoidal-contrast', '2x50%');
    }
  } else if (job.targetFormat === 'ico') {
    args.push('-resize', '256x256>', '-define', 'icon:auto-resize=256,128,64,48,32,16');
  } else if (job.options.resize !== 'original' && IMAGE_MAX_DIM_MAP.has(job.options.resize)) {
    const dim = IMAGE_MAX_DIM_MAP.get(job.options.resize);
    const maxLong = width >= height ? dim.w : dim.h;
    const maxShort = width >= height ? dim.h : dim.w;
    args.push('-resize', `${maxLong}x${maxShort}>`);
  } else if (exceeds4k && job.options.autoFit4k) {
    const maxLong = width >= height ? LIMITS.MAX_IMAGE_WIDTH : LIMITS.MAX_IMAGE_HEIGHT;
    const maxShort = width >= height ? LIMITS.MAX_IMAGE_HEIGHT : LIMITS.MAX_IMAGE_WIDTH;
    args.push('-resize', `${maxLong}x${maxShort}>`);
  }

  if (!fmtInfo.supportsTransparency) {
    args.push('-background', '#000000', '-alpha', 'remove', '-alpha', 'off');
  }

  if (fmtInfo.supportsQuality) {
    args.push('-quality', String(job.options.quality));
  }

  if (job.targetFormat === 'jpg') {
    args.push('-interlace', 'none', '-sampling-factor', '4:2:0');
  }

  args.push(`${outCoder}:${job.outputPath}`);

  await runCommandCapture('convert', args, job, 120000);
}

async function runAudioJob(job) {
  job.status = 'probing';
  job.stage = 'Analisando trilha e metadados de áudio';
  job.progress = 5;
  job.updatedAt = Date.now();

  let probeJson;
  try {
    const res = await runCommandCapture('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration,bit_rate,format_name:stream=codec_type,codec_name,sample_rate,channels,duration',
      '-of', 'json',
      job.inputPath
    ], job, 45000);
    probeJson = JSON.parse(res.stdout);
  } catch {
    throw new Error('Arquivo de áudio inválido ou formato não reconhecido.');
  }

  const streams = Array.isArray(probeJson.streams) ? probeJson.streams : [];
  const audioStream = streams.find((s) => s.codec_type === 'audio');
  if (!audioStream) {
    throw new Error('Nenhuma faixa de áudio encontrada neste arquivo.');
  }

  const formatDuration = Number(probeJson.format && probeJson.format.duration);
  const streamDuration = Number(audioStream.duration);
  const durationSec = Number.isFinite(formatDuration) && formatDuration > 0
    ? formatDuration
    : (Number.isFinite(streamDuration) && streamDuration > 0 ? streamDuration : NaN);

  if (Number.isFinite(durationSec) && durationSec > LIMITS.MAX_AUDIO_DURATION_SEC) {
    throw new Error('O áudio ultrapassa o limite máximo permitido de 3 horas.');
  }

  const safeDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 1;
  const { audioBitrate, sampleRate, channels, normalize, fadeIn, fadeOut, trimStart, trimEnd } = job.options;

  let effectiveStart = 0;
  let effectiveEnd = safeDuration;
  if (trimStart !== null && trimStart < safeDuration - 0.1) {
    effectiveStart = trimStart;
  }
  if (trimEnd !== null && trimEnd > effectiveStart + 0.1) {
    effectiveEnd = Math.min(safeDuration, trimEnd);
  }
  const effectiveDuration = Math.max(0.1, effectiveEnd - effectiveStart);

  job.mediaInfo = {
    durationSec: Number.isFinite(durationSec) && durationSec > 0 ? durationSec : null,
    sampleRate: audioStream.sample_rate ? Number(audioStream.sample_rate) : null,
    channels: audioStream.channels ? Number(audioStream.channels) : null,
    inputCodec: audioStream.codec_name || null,
    bitRate: probeJson.format && probeJson.format.bit_rate ? Number(probeJson.format.bit_rate) : null,
    trimmed: effectiveStart > 0 || (trimEnd !== null && effectiveEnd < safeDuration - 0.05)
  };

  const fmtInfo = AUDIO_FORMAT_MAP.get(job.targetFormat);
  job.status = 'converting';
  job.stage = `Convertendo áudio para ${fmtInfo.label}`;
  job.progress = 8;
  job.updatedAt = Date.now();

  const args = [
    '-hide_banner',
    '-y',
    '-i', job.inputPath,
    '-progress', 'pipe:1',
    '-nostats',
    '-vn'
  ];

  if (effectiveStart > 0) {
    args.push('-ss', effectiveStart.toFixed(3));
  }
  if (job.mediaInfo.trimmed && effectiveEnd > effectiveStart + 0.05) {
    args.push('-t', effectiveDuration.toFixed(3));
  }

  const filters = [];
  if (normalize) {
    filters.push('loudnorm=I=-16:TP=-1.5:LRA=11');
  }
  if (fadeIn > 0) {
    const safeFadeIn = Math.min(fadeIn, Math.max(0.05, effectiveDuration * 0.45));
    filters.push(`afade=t=in:st=0:d=${safeFadeIn.toFixed(2)}`);
  }
  if (fadeOut > 0) {
    const safeFadeOut = Math.min(fadeOut, Math.max(0.05, effectiveDuration * 0.45));
    const stOut = Math.max(0, effectiveDuration - safeFadeOut);
    filters.push(`afade=t=out:st=${stOut.toFixed(2)}:d=${safeFadeOut.toFixed(2)}`);
  }

  if (filters.length > 0) {
    args.push('-af', filters.join(','));
  }

  if (sampleRate !== 'original') {
    args.push('-ar', sampleRate);
  }
  if (channels !== 'original') {
    args.push('-ac', channels);
  }

  switch (fmtInfo.id) {
    case 'mp3':
      args.push('-c:a', 'libmp3lame', '-b:a', audioBitrate);
      break;
    case 'wav':
      args.push('-c:a', 'pcm_s16le');
      break;
    case 'flac':
      args.push('-c:a', 'flac');
      break;
    case 'aac':
      args.push('-c:a', 'aac', '-b:a', audioBitrate, '-movflags', '+faststart');
      break;
    case 'ogg':
      args.push('-c:a', 'libvorbis', '-b:a', audioBitrate);
      break;
    case 'opus':
      args.push('-c:a', 'libopus', '-b:a', audioBitrate);
      break;
    case 'aiff':
      args.push('-c:a', 'pcm_s16be', '-f', 'aiff');
      break;
  }

  args.push(job.outputPath);
  await runFfmpegWithProgress(job, args, effectiveDuration);
}

async function runVideoJob(job) {
  job.status = 'probing';
  job.stage = 'Analisando duração e trilhas do vídeo';
  job.progress = 3;
  job.updatedAt = Date.now();

  let probeJson;
  try {
    const res = await runCommandCapture('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration,format_name:stream=index,codec_type,codec_name,width,height:stream_disposition=attached_pic',
      '-of', 'json',
      job.inputPath
    ], job, 45000);
    probeJson = JSON.parse(res.stdout);
  } catch {
    throw new Error('Arquivo de vídeo inválido ou formato não reconhecido.');
  }

  const streams = Array.isArray(probeJson.streams) ? probeJson.streams : [];
  const videoStream = streams.find((s) => s.codec_type === 'video' && !(s.disposition && Number(s.disposition.attached_pic) === 1))
    || streams.find((s) => s.codec_type === 'video');
  const audioStream = streams.find((s) => s.codec_type === 'audio');
  const formatDuration = Number(probeJson.format && probeJson.format.duration);
  const streamDuration = Number(videoStream && videoStream.duration);
  const durationSec = Number.isFinite(formatDuration) && formatDuration > 0
    ? formatDuration
    : (Number.isFinite(streamDuration) && streamDuration > 0 ? streamDuration : NaN);

  if (!videoStream) {
    throw new Error('Nenhuma trilha de vídeo encontrada neste arquivo.');
  }

  const fmtInfo = VIDEO_FORMAT_MAP.get(job.targetFormat);
  const isImageAnimInput = probeJson.format && /gif|webp|image2|png_pipe/.test(String(probeJson.format.format_name || ''));

  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    if (!isImageAnimInput) {
      throw new Error('Não foi possível validar a duração do vídeo.');
    }
  } else if (durationSec > LIMITS.MAX_VIDEO_DURATION_SEC) {
    const hrs = (durationSec / 3600).toFixed(2).replace('.', ',');
    throw new Error(`O vídeo possui ${hrs} h e ultrapassa o limite máximo permitido de 3 horas.`);
  }

  if (fmtInfo.category === 'audio' && !audioStream) {
    throw new Error('Este vídeo não possui faixa de áudio para extração.');
  }

  const safeDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 1;

  const upscale = job.options.upscale;
  const isUpscale = Boolean(upscale && upscale.enabled);
  const effectiveDuration = isUpscale && upscale.sampleOnly ? Math.min(safeDuration, 5) : safeDuration;
  const targetDim = isUpscale && videoStream.width && videoStream.height
    ? computeTargetDimensions(videoStream.width, videoStream.height, upscale.scale, LIMITS.MAX_IMAGE_WIDTH, LIMITS.MAX_IMAGE_HEIGHT, true)
    : null;

  job.mediaInfo = {
    durationSec: Number.isFinite(durationSec) && durationSec > 0 ? durationSec : null,
    width: videoStream.width || null,
    height: videoStream.height || null,
    targetWidth: targetDim ? targetDim.w : null,
    targetHeight: targetDim ? targetDim.h : null,
    upscaled: isUpscale,
    sampleOnly: isUpscale && upscale.sampleOnly,
    inputCodec: videoStream.codec_name || null,
    hasAudio: Boolean(audioStream)
  };

  job.status = 'converting';
  job.stage = isUpscale
    ? (upscale.sampleOnly
      ? `Testando amostra (5s) em ${targetDim ? `${targetDim.w}×${targetDim.h}` : fmtInfo.label}`
      : `Processando upscale para ${targetDim ? `${targetDim.w}×${targetDim.h}` : fmtInfo.label}`)
    : `Convertendo para ${fmtInfo.label}`;
  job.progress = 1;
  job.updatedAt = Date.now();

  const args = buildFfmpegArgs(job, fmtInfo, Boolean(audioStream), targetDim, videoStream, audioStream);
  await runFfmpegWithProgress(job, args, effectiveDuration);
}

function buildUpscaleVideoFilters(upscale, targetDim, fps) {
  const filters = [];

  if (upscale.deinterlace) {
    filters.push('yadif=0:-1:0');
  }

  if (upscale.deblock) {
    const mode = (upscale.preset === 'denoise' || (upscale.preset === 'anime' && upscale.denoise >= 50))
      ? 'strong'
      : 'weak';
    filters.push(`deblock=filter=${mode}:block=4`);
  }

  if (upscale.denoise > 0) {
    const t = upscale.denoise / 100;
    const lumaS = (0.6 + t * 3.8).toFixed(2);
    const chromaS = (0.5 + t * 2.8).toFixed(2);
    const lumaT = (1.2 + t * 5.0).toFixed(2);
    const chromaT = (1.0 + t * 4.0).toFixed(2);
    filters.push(`hqdn3d=${lumaS}:${chromaS}:${lumaT}:${chromaT}`);
  }

  const scalerFlag = upscale.scaler === 'spline36' ? 'spline' : 'lanczos';
  if (targetDim && targetDim.w > 0 && targetDim.h > 0) {
    filters.push(`scale=${targetDim.w}:${targetDim.h}:flags=${scalerFlag}+accurate_rnd+full_chroma_int`);
  } else {
    filters.push('scale=trunc(iw/2)*2:trunc(ih/2)*2');
  }

  if (upscale.sharpness > 0) {
    const casStrength = Math.min(0.92, (upscale.sharpness / 100) * 0.90).toFixed(2);
    filters.push(`cas=strength=${casStrength}`);
    if (upscale.sharpness >= 70) {
      const extra = (((upscale.sharpness - 70) / 30) * 0.35 + 0.15).toFixed(2);
      filters.push(`unsharp=3:3:${extra}:3:3:0.0`);
    }
  }

  if (upscale.deband) {
    filters.push('gradfun=strength=1.4:radius=8');
  }

  if (upscale.colorBoost) {
    filters.push('eq=contrast=1.04:saturation=1.08:gamma=1.01');
  }

  if (fps !== 'original') {
    filters.push(`fps=${fps}`);
  }

  return filters;
}

function pickH264Level(srcW, srcH, targetDim, resolution) {
  const resBoxes = { '2160p': 3840, '1440p': 2560, '1080p': 1920, '720p': 1280, '480p': 854 };
  let maxSide = Math.max(Number(srcW) || 0, Number(srcH) || 0);
  if (targetDim && targetDim.w && targetDim.h) {
    maxSide = Math.max(targetDim.w, targetDim.h);
  } else if (resolution && resBoxes[resolution]) {
    maxSide = Math.min(maxSide || resBoxes[resolution], resBoxes[resolution]);
  }
  return maxSide > 2048 ? '5.1' : '4.2';
}

function buildFfmpegArgs(job, fmtInfo, hasAudio, targetDim = null, videoStream = null, audioStream = null) {
  const { crf, speed, resolution, fps, codec, audioBitrate, mute, upscale } = job.options;
  const isUpscale = Boolean(upscale && upscale.enabled);
  const preset = VIDEO_PRESET_MAP.get(speed) || 'veryfast';
  const vMap = videoStream && Number.isInteger(videoStream.index) ? `0:${videoStream.index}` : '0:v:0';
  const aMap = audioStream && Number.isInteger(audioStream.index) ? `0:${audioStream.index}?` : '0:a:0?';

  const base = [
    '-hide_banner',
    '-y',
    '-i', job.inputPath,
    '-progress', 'pipe:1',
    '-nostats',
    '-threads', '2'
  ];

  if (isUpscale && upscale.sampleOnly) {
    base.push('-t', '5');
  }

  if (fmtInfo.category === 'audio') {
    base.push('-map', aMap, '-vn', '-dn', '-sn');
    switch (fmtInfo.id) {
      case 'mp3':
        base.push('-c:a', 'libmp3lame', '-b:a', audioBitrate);
        break;
      case 'aac':
        base.push('-c:a', 'aac', '-profile:a', 'aac_low', '-ar', '48000', '-b:a', audioBitrate, '-movflags', '+faststart');
        break;
      case 'wav':
        base.push('-c:a', 'pcm_s16le');
        break;
      case 'flac':
        base.push('-c:a', 'flac');
        break;
      case 'ogg':
        base.push('-c:a', 'libvorbis', '-b:a', audioBitrate);
        break;
      case 'opus':
        base.push('-c:a', 'libopus', '-b:a', audioBitrate);
        break;
    }
    base.push(job.outputPath);
    return base;
  }

  const filters = isUpscale ? buildUpscaleVideoFilters(upscale, targetDim, fps) : [];
  if (!isUpscale) {
    const scaleExpr = VIDEO_SCALE_MAP.get(resolution);
    if (fmtInfo.id === 'gif') {
      const gifFps = fps !== 'original' ? Math.min(15, Number(fps)) : 12;
      filters.push(`fps=${gifFps}`);
      filters.push('scale=720:-2:flags=lanczos');
      filters.push('split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer');
      base.push('-map', vMap, '-dn', '-sn', '-vf', filters.join(','), '-loop', '0', job.outputPath);
      return base;
    }

    if (scaleExpr) filters.push(scaleExpr);
    if (fps !== 'original') filters.push(`fps=${fps}`);

    if (fmtInfo.id === 'webp') {
      if (fps === 'original') filters.push('fps=12');
      if (!scaleExpr) filters.push('scale=960:-2:force_original_aspect_ratio=decrease');
      base.push('-map', vMap, '-dn', '-sn', '-vf', filters.join(','), '-c:v', 'libwebp_anim', '-lossless', '0', '-compression_level', '4', '-q:v', String(Math.max(30, 100 - crf * 2)), '-loop', '0', '-an', job.outputPath);
      return base;
    }

    if (fmtInfo.id === 'apng') {
      if (fps === 'original') filters.push('fps=12');
      if (!scaleExpr) filters.push('scale=720:-2:force_original_aspect_ratio=decrease');
      base.push('-map', vMap, '-dn', '-sn', '-vf', filters.join(','), '-plays', '0', '-f', 'apng', '-an', job.outputPath);
      return base;
    }

    // Always guarantee even dimensions for yuv420p codecs (prevents crash on odd-sized videos)
    if (!scaleExpr) {
      filters.push('scale=trunc(iw/2)*2:trunc(ih/2)*2');
    }
  }

  // Square pixels and explicit 8-bit 4:2:0 prevent After Effects, QuickTime, and upload errors.
  filters.push('setsar=1');
  if (['mp4', 'mov', 'mkv', 'webm'].includes(fmtInfo.id)) {
    filters.push('format=yuv420p');
  }

  const shouldIncludeAudio = hasAudio && !mute;
  // Drop subtitles, cover art, timecode, and data tracks that break After Effects and uploaders.
  base.push('-map', vMap);
  if (shouldIncludeAudio) base.push('-map', aMap);
  base.push('-dn', '-sn');

  if (filters.length > 0) {
    base.push('-vf', filters.join(','));
  }

  // Force constant frame rate so VFR phone/screen clips import cleanly into After Effects.
  base.push('-vsync', 'cfr');

  const h264Level = pickH264Level(videoStream && videoStream.width, videoStream && videoStream.height, targetDim, resolution);

  switch (fmtInfo.id) {
    case 'mp4':
    case 'mov':
      base.push(
        '-c:v', 'libx264',
        '-preset', preset,
        '-crf', String(crf),
        '-profile:v', 'high',
        '-level:v', h264Level,
        '-pix_fmt', 'yuv420p',
        '-tag:v', 'avc1',
        '-colorspace', 'bt709',
        '-color_primaries', 'bt709',
        '-color_trc', 'bt709',
        '-color_range', 'tv',
        '-video_track_timescale', '90000',
        '-movflags', '+faststart'
      );
      if (shouldIncludeAudio) {
        base.push('-c:a', 'aac', '-profile:a', 'aac_low', '-b:a', audioBitrate, '-ar', '48000', '-ac', '2');
      } else {
        base.push('-an');
      }
      break;
    case 'mkv':
      if (codec === 'h265') {
        base.push(
          '-c:v', 'libx265',
          '-preset', preset,
          '-crf', String(Math.min(35, crf + 2)),
          '-pix_fmt', 'yuv420p',
          '-colorspace', 'bt709',
          '-color_primaries', 'bt709',
          '-color_trc', 'bt709',
          '-color_range', 'tv'
        );
      } else {
        base.push(
          '-c:v', 'libx264',
          '-preset', preset,
          '-crf', String(crf),
          '-profile:v', 'high',
          '-level:v', h264Level,
          '-pix_fmt', 'yuv420p',
          '-colorspace', 'bt709',
          '-color_primaries', 'bt709',
          '-color_trc', 'bt709',
          '-color_range', 'tv'
        );
      }
      if (shouldIncludeAudio) {
        base.push('-c:a', 'aac', '-profile:a', 'aac_low', '-b:a', audioBitrate, '-ar', '48000', '-ac', '2');
      } else {
        base.push('-an');
      }
      break;
    case 'webm':
      base.push('-c:v', 'libvpx-vp9', '-crf', String(Math.min(40, crf + 8)), '-b:v', '0', '-deadline', 'realtime', '-cpu-used', speed === 'high' ? '2' : '5', '-row-mt', '1', '-pix_fmt', 'yuv420p');
      if (shouldIncludeAudio) base.push('-c:a', 'libopus', '-b:a', audioBitrate, '-ar', '48000', '-ac', '2');
      else base.push('-an');
      break;
    case 'avi':
      base.push('-c:v', 'mpeg4', '-q:v', String(Math.max(2, Math.min(20, Math.round(crf / 2)))));
      if (shouldIncludeAudio) base.push('-c:a', 'libmp3lame', '-b:a', audioBitrate, '-ar', '48000', '-ac', '2');
      else base.push('-an');
      break;
    case 'flv':
      base.push('-c:v', 'flv', '-q:v', String(Math.max(2, Math.min(20, Math.round(crf / 2)))));
      if (shouldIncludeAudio) base.push('-c:a', 'aac', '-profile:a', 'aac_low', '-ar', '44100', '-ac', '2', '-b:a', audioBitrate);
      else base.push('-an');
      break;
    case 'wmv':
      base.push('-c:v', 'wmv2', '-q:v', String(Math.max(2, Math.min(20, Math.round(crf / 2)))));
      if (shouldIncludeAudio) base.push('-c:a', 'wmav2', '-b:a', audioBitrate, '-ar', '48000', '-ac', '2');
      else base.push('-an');
      break;
    case 'ogv':
      base.push('-c:v', 'libtheora', '-q:v', String(Math.max(1, Math.min(10, Math.round((40 - crf) / 3.5)))));
      if (shouldIncludeAudio) base.push('-c:a', 'libvorbis', '-b:a', audioBitrate, '-ar', '48000', '-ac', '2');
      else base.push('-an');
      break;
  }

  base.push(job.outputPath);
  return base;
}

function runFfmpegWithProgress(job, args, durationSec) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    job.activeProc = proc;

    let stdoutBuf = '';
    let stderrTail = '';
    let latestSpeed = null;

    proc.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split('\n');
      stdoutBuf = lines.pop() || '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (line.startsWith('out_time_us=')) {
          const us = Number(line.slice(12));
          if (Number.isFinite(us) && us >= 0) {
            const curSec = us / 1_000_000;
            const pct = Math.min(99, Math.max(1, Math.round((curSec / durationSec) * 100)));
            job.progress = pct;
            job.updatedAt = Date.now();
            if (latestSpeed && latestSpeed > 0) {
              job.etaSec = Math.max(0, Math.round((durationSec - curSec) / latestSpeed));
            }
          }
        } else if (line.startsWith('speed=')) {
          const s = line.slice(6).trim();
          job.speed = s && s !== 'N/A' ? s : null;
          const m = s.match(/^([0-9.]+)x$/);
          if (m) latestSpeed = parseFloat(m[1]);
        }
      }
    });

    proc.stderr.on('data', (chunk) => {
      stderrTail += chunk.toString('utf8');
      if (stderrTail.length > 4000) stderrTail = stderrTail.slice(-4000);
    });

    proc.on('error', (err) => {
      if (job.activeProc === proc) job.activeProc = null;
      reject(err);
    });

    proc.on('close', (code) => {
      if (job.activeProc === proc) job.activeProc = null;
      if (job.status === 'canceled') return reject(new Error('Cancelado'));
      if (job.preempted) return reject(new Error('Preemptado'));
      if (code === 0) return resolve();
      const lastErr = stderrTail.split('\n').filter((l) => l.trim()).slice(-2).join(' ');
      reject(new Error(lastErr || `FFmpeg encerrou com código ${code}`));
    });
  });
}
