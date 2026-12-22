import express from 'express';
import fs from 'fs';
import {
  config,
  ALLOWED_AUDIO_BITRATES,
  ALLOWED_AUDIO_FORMATS,
  ALLOWED_CONTAINERS,
  ALLOWED_VIDEO_QUALITIES,
  PLATFORM_RULES
} from '../config/index.js';
import { createHttpError } from '../utils/errors.js';
import { safeContentDispositionFilename } from '../utils/filename.js';
import { resolveSafeChild } from '../utils/fsSafe.js';
import { validateMediaUrl } from '../utils/urlValidator.js';
import { hasCookiesConfigured } from '../services/cookies.js';
import { checkBinaryAvailable } from '../services/ffmpeg.js';
import { cacheThumbnail, getCachedThumbnail } from '../services/thumbnailCache.js';
import {
  extractAvailableQualities,
  resolveYtDlpRunner,
  runYtDlpProbe,
  summarizeMediaFormats
} from '../services/ytdlp.js';
import {
  cancelJob,
  checkProbeRateLimit,
  createDownloadJob,
  getJob,
  getQueueStats,
  markJobDownloaded,
  serializeJob
} from '../workers/downloadManager.js';

export const downloadRouter = express.Router();

function getClientIp(req) {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

// GET /api/download/capabilities
downloadRouter.get('/capabilities', async (_req, res, next) => {
  try {
    const [runner, ffmpegReady, ffprobeReady] = await Promise.all([
      resolveYtDlpRunner().catch(() => null),
      checkBinaryAvailable(config.ffmpegPath, ['-version']),
      checkBinaryAvailable(config.ffprobePath, ['-version'])
    ]);
    const stats = getQueueStats();

    res.json({
      platforms: PLATFORM_RULES.map((p) => ({ id: p.id, label: p.label })),
      formats: {
        video: [...ALLOWED_CONTAINERS],
        audio: [...ALLOWED_AUDIO_FORMATS],
        audioBitrates: [...ALLOWED_AUDIO_BITRATES]
      },
      qualities: [...ALLOWED_VIDEO_QUALITIES],
      engineReady: Boolean(runner),
      engineVersion: runner ? runner.version : null,
      ffmpegReady,
      ffprobeReady,
      cookiesConfigured: hasCookiesConfigured(),
      limits: {
        maxFileSizeBytes: config.limits.maxFileSizeBytes,
        maxDurationSec: config.limits.maxDurationSec,
        maxConcurrent: config.limits.maxConcurrentDownloads
      },
      activeDownloads: stats.activeDownloads,
      queuedDownloads: stats.queuedDownloads
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/download/probe
downloadRouter.post('/probe', express.json({ limit: '8kb' }), async (req, res, next) => {
  try {
    checkProbeRateLimit(getClientIp(req));
    const rawUrl = req.body && typeof req.body.url === 'string' ? req.body.url : '';
    const validated = await validateMediaUrl(rawUrl);

    const info = await runYtDlpProbe(validated.url, validated.platformLabel);
    const item = Array.isArray(info.entries) && info.entries.length ? info.entries[0] : info;
    const durationSec = Number(item.duration);

    if (Number.isFinite(durationSec) && durationSec > config.limits.maxDurationSec) {
      throw createHttpError(400, 'Este vídeo ultrapassa o limite máximo de duração permitido.');
    }

    const thumbnailUrl = await cacheThumbnail(item.thumbnail || info.thumbnail || null);
    const qualities = extractAvailableQualities(item.formats);
    const formatSummary = summarizeMediaFormats(item.formats);
    const normalizedDuration = Number.isFinite(durationSec) && durationSec > 0 ? Math.round(durationSec) : null;

    res.json({
      url: validated.url,
      platform: validated.platform,
      platformLabel: validated.platformLabel,
      title: String(item.title || info.title || 'Vídeo sem título').slice(0, 200),
      author: String(item.uploader || item.channel || item.creator || '').slice(0, 120),
      durationSec: normalizedDuration,
      duration: normalizedDuration,
      isLive: Boolean(item.is_live),
      hasVideo: formatSummary.hasVideo,
      hasAudio: formatSummary.hasAudio,
      thumbnailUrl,
      qualities,
      formats: {
        availableContainers: formatSummary.containers,
        video: [...ALLOWED_CONTAINERS],
        audio: [...ALLOWED_AUDIO_FORMATS]
      },
      hasMultipleItems: Array.isArray(info.entries) && info.entries.length > 1,
      itemCount: Array.isArray(info.entries) ? info.entries.length : 1
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/download/thumb/:token
downloadRouter.get('/thumb/:token', (req, res) => {
  const entry = getCachedThumbnail(req.params.token);
  if (!entry) {
    return res.status(404).end();
  }
  res.setHeader('Content-Type', entry.contentType);
  res.setHeader('Content-Length', String(entry.buffer.length));
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Cache-Control', 'private, max-age=300');
  return res.end(entry.buffer);
});

// POST /api/download/jobs
downloadRouter.post('/jobs', express.json({ limit: '8kb' }), async (req, res, next) => {
  try {
    const job = await createDownloadJob(req.body || {}, getClientIp(req));
    res.status(201).json(job);
  } catch (err) {
    next(err);
  }
});

// GET /api/download/jobs/:id
downloadRouter.get('/jobs/:id', (req, res) => {
  const job = getJob(req.params.id);
  if (!job) {
    return res.status(404).json({ error: 'Download não encontrado ou expirado.' });
  }
  return res.json(serializeJob(job));
});

// GET /api/download/jobs/:id/file
downloadRouter.get('/jobs/:id/file', (req, res) => {
  const job = getJob(req.params.id);
  if (!job || job.status !== 'completed' || !job.outputPath) {
    return res.status(404).json({ error: 'Arquivo não disponível ou expirado.' });
  }

  // Re-verify confinement strictly inside DATA_DIR
  const safePath = resolveSafeChild(config.dataDir, `${job.id}/${job.outputPath.split(/[\\/]/).pop()}`);
  if (!safePath || safePath !== job.outputPath) {
    return res.status(404).json({ error: 'Arquivo não encontrado.' });
  }

  let stat;
  try {
    stat = fs.statSync(safePath);
  } catch {
    return res.status(404).json({ error: 'Arquivo temporário já foi removido.' });
  }

  const safeName = safeContentDispositionFilename(job.downloadName);
  res.setHeader('Content-Type', job.outputMime);
  res.setHeader('Content-Length', String(stat.size));
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

  const stream = fs.createReadStream(safePath);
  const cleanupStream = () => {
    if (!stream.destroyed) stream.destroy();
  };
  res.on('close', cleanupStream);
  stream.on('end', () => markJobDownloaded(job));
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).json({ error: 'Erro ao ler o arquivo baixado.' });
  });
  return stream.pipe(res);
});

// DELETE /api/download/jobs/:id
downloadRouter.delete('/jobs/:id', (req, res) => {
  const removed = cancelJob(req.params.id);
  return res.json({ removed });
});
