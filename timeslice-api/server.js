import express from 'express';
import { config } from './src/config/index.js';
import { downloadRouter } from './src/routes/download.js';
import { initDownloadManager, shutdownDownloadManager } from './src/workers/downloadManager.js';

initDownloadManager();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);

// Baseline security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
});

// Strict CORS for the configured frontend origins
const allowedOriginSet = new Set(config.allowedOrigins);
app.use('/api/download', (req, res, next) => {
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Length');

  if (origin) {
    if (!allowedOriginSet.has(origin)) {
      return res.status(403).json({ error: 'Origem não autorizada por CORS.' });
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
  }

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

// Healthcheck endpoint for Docker / Render / Railway / Fly
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/', (_req, res) => {
  res.json({
    service: 'timeslice-api',
    status: 'ok'
  });
});

app.use('/api/download', downloadRouter);

// Safe JSON 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: 'Rota não encontrada.' });
});

// Safe JSON error handler (never exposes stack traces or internal paths)
app.use((err, _req, res, _next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON inválido na requisição.' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Corpo da requisição grande demais.' });
  }
  const status = err && Number.isInteger(err.status) && err.status >= 400 && err.status < 600
    ? err.status
    : 500;
  const message = status >= 500
    ? (err && status === 503 ? err.message : 'Erro interno ao processar a solicitação.')
    : (err && err.message ? err.message : 'Requisição inválida.');
  return res.status(status).json({ error: message });
});

const server = app.listen(config.port, config.host, () => {
  console.log(`TimeSlice API listening on http://${config.host}:${config.port}`);
});

function gracefulShutdown() {
  shutdownDownloadManager();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);
