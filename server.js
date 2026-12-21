import express from 'express';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import {
  LIMITS,
  initTempStorage,
  getCapabilities,
  createJob,
  getJob,
  serializeJob,
  startJob,
  promoteJobToPriority,
  cancelJob,
  markJobDownloaded
} from './converter-service.js';

import {
  initDownloaderStorage,
  getDownloaderCapabilities,
  probeMediaUrl,
  getCachedThumbnail,
  createDownloadJob,
  getDownloadJob,
  serializeDownloadJob,
  cancelDownloadJob,
  markDownloadDownloaded
} from './downloader-service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

initTempStorage();
initDownloaderStorage();

const app = express();
const PORT = 3000;
const HOST = '0.0.0.0';

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Enable cross-origin isolation natively for FFmpeg WASM pages
app.use((req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  'Pragma': 'no-cache',
  'Expires': '0'
};

function setNoStore(res) {
  for (const [k, v] of Object.entries(NO_STORE_HEADERS)) {
    res.setHeader(k, v);
  }
}

app.get(['/', '/index.html'], (_req, res) => {
  setNoStore(res);
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/coi-serviceworker.js', (_req, res) => {
  res.type('application/javascript');
  res.sendFile(path.join(__dirname, 'coi-serviceworker.js'));
});

// Redirect legacy standalone pages into the unified studio shell
const legacyTabRedirects = new Map([
  ['/timeslice', 'timeslice'],
  ['/timeslice.html', 'timeslice'],
  ['/quality', 'quality'],
  ['/quality.html', 'quality'],
  ['/converter', 'converter'],
  ['/converter.html', 'converter'],
  ['/upscale', 'upscale'],
  ['/upscale.html', 'upscale'],
  ['/audio', 'audio'],
  ['/audio.html', 'audio'],
  ['/downloader', 'downloader'],
  ['/downloader.html', 'downloader'],
  ['/baixar', 'downloader'],
  ['/baixar.html', 'downloader']
]);

for (const [route, tab] of legacyTabRedirects.entries()) {
  app.get(route, (_req, res) => {
    res.redirect(302, `/?tab=${encodeURIComponent(tab)}`);
  });
}

// Serve unified frontend CSS and modular JS scripts
app.use('/css', express.static(path.join(__dirname, 'css'), {
  index: false,
  dotfiles: 'deny',
  setHeaders: (res) => setNoStore(res)
}));
app.use('/js', express.static(path.join(__dirname, 'js'), {
  index: false,
  dotfiles: 'deny',
  setHeaders: (res) => setNoStore(res)
}));

// Serve EffectCraft Web v0.27.0 (motion graphics / VFX editor) under /effectcraft/
const EFFECTCRAFT_DIR = path.join(__dirname, 'effectcraft');
const EFFECTCRAFT_WASM_GZ = path.join(EFFECTCRAFT_DIR, 'effectcraft_web_bg.wasm.gz');

app.use((req, res, next) => {
  if (req.method === 'GET' && req.path === '/effectcraft') {
    const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
    return res.redirect(302, `/effectcraft/${qs}`);
  }
  return next();
});

app.get('/effectcraft/effectcraft_web_bg.wasm', (req, res) => {
  if (!fs.existsSync(EFFECTCRAFT_WASM_GZ)) {
    return res.status(404).end('EffectCraft WASM bundle not found.');
  }
  res.setHeader('Content-Type', 'application/wasm');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Vary', 'Accept-Encoding');

  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (/\bgzip\b/i.test(acceptEncoding)) {
    const stat = fs.statSync(EFFECTCRAFT_WASM_GZ);
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Length', String(stat.size));
    const stream = fs.createReadStream(EFFECTCRAFT_WASM_GZ);
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
    });
    return stream.pipe(res);
  }

  const stream = fs.createReadStream(EFFECTCRAFT_WASM_GZ);
  const gunzip = zlib.createGunzip();
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).end();
  });
  gunzip.on('error', () => {
    if (!res.headersSent) res.status(500).end();
  });
  return stream.pipe(gunzip).pipe(res);
});

app.get('/effectcraft/effectcraft_web_bg.wasm.gz', (_req, res) => {
  res.status(404).end();
});

