import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  LIMITS,
  initTempStorage,
  getCapabilities,
  createJob,
  getJob,
  serializeJob,
  startJob,
  cancelJob,
  markJobDownloaded
} from './converter-service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

initTempStorage();

const app = express();
const PORT = 3000;
const HOST = '0.0.0.0';

app.disable('x-powered-by');

// Enable cross-origin isolation natively for FFmpeg WASM pages
app.use((req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

const publicPages = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/timeslice', 'timeslice.html'],
  ['/timeslice.html', 'timeslice.html'],
  ['/quality', 'quality.html'],
  ['/quality.html', 'quality.html'],
  ['/converter', 'converter.html'],
  ['/converter.html', 'converter.html'],
  ['/coi-serviceworker.js', 'coi-serviceworker.js']
]);

for (const [route, filename] of publicPages.entries()) {
  app.get(route, (_req, res) => {
    if (filename.endsWith('.js')) {
      res.type('application/javascript');
    } else if (filename.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    res.sendFile(path.join(__dirname, filename));
  });
}

// --- Converter API (streaming disk temp files, zero RAM buffering) ---

app.get('/api/convert/capabilities', (_req, res) => {
  res.json(getCapabilities());
});

app.post('/api/convert/jobs', express.json({ limit: '32kb' }), (req, res) => {
  try {
    const result = createJob(req.body || {});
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
