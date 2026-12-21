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
  CHUNK_SIZE_BYTES: 1024 * 1024,           // 1 MB per upload chunk (strict proxy-safe, minimal RAM)
  MAX_SINGLE_CHUNK_BYTES: 16 * 1024 * 1024,
  MIN_FREE_DISK_BUFFER: 256 * 1024 * 1024, // keep at least 256 MB headroom
  UPLOAD_IDLE_TTL_MS: 15 * 60 * 1000,      // 15 min idle upload expiry
  OUTPUT_TTL_MS: 30 * 60 * 1000,           // 30 min completed output expiry
  POST_DOWNLOAD_TTL_MS: 10 * 60 * 1000,    // 10 min after download finishes
  ERROR_TTL_MS: 5 * 60 * 1000,
  MAX_CONCURRENT_VIDEO: 1,
  MAX_CONCURRENT_IMAGE: 2,
  MAX_QUEUED_JOBS: 12
};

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

const VIDEO_FORMAT_MAP = new Map(VIDEO_OUTPUT_FORMATS.map((f) => [f.id, f]));
const IMAGE_FORMAT_MAP = new Map(IMAGE_OUTPUT_FORMATS.map((f) => [f.id, f]));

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
const ALLOWED_AUDIO_BITRATES = new Set(['128k', '192k', '256k', '320k']);
const ALLOWED_IMAGE_SIZES = new Set(['original', '4k', '1440p', '1080p', '720p']);

const IMAGE_MAX_DIM_MAP = new Map([
  ['4k', { w: 3840, h: 2160 }],
  ['1440p', { w: 2560, h: 1440 }],
  ['1080p', { w: 1920, h: 1080 }],
  ['720p', { w: 1280, h: 720 }]
]);

const jobs = new Map();
const queue = [];
let activeVideoCount = 0;
let activeImageCount = 0;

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

function normalizeOptions(kind, targetFormat, rawOptions) {
  const opts = rawOptions && typeof rawOptions === 'object' ? rawOptions : {};
  if (kind === 'image') {
    const qualityNum = Number(opts.quality);
    const quality = Number.isFinite(qualityNum) ? Math.min(100, Math.max(10, Math.round(qualityNum))) : 88;
    const resize = ALLOWED_IMAGE_SIZES.has(opts.resize) ? opts.resize : 'original';
    const autoFit4k = opts.autoFit4k !== false;
    const stripMetadata = opts.stripMetadata !== false;
    return { quality, resize, autoFit4k, stripMetadata };
  }

  const crfNum = Number(opts.crf);
  const crf = Number.isFinite(crfNum) ? Math.min(35, Math.max(14, Math.round(crfNum))) : 23;
  const qualityPreset = VIDEO_PRESET_MAP.has(opts.speed) ? opts.speed : 'fast';
  const resolution = VIDEO_SCALE_MAP.has(opts.resolution) ? opts.resolution : 'original';
  const fps = ALLOWED_FPS.has(String(opts.fps || 'original')) ? String(opts.fps || 'original') : 'original';
  const codec = ALLOWED_VIDEO_CODECS.has(opts.codec) ? opts.codec : 'h264';
  const audioBitrate = ALLOWED_AUDIO_BITRATES.has(opts.audioBitrate) ? opts.audioBitrate : '192k';
  const mute = opts.mute === true;

  const fmt = VIDEO_FORMAT_MAP.get(targetFormat);
  const finalCodec = fmt && fmt.id === 'mkv' ? codec : 'h264';
  return { crf, speed: qualityPreset, resolution, fps, codec: finalCodec, audioBitrate, mute };
}