app.use('/effectcraft', express.static(EFFECTCRAFT_DIR, {
  index: 'index.html',
  dotfiles: 'deny',
  setHeaders: (res, filePath) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    const lower = filePath.toLowerCase();
    if (lower.endsWith('.js')) {
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
    } else if (lower.endsWith('.html') || lower.endsWith('.json') || lower.endsWith('.webmanifest')) {
      res.setHeader('Cache-Control', 'no-cache');
      if (lower.endsWith('.webmanifest')) {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      }
    } else if (lower.endsWith('.wasm')) {
      res.setHeader('Content-Type', 'application/wasm');
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));

// Serve PhotoCraft Web v0.24.6 (image editor) under /photocraft/
const PHOTOCRAFT_DIR = path.join(__dirname, 'photocraft');

app.use((req, res, next) => {
  if (req.method === 'GET' && req.path === '/photocraft') {
    const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
    return res.redirect(302, `/photocraft/${qs}`);
  }
  return next();
});

app.use('/photocraft', express.static(PHOTOCRAFT_DIR, {
  index: 'index.html',
  dotfiles: 'deny',
  setHeaders: (res, filePath) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    const lower = filePath.toLowerCase();
    const base = path.basename(lower);
    if (lower.endsWith('.js')) {
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      res.setHeader('Cache-Control', base.includes('photocraft-web-boot-') ? 'public, max-age=31536000, immutable' : 'no-cache');
    } else if (lower.endsWith('.wasm')) {
      res.setHeader('Content-Type', 'application/wasm');
      res.setHeader('Cache-Control', base.includes('photocraft-web-boot-') ? 'public, max-age=31536000, immutable' : 'no-cache');
    } else if (/\.part-[a-z]{2}$/.test(lower)) {
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (lower.endsWith('.html') || lower.endsWith('.json') || lower.endsWith('.txt') || lower.endsWith('.webmanifest')) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));

// Explicit allow-list for local browser AI image upscaling assets (COEP same-origin safe)
const vendorFiles = new Map([
  ['/vendor/tfjs/tf.min.js', ['node_modules/@tensorflow/tfjs/dist/tf.min.js', 'application/javascript']],
  ['/vendor/upscaler/upscaler.min.js', ['node_modules/upscaler/dist/browser/umd/upscaler.min.js', 'application/javascript']],
  ['/vendor/esrgan-slim/x2/model.json', ['node_modules/@upscalerjs/esrgan-slim/models/x2/model.json', 'application/json']],
  ['/vendor/esrgan-slim/x2/group1-shard1of1.bin', ['node_modules/@upscalerjs/esrgan-slim/models/x2/group1-shard1of1.bin', 'application/octet-stream']],
  ['/vendor/esrgan-slim/x4/model.json', ['node_modules/@upscalerjs/esrgan-slim/models/x4/model.json', 'application/json']],
  ['/vendor/esrgan-slim/x4/group1-shard1of1.bin', ['node_modules/@upscalerjs/esrgan-slim/models/x4/group1-shard1of1.bin', 'application/octet-stream']],
  ['/vendor/muxer/mp4-muxer.js', ['vendor/muxer/mp4-muxer.js', 'application/javascript']],
  ['/vendor/muxer/webm-muxer.js', ['vendor/muxer/webm-muxer.js', 'application/javascript']]
]);

for (const [route, [relPath, mime]] of vendorFiles.entries()) {
  app.get(route, (_req, res) => {
    const absPath = path.join(__dirname, relPath);
    res.type(mime);
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.sendFile(absPath);
  });
}

// --- Converter API (streaming disk temp files, zero RAM buffering) ---

app.get('/api/convert/capabilities', (_req, res) => {
  res.json(getCapabilities());
});

app.post('/api/convert/jobs', express.json({ limit: '32kb' }), (req, res) => {
  try {
    const result = createJob(req.body || {}, req.ip || req.socket?.remoteAddress || 'unknown');
    res.status(201).json(result);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message || 'Erro ao criar trabalho.' });
  }
});

function handleChunkUpload(req, res) {
  const job = getJob(req.params.id);
  if (!job) {
    return res.status(404).json({ error: 'Trabalho não encontrado ou expirado.' });
  }
  if (job.status !== 'uploading') {
    return res.status(409).json({ error: 'Este trabalho não está aceitando novos dados.' });
  }
  if (job.writeInProgress) {
    return res.status(409).json({ error: 'Aguarde o bloco anterior terminar de gravar.' });
  }

  const offset = Number(req.query.offset);
  if (!Number.isInteger(offset) || offset !== job.uploadedBytes) {
    return res.status(409).json({ error: 'Deslocamento inválido.', expectedOffset: job.uploadedBytes });
  }

  const contentLength = Number(req.headers['content-length']);
  if (Number.isFinite(contentLength) && contentLength > LIMITS.MAX_SINGLE_CHUNK_BYTES) {
    return res.status(413).json({ error: 'Bloco de envio grande demais.' });
  }

  const remaining = job.expectedSize - job.uploadedBytes;
  if (remaining <= 0) {
    return res.status(400).json({ error: 'O arquivo já foi completamente enviado.' });
  }

  job.writeInProgress = true;
  job.updatedAt = Date.now();

  let chunkBytes = 0;
  let aborted = false;
  const writeStream = fs.createWriteStream(job.inputPath, { flags: 'a' });

  const failChunk = (status, message) => {
    if (aborted) return;
    aborted = true;
    job.writeInProgress = false;
    try { req.unpipe(writeStream); } catch {}
    writeStream.destroy();
    // Roll back any partial bytes written for this chunk so retries stay lossless
    try {
      if (fs.existsSync(job.inputPath)) {
        fs.truncateSync(job.inputPath, job.uploadedBytes);
      }
    } catch {
      // ignore rollback error
    }
    if (!res.headersSent) {
      res.status(status).json({ error: message, expectedOffset: job.uploadedBytes });
    }
  };

  req.on('data', (buf) => {
    if (aborted) return;
    chunkBytes += buf.length;
    if (chunkBytes > LIMITS.MAX_SINGLE_CHUNK_BYTES || chunkBytes > remaining) {
      failChunk(413, 'Tamanho do envio excede o limite informado para este arquivo.');
      req.resume();
    }
  });

  req.on('aborted', () => {
    failChunk(499, 'Envio interrompido pelo cliente.');
  });

  req.on('error', () => {
    failChunk(400, 'Erro ao ler o bloco enviado.');
  });

  writeStream.on('error', () => {
    failChunk(500, 'Erro ao gravar arquivo temporário em disco.');
  });

  writeStream.on('finish', () => {
    if (aborted) return;
    job.writeInProgress = false;
    job.uploadedBytes += chunkBytes;
    job.updatedAt = Date.now();
    res.json({
      uploadedBytes: job.uploadedBytes,
      expectedSize: job.expectedSize,
      complete: job.uploadedBytes === job.expectedSize
    });
  });

  req.pipe(writeStream);
}

app.put('/api/convert/jobs/:id/chunk', handleChunkUpload);
app.post('/api/convert/jobs/:id/chunk', handleChunkUpload);

app.post('/api/convert/jobs/:id/start', (req, res) => {
  const job = getJob(req.params.id);
  if (!job) {
    return res.status(404).json({ error: 'Trabalho não encontrado ou expirado.' });
  }
  try {
    res.json(startJob(job));
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message || 'Erro ao iniciar conversão.' });
  }
});

