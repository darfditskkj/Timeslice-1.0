/* Ephemeral in-browser virtual Node.js API server for static hosting (e.g. GitHub Pages).
 * Runs strictly in tab RAM and destroys all jobs, buffers, and blob URLs when the tab closes.
 * When a real Node.js backend responds on /api/convert/capabilities, all requests pass through untouched.
 */
(() => {
  if (window.__TIMESLICE_LOCAL_SERVER_INSTALLED__) return;
  window.__TIMESLICE_LOCAL_SERVER_INSTALLED__ = true;

  const nativeFetch = window.fetch.bind(window);
  const jobs = new Map();
  let backendProbePromise = null;
  let localModeActive = false;

  const LIMITS = {
    maxVideoBytes: 512 * 1024 * 1024,
    maxVideoDurationSec: 3600,
    maxImageBytes: 150 * 1024 * 1024,
    maxImageWidth: 3840,
    maxImageHeight: 2160,
    maxAudioBytes: 250 * 1024 * 1024,
    maxAudioDurationSec: 3600,
    chunkSizeBytes: 1024 * 1024
  };

  const IMAGE_MIMES = {
    png: 'image/png',
    webp: 'image/webp',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    avif: 'image/avif',
    bmp: 'image/bmp',
    ico: 'image/x-icon',
    gif: 'image/gif'
  };

  const AUDIO_MIMES = {
    mp3: { mime: 'audio/mpeg', ext: 'mp3' },
    wav: { mime: 'audio/wav', ext: 'wav' },
    flac: { mime: 'audio/flac', ext: 'flac' },
    aac: { mime: 'audio/mp4', ext: 'm4a' },
    m4a: { mime: 'audio/mp4', ext: 'm4a' },
    ogg: { mime: 'audio/ogg', ext: 'ogg' },
    opus: { mime: 'audio/ogg', ext: 'opus' },
    aiff: { mime: 'audio/aiff', ext: 'aiff' }
  };

  const VIDEO_MIMES = {
    mp4: { mime: 'video/mp4', ext: 'mp4' },
    webm: { mime: 'video/webm', ext: 'webm' },
    mkv: { mime: 'video/x-matroska', ext: 'mkv' },
    mov: { mime: 'video/quicktime', ext: 'mov' },
    avi: { mime: 'video/x-msvideo', ext: 'avi' },
    flv: { mime: 'video/x-flv', ext: 'flv' },
    wmv: { mime: 'video/x-ms-wmv', ext: 'wmv' },
    ogv: { mime: 'video/ogg', ext: 'ogv' },
    gif: { mime: 'image/gif', ext: 'gif' },
    webp: { mime: 'image/webp', ext: 'webp' },
    apng: { mime: 'image/apng', ext: 'apng' },
    mp3: { mime: 'audio/mpeg', ext: 'mp3', category: 'audio' },
    aac: { mime: 'audio/mp4', ext: 'm4a', category: 'audio' },
    wav: { mime: 'audio/wav', ext: 'wav', category: 'audio' },
    flac: { mime: 'audio/flac', ext: 'flac', category: 'audio' },
    ogg: { mime: 'audio/ogg', ext: 'ogg', category: 'audio' },
    opus: { mime: 'audio/ogg', ext: 'opus', category: 'audio' }
  };

  function makeUuid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
      const r = Math.random() * 16 | 0;
      return (ch === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
  }

  function jsonResponse(payload, status = 200) {
    return new Response(JSON.stringify(payload), {
      status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      }
    });
  }

  function getShared() {
    return window.StudioShared;
  }

  function cleanupJob(job, { keepOutput = false } = {}) {
    if (!job) return;
    if (Array.isArray(job.chunks)) {
      job.chunks.length = 0;
    }
    if (!keepOutput) {
      if (job.blobUrl) {
        try { URL.revokeObjectURL(job.blobUrl); } catch {}
        job.blobUrl = null;
      }
      job.outputBlob = null;
    }
  }

  function clearAllJobs() {
    for (const job of jobs.values()) {
      job.canceled = true;
      cleanupJob(job, { keepOutput: false });
    }
    jobs.clear();
  }

  // Strictly ephemeral until the browser tab is closed/unloaded.
  window.addEventListener('pagehide', clearAllJobs);
  window.addEventListener('beforeunload', clearAllJobs);

  let backendProbeAt = 0;

  async function detectRealBackend() {
    if (backendProbePromise) return backendProbePromise;
    const now = Date.now();
    // If a previous probe failed briefly (e.g. server restarting), retry after 4 seconds
    if (localModeActive && now - backendProbeAt < 4000) return false;

    backendProbePromise = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const res = await nativeFetch('/api/convert/capabilities', {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal
        });
        if (!res.ok) return false;
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!ct.includes('application/json')) return false;
        const data = await res.json();
        return Boolean(data && typeof data === 'object' && data.limits);
      } catch {
        return false;
      } finally {
        clearTimeout(timer);
      }
    })();

    const hasReal = await backendProbePromise;
    backendProbeAt = Date.now();
    localModeActive = !hasReal;
    if (!hasReal) {
      backendProbePromise = null;
    }
    return hasReal;
  }

  function countStats() {
    let activeVideo = 0;
    let activeImage = 0;
    let activeAudio = 0;
    let activeUpscale = 0;
    let queued = 0;
    let queuedUpscale = 0;
    let activeTempBytes = 0;

    for (const j of jobs.values()) {
      activeTempBytes += (j.uploadedBytes || 0) + (j.outputSize || 0);
      const isUp = Boolean(j.options && j.options.upscale && j.options.upscale.enabled);
      if (j.status === 'queued') {
        queued++;
        if (isUp) queuedUpscale++;
      } else if (j.status === 'probing' || j.status === 'converting') {
        if (j.kind === 'video') activeVideo++;
        else if (j.kind === 'audio') activeAudio++;
        else activeImage++;
        if (isUp) activeUpscale++;
      }
    }
    return { activeVideo, activeImage, activeAudio, activeUpscale, queued, queuedUpscale, activeTempBytes };
  }

  function serializeJob(job) {
    return {
      id: job.id,
      kind: job.kind,
      isUpscale: Boolean(job.options && job.options.upscale && job.options.upscale.enabled),
      priority: Boolean(job.priority),
      preemptedCount: 0,
      status: job.status,
      stage: job.stage,
      progress: Math.max(0, Math.min(100, Math.round(job.progress || 0))),
      speed: job.speed || null,
      etaSec: job.etaSec ?? null,
      uploadedBytes: job.uploadedBytes,
      expectedSize: job.expectedSize,
      targetFormat: job.targetFormat,
      downloadName: job.downloadName,
      outputSize: job.outputSize || 0,
      mediaInfo: job.mediaInfo || null,
      queuePosition: 0,
      upscaleQueuePosition: 0,
      activeUpscale: countStats().activeUpscale,
      error: job.error || null,
      downloadUrl: job.status === 'completed' && job.blobUrl ? job.blobUrl : null
    };
  }

  function resolveOutputMeta(kind, targetFormat) {
    const fmt = String(targetFormat || '').toLowerCase();
    if (kind === 'image') {
      const norm = fmt === 'jpeg' ? 'jpg' : fmt;
      const mime = IMAGE_MIMES[norm];
      if (!mime) return null;
      return { id: norm, ext: norm, mime, category: 'image' };
    }
    if (kind === 'audio') {
      const info = AUDIO_MIMES[fmt];
      if (!info) return null;
      return { id: fmt, ext: info.ext, mime: info.mime, category: 'audio' };
    }
    if (kind === 'video') {
      const info = VIDEO_MIMES[fmt];
      if (!info) return null;
      return { id: fmt, ext: info.ext, mime: info.mime, category: info.category || 'video' };
    }
    return null;
  }

  function loadImageFromBlob(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Não foi possível decodificar esta imagem neste navegador.'));
      };
      img.src = url;
    });
  }

  function canvasToBlob(canvas, mime, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) return reject(new Error('O navegador não conseguiu gerar este formato de imagem.'));
        resolve(blob);
      }, mime, quality);
    });
  }

  function applySimpleSharpen(ctx, w, h, amount) {
    const k = Math.max(0.08, Math.min(0.6, amount * 0.55));
    const src = ctx.getImageData(0, 0, w, h);
    const dst = ctx.createImageData(w, h);
    const s = src.data;
    const d = dst.data;
    const center = 1 + 4 * k;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
          d[i] = s[i];
          d[i + 1] = s[i + 1];
          d[i + 2] = s[i + 2];
          d[i + 3] = s[i + 3];
          continue;
        }
        const up = i - w * 4;
        const dn = i + w * 4;
        const lf = i - 4;
        const rt = i + 4;
        for (let c = 0; c < 3; c++) {
          const val = s[i + c] * center - k * (s[up + c] + s[dn + c] + s[lf + c] + s[rt + c]);
          d[i + c] = val < 0 ? 0 : (val > 255 ? 255 : val);
        }
        d[i + 3] = s[i + 3];
      }
    }
    ctx.putImageData(dst, 0, 0);
  }

  async function processImageJob(job, inputBlob) {
    const S = getShared();
    job.status = 'probing';
    job.stage = 'Lendo imagem no navegador...';
    job.progress = 15;

    const img = await loadImageFromBlob(inputBlob);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const opts = job.options || {};
    const up = opts.upscale && opts.upscale.enabled ? opts.upscale : null;

    let targetW = srcW;
    let targetH = srcH;
    if (up && job.targetFormat !== 'ico') {
      const dims = S.computeTargetDims(srcW, srcH, up.scale || '2x', false);
      if (dims) {
        targetW = dims.w;
        targetH = dims.h;
      }
    } else if (job.targetFormat === 'ico') {
      const ratio = Math.min(1, 256 / Math.max(srcW, srcH));
      targetW = Math.max(1, Math.round(srcW * ratio));
      targetH = Math.max(1, Math.round(srcH * ratio));
    } else if (opts.resize && opts.resize !== 'original') {
      const dims = S.computeTargetDims(srcW, srcH, opts.resize, false);
      if (dims && (dims.w < srcW || dims.h < srcH)) {
        targetW = dims.w;
        targetH = dims.h;
      }
    } else if (opts.autoFit4k !== false && (Math.max(srcW, srcH) > 3840 || Math.min(srcW, srcH) > 2160)) {
      const dims = S.computeTargetDims(srcW, srcH, '4k', false);
      if (dims) {
        targetW = dims.w;
        targetH = dims.h;
      }
    }

    job.mediaInfo = {
      width: srcW,
      height: srcH,
      targetWidth: up ? targetW : null,
      targetHeight: up ? targetH : null,
      upscaled: Boolean(up)
    };

    job.status = 'converting';
    job.stage = up
      ? `Aplicando upscale local (${srcW}×${srcH} → ${targetW}×${targetH})...`
      : `Convertendo imagem para ${job.targetFormat.toUpperCase()}...`;
    job.progress = 48;

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível neste navegador.');

    const opaque = job.targetFormat === 'jpg' || job.targetFormat === 'bmp';
    if (opaque) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (up && up.colorBoost) {
      ctx.filter = 'contrast(1.06) saturate(1.08)';
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);
    ctx.filter = 'none';

    if (up && (up.sharpness || 0) > 0 && targetW * targetH <= 8300000) {
      job.progress = 72;
      applySimpleSharpen(ctx, targetW, targetH, (Number(up.sharpness) || 40) / 100);
    }

    job.progress = 88;
    if (job.targetFormat === 'bmp') {
      return S.encodeBmpFromImageData(ctx.getImageData(0, 0, targetW, targetH));
    }
    if (job.targetFormat === 'ico') {
      const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
      const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
      return S.encodeIcoFromPngBytes(pngBytes, Math.max(targetW, targetH));
    }
    if (job.targetFormat === 'gif') {
      const { ffmpeg, fetchFile } = await S.ensureFFmpeg((msg) => { job.stage = msg; });
      const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
      ffmpeg.FS('writeFile', 'in_img.png', await fetchFile(pngBlob));
      try {
        await ffmpeg.run('-i', 'in_img.png', 'out_img.gif');
        const out = ffmpeg.FS('readFile', 'out_img.gif');
        return new Blob([out], { type: 'image/gif' });
      } finally {
        try { ffmpeg.FS('unlink', 'in_img.png'); } catch {}
        try { ffmpeg.FS('unlink', 'out_img.gif'); } catch {}
      }
    }

    const qVal = Math.max(0.1, Math.min(1, (Number(opts.quality) || (up ? 94 : 88)) / 100));
    const blob = await canvasToBlob(canvas, job.outputMime, qVal);
    if (job.targetFormat === 'avif' && blob.type !== 'image/avif') {
      throw new Error('Seu navegador não suporta codificar AVIF localmente.');
    }
    return blob;
  }

  async function processAudioJob(job, inputBlob) {
    const S = getShared();
    const opts = job.options || {};
    job.status = 'probing';
    job.stage = 'Preparando áudio na memória da aba...';
    job.progress = 15;

    if (job.targetFormat === 'wav') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) throw new Error('Web Audio API indisponível neste navegador.');
      const ctx = new AudioCtx();
      try {
        const audioBuffer = await ctx.decodeAudioData(await inputBlob.arrayBuffer());
        job.mediaInfo = {
          durationSec: audioBuffer.duration,
          sampleRate: audioBuffer.sampleRate,
          channels: audioBuffer.numberOfChannels
        };
        job.status = 'converting';
        job.stage = 'Gerando WAV no navegador...';
        job.progress = 65;

        const trimStart = Number.isFinite(Number(opts.trimStart)) ? Number(opts.trimStart) : 0;
        const trimEnd = Number.isFinite(Number(opts.trimEnd)) && Number(opts.trimEnd) > trimStart
          ? Number(opts.trimEnd)
          : audioBuffer.duration;
        const ch = opts.channels === '1' ? 1 : (opts.channels === '2' ? 2 : null);
        return S.encodeWavFromAudioBuffer(audioBuffer, trimStart, trimEnd, ch);
      } finally {
        try { await ctx.close(); } catch {}
      }
    }

    const { ffmpeg, fetchFile } = await S.ensureFFmpeg((msg) => { job.stage = msg; });
    const inName = `a_in_${job.id.slice(0, 8)}`;
    const outName = `a_out_${job.id.slice(0, 8)}.${job.outputExt}`;
    job.status = 'converting';
    job.stage = `Convertendo áudio para ${job.targetFormat.toUpperCase()} via FFmpeg WASM...`;
    job.progress = 35;

    ffmpeg.FS('writeFile', inName, await fetchFile(inputBlob));
    try {
      const args = ['-i', inName, '-vn'];
      if (Number(opts.trimStart) > 0) args.push('-ss', String(Number(opts.trimStart).toFixed(3)));
      if (Number(opts.trimEnd) > Number(opts.trimStart || 0)) {
        const dur = Number(opts.trimEnd) - Number(opts.trimStart || 0);
        if (dur > 0.1) args.push('-t', dur.toFixed(3));
      }
      const filters = [];
      if (opts.normalize) filters.push('loudnorm=I=-16:TP=-1.5:LRA=11');
      if (Number(opts.fadeIn) > 0) filters.push(`afade=t=in:st=0:d=${Number(opts.fadeIn).toFixed(2)}`);
      if (filters.length) args.push('-af', filters.join(','));
      if (opts.sampleRate && opts.sampleRate !== 'original') args.push('-ar', String(opts.sampleRate));
      if (opts.channels && opts.channels !== 'original') args.push('-ac', String(opts.channels));

      const br = opts.audioBitrate || '192k';
      if (job.targetFormat === 'mp3') args.push('-c:a', 'libmp3lame', '-b:a', br);
      else if (job.targetFormat === 'aac' || job.targetFormat === 'm4a') args.push('-c:a', 'aac', '-b:a', br);
      else if (job.targetFormat === 'flac') args.push('-c:a', 'flac');
      else if (job.targetFormat === 'ogg') args.push('-c:a', 'libvorbis', '-b:a', br);
      else if (job.targetFormat === 'opus') args.push('-c:a', 'libopus', '-b:a', br);
      else if (job.targetFormat === 'aiff') args.push('-c:a', 'pcm_s16be', '-f', 'aiff');

      args.push(outName);
      await ffmpeg.run(...args);
      const data = ffmpeg.FS('readFile', outName);
      return new Blob([data], { type: job.outputMime });
    } finally {
      try { ffmpeg.FS('unlink', inName); } catch {}
      try { ffmpeg.FS('unlink', outName); } catch {}
    }
  }

  async function processVideoJob(job, inputBlob) {
    const S = getShared();
    const opts = job.options || {};
    const up = opts.upscale && opts.upscale.enabled ? opts.upscale : null;
    const isAudioOut = job.outputCategory === 'audio';

    job.status = 'probing';
    job.stage = 'Inicializando FFmpeg WASM na aba...';
    job.progress = 12;

    const { ffmpeg, fetchFile } = await S.ensureFFmpeg((msg) => { job.stage = msg; });
    if (job.canceled) throw new Error('Cancelado');

    if (typeof ffmpeg.setProgress === 'function') {
      ffmpeg.setProgress(({ ratio }) => {
        if (job.canceled) return;
        if (Number.isFinite(ratio)) {
          job.progress = Math.min(99, Math.max(10, Math.round(ratio * 100)));
        }
      });
    }

    const inName = `v_in_${job.id.slice(0, 8)}`;
    const outName = `v_out_${job.id.slice(0, 8)}.${job.outputExt}`;
    ffmpeg.FS('writeFile', inName, await fetchFile(inputBlob));

    job.status = 'converting';
    job.stage = isAudioOut
      ? `Extraindo áudio (${job.targetFormat.toUpperCase()}) no navegador...`
      : `Convertendo vídeo para ${job.targetFormat.toUpperCase()} no navegador...`;
    job.progress = 8;

    try {
      const args = ['-i', inName];
      if (up && up.sampleOnly) args.push('-t', '5');

      if (isAudioOut) {
        args.push('-map', '0:a:0?', '-vn', '-dn', '-sn');
        const br = opts.audioBitrate || '192k';
        if (job.targetFormat === 'mp3') args.push('-c:a', 'libmp3lame', '-b:a', br);
        else if (job.targetFormat === 'aac') args.push('-c:a', 'aac', '-profile:a', 'aac_low', '-ar', '48000', '-b:a', br, '-movflags', '+faststart');
        else if (job.targetFormat === 'wav') args.push('-c:a', 'pcm_s16le');
        else if (job.targetFormat === 'flac') args.push('-c:a', 'flac');
        else if (job.targetFormat === 'ogg') args.push('-c:a', 'libvorbis', '-b:a', br);
        else if (job.targetFormat === 'opus') args.push('-c:a', 'libopus', '-b:a', br);
      } else if (job.targetFormat === 'gif') {
        args.push('-map', '0:v:0', '-dn', '-sn', '-vf', 'fps=12,scale=640:-1:flags=lanczos');
      } else {
        args.push('-map', '0:v:0');
        if (!opts.mute) args.push('-map', '0:a:0?');
        args.push('-dn', '-sn');

        const vf = [];
        if (up) {
          if (up.scale === '2x') vf.push('scale=iw*2:ih*2:flags=lanczos');
          else if (up.scale === '2160p') vf.push('scale=3840:2160:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos');
          else if (up.scale === '1440p') vf.push('scale=2560:1440:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos');
          else if (up.scale === '1080p') vf.push('scale=1920:1080:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos');
          if ((up.sharpness || 0) > 0) vf.push('unsharp=5:5:0.7:5:5:0.0');
        } else if (opts.resolution && opts.resolution !== 'original') {
          const map = {
            '2160p': '3840:2160',
            '1440p': '2560:1440',
            '1080p': '1920:1080',
            '720p': '1280:720',
            '480p': '854:480'
          };
          if (map[opts.resolution]) {
            vf.push(`scale=${map[opts.resolution]}:force_original_aspect_ratio=decrease:force_divisible_by=2`);
          }
        } else {
          vf.push('scale=trunc(iw/2)*2:trunc(ih/2)*2');
        }
        vf.push('setsar=1');
        if (['mp4', 'mov', 'mkv', 'webm'].includes(job.targetFormat)) {
          vf.push('format=yuv420p');
        }
        args.push('-vf', vf.join(','));
        if (opts.fps && opts.fps !== 'original') args.push('-r', String(opts.fps));
        args.push('-vsync', 'cfr');

        if (job.targetFormat === 'webm') {
          args.push('-c:v', 'libvpx', '-b:v', '2M', '-pix_fmt', 'yuv420p');
          if (opts.mute) args.push('-an');
          else args.push('-c:a', 'libvorbis', '-ar', '48000', '-ac', '2');
        } else {
          const isMp4Mov = job.targetFormat === 'mp4' || job.targetFormat === 'mov';
          const level = (up && (up.scale === '2160p' || up.scale === '1440p')) || opts.resolution === '2160p' || opts.resolution === '1440p'
            ? '5.1'
            : '4.2';
          args.push(
            '-c:v', 'libx264',
            '-preset', 'ultrafast',
            '-crf', String(opts.crf || 22),
            '-profile:v', 'high',
            '-level:v', level,
            '-pix_fmt', 'yuv420p',
            '-colorspace', 'bt709',
            '-color_primaries', 'bt709',
            '-color_trc', 'bt709',
            '-color_range', 'tv'
          );
          if (isMp4Mov) {
            args.push('-tag:v', 'avc1', '-video_track_timescale', '90000', '-movflags', '+faststart');
          }
          if (opts.mute) args.push('-an');
          else args.push('-c:a', 'aac', '-profile:a', 'aac_low', '-b:a', opts.audioBitrate || '192k', '-ar', '48000', '-ac', '2');
        }
      }

      args.push(outName);
      await ffmpeg.run(...args);
      const outData = ffmpeg.FS('readFile', outName);
      return new Blob([outData], { type: job.outputMime });
    } finally {
      try { ffmpeg.FS('unlink', inName); } catch {}
      try { ffmpeg.FS('unlink', outName); } catch {}
    }
  }

  async function runJobAsync(job) {
    try {
      const inputBlob = new Blob(job.chunks, { type: 'application/octet-stream' });
      // Release raw upload chunks as soon as Blob is constructed.
      job.chunks.length = 0;

      let outBlob;
      const DC = window.DeviceConverter;
      if (job.kind === 'image') {
        if (DC && typeof DC.convertImageOnDevice === 'function') {
          const fileObj = new File([inputBlob], job.downloadName.replace(/_convertido|_upscale/i, ''), { type: inputBlob.type || 'application/octet-stream' });
          const res = await DC.convertImageOnDevice(fileObj, job.targetFormat, job.options, (pct, stage) => {
            job.status = 'converting';
            job.progress = pct;
            if (stage) job.stage = stage;
          });
          job.mediaInfo = res.mediaInfo || null;
          outBlob = res.blob;
        } else {
          outBlob = await processImageJob(job, inputBlob);
        }
      } else if (job.kind === 'audio') {
        outBlob = await processAudioJob(job, inputBlob);
      } else {
        if (DC && typeof DC.convertVideoOnDevice === 'function') {
          const origName = job.originalName || job.downloadName || 'video.mp4';
          const fileObj = new File([inputBlob], origName, { type: 'application/octet-stream' });
          const res = await DC.convertVideoOnDevice(
            fileObj,
            job.targetFormat,
            job.options,
            (pct, stage, _meta, speed, etaSec) => {
              job.status = 'converting';
              job.progress = pct;
              if (stage) job.stage = stage;
              if (speed) job.speed = speed;
              if (Number.isFinite(etaSec)) job.etaSec = etaSec;
            },
            () => Boolean(job.canceled)
          );
          job.mediaInfo = res.mediaInfo || null;
          outBlob = res.blob;
        } else {
          outBlob = await processVideoJob(job, inputBlob);
        }
      }

      if (job.canceled) return;
      if (!outBlob || outBlob.size <= 0) {
        throw new Error('O arquivo convertido ficou vazio.');
      }

      job.outputBlob = outBlob;
      job.outputSize = outBlob.size;
      job.blobUrl = URL.createObjectURL(outBlob);
      job.status = 'completed';
      job.stage = job.options && job.options.upscale && job.options.upscale.enabled
        ? 'Upscale concluído na aba'
        : 'Conversão concluída na aba';
      job.progress = 100;
      job.etaSec = 0;
    } catch (err) {
      if (job.canceled) return;
      job.status = 'error';
      job.stage = 'Falha no processamento local';
      job.error = (err && err.message) || 'Este formato não pôde ser processado apenas no navegador.';
      cleanupJob(job, { keepOutput: false });
    }
  }

  async function handleConvertRoute(url, init) {
    const method = String((init && init.method) || 'GET').toUpperCase();
    const pathname = url.pathname;

    if (method === 'GET' && pathname === '/api/convert/capabilities') {
      const stats = countStats();
      return jsonResponse({
        limits: LIMITS,
        queue: {
          activeVideo: stats.activeVideo,
          activeImage: stats.activeImage,
          activeAudio: stats.activeAudio,
          activeUpscale: stats.activeUpscale,
          queued: stats.queued,
          queuedUpscale: stats.queuedUpscale,
          queuedPriorityUpscale: 0,
          maxConcurrentVideo: 1,
          maxConcurrentImage: 2,
          maxConcurrentAudio: 1,
          maxConcurrentUpscale: 1,
          priorityConfigured: true
        },
        storage: {
          freeBytes: null,
          activeTempBytes: stats.activeTempBytes
        },
        mode: 'browser-ephemeral',
        upscale: {
          engine: 'Navegador local (Canvas + FFmpeg WASM · temporário na aba)',
          maxWidth: LIMITS.maxImageWidth,
          maxHeight: LIMITS.maxImageHeight,
          sampleDurationSec: 5,
          maxConcurrent: 1
        }
      });
    }

    if (method === 'POST' && pathname === '/api/convert/jobs') {
      let body = {};
      try {
        body = init && init.body ? JSON.parse(String(init.body)) : {};
      } catch {
        return jsonResponse({ error: 'Requisição JSON inválida.' }, 400);
      }

      const kind = body.kind;
      const meta = resolveOutputMeta(kind, body.targetFormat);
      if (!meta) {
        return jsonResponse({ error: 'Formato de saída não suportado neste navegador.' }, 400);
      }

      const expectedSize = Number(body.fileSize);
      if (!Number.isFinite(expectedSize) || expectedSize <= 0) {
        return jsonResponse({ error: 'Tamanho de arquivo inválido.' }, 400);
      }

      const maxBytes = kind === 'video'
        ? LIMITS.maxVideoBytes
        : (kind === 'audio' ? LIMITS.maxAudioBytes : LIMITS.maxImageBytes);
      if (expectedSize > maxBytes) {
        return jsonResponse({
          error: 'No modo temporário da aba, o arquivo excede o limite seguro de memória do navegador.'
        }, 413);
      }

      const S = getShared();
      const stem = S && S.sanitizeStem ? S.sanitizeStem(body.filename || 'arquivo') : 'arquivo';
      const isUp = Boolean(body.options && body.options.upscale && body.options.upscale.enabled);
      const suffix = isUp ? (body.options.upscale.sampleOnly ? '_upscale_amostra5s' : '_upscale') : '_convertido';

      const id = makeUuid();
      const job = {
        id,
        kind,
        originalName: String(body.filename || 'arquivo').slice(0, 140),
        expectedSize,
        uploadedBytes: 0,
        chunks: [],
        targetFormat: meta.id,
        outputExt: meta.ext,
        outputMime: meta.mime,
        outputCategory: meta.category,
        downloadName: `${stem}${suffix}.${meta.ext}`,
        options: body.options || {},
        priority: false,
        status: 'uploading',
        stage: 'Recebendo na memória da aba...',
        progress: 0,
        outputBlob: null,
        blobUrl: null,
        outputSize: 0,
        mediaInfo: null,
        error: null,
        canceled: false
      };
      jobs.set(id, job);

      return jsonResponse({
        jobId: id,
        chunkSizeBytes: LIMITS.chunkSizeBytes,
        maxBytes,
        targetFormat: job.targetFormat,
        downloadName: job.downloadName,
        priority: false
      }, 201);
    }

    const chunkMatch = pathname.match(/^\/api\/convert\/jobs\/([0-9a-f-]{36})\/chunk$/i);
    if (chunkMatch && (method === 'POST' || method === 'PUT')) {
      const job = jobs.get(chunkMatch[1]);
      if (!job) return jsonResponse({ error: 'Trabalho não encontrado ou aba reiniciada.' }, 404);
      const offset = Number(url.searchParams.get('offset'));
      if (!Number.isInteger(offset) || offset !== job.uploadedBytes) {
        return jsonResponse({ error: 'Deslocamento inválido.', expectedOffset: job.uploadedBytes }, 409);
      }
      const bodyData = init ? init.body : null;
      let chunkBlob;
      if (bodyData instanceof Blob) chunkBlob = bodyData;
      else if (bodyData instanceof ArrayBuffer || ArrayBuffer.isView(bodyData)) chunkBlob = new Blob([bodyData]);
      else chunkBlob = new Blob([]);

      job.chunks.push(chunkBlob);
      job.uploadedBytes += chunkBlob.size;
      return jsonResponse({
        uploadedBytes: job.uploadedBytes,
        expectedSize: job.expectedSize,
        complete: job.uploadedBytes >= job.expectedSize
      });
    }

    const startMatch = pathname.match(/^\/api\/convert\/jobs\/([0-9a-f-]{36})\/start$/i);
    if (startMatch && method === 'POST') {
      const job = jobs.get(startMatch[1]);
      if (!job) return jsonResponse({ error: 'Trabalho não encontrado.' }, 404);
      job.status = 'queued';
      job.stage = 'Processando na aba (servidor temporário)...';
      setTimeout(() => runJobAsync(job), 20);
      return jsonResponse(serializeJob(job));
    }

    const prioMatch = pathname.match(/^\/api\/convert\/jobs\/([0-9a-f-]{36})\/priority$/i);
    if (prioMatch && method === 'POST') {
      const job = jobs.get(prioMatch[1]);
      if (!job) return jsonResponse({ error: 'Trabalho não encontrado.' }, 404);
      job.priority = true;
      return jsonResponse(serializeJob(job));
    }

    const dlMatch = pathname.match(/^\/api\/convert\/jobs\/([0-9a-f-]{36})\/download$/i);
    if (dlMatch && method === 'GET') {
      const job = jobs.get(dlMatch[1]);
      if (!job || job.status !== 'completed' || !job.outputBlob) {
        return jsonResponse({ error: 'Arquivo não disponível.' }, 404);
      }
      return new Response(job.outputBlob, {
        status: 200,
        headers: {
          'Content-Type': job.outputMime,
          'Content-Length': String(job.outputBlob.size),
          'Content-Disposition': `attachment; filename="${job.downloadName}"`
        }
      });
    }

    const jobMatch = pathname.match(/^\/api\/convert\/jobs\/([0-9a-f-]{36})$/i);
    if (jobMatch) {
      const job = jobs.get(jobMatch[1]);
      if (method === 'GET') {
        if (!job) return jsonResponse({ error: 'Trabalho não encontrado.' }, 404);
        return jsonResponse(serializeJob(job));
      }
      if (method === 'DELETE') {
        if (job) {
          job.canceled = true;
          cleanupJob(job, { keepOutput: false });
          jobs.delete(job.id);
        }
        return jsonResponse({ removed: Boolean(job) });
      }
    }

    return jsonResponse({ error: 'Rota não suportada no modo temporário do navegador.' }, 404);
  }

  window.fetch = async function patchedFetch(input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input && typeof input.url === 'string' ? input.url : '');

    let parsed = null;
    if (rawUrl) {
      try {
        parsed = new URL(rawUrl, window.location.href);
      } catch {
        parsed = null;
      }
    }

    const isLocalConvertApi = parsed
      && parsed.origin === window.location.origin
      && parsed.pathname.startsWith('/api/convert/');

    if (!isLocalConvertApi) {
      return nativeFetch(input, init);
    }

    const hasReal = await detectRealBackend();
    if (hasReal) {
      return nativeFetch(input, init);
    }

    return handleConvertRoute(parsed, init);
  };

  window.TimeSliceLocalServer = {
    isActive: () => localModeActive,
    getJobCount: () => jobs.size,
    clearAll: clearAllJobs
  };
})();
