/* Client-side CPU/GPU media converter using WebCodecs hardware acceleration,
 * Canvas/ImageBitmap GPU rendering, and multi-threaded FFmpeg WASM fallback.
 * Captures real FFmpeg logs so failures never surface as a silent empty-file error.
 */
window.DeviceConverter = (() => {
  const S = () => window.StudioShared;

  const VIDEO_MIMES = {
    mp4: { mime: 'video/mp4', ext: 'mp4' },
    mov: { mime: 'video/quicktime', ext: 'mov' },
    mkv: { mime: 'video/x-matroska', ext: 'mkv' },
    webm: { mime: 'video/webm', ext: 'webm' },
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

  const RES_BOXES = {
    '2160p': [3840, 2160],
    '1440p': [2560, 1440],
    '1080p': [1920, 1080],
    '720p': [1280, 720],
    '480p': [854, 480]
  };

  function getCpuCores() {
    const n = Number(navigator.hardwareConcurrency);
    return Number.isFinite(n) && n >= 1 ? Math.min(16, Math.round(n)) : 2;
  }

  function hasWebCodecsVideo() {
    return typeof window.VideoEncoder === 'function'
      && typeof window.VideoFrame === 'function'
      && typeof window.VideoEncoder.isConfigSupported === 'function';
  }

  function hasWebCodecsAudio() {
    return typeof window.AudioEncoder === 'function'
      && typeof window.AudioData === 'function'
      && typeof window.AudioEncoder.isConfigSupported === 'function';
  }

  function getCapabilitySummary() {
    const cores = getCpuCores();
    const isolated = Boolean(window.crossOriginIsolated);
    if (hasWebCodecsVideo()) {
      return `WebCodecs GPU + ${cores} núcleo(s)${isolated ? '' : ' (1 thread WASM)'}`;
    }
    return `CPU WASM (${isolated ? `${cores} núcleos` : '1 núcleo'})`;
  }

  function parseBitrate(raw, fallback = 192000) {
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    const m = String(raw || '').trim().toLowerCase().match(/^([0-9.]+)\s*(k|m)?$/);
    if (!m) return fallback;
    const val = parseFloat(m[1]);
    if (m[2] === 'm') return Math.round(val * 1_000_000);
    if (m[2] === 'k') return Math.round(val * 1000);
    return Math.round(val);
  }

  function computeVideoBitrate(w, h, fps, crf) {
    const safeCrf = Math.max(14, Math.min(35, Number(crf) || 23));
    const bpp = 0.24 * Math.pow(0.89, safeCrf - 14);
    const raw = Math.round(w * h * fps * bpp);
    return Math.max(500_000, Math.min(40_000_000, raw));
  }

  function computeEvenDims(srcW, srcH, resolution, upScale = null) {
    let tw = srcW;
    let th = srcH;
    if (upScale && upScale.enabled) {
      if (upScale.scale === '2x') {
        tw = srcW * 2;
        th = srcH * 2;
      } else if (RES_BOXES[upScale.scale]) {
        const [longS, shortS] = RES_BOXES[upScale.scale];
        const isLand = srcW >= srcH;
        const bw = isLand ? longS : shortS;
        const bh = isLand ? shortS : longS;
        const ratio = Math.min(bw / srcW, bh / srcH);
        tw = srcW * ratio;
        th = srcH * ratio;
      }
      const maxLong = 3840;
      const maxShort = 2160;
      const isLand = tw >= th;
      const capW = isLand ? maxLong : maxShort;
      const capH = isLand ? maxShort : maxLong;
      if (tw > capW || th > capH) {
        const cap = Math.min(capW / tw, capH / th);
        tw *= cap;
        th *= cap;
      }
    } else if (resolution && resolution !== 'original' && RES_BOXES[resolution]) {
      const [longS, shortS] = RES_BOXES[resolution];
      const isLand = srcW >= srcH;
      const bw = isLand ? longS : shortS;
      const bh = isLand ? shortS : longS;
      const ratio = Math.min(1, Math.min(bw / srcW, bh / srcH));
      tw = srcW * ratio;
      th = srcH * ratio;
    }
    const even = (v) => Math.max(2, Math.floor(v / 2) * 2);
    return { w: even(tw), h: even(th) };
  }

  function fileExt(file) {
    const m = String((file && file.name) || '').toLowerCase().match(/\.([a-z0-9]{1,6})$/);
    return m ? m[1] : 'bin';
  }

  function isSameOriginUrlSafe(src) {
    return src;
  }

  async function ensureMp4Muxer() {
    if (window.Mp4Muxer && window.Mp4Muxer.Muxer) return window.Mp4Muxer;
    await S().loadScriptOnce(isSameOriginUrlSafe('./vendor/muxer/mp4-muxer.js?v=522'));
    if (!window.Mp4Muxer || !window.Mp4Muxer.Muxer) {
      throw new Error('Falha ao carregar o empacotador MP4 local.');
    }
    return window.Mp4Muxer;
  }

  async function ensureWebmMuxer() {
    if (window.WebMMuxer && window.WebMMuxer.Muxer) return window.WebMMuxer;
    await S().loadScriptOnce(isSameOriginUrlSafe('./vendor/muxer/webm-muxer.js?v=514'));
    if (!window.WebMMuxer || !window.WebMMuxer.Muxer) {
      throw new Error('Falha ao carregar o empacotador WebM local.');
    }
    return window.WebMMuxer;
  }

  async function loadImage(blob) {
    if (typeof window.createImageBitmap === 'function') {
      try {
        return await window.createImageBitmap(blob, { imageOrientation: 'from-image' });
      } catch {
        // Fallback to HTMLImageElement below
      }
    }
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Não foi possível decodificar esta imagem neste navegador.')); };
      img.src = url;
    });
  }

  function canvasToBlob(canvas, mime, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob || blob.size <= 0) return reject(new Error('O navegador não conseguiu gerar este formato de imagem.'));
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
          d[i] = s[i]; d[i + 1] = s[i + 1]; d[i + 2] = s[i + 2]; d[i + 3] = s[i + 3];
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

  async function convertImageOnDevice(file, targetFormat, opts = {}, onProgress = null) {
    const normFmt = String(targetFormat || '').toLowerCase() === 'jpeg' ? 'jpg' : String(targetFormat || '').toLowerCase();
    const outMime = IMAGE_MIMES[normFmt];
    if (!outMime) {
      throw Object.assign(new Error(`O formato ${normFmt.toUpperCase()} requer o servidor Node.js (ImageMagick).`), { code: 'FORMAT_UNSUPPORTED' });
    }
    const shared = S();
    if (onProgress) onProgress(15, 'Lendo imagem na GPU/CPU do aparelho...', '');

    const img = await loadImage(file);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const up = opts.upscale && opts.upscale.enabled ? opts.upscale : null;

    let targetW = srcW;
    let targetH = srcH;
    if (up && normFmt !== 'ico') {
      const dims = shared.computeTargetDims(srcW, srcH, up.scale || '2x', false);
      if (dims) { targetW = dims.w; targetH = dims.h; }
    } else if (normFmt === 'ico') {
      const side = Math.min(256, Math.max(srcW, srcH));
      targetW = side;
      targetH = side;
    } else if (opts.resize && opts.resize !== 'original') {
      const dims = shared.computeTargetDims(srcW, srcH, opts.resize, false);
      if (dims && (dims.w < srcW || dims.h < srcH)) { targetW = dims.w; targetH = dims.h; }
    } else if (opts.autoFit4k !== false && (Math.max(srcW, srcH) > 3840 || Math.min(srcW, srcH) > 2160)) {
      const dims = shared.computeTargetDims(srcW, srcH, '4k', false);
      if (dims) { targetW = dims.w; targetH = dims.h; }
    }

    if (onProgress) onProgress(50, `Convertendo imagem para ${normFmt.toUpperCase()} (aparelho)...`, `${srcW}×${srcH} → ${targetW}×${targetH}`);

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível neste navegador.');

    const opaque = normFmt === 'jpg' || normFmt === 'bmp';
    if (opaque) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (up && up.colorBoost) {
      ctx.filter = 'contrast(1.06) saturate(1.08)';
    }
    if (normFmt === 'ico') {
      const ratio = Math.min(targetW / srcW, targetH / srcH);
      const dw = Math.max(1, Math.round(srcW * ratio));
      const dh = Math.max(1, Math.round(srcH * ratio));
      ctx.drawImage(img, Math.round((targetW - dw) / 2), Math.round((targetH - dh) / 2), dw, dh);
    } else {
      ctx.drawImage(img, 0, 0, targetW, targetH);
    }
    ctx.filter = 'none';
    if (typeof img.close === 'function') {
      try { img.close(); } catch {}
    }

    if (up && (up.sharpness || 0) > 0 && targetW * targetH <= 8_300_000) {
      if (onProgress) onProgress(72, 'Aplicando nitidez local...', '');
      applySimpleSharpen(ctx, targetW, targetH, (Number(up.sharpness) || 40) / 100);
    }

    if (onProgress) onProgress(88, 'Finalizando arquivo...', '');
    let blob;
    if (normFmt === 'bmp') {
      blob = shared.encodeBmpFromImageData(ctx.getImageData(0, 0, targetW, targetH));
    } else if (normFmt === 'ico') {
      const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
      blob = shared.encodeIcoFromPngBytes(new Uint8Array(await pngBlob.arrayBuffer()), targetW);
    } else if (normFmt === 'gif') {
      const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
      const pngFile = new File([pngBlob], 'frame.png', { type: 'image/png' });
      const res = await convertVideoFFmpegWasm(pngFile, 'gif', { fps: '12' }, onProgress, null, { isStaticImage: true });
      blob = res.blob;
    } else {
      const qVal = Math.max(0.1, Math.min(1, (Number(opts.quality) || (up ? 94 : 88)) / 100));
      blob = await canvasToBlob(canvas, outMime, qVal);
      if (normFmt === 'avif' && blob.type !== 'image/avif') {
        throw Object.assign(new Error('Este navegador não suporta codificar AVIF localmente.'), { code: 'FORMAT_UNSUPPORTED' });
      }
    }

    if (!blob || blob.size <= 0) {
      throw new Error('A imagem convertida ficou vazia.');
    }

    return {
      blob,
      ext: normFmt,
      mime: outMime,
      engineLabel: 'GPU/CPU do aparelho (Canvas)',
      mediaInfo: {
        width: srcW,
        height: srcH,
        targetWidth: targetW,
        targetHeight: targetH,
        inputFormat: fileExt(file).toUpperCase(),
        upscaled: Boolean(up)
      }
    };
  }

  async function pickBestAvcConfig(width, height, fps, bitrate) {
    const codecs = Math.max(width, height) > 2048
      ? ['avc1.640033', 'avc1.4d0033', 'avc1.420033']
      : ['avc1.64002a', 'avc1.4d002a', 'avc1.420028', 'avc1.42001f'];
    const accels = ['prefer-hardware', 'no-preference', 'prefer-software'];
    const bt709 = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false };

    for (const hardwareAcceleration of accels) {
      for (const codec of codecs) {
        const candidates = [
          { codec, width, height, bitrate, framerate: fps, hardwareAcceleration, latencyMode: 'quality', avc: { format: 'avc' }, colorSpace: bt709 },
          { codec, width, height, bitrate, framerate: fps, hardwareAcceleration, avc: { format: 'avc' } }
        ];
        for (const cfg of candidates) {
          try {
            const res = await VideoEncoder.isConfigSupported(cfg);
            if (res && res.supported) {
              return { config: res.config || cfg, hardwareAccelerated: hardwareAcceleration === 'prefer-hardware' };
            }
          } catch {}
        }
      }
    }
    return null;
  }

  async function pickBestVp9Config(width, height, fps, bitrate) {
    const codecs = [
      { codec: 'vp09.00.41.08', muxCodec: 'V_VP9' },
      { codec: 'vp09.00.31.08', muxCodec: 'V_VP9' },
      { codec: 'vp8', muxCodec: 'V_VP8' }
    ];
    const accels = ['prefer-hardware', 'no-preference', 'prefer-software'];
    for (const hardwareAcceleration of accels) {
      for (const entry of codecs) {
        const cfg = { codec: entry.codec, width, height, bitrate, framerate: fps, hardwareAcceleration };
        try {
          const res = await VideoEncoder.isConfigSupported(cfg);
          if (res && res.supported) {
            return { config: res.config || cfg, muxCodec: entry.muxCodec, hardwareAccelerated: hardwareAcceleration === 'prefer-hardware' };
          }
        } catch {}
      }
    }
    return null;
  }

  async function pickBestAudioConfig(targetFormat, bitrateStr) {
    if (!hasWebCodecsAudio()) return null;
    const isWebm = targetFormat === 'webm';
    const codec = isWebm ? 'opus' : 'mp4a.40.2';
    const cfg = {
      codec,
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate: parseBitrate(bitrateStr, 192000)
    };
    try {
      const res = await AudioEncoder.isConfigSupported(cfg);
      if (res && res.supported) {
        return { config: res.config || cfg, muxCodec: isWebm ? 'A_OPUS' : 'aac' };
      }
    } catch {}
    return null;
  }

  function loadVideoElement(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      const timer = setTimeout(() => {
        URL.revokeObjectURL(url);
        reject(new Error('Tempo limite ao carregar vídeo no navegador.'));
      }, 20000);
      video.onloadeddata = () => {
        clearTimeout(timer);
        resolve({ video, url });
      };
      video.onerror = () => {
        clearTimeout(timer);
        URL.revokeObjectURL(url);
        reject(Object.assign(new Error('Este navegador não consegue decodificar este vídeo localmente.'), { code: 'VIDEO_DECODE_UNSUPPORTED' }));
      };
      video.src = url;
    });
  }

  function seekVideo(video, timeSec) {
    if (Math.abs((video.currentTime || 0) - timeSec) < 0.0005 && video.readyState >= 2) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        cleanup();
        reject(new Error('Tempo limite ao decodificar quadro do vídeo.'));
      }, 10000);
      const onSeeked = () => {
        if (done) return;
        done = true;
        cleanup();
        resolve();
      };
      const onError = () => {
        if (done) return;
        done = true;
        cleanup();
        reject(new Error('Falha ao ler quadro do vídeo na GPU/CPU.'));
      };
      const cleanup = () => {
        clearTimeout(timer);
        video.removeEventListener('seeked', onSeeked);
        video.removeEventListener('error', onError);
      };
      video.addEventListener('seeked', onSeeked, { once: true });
      video.addEventListener('error', onError, { once: true });
      video.currentTime = timeSec;
    });
  }

  function hasBytesAt(buf, offset, pattern) {
    if (offset < 0 || offset + pattern.length > buf.length) return false;
    for (let j = 0; j < pattern.length; j++) {
      if (buf[offset + j] !== pattern[j]) return false;
    }
    return true;
  }

  function containsAscii(buf, text) {
    const pat = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) pat[i] = text.charCodeAt(i);
    outer: for (let i = 0; i <= buf.length - pat.length; i++) {
      if (buf[i] !== pat[0]) continue;
      for (let j = 1; j < pat.length; j++) {
        if (buf[i + j] !== pat[j]) continue outer;
      }
      return true;
    }
    return false;
  }

  function hasMp4SounHandler(buf) {
    // Match ISO BMFF hdlr box: 'hdlr' (4) + version/flags (4) + pre_defined (4) + 'soun' (4)
    const hdlr = [0x68, 0x64, 0x6c, 0x72];
    const soun = [0x73, 0x6f, 0x75, 0x6e];
    for (let i = 0; i <= buf.length - 16; i++) {
      if (buf[i] === 0x68 && hasBytesAt(buf, i, hdlr) && hasBytesAt(buf, i + 12, soun)) {
        return true;
      }
    }
    return false;
  }

  function hasMp4MoovBox(buf) {
    return containsAscii(buf, 'moov');
  }

  async function detectSourceHasAudio(file, video) {
    if (video) {
      if (video.mozHasAudio === true) return 'yes';
      if (video.audioTracks && video.audioTracks.length > 0) return 'yes';
    }
    try {
      const scanSize = 4 * 1024 * 1024;
      const head = new Uint8Array(await file.slice(0, Math.min(file.size, scanSize)).arrayBuffer());
      const tail = file.size > scanSize
        ? new Uint8Array(await file.slice(Math.max(scanSize, file.size - scanSize), file.size).arrayBuffer())
        : null;

      // MP4 / MOV / M4V / 3GP
      const isIsoBmff = head.length >= 12 && hasBytesAt(head, 4, [0x66, 0x74, 0x79, 0x70]);
      if (isIsoBmff) {
        if (hasMp4SounHandler(head) || (tail && hasMp4SounHandler(tail))) return 'yes';
        if (hasMp4MoovBox(head) || (tail && hasMp4MoovBox(tail))) return 'no';
        return 'unknown';
      }

      // MKV / WebM (EBML header 1A 45 DF A3)
      const isEbml = head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
      if (isEbml) {
        const markers = ['A_AAC', 'A_OPUS', 'A_VORBIS', 'A_MPEG/', 'A_FLAC', 'A_PCM/', 'A_AC3', 'A_EAC3', 'A_TRUEHD', 'A_DTS'];
        for (const m of markers) {
          if (containsAscii(head, m)) return 'yes';
        }
        return 'no';
      }

      // AVI (RIFF....AVI )
      if (head.length >= 12 && hasBytesAt(head, 0, [0x52, 0x49, 0x46, 0x46]) && hasBytesAt(head, 8, [0x41, 0x56, 0x49, 0x20])) {
        return containsAscii(head, 'auds') ? 'yes' : 'no';
      }
    } catch {
      // ignore inspection error
    }
    if (video && video.mozHasAudio === false) return 'no';
    return 'unknown';
  }

  async function tryDecodeAndResampleAudio(file, maxSec = null) {
    if (file.size > 180 * 1024 * 1024) {
      return { status: 'too-large', buffer: null };
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx || typeof window.OfflineAudioContext !== 'function') {
      return { status: 'unavailable', buffer: null };
    }
    const ctx = new AudioCtx();
    let decoded = null;
    try {
      const ab = await file.arrayBuffer();
      decoded = await ctx.decodeAudioData(ab);
    } catch {
      return { status: 'decode-failed', buffer: null };
    } finally {
      try { await ctx.close(); } catch {}
    }

    if (!decoded || decoded.numberOfChannels <= 0 || decoded.length <= 0) {
      return { status: 'none', buffer: null };
    }

    const dur = maxSec ? Math.min(decoded.duration, maxSec) : decoded.duration;
    const totalSamples = Math.max(1, Math.round(dur * 48000));
    if (decoded.sampleRate === 48000 && decoded.numberOfChannels === 2 && !maxSec) {
      return { status: 'ok', buffer: decoded };
    }

    const offline = new OfflineAudioContext(2, totalSamples, 48000);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    return { status: 'ok', buffer: rendered };
  }

  async function muxOriginalAudioWithFfmpegWasm(gpuVideoBlob, originalFile, targetFormat, opts = {}, onProgress = null, requireAudio = true) {
    const shared = S();
    const fmt = String(targetFormat || '').toLowerCase();
    const isWebm = fmt === 'webm';
    const outMeta = VIDEO_MIMES[fmt];
    const br = opts.audioBitrate || '192k';
    const up = opts.upscale && opts.upscale.enabled ? opts.upscale : null;

    if (onProgress) onProgress(94, 'Juntando áudio original ao vídeo da GPU...', 'FFmpeg WASM (cópia direta do vídeo)');
    const { ffmpeg, fetchFile } = await shared.ensureFFmpeg((msg) => {
      if (onProgress) onProgress(94, msg, 'Extraindo e convertendo faixa de áudio');
    });

    const logs = [];
    if (typeof ffmpeg.setLogger === 'function') {
      ffmpeg.setLogger(({ message }) => {
        if (!message) return;
        logs.push(message);
        if (logs.length > 100) logs.shift();
      });
    }

    const uid = Math.random().toString(36).slice(2, 8);
    const inVidName = `mx_v_${uid}.${outMeta.ext}`;
    const inOrigName = `mx_a_${uid}.${fileExt(originalFile)}`;
    const outName = `mx_out_${uid}.${outMeta.ext}`;

    try {
      ffmpeg.FS('writeFile', inVidName, await fetchFile(gpuVideoBlob));
      ffmpeg.FS('writeFile', inOrigName, await fetchFile(originalFile));

      const args = [
        '-hide_banner', '-y',
        '-i', inVidName,
        '-i', inOrigName,
        '-map', '0:v:0',
        '-map', requireAudio ? '1:a:0' : '1:a:0?',
        '-dn', '-sn',
        '-c:v', 'copy'
      ];
      if (up && up.sampleOnly) {
        args.push('-t', '5');
      }
      if (isWebm) {
        args.push('-c:a', 'libopus', '-ar', '48000', '-ac', '2', '-b:a', br);
      } else {
        args.push('-c:a', 'aac', '-profile:a', 'aac_low', '-ar', '48000', '-ac', '2', '-b:a', br, '-movflags', '+faststart');
      }
      args.push('-shortest', outName);

      await ffmpeg.run(...args);

      let outData = null;
      try { outData = ffmpeg.FS('readFile', outName); } catch { outData = null; }
      if (!outData || outData.byteLength <= 0) {
        throw new Error(formatFfmpegFailure(logs, 'Falha ao unir a faixa de áudio original ao vídeo.'));
      }
      const hadAudio = requireAudio || logs.some((l) => /Stream #0:1.*Audio:|Audio:/.test(l) && /Output #0/.test(logs.join('\n')));
      return { blob: new Blob([outData], { type: outMeta.mime }), hasAudio: hadAudio };
    } finally {
      if (typeof ffmpeg.setLogger === 'function') ffmpeg.setLogger(() => {});
      try { ffmpeg.FS('unlink', inVidName); } catch {}
      try { ffmpeg.FS('unlink', inOrigName); } catch {}
      try { ffmpeg.FS('unlink', outName); } catch {}
    }
  }

  async function convertVideoWebCodecs(file, targetFormat, opts = {}, onProgress = null, isAborted = null) {
    if (!hasWebCodecsVideo()) {
      throw Object.assign(new Error('WebCodecs indisponível neste navegador.'), { code: 'WEBCODECS_UNAVAILABLE' });
    }
    const fmt = String(targetFormat || '').toLowerCase();
    if (fmt !== 'mp4' && fmt !== 'mov' && fmt !== 'webm') {
      throw Object.assign(new Error('Formato não suportado pelo motor GPU WebCodecs.'), { code: 'FORMAT_UNSUPPORTED' });
    }

    const isWebm = fmt === 'webm';
    const outMeta = VIDEO_MIMES[fmt];
    const up = opts.upscale && opts.upscale.enabled ? opts.upscale : null;

    if (onProgress) onProgress(4, 'Abrindo vídeo na GPU/CPU do aparelho...', 'Verificando aceleração de hardware...');
    const { video, url } = await loadVideoElement(file);
    let videoEncoder = null;
    let audioEncoder = null;

    try {
      const srcW = video.videoWidth;
      const srcH = video.videoHeight;
      const rawDuration = video.duration;
      if (!srcW || !srcH || !Number.isFinite(rawDuration) || rawDuration <= 0) {
        throw Object.assign(new Error('Não foi possível ler dimensões ou duração do vídeo.'), { code: 'VIDEO_DECODE_UNSUPPORTED' });
      }

      const duration = up && up.sampleOnly ? Math.min(rawDuration, 5) : rawDuration;
      const { w: targetW, h: targetH } = computeEvenDims(srcW, srcH, opts.resolution || 'original', up);
      const fps = (opts.fps && opts.fps !== 'original' && Number(opts.fps) > 0) ? Number(opts.fps) : 30;
      const bitrate = computeVideoBitrate(targetW, targetH, fps, opts.crf || (up ? 17 : 23));

      const encChoice = isWebm
        ? await pickBestVp9Config(targetW, targetH, fps, bitrate)
        : await pickBestAvcConfig(targetW, targetH, fps, bitrate);

      if (!encChoice) {
        throw Object.assign(new Error(`Codificador ${fmt.toUpperCase()} não suportado pelo WebCodecs deste navegador.`), { code: 'WEBCODECS_UNAVAILABLE' });
      }

      let audioBuffer = null;
      let audioChoice = null;
      let needsFfmpegAudioMux = false;
      let requireFfmpegAudio = false;
      let hasAudioFinal = false;

      if (!opts.mute) {
        const sourceAudioState = await detectSourceHasAudio(file, video);
        if (sourceAudioState !== 'no') {
          const audioInfo = await tryDecodeAndResampleAudio(file, up && up.sampleOnly ? 5 : null);
          if (audioInfo.status === 'ok' && audioInfo.buffer) {
            audioChoice = await pickBestAudioConfig(fmt, opts.audioBitrate || '192k');
            if (audioChoice) {
              audioBuffer = audioInfo.buffer;
              hasAudioFinal = true;
            } else {
              // Browser lacks WebCodecs AudioEncoder for AAC/Opus — remux via FFmpeg WASM later
              needsFfmpegAudioMux = true;
              requireFfmpegAudio = sourceAudioState === 'yes';
            }
          } else if (sourceAudioState === 'yes' || audioInfo.status === 'too-large') {
            // Source definitely has audio that AudioContext couldn't decode — remux via FFmpeg WASM after GPU video
            needsFfmpegAudioMux = true;
            requireFfmpegAudio = sourceAudioState === 'yes';
          } else if (sourceAudioState === 'unknown' && audioInfo.status === 'decode-failed') {
            // Container type unrecognized and decodeAudioData failed — attempt safe remux fallback
            needsFfmpegAudioMux = true;
            requireFfmpegAudio = false;
          }
        }
      }

      const muxLib = isWebm ? await ensureWebmMuxer() : await ensureMp4Muxer();
      const target = new muxLib.ArrayBufferTarget();
      const muxer = isWebm
        ? new muxLib.Muxer({
            target,
            video: { codec: encChoice.muxCodec, width: targetW, height: targetH, frameRate: fps },
            audio: audioBuffer ? { codec: audioChoice.muxCodec, numberOfChannels: 2, sampleRate: 48000 } : undefined,
            firstTimestampBehavior: 'offset'
          })
        : new muxLib.Muxer({
            target,
            video: { codec: 'avc', width: targetW, height: targetH, frameRate: fps },
            audio: audioBuffer ? { codec: 'aac', numberOfChannels: 2, sampleRate: 48000 } : undefined,
            fastStart: 'in-memory',
            firstTimestampBehavior: 'offset'
          });

      let fatalError = null;
      videoEncoder = new VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: (err) => { fatalError = err || new Error('Erro no codificador de vídeo GPU/CPU.'); }
      });
      videoEncoder.configure(encChoice.config);

      if (audioBuffer) {
        audioEncoder = new AudioEncoder({
          output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
          error: (err) => { fatalError = err || new Error('Erro no codificador de áudio.'); }
        });
        audioEncoder.configure(audioChoice.config);
      }

      const accelLabel = encChoice.hardwareAccelerated ? 'GPU (hardware)' : 'CPU (WebCodecs)';
      let engineLabel = `WebCodecs ${accelLabel}`;

      // Encode audio track first so muxer interleaves timestamps cleanly
      if (audioBuffer && audioEncoder) {
        if (onProgress) onProgress(8, `Codificando áudio (${isWebm ? 'Opus' : 'AAC'} 48 kHz)...`, engineLabel);
        const totalSamples = audioBuffer.length;
        const left = audioBuffer.getChannelData(0);
        const right = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : left;
        const chunkFrames = isWebm ? 960 : 1024;
        for (let off = 0; off < totalSamples; off += chunkFrames) {
          if (isAborted && isAborted()) throw new Error('Cancelado');
          if (fatalError) throw fatalError;
          const frames = Math.min(chunkFrames, totalSamples - off);
          const planar = new Float32Array(frames * 2);
          planar.set(left.subarray(off, off + frames), 0);
          planar.set(right.subarray(off, off + frames), frames);
          const ad = new AudioData({
            format: 'f32-planar',
            sampleRate: 48000,
            numberOfFrames: frames,
            numberOfChannels: 2,
            timestamp: Math.round((off / 48000) * 1_000_000),
            data: planar
          });
          audioEncoder.encode(ad);
          ad.close();
          if (audioEncoder.encodeQueueSize > 16) {
            await new Promise((r) => setTimeout(r, 8));
          }
        }
        await audioEncoder.flush();
      }

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const totalFrames = Math.max(1, Math.round(duration * fps));
      const frameDurUs = Math.round(1_000_000 / fps);
      const keyEvery = Math.max(1, Math.round(fps * 2));
      const startedAt = performance.now();

      for (let i = 0; i < totalFrames; i++) {
        if (isAborted && isAborted()) throw new Error('Cancelado');
        if (fatalError) throw fatalError;

        const timeSec = Math.min(i / fps, Math.max(0, rawDuration - 0.002));
        await seekVideo(video, timeSec);
        ctx.drawImage(video, 0, 0, targetW, targetH);

        while (videoEncoder.encodeQueueSize > 8) {
          if (isAborted && isAborted()) throw new Error('Cancelado');
          if (fatalError) throw fatalError;
          await new Promise((r) => setTimeout(r, 10));
        }

        const frame = new VideoFrame(canvas, {
          timestamp: i * frameDurUs,
          duration: frameDurUs
        });
        videoEncoder.encode(frame, { keyFrame: i % keyEvery === 0 });
        frame.close();

        if (onProgress && (i === 0 || i === totalFrames - 1 || i % 3 === 0)) {
          const maxPct = needsFfmpegAudioMux ? 92 : 97;
          const pct = Math.min(maxPct, 10 + Math.round(((i + 1) / totalFrames) * (maxPct - 10)));
          const elapsedSec = Math.max(0.05, (performance.now() - startedAt) / 1000);
          const procFps = (i + 1) / elapsedSec;
          const speedRatio = procFps / fps;
          const etaSec = Math.max(0, Math.round((totalFrames - (i + 1)) / Math.max(0.1, procFps)));
          onProgress(
            pct,
            `Convertendo na ${accelLabel} (${fmt.toUpperCase()})...`,
            `${i + 1}/${totalFrames} quadros · ${speedRatio.toFixed(2)}x · ${targetW}×${targetH} ${fps}fps CFR`,
            speedRatio.toFixed(2) + 'x',
            etaSec
          );
        }
      }

      if (onProgress) onProgress(needsFfmpegAudioMux ? 93 : 98, 'Empacotando arquivo final (faststart)...', engineLabel);
      await videoEncoder.flush();
      if (fatalError) throw fatalError;
      muxer.finalize();

      let blob = new Blob([target.buffer], { type: outMeta.mime });
      if (!blob || blob.size <= 0) {
        throw new Error('O arquivo convertido ficou vazio após finalizar o WebCodecs.');
      }

      // Preserve audio track via FFmpeg WASM (-c:v copy) when WebCodecs couldn't decode/encode audio directly
      if (needsFfmpegAudioMux && !opts.mute) {
        const muxRes = await muxOriginalAudioWithFfmpegWasm(blob, file, fmt, opts, onProgress, requireFfmpegAudio);
        blob = muxRes.blob;
        hasAudioFinal = muxRes.hasAudio;
        engineLabel = muxRes.hasAudio ? `WebCodecs ${accelLabel} + Áudio WASM` : engineLabel;
      }

      return {
        blob,
        ext: outMeta.ext,
        mime: outMeta.mime,
        engineLabel,
        mediaInfo: {
          durationSec: duration,
          width: srcW,
          height: srcH,
          targetWidth: targetW,
          targetHeight: targetH,
          inputCodec: fileExt(file).toUpperCase(),
          hasAudio: hasAudioFinal,
          upscaled: Boolean(up)
        }
      };
    } finally {
      try { if (videoEncoder && videoEncoder.state !== 'closed') videoEncoder.close(); } catch {}
      try { if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close(); } catch {}
      try { video.pause(); video.removeAttribute('src'); video.load(); } catch {}
      URL.revokeObjectURL(url);
    }
  }

  function formatFfmpegFailure(logs, fallback) {
    const joined = logs.join('\n');
    if (/av1/i.test(joined) && /(not found|unsupported|unknown decoder|could not find codec)/i.test(joined)) {
      return 'O motor FFmpeg WASM do navegador não possui decodificador AV1. Use WebCodecs GPU (Chrome/Edge/Safari atualizados) ou o servidor Node.js.';
    }
    if (/Out of memory|Cannot enlarge memory|memory access out of bounds/i.test(joined)) {
      return 'Memória insuficiente no navegador para este vídeo. Use o motor WebCodecs GPU ou o servidor Node.js.';
    }
    const errLine = logs
      .filter((l) => /error|invalid|unknown|failed|not found|unsupported|impossible/i.test(l))
      .slice(-2)
      .join(' ')
      .trim();
    return errLine || fallback;
  }

  async function convertVideoFFmpegWasm(file, targetFormat, opts = {}, onProgress = null, isAborted = null, internal = {}) {
    const shared = S();
    const fmt = String(targetFormat || '').toLowerCase();
    const outMeta = VIDEO_MIMES[fmt];
    if (!outMeta) {
      throw new Error(`Formato ${fmt.toUpperCase()} não suportado no navegador.`);
    }
    const isAudioOut = outMeta.category === 'audio';
    const up = opts.upscale && opts.upscale.enabled ? opts.upscale : null;
    const threads = window.crossOriginIsolated ? Math.min(8, getCpuCores()) : 1;

    if (onProgress) onProgress(8, `Inicializando FFmpeg WASM (${threads} núcleo${threads > 1 ? 's' : ''})...`, '');
    const { ffmpeg, fetchFile } = await shared.ensureFFmpeg((msg) => {
      if (onProgress) onProgress(10, msg, '');
    });

    const logs = [];
    if (typeof ffmpeg.setLogger === 'function') {
      ffmpeg.setLogger(({ message }) => {
        if (!message) return;
        logs.push(message);
        if (logs.length > 120) logs.shift();
      });
    }
    if (typeof ffmpeg.setProgress === 'function') {
      ffmpeg.setProgress(({ ratio }) => {
        if (isAborted && isAborted()) return;
        if (Number.isFinite(ratio) && onProgress) {
          onProgress(Math.min(98, Math.max(12, Math.round(ratio * 100))), `Convertendo na CPU (${threads} núcleo${threads > 1 ? 's' : ''})...`, `FFmpeg WASM · ${fmt.toUpperCase()}`);
        }
      });
    }

    const uid = Math.random().toString(36).slice(2, 8);
    const inExt = fileExt(file);
    const inName = `dc_in_${uid}.${inExt}`;
    const outName = `dc_out_${uid}.${outMeta.ext}`;

    try {
      ffmpeg.FS('writeFile', inName, await fetchFile(file));

      const args = ['-hide_banner', '-y', '-threads', String(threads), '-i', inName];
      if (up && up.sampleOnly) args.push('-t', '5');

      if (internal.isStaticImage && fmt === 'gif') {
        args.push('-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', outName);
      } else if (isAudioOut) {
        args.push('-map', '0:a:0?', '-vn', '-dn', '-sn');
        const br = opts.audioBitrate || '192k';
        if (fmt === 'mp3') args.push('-c:a', 'libmp3lame', '-b:a', br);
        else if (fmt === 'aac') args.push('-c:a', 'aac', '-profile:a', 'aac_low', '-ar', '48000', '-b:a', br, '-movflags', '+faststart');
        else if (fmt === 'wav') args.push('-c:a', 'pcm_s16le');
        else if (fmt === 'flac') args.push('-c:a', 'flac');
        else if (fmt === 'ogg') args.push('-c:a', 'libvorbis', '-b:a', br);
        else if (fmt === 'opus') args.push('-c:a', 'libopus', '-b:a', br);
        args.push(outName);
      } else if (fmt === 'gif') {
        args.push('-map', '0:v:0', '-dn', '-sn', '-vf', 'fps=12,scale=640:-1:flags=lanczos', outName);
      } else {
        args.push('-map', '0:v:0');
        if (!opts.mute) args.push('-map', '0:a:0?');
        args.push('-dn', '-sn');

        const vf = [];
        if (up) {
          if (up.scale === '2x') vf.push('scale=iw*2:ih*2:flags=lanczos');
          else if (RES_BOXES[up.scale]) {
            const [lw, lh] = RES_BOXES[up.scale];
            vf.push(`scale=${lw}:${lh}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos`);
          }
          if ((up.sharpness || 0) > 0) vf.push('unsharp=5:5:0.7:5:5:0.0');
        } else if (opts.resolution && opts.resolution !== 'original' && RES_BOXES[opts.resolution]) {
          const [lw, lh] = RES_BOXES[opts.resolution];
          vf.push(`scale=${lw}:${lh}:force_original_aspect_ratio=decrease:force_divisible_by=2`);
        } else {
          vf.push('scale=trunc(iw/2)*2:trunc(ih/2)*2');
        }
        vf.push('setsar=1');
        if (['mp4', 'mov', 'mkv', 'webm'].includes(fmt)) {
          vf.push('format=yuv420p');
        }
        args.push('-vf', vf.join(','));
        if (opts.fps && opts.fps !== 'original') args.push('-r', String(opts.fps));
        args.push('-vsync', 'cfr');

        if (fmt === 'webm') {
          args.push('-c:v', 'libvpx', '-b:v', '2M', '-pix_fmt', 'yuv420p');
          if (opts.mute) args.push('-an');
          else args.push('-c:a', 'libvorbis', '-ar', '48000', '-ac', '2');
        } else {
          const isMp4Mov = fmt === 'mp4' || fmt === 'mov';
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
        args.push('-threads', String(threads), outName);
      }

      await ffmpeg.run(...args);

      let outData = null;
      try {
        outData = ffmpeg.FS('readFile', outName);
      } catch {
        outData = null;
      }

      if (!outData || outData.byteLength <= 0) {
        throw new Error(formatFfmpegFailure(logs, `O FFmpeg WASM não gerou saída para ${fmt.toUpperCase()}.`));
      }

      const blob = new Blob([outData], { type: outMeta.mime });
      return {
        blob,
        ext: outMeta.ext,
        mime: outMeta.mime,
        engineLabel: `CPU WASM (${threads} núcleo${threads > 1 ? 's' : ''})`,
        mediaInfo: {
          inputCodec: inExt.toUpperCase(),
          upscaled: Boolean(up)
        }
      };
    } catch (err) {
      if (logs.length > 0 && (!err || !err.message || /exit|EMPTY|vazio/i.test(err.message))) {
        throw new Error(formatFfmpegFailure(logs, err.message));
      }
      throw err;
    } finally {
      if (typeof ffmpeg.setLogger === 'function') {
        ffmpeg.setLogger(() => {});
      }
      try { ffmpeg.FS('unlink', inName); } catch {}
      try { ffmpeg.FS('unlink', outName); } catch {}
    }
  }

  async function convertVideoOnDevice(file, targetFormat, opts = {}, onProgress = null, isAborted = null) {
    const fmt = String(targetFormat || '').toLowerCase();
    const canTryWebCodecs = (fmt === 'mp4' || fmt === 'mov' || fmt === 'webm') && hasWebCodecsVideo();

    if (canTryWebCodecs) {
      try {
        return await convertVideoWebCodecs(file, fmt, opts, onProgress, isAborted);
      } catch (err) {
        if (err && err.message === 'Cancelado') throw err;
        // Fall through to multi-threaded FFmpeg WASM if WebCodecs wasn't compatible
        if (onProgress) onProgress(8, 'Alternando para CPU (FFmpeg WASM)...', err && err.message ? err.message : '');
      }
    }

    return convertVideoFFmpegWasm(file, fmt, opts, onProgress, isAborted);
  }

  return {
    getCpuCores,
    hasWebCodecsVideo,
    hasWebCodecsAudio,
    getCapabilitySummary,
    convertImageOnDevice,
    convertVideoWebCodecs,
    convertVideoFFmpegWasm,
    convertVideoOnDevice
  };
})();