app.post('/api/convert/jobs/:id/priority', express.json({ limit: '4kb' }), (req, res) => {
  try {
    const key = req.body && typeof req.body.priorityKey === 'string' ? req.body.priorityKey : '';
    const updated = promoteJobToPriority(req.params.id, key, req.ip || req.socket?.remoteAddress || 'unknown');
    res.json(updated);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message || 'Não foi possível aplicar a prioridade.' });
  }
});

app.get('/api/convert/jobs/:id', (req, res) => {
  const job = getJob(req.params.id);
  if (!job) {
    return res.status(404).json({ error: 'Trabalho não encontrado ou expirado.' });
  }
  res.json(serializeJob(job));
});

app.get('/api/convert/jobs/:id/download', (req, res) => {
  const job = getJob(req.params.id);
  if (!job || job.status !== 'completed') {
    return res.status(404).json({ error: 'Arquivo convertido não disponível ou expirado.' });
  }

  let stat;
  try {
    stat = fs.statSync(job.outputPath);
  } catch {
    return res.status(404).json({ error: 'Arquivo temporário já foi removido.' });
  }

  res.setHeader('Content-Type', job.outputMime);
  res.setHeader('Content-Length', String(stat.size));
  res.setHeader('Content-Disposition', `attachment; filename="${job.downloadName}"`);
  res.setHeader('Cache-Control', 'no-store');

  const stream = fs.createReadStream(job.outputPath);
  stream.on('end', () => markJobDownloaded(job));
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).end('Erro ao ler arquivo convertido.');
  });
  stream.pipe(res);
});