export function getCapabilities() {
  return {
    limits: {
      maxVideoBytes: LIMITS.MAX_VIDEO_BYTES,
      maxVideoDurationSec: LIMITS.MAX_VIDEO_DURATION_SEC,
      maxImageBytes: LIMITS.MAX_IMAGE_BYTES,
      maxImageWidth: LIMITS.MAX_IMAGE_WIDTH,
      maxImageHeight: LIMITS.MAX_IMAGE_HEIGHT,
      chunkSizeBytes: LIMITS.CHUNK_SIZE_BYTES
    },
    queue: {
      activeVideo: activeVideoCount,
      activeImage: activeImageCount,
      queued: queue.length,
      maxConcurrentVideo: LIMITS.MAX_CONCURRENT_VIDEO,
      maxConcurrentImage: LIMITS.MAX_CONCURRENT_IMAGE
    },
    storage: {
      freeBytes: getFreeDiskBytes(),
      activeTempBytes: getTempUsageBytes()
    },
    formats: {
      video: VIDEO_OUTPUT_FORMATS,
      image: IMAGE_OUTPUT_FORMATS
    }
  };
}

export function createJob({ kind, filename, fileSize, targetFormat, options }) {
  if (kind !== 'video' && kind !== 'image') {
    throw Object.assign(new Error('Tipo de mídia inválido. Escolha vídeo ou imagem.'), { status: 400 });
  }

  const parsedSize = Number(fileSize);
  if (!Number.isFinite(parsedSize) || parsedSize <= 0 || !Number.isInteger(parsedSize)) {
    throw Object.assign(new Error('Tamanho de arquivo inválido.'), { status: 400 });
  }

  const maxBytes = kind === 'video' ? LIMITS.MAX_VIDEO_BYTES : LIMITS.MAX_IMAGE_BYTES;
  if (parsedSize > maxBytes) {
    const label = kind === 'video' ? '5 GB' : '400 MB';
    throw Object.assign(new Error(`O arquivo excede o limite permitido de ${label}.`), { status: 413 });
  }

  const fmtMap = kind === 'video' ? VIDEO_FORMAT_MAP : IMAGE_FORMAT_MAP;
  const fmtInfo = typeof targetFormat === 'string' ? fmtMap.get(targetFormat.toLowerCase()) : null;
  if (!fmtInfo) {
    throw Object.assign(new Error('Formato de saída não permitido.'), { status: 400 });
  }

  if (queue.length + activeVideoCount + activeImageCount >= LIMITS.MAX_QUEUED_JOBS) {
    throw Object.assign(new Error('A fila de conversão está cheia no momento. Aguarde alguns instantes e tente novamente.'), { status: 429 });
  }

  const freeBytes = getFreeDiskBytes();
  const requiredBytes = Math.ceil(parsedSize * 1.15) + LIMITS.MIN_FREE_DISK_BUFFER;
  if (freeBytes !== null && freeBytes < requiredBytes) {
    throw Object.assign(new Error('Espaço temporário insuficiente no servidor para processar este arquivo agora.'), { status: 507 });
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

  const now = Date.now();
  const job = {
    id: jobId,
    kind,
    originalName: String(filename || 'arquivo').slice(0, 140),
    downloadName: `${safeStem}_convertido.${outExt}`,
    expectedSize: parsedSize,
    uploadedBytes: 0,
    targetFormat: fmtInfo.id,
    outputExt: outExt,
    outputMime: fmtInfo.mime,
    options: normalizeOptions(kind, fmtInfo.id, options),
    jobDir,
    inputPath,
    outputPath,
    inputRemoved: false,
    outputSize: 0,
    status: 'uploading', // uploading | queued | probing | converting | completed | error | canceled
    stage: 'Aguardando envio',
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
    downloadName: job.downloadName
  };
}

export function getJob(jobId) {
  if (!isValidUuid(jobId)) return null;
  return jobs.get(jobId) || null;
}

export function serializeJob(job) {
  const queueIndex = job.status === 'queued' ? queue.indexOf(job.id) : -1;
  return {
    id: job.id,
    kind: job.kind,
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

  job.status = 'queued';
  job.stage = 'Na fila de conversão';
  job.progress = 0;
  job.updatedAt = Date.now();
  queue.push(job.id);
  processQueue();
  return serializeJob(job);
}

export function cancelJob(jobId) {
  const job = getJob(jobId);
  if (!job) return false;

  job.status = 'canceled';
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
    if (job.kind === 'video' && activeVideoCount >= LIMITS.MAX_CONCURRENT_VIDEO) {
      continue;
    }
    if (job.kind === 'image' && activeImageCount >= LIMITS.MAX_CONCURRENT_IMAGE) {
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
  if (job.kind === 'video') activeVideoCount++;
  else activeImageCount++;

  try {
    if (job.kind === 'video') {
      await runVideoJob(job);
    } else {
      await runImageJob(job);
    }

    if (job.status === 'canceled') return;

    const stat = fs.statSync(job.outputPath);
    if (stat.size <= 0) {
      throw new Error('O arquivo convertido ficou vazio.');
    }

    // Delete temporary input right away to free disk space
    safeRemoveFile(job.inputPath);
    job.inputRemoved = true;

    job.outputSize = stat.size;
    job.status = 'completed';
    job.stage = 'Conversão concluída';
    job.progress = 100;
    job.speed = null;
    job.etaSec = 0;
    job.completedAt = Date.now();
    job.updatedAt = Date.now();
  } catch (err) {
    if (job.status === 'canceled') return;
    job.status = 'error';
    job.stage = 'Falha na conversão';
    job.error = err.message || 'Erro inesperado durante a conversão.';
    job.updatedAt = Date.now();
    safeRemoveDir(job.jobDir);
    job.inputRemoved = true;
  } finally {
    if (job.kind === 'video') activeVideoCount = Math.max(0, activeVideoCount - 1);
    else activeImageCount = Math.max(0, activeImageCount - 1);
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

  job.mediaInfo = { width, height, inputFormat: safeCoder };
  job.status = 'converting';
  job.stage = `Convertendo imagem para ${job.targetFormat.toUpperCase()}`;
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

  args.push('-auto-orient');

  if (job.options.stripMetadata) {
    args.push('-strip');
  }

  if (job.targetFormat === 'ico') {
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
    args.push('-sampling-factor', '4:2:0');
  }

  args.push(`${outCoder}:${job.outputPath}`);

  await runCommandCapture('convert', args, job, 120000);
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
      '-show_entries', 'format=duration,format_name:stream=codec_type,codec_name,width,height',
      '-of', 'json',
      job.inputPath
    ], job, 45000);
    probeJson = JSON.parse(res.stdout);
  } catch {
    throw new Error('Arquivo de vídeo inválido ou formato não reconhecido.');
  }

  const streams = Array.isArray(probeJson.streams) ? probeJson.streams : [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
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

  job.mediaInfo = {
    durationSec: Number.isFinite(durationSec) && durationSec > 0 ? durationSec : null,
    width: videoStream.width || null,
    height: videoStream.height || null,
    inputCodec: videoStream.codec_name || null,
    hasAudio: Boolean(audioStream)
  };

  job.status = 'converting';
  job.stage = `Convertendo para ${fmtInfo.label}`;
  job.progress = 1;
  job.updatedAt = Date.now();

  const args = buildFfmpegArgs(job, fmtInfo, Boolean(audioStream));
  await runFfmpegWithProgress(job, args, safeDuration);
}

function buildFfmpegArgs(job, fmtInfo, hasAudio) {
  const { crf, speed, resolution, fps, codec, audioBitrate, mute } = job.options;
  const preset = VIDEO_PRESET_MAP.get(speed) || 'veryfast';
  const base = [
    '-hide_banner',
    '-y',
    '-i', job.inputPath,
    '-progress', 'pipe:1',
    '-nostats',
    '-threads', '2'
  ];

  if (fmtInfo.category === 'audio') {
    base.push('-vn');
    switch (fmtInfo.id) {
      case 'mp3':
        base.push('-c:a', 'libmp3lame', '-b:a', audioBitrate);
        break;
      case 'aac':
        base.push('-c:a', 'aac', '-b:a', audioBitrate, '-movflags', '+faststart');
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

  const filters = [];
  const scaleExpr = VIDEO_SCALE_MAP.get(resolution);
  if (fmtInfo.id === 'gif') {
    const gifFps = fps !== 'original' ? Math.min(15, Number(fps)) : 12;
    filters.push(`fps=${gifFps}`);
    filters.push('scale=720:-2:flags=lanczos');
    filters.push('split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer');
    base.push('-vf', filters.join(','), '-loop', '0', job.outputPath);
    return base;
  }

  if (scaleExpr) filters.push(scaleExpr);
  if (fps !== 'original') filters.push(`fps=${fps}`);

  if (fmtInfo.id === 'webp') {
    if (fps === 'original') filters.push('fps=12');
    if (!scaleExpr) filters.push('scale=960:-2:force_original_aspect_ratio=decrease');
    base.push('-vf', filters.join(','), '-c:v', 'libwebp_anim', '-lossless', '0', '-compression_level', '4', '-q:v', String(Math.max(30, 100 - crf * 2)), '-loop', '0', '-an', job.outputPath);
    return base;
  }

  if (fmtInfo.id === 'apng') {
    if (fps === 'original') filters.push('fps=12');
    if (!scaleExpr) filters.push('scale=720:-2:force_original_aspect_ratio=decrease');
    base.push('-vf', filters.join(','), '-plays', '0', '-f', 'apng', '-an', job.outputPath);
    return base;
  }

  // Always guarantee even dimensions for yuv420p codecs (prevents crash on odd-sized videos)
  if (!scaleExpr) {
    filters.push('scale=trunc(iw/2)*2:trunc(ih/2)*2');
  }

  if (filters.length > 0) {
    base.push('-vf', filters.join(','));
  }

  const shouldIncludeAudio = hasAudio && !mute;

  switch (fmtInfo.id) {
    case 'mp4':
    case 'mov':
      base.push('-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart');
      if (shouldIncludeAudio) base.push('-c:a', 'aac', '-b:a', audioBitrate);
      else base.push('-an');
      break;
    case 'mkv':
      if (codec === 'h265') {
        base.push('-c:v', 'libx265', '-preset', preset, '-crf', String(Math.min(35, crf + 2)), '-pix_fmt', 'yuv420p');
      } else {
        base.push('-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-pix_fmt', 'yuv420p');
      }
      if (shouldIncludeAudio) base.push('-c:a', 'aac', '-b:a', audioBitrate);
      else base.push('-an');
      break;
    case 'webm':
      base.push('-c:v', 'libvpx-vp9', '-crf', String(Math.min(40, crf + 8)), '-b:v', '0', '-deadline', 'realtime', '-cpu-used', speed === 'high' ? '2' : '5', '-row-mt', '1', '-pix_fmt', 'yuv420p');
      if (shouldIncludeAudio) base.push('-c:a', 'libopus', '-b:a', audioBitrate);
      else base.push('-an');
      break;
    case 'avi':
      base.push('-c:v', 'mpeg4', '-q:v', String(Math.max(2, Math.min(20, Math.round(crf / 2)))));
      if (shouldIncludeAudio) base.push('-c:a', 'libmp3lame', '-b:a', audioBitrate);
      else base.push('-an');
      break;
    case 'flv':
      base.push('-c:v', 'flv', '-q:v', String(Math.max(2, Math.min(20, Math.round(crf / 2)))));
      if (shouldIncludeAudio) base.push('-c:a', 'aac', '-ar', '44100', '-b:a', audioBitrate);
      else base.push('-an');
      break;
    case 'wmv':
      base.push('-c:v', 'wmv2', '-q:v', String(Math.max(2, Math.min(20, Math.round(crf / 2)))));
      if (shouldIncludeAudio) base.push('-c:a', 'wmav2', '-b:a', audioBitrate);
      else base.push('-an');
      break;
    case 'ogv':
      base.push('-c:v', 'libtheora', '-q:v', String(Math.max(1, Math.min(10, Math.round((40 - crf) / 3.5)))));
      if (shouldIncludeAudio) base.push('-c:a', 'libvorbis', '-b:a', audioBitrate);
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
      if (code === 0) return resolve();
      const lastErr = stderrTail.split('\n').filter((l) => l.trim()).slice(-2).join(' ');
      reject(new Error(lastErr || `FFmpeg encerrou com código ${code}`));
    });
  });
}
