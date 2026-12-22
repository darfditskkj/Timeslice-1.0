import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import { config, ALLOWED_CONTAINERS } from '../config/index.js';
import { resolveSafeChild, safeRemove } from '../utils/fsSafe.js';

export function checkBinaryAvailable(bin, args = ['-version']) {
  return new Promise((resolve) => {
    const proc = spawn(bin, args, { shell: false, stdio: ['ignore', 'pipe', 'ignore'] });
    const timer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch {}
      resolve(false);
    }, 5000);
    proc.on('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
  });
}

export function probeStreamsLocal(filePath) {
  return new Promise((resolve) => {
    const proc = spawn(
      config.ffprobePath,
      [
        '-v', 'error',
        '-show_entries', 'format=format_name,duration:stream=codec_type,codec_name,start_time',
        '-of', 'json',
        filePath
      ],
      { shell: false, stdio: ['ignore', 'pipe', 'ignore'] }
    );

    const chunks = [];
    let total = 0;
    const timer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch {}
      resolve(null);
    }, 15000);

    proc.stdout.on('data', (chunk) => {
      total += chunk.length;
      if (total <= 512 * 1024) chunks.push(chunk);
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

export async function repairVideoForSmoothPlayback(job, finished) {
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

  // Skip remux/transcode when container and codecs are already compatible and synced
  if (!needsVideoTranscode && !needsAudioTranscode && container !== 'mp4') {
    return finished;
  }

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
      ffArgs.push('-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p', '-vsync', 'cfr');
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
    const proc = spawn(config.ffmpegPath, ffArgs, { shell: false, stdio: ['ignore', 'ignore', 'pipe'] });
    job.activeProc = proc;
    const timer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch {}
      resolve(false);
    }, config.limits.ffmpegTimeoutMs);

    proc.on('error', () => {
      clearTimeout(timer);
      if (job.activeProc === proc) job.activeProc = null;
      resolve(false);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (job.activeProc === proc) job.activeProc = null;
      resolve(code === 0);
    });
  });

  if (!ok || job.cancelled) {
    safeRemove(outPath, job.dir);
    return finished;
  }

  let stat;
  try {
    stat = fs.statSync(outPath);
  } catch {
    safeRemove(outPath, job.dir);
    return finished;
  }
  if (!stat.isFile() || stat.size === 0 || stat.size > config.limits.maxFileSizeBytes) {
    safeRemove(outPath, job.dir);
    return finished;
  }

  safeRemove(finished.full, job.dir);
  return { name: outName, full: outPath, size: stat.size };
}