app.delete('/api/convert/jobs/:id', (req, res) => {
  const removed = cancelJob(req.params.id);
  res.json({ removed });
});

// --- Downloader API (YouTube, Instagram, Twitter/X via yt-dlp) ---

app.use('/api/download', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Length');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

app.get('/api/download/capabilities', async (_req, res) => {
  try {
    const caps = await getDownloaderCapabilities();
    res.json(caps);
  } catch {
    res.status(500).json({ error: 'Não foi possível verificar os recursos do downloader.' });
  }
});

app.post('/api/download/probe', express.json({ limit: '8kb' }), async (req, res) => {
  try {
    const rawUrl = req.body && typeof req.body.url === 'string' ? req.body.url : '';
    const info = await probeMediaUrl(rawUrl, req.ip || req.socket?.remoteAddress || 'unknown');
    res.json(info);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message || 'Não foi possível consultar este link.' });
  }
});

app.get('/api/download/thumb/:token', (req, res) => {
  const entry = getCachedThumbnail(req.params.token);
  if (!entry) {
    return res.status(404).end();
  }
  res.setHeader('Content-Type', entry.contentType);
  res.setHeader('Content-Length', String(entry.buffer.length));
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.end(entry.buffer);
});

app.post('/api/download/jobs', express.json({ limit: '8kb' }), async (req, res) => {
  try {
    const job = await createDownloadJob(req.body || {}, req.ip || req.socket?.remoteAddress || 'unknown');
    res.status(201).json(job);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message || 'Não foi possível iniciar o download.' });
  }
});

app.get('/api/download/jobs/:id', (req, res) => {
  const job = getDownloadJob(req.params.id);
  if (!job) {
    return res.status(404).json({ error: 'Download não encontrado ou expirado.' });
  }
  res.json(serializeDownloadJob(job));
});

app.get('/api/download/jobs/:id/file', (req, res) => {
  const job = getDownloadJob(req.params.id);
  if (!job || job.status !== 'completed' || !job.outputPath) {
    return res.status(404).json({ error: 'Arquivo não disponível ou expirado.' });
  }

  let stat;
  try {
    stat = fs.statSync(job.outputPath);
  } catch {
    return res.status(404).json({ error: 'Arquivo temporário já foi removido.' });
  }

  res.setHeader('Content-Type', job.outputMime);
  res.setHeader('Content-Length', String(stat.size));
  res.setHeader('Content-Disposition', `attachment; filename="${job.downloadName}"`);
  res.setHeader('Cache-Control', 'no-store');

  const stream = fs.createReadStream(job.outputPath);
  stream.on('end', () => markDownloadDownloaded(job));
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).end('Erro ao ler arquivo baixado.');
  });
  stream.pipe(res);
});

app.delete('/api/download/jobs/:id', (req, res) => {
  const removed = cancelDownloadJob(req.params.id);
  res.json({ removed });
});

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Rota não encontrada.' });
  }
  res.status(404).sendFile(path.join(__dirname, 'index.html'));
});

// Always return JSON errors for /api/* instead of Express default HTML error pages
app.use((err, req, res, _next) => {
  if (req.path && req.path.startsWith('/api/')) {
    const status = err.status || err.statusCode || 500;
    const msg = status === 413
      ? 'Bloco enviado excede o limite aceito pelo servidor.'
      : (err.type === 'entity.parse.failed' ? 'Requisição JSON inválida.' : 'Erro interno no servidor de conversão.');
    return res.status(status).json({ error: msg });
  }
  res.status(500).send('Erro interno do servidor.');
});

app.listen(PORT, HOST, () => {
  console.log(`TimeSlice Hub running at http://${HOST}:${PORT}`);
});
