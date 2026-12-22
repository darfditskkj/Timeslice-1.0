import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import {
  config,
  ALLOWED_AUDIO_BITRATES,
  ALLOWED_AUDIO_FORMATS,
  ALLOWED_CONTAINERS,
  ALLOWED_VIDEO_QUALITIES
} from '../config/index.js';
import { createHttpError, translateYtDlpError } from '../utils/errors.js';
import { getActiveCookiesPath } from './cookies.js';

let cachedRunner = null;

function checkCommand(cmd, args = ['--version']) {
  return new Promise((resolve) => {
    const proc = spawn(cmd, args, { shell: false, stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    const timer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch {}
      resolve({ ok: false, version: null });
    }, 5000);

    proc.stdout.on('data', (chunk) => {
      if (out.length < 128) out += chunk.toString('utf8');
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

export async function resolveYtDlpRunner({ forceRecheck = false } = {}) {
  if (!forceRecheck && cachedRunner) {
    if (!cachedRunner.checkPath || fs.existsSync(cachedRunner.checkPath)) {
      return cachedRunner;
    }
  }

  // 1. Explicit YTDLP_PATH env var
  if (config.ytdlpPath && fs.existsSync(config.ytdlpPath)) {
    const chk = await checkCommand(config.ytdlpPath);
    if (chk.ok) {
      cachedRunner = { command: config.ytdlpPath, prefixArgs: [], version: chk.version, checkPath: config.ytdlpPath };
      return cachedRunner;
    }
  }

  // 2. System yt-dlp installed in Docker PATH
  const sysCheck = await checkCommand('yt-dlp');
  if (sysCheck.ok) {
    cachedRunner = { command: 'yt-dlp', prefixArgs: [], version: sysCheck.version, checkPath: null };
    return cachedRunner;
  }

  // 3. python3 -m yt_dlp fallback
  const pyModCheck = await checkCommand('python3', ['-m', 'yt_dlp', '--version']);
  if (pyModCheck.ok) {
    cachedRunner = { command: 'python3', prefixArgs: ['-m', 'yt_dlp'], version: pyModCheck.version, checkPath: null };
    return cachedRunner;
  }

  cachedRunner = null;
  return null;
}

export function getCommonYtDlpArgs() {
  const args = [
    '--no-playlist',
    '--no-exec',
    '--no-warnings',
    '--socket-timeout', '20',
    '--js-runtimes', 'node'
  ];

  if (config.ffmpegPath && config.ffmpegPath !== 'ffmpeg' && path.isAbsolute(config.ffmpegPath)) {
    args.push('--ffmpeg-location', path.dirname(config.ffmpegPath));
  }

  const cookiesPath = getActiveCookiesPath();
  if (cookiesPath) {
    args.push('--cookies', cookiesPath);
  }
  return args;
}

export function extractAvailableQualities(formats) {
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

export function summarizeMediaFormats(formats) {
  const list = Array.isArray(formats) ? formats : [];
  const hasVideo = list.some((f) => f && f.vcodec && f.vcodec !== 'none');
  const hasAudio = list.some((f) => f && f.acodec && f.acodec !== 'none');
  const containers = [...new Set(
    list
      .map((f) => (f && typeof f.ext === 'string' ? f.ext.toLowerCase() : ''))
      .filter((ext) => ['mp4', 'webm', 'mkv', 'm4a', 'mp3', 'opus', 'wav'].includes(ext))
  )];
  return { hasVideo, hasAudio, containers };
}

export function buildYtDlpFormatArgs(opts) {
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

  const sortExpr = quality === 'best'
    ? 'res,fps,vbr,abr,proto:https'
    : `res:${quality},fps,vbr,abr,proto:https`;

  return ['-S', sortExpr, '-f', selector, '--merge-output-format', container];
}

export async function runYtDlpProbe(validatedUrl, platformLabel) {
  const runner = await resolveYtDlpRunner();
  if (!runner) {
    throw createHttpError(503, 'Motor de download (yt-dlp) indisponível neste servidor.');
  }

  const args = [
    ...runner.prefixArgs,
    ...getCommonYtDlpArgs(),
    '--dump-single-json',
    '--no-download',
    '--',
    validatedUrl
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
    }, config.limits.probeTimeoutMs);

    proc.stdout.on('data', (chunk) => {
      outBytes += chunk.length;
      if (outBytes <= 8 * 1024 * 1024) outChunks.push(chunk);
    });
    proc.stderr.on('data', (chunk) => {
      errBytes += chunk.length;
      if (errBytes <= 128 * 1024) errChunks.push(chunk);
    });
    proc.on('error', (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve({ code: -1, stdout: '', stderr: err.message });
    });
    proc.on('close', (exitCode) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve({
        code: exitCode ?? -1,
        stdout: Buffer.concat(outChunks).toString('utf8'),
        stderr: Buffer.concat(errChunks).toString('utf8')
      });
    });
  });

  if (code !== 0 || !stdout.trim()) {
    throw createHttpError(422, translateYtDlpError(stderr, platformLabel));
  }

  try {
    return JSON.parse(stdout);
  } catch {
    throw createHttpError(502, 'Resposta inesperada ao ler os metadados da mídia.');
  }
}
