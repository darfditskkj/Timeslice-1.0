window.StudioShared = (() => {
  const VIDEO_EXTS = new Set([
    'mp4', 'mkv', 'webm', 'mov', 'avi', 'flv', 'f4v', 'wmv', 'asf',
    'ogv', 'm4v', 'ts', 'mts', 'm2ts', '3gp', '3g2', 'mpg', 'mpeg', 'vob', 'divx'
  ]);
  const IMAGE_EXTS = new Set([
    'png', 'jpg', 'jpeg', 'jfif', 'webp', 'avif', 'heic', 'heif',
    'gif', 'bmp', 'tif', 'tiff', 'ico', 'jp2', 'j2k', 'tga', 'ppm', 'pgm', 'pbm'
  ]);
  const AUDIO_EXTS = new Set([
    'mp3', 'wav', 'flac', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'aiff', 'aif', 'wma', 'amr', 'weba'
  ]);

  const loadedScripts = new Map();

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return '—';
    if (bytes === 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    let val = bytes;
    while (val >= 1024 && i < units.length - 1) {
      val /= 1024;
      i++;
    }
    return `${val.toFixed(i >= 2 ? 1 : 0).replace('.', ',')} ${units[i]}`;
  }

  function formatDuration(sec) {
    if (!Number.isFinite(sec) || sec <= 0) return '';
    const total = Math.round(sec);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
    if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
    return `${s}s`;
  }

  function formatClock(sec, showMs = false) {
    if (!Number.isFinite(sec) || sec < 0) return showMs ? '00:00.0' : '00:00';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    const tenths = Math.floor((sec % 1) * 10);
    const base = h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return showMs ? `${base}.${tenths}` : base;
  }

  function sanitizeStem(name) {
    const base = String(name || 'arquivo').split(/[\\/]/).pop();
    const dot = base.lastIndexOf('.');
    const stem = dot > 0 ? base.slice(0, dot) : base;
    return stem
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 72) || 'arquivo';
  }

  async function readJsonSafe(res) {
    const raw = await res.text();
    if (!raw) return { data: null, raw: '' };
    try {
      return { data: JSON.parse(raw), raw };
    } catch {
      return { data: null, raw };
    }
  }

  function friendlyHttpError(res, parsed, fallback) {
    if (parsed && parsed.data && parsed.data.error) return parsed.data.error;
    const raw = (parsed && parsed.raw) || '';
    const m = raw.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (m && m[1]) return `${fallback} (HTTP ${res.status}) (${m[1].trim()})`;
    return `${fallback} (HTTP ${res.status})`;
  }

  function loadScriptOnce(src, crossOrigin = null) {
    if (loadedScripts.has(src)) return loadedScripts.get(src);
    const promise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      if (crossOrigin) s.crossOrigin = crossOrigin;
      s.onload = () => resolve();
      s.onerror = () => {
        loadedScripts.delete(src);
        reject(new Error(`Falha ao carregar recurso: ${src}`));
      };
      document.head.appendChild(s);
    });
    loadedScripts.set(src, promise);
    return promise;
  }

  async function detectMediaType(file) {
    const extMatch = (file.name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    const ext = extMatch ? extMatch[1] : '';
    const mime = (file.type || '').toLowerCase();

    try {
      const buf = new Uint8Array(await file.slice(0, 64).arrayBuffer());
      const ascii = (start, len) => String.fromCharCode(...buf.slice(start, start + len));

      // Images
      if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
        return { kind: 'image', fmt: 'png' };
      }
      if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        return { kind: 'image', fmt: 'jpg' };
      }
      if (buf.length >= 6 && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) {
        return { kind: 'image', fmt: 'gif' };
      }
      if (buf.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
        return { kind: 'image', fmt: 'webp' };
      }
      if (buf.length >= 2 && buf[0] === 0x42 && buf[1] === 0x4d) {
        return { kind: 'image', fmt: 'bmp' };
      }
      if (buf.length >= 4 && ((buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
          (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a))) {
        return { kind: 'image', fmt: 'tiff' };
      }
      if (buf.length >= 4 && buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) {
        return { kind: 'image', fmt: 'ico' };
      }

      // Audio signatures
      if (buf.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE') {
        return { kind: 'audio', fmt: 'wav' };
      }
      if (buf.length >= 4 && ascii(0, 4) === 'fLaC') {
        return { kind: 'audio', fmt: 'flac' };
      }
      if (buf.length >= 3 && ascii(0, 3) === 'ID3') {
        return { kind: 'audio', fmt: 'mp3' };
      }
      if (buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0 && AUDIO_EXTS.has(ext)) {
        return { kind: 'audio', fmt: ext || 'mp3' };
      }
      if (buf.length >= 12 && ascii(0, 4) === 'FORM' && (ascii(8, 4) === 'AIFF' || ascii(8, 4) === 'AIFC')) {
        return { kind: 'audio', fmt: 'aiff' };
      }
      if (buf.length >= 4 && ascii(0, 4) === 'OggS') {
        if (AUDIO_EXTS.has(ext) || mime.startsWith('audio/')) {
          return { kind: 'audio', fmt: ext === 'opus' ? 'opus' : 'ogg' };
        }
        return { kind: 'video', fmt: 'ogv' };
      }

      // ISO BMFF (MP4 / M4A / MOV / HEIC / AVIF)
      if (buf.length >= 12 && ascii(4, 4) === 'ftyp') {
        const brand = ascii(8, 4).toLowerCase();
        if (brand.startsWith('avif') || brand.startsWith('avis')) return { kind: 'image', fmt: 'avif' };
        if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)) return { kind: 'image', fmt: 'heic' };
        if (brand.startsWith('m4a') || brand.startsWith('m4b') || ext === 'm4a' || mime === 'audio/mp4') {
          return { kind: 'audio', fmt: 'm4a' };
        }
        if (brand.startsWith('qt')) return { kind: 'video', fmt: 'mov' };
        return { kind: 'video', fmt: 'mp4' };
      }

      // Video signatures
      if (buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
        if (ext === 'weba' || mime.startsWith('audio/')) return { kind: 'audio', fmt: 'weba' };
        return { kind: 'video', fmt: ext === 'webm' || mime.includes('webm') ? 'webm' : 'mkv' };
      }
      if (buf.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'AVI ') {
        return { kind: 'video', fmt: 'avi' };
      }
      if (buf.length >= 3 && ascii(0, 3) === 'FLV') {
        return { kind: 'video', fmt: 'flv' };
      }
      if (buf.length >= 4 && buf[0] === 0x30 && buf[1] === 0x26 && buf[2] === 0xb2 && buf[3] === 0x75) {
        return AUDIO_EXTS.has(ext) ? { kind: 'audio', fmt: 'wma' } : { kind: 'video', fmt: 'wmv' };
      }
    } catch {
      // Fallback below
    }

    if (mime.startsWith('audio/') || AUDIO_EXTS.has(ext)) return { kind: 'audio', fmt: ext || 'mp3' };
    if (mime.startsWith('image/') || IMAGE_EXTS.has(ext)) {
      const norm = (ext === 'jpeg' || ext === 'jfif') ? 'jpg' : (ext === 'tif' ? 'tiff' : (ext || 'imagem'));
      return { kind: 'image', fmt: norm };
    }
    if (mime.startsWith('video/') || VIDEO_EXTS.has(ext)) return { kind: 'video', fmt: ext || 'mp4' };
    return { kind: null, fmt: ext || 'desconhecido' };
  }

  function computeTargetDims(srcW, srcH, scaleMode, forceEven = true) {
    if (!srcW || !srcH) return null;
    const roundDim = (val) => {
      const rounded = Math.max(2, Math.round(val));
      return forceEven ? Math.max(2, rounded - (rounded % 2)) : rounded;
    };
    if (scaleMode === 'original') {
      return { w: roundDim(srcW), h: roundDim(srcH) };
    }
    const isLandscape = srcW >= srcH;
    const capW = isLandscape ? 3840 : 2160;
    const capH = isLandscape ? 2160 : 3840;
    let tw = srcW;
    let th = srcH;
    const boxes = {
      '4k': [3840, 2160],
      '2160p': [3840, 2160],
      '1440p': [2560, 1440],
      '1080p': [1920, 1080]
    };
    if (scaleMode === '2x') {
      tw = srcW * 2;
      th = srcH * 2;
    } else if (scaleMode === '4x') {
      tw = srcW * 4;
      th = srcH * 4;
    } else if (boxes[scaleMode]) {
      const [longS, shortS] = boxes[scaleMode];
      const bw = isLandscape ? longS : shortS;
      const bh = isLandscape ? shortS : longS;
      const ratio = Math.min(bw / srcW, bh / srcH);
      tw = srcW * ratio;
      th = srcH * ratio;
    }
    if (tw > capW || th > capH) {
      const capR = Math.min(capW / tw, capH / th);
      tw *= capR;
      th *= capR;
    }
    return { w: roundDim(tw), h: roundDim(th) };
  }

  async function uploadChunks(jobId, file, chunkSize, { onProgress, isAborted, signal } = {}) {
    let currentChunkSize = Math.min(chunkSize || 1024 * 1024, 1024 * 1024);
    const minChunkSize = 128 * 1024;
    let offset = 0;

    while (offset < file.size) {
      if (isAborted && isAborted()) throw new Error('Cancelado');
      const end = Math.min(file.size, offset + currentChunkSize);
      const slice = file.slice(offset, end);

      let uploaded = false;
      let attempts = 0;
      while (!uploaded && attempts < 4) {
        attempts++;
        try {
          const res = await fetch(`/api/convert/jobs/${jobId}/chunk?offset=${offset}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: slice,
            signal
          });
          const parsed = await readJsonSafe(res);
          if (res.status === 413 && currentChunkSize > minChunkSize) {
            currentChunkSize = Math.max(minChunkSize, Math.floor(currentChunkSize / 2));
            break;
          }
          if (res.status === 409 && parsed.data && Number.isInteger(parsed.data.expectedOffset)) {
            offset = parsed.data.expectedOffset;
            uploaded = true;
            break;
          }
          if (res.status === 502 || res.status === 503 || res.status === 504) {
            await new Promise((r) => setTimeout(r, 600 * attempts));
            continue;
          }
          if (!res.ok) {
            throw new Error(friendlyHttpError(res, parsed, 'Falha no envio do bloco.'));
          }
          offset = (parsed.data && Number.isFinite(parsed.data.uploadedBytes)) ? parsed.data.uploadedBytes : end;
          uploaded = true;
        } catch (err) {
          if (isAborted && isAborted()) throw new Error('Cancelado');
          if (err && err.name === 'AbortError') throw new Error('Cancelado');
          if (attempts >= 4) throw err;
          await new Promise((r) => setTimeout(r, 500 * attempts));
        }
      }

      if (onProgress) onProgress(offset, file.size);
    }
  }

  function encodeBmpFromImageData(imgData) {
    const w = imgData.width;
    const h = imgData.height;
    const data = imgData.data;
    const rowSize = w * 4;
    const pixelSize = rowSize * h;
    const buf = new ArrayBuffer(54 + pixelSize);
    const dv = new DataView(buf);
    dv.setUint8(0, 0x42); dv.setUint8(1, 0x4d);
    dv.setUint32(2, 54 + pixelSize, true);
    dv.setUint32(10, 54, true);
    dv.setUint32(14, 40, true);
    dv.setInt32(18, w, true);
    dv.setInt32(22, h, true);
    dv.setUint16(26, 1, true);
    dv.setUint16(28, 32, true);
    dv.setUint32(34, pixelSize, true);
    const out = new Uint8Array(buf);
    for (let y = 0; y < h; y++) {
      const srcRow = (h - 1 - y) * rowSize;
      const dstRow = 54 + y * rowSize;
      for (let x = 0; x < w; x++) {
        const si = srcRow + x * 4;
        const di = dstRow + x * 4;
        out[di] = data[si + 2];
        out[di + 1] = data[si + 1];
        out[di + 2] = data[si];
        out[di + 3] = data[si + 3];
      }
    }
    return new Blob([buf], { type: 'image/bmp' });
  }

  function encodeIcoFromPngBytes(pngBytes, size) {
    const header = new Uint8Array(22);
    const dv = new DataView(header.buffer);
    dv.setUint16(0, 0, true);
    dv.setUint16(2, 1, true);
    dv.setUint16(4, 1, true);
    dv.setUint8(6, size >= 256 ? 0 : size);
    dv.setUint8(7, size >= 256 ? 0 : size);
    dv.setUint16(10, 1, true);
    dv.setUint16(12, 32, true);
    dv.setUint32(14, pngBytes.byteLength, true);
    dv.setUint32(18, 22, true);
    return new Blob([header, pngBytes], { type: 'image/x-icon' });
  }

  function encodeWavFromAudioBuffer(buffer, startSec = 0, endSec = null, targetChannels = null) {
    const sr = buffer.sampleRate;
    const maxSec = buffer.duration;
    const sSec = Math.max(0, Math.min(maxSec, startSec || 0));
    const eSec = (endSec !== null && endSec > sSec) ? Math.min(maxSec, endSec) : maxSec;
    const startSample = Math.floor(sSec * sr);
    const endSample = Math.max(startSample + 1, Math.floor(eSec * sr));
    const frameCount = endSample - startSample;

    const srcCh = buffer.numberOfChannels;
    const numCh = targetChannels === 1 ? 1 : (targetChannels === 2 ? Math.min(2, srcCh === 1 ? 2 : srcCh) : Math.min(2, srcCh));
    const bytesPerSample = 2;
    const blockAlign = numCh * bytesPerSample;
    const dataSize = frameCount * blockAlign;
    const outBuf = new ArrayBuffer(44 + dataSize);
    const dv = new DataView(outBuf);

    const writeStr = (off, str) => {
      for (let i = 0; i < str.length; i++) dv.setUint8(off + i, str.charCodeAt(i));
    };

    writeStr(0, 'RIFF');
    dv.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, numCh, true);
    dv.setUint32(24, sr, true);
    dv.setUint32(28, sr * blockAlign, true);
    dv.setUint16(32, blockAlign, true);
    dv.setUint16(34, 16, true);
    writeStr(36, 'data');
    dv.setUint32(40, dataSize, true);

    let offset = 44;
    const chData = [];
    for (let c = 0; c < srcCh; c++) chData.push(buffer.getChannelData(c));

    for (let i = 0; i < frameCount; i++) {
      const idx = startSample + i;
      if (numCh === 1) {
        let sum = 0;
        for (let c = 0; c < srcCh; c++) sum += chData[c][idx];
        const s = Math.max(-1, Math.min(1, sum / srcCh));
        dv.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
      } else {
        const l = chData[0][idx];
        const r = srcCh > 1 ? chData[1][idx] : l;
        const cl = Math.max(-1, Math.min(1, l));
        const cr = Math.max(-1, Math.min(1, r));
        dv.setInt16(offset, cl < 0 ? cl * 0x8000 : cl * 0x7fff, true);
        dv.setInt16(offset + 2, cr < 0 ? cr * 0x8000 : cr * 0x7fff, true);
        offset += 4;
      }
    }

    return new Blob([outBuf], { type: 'audio/wav' });
  }

  let sharedFFmpeg = null;
  async function ensureFFmpeg(logFn = null) {
    if (!window.FFmpeg) {
      await loadScriptOnce('https://unpkg.com/@ffmpeg/ffmpeg@0.11.6/dist/ffmpeg.min.js', 'anonymous');
    }
    if (!sharedFFmpeg) {
      const { createFFmpeg } = window.FFmpeg;
      sharedFFmpeg = createFFmpeg({
        log: false,
        corePath: 'https://unpkg.com/@ffmpeg/core@0.11.0/dist/ffmpeg-core.js'
      });
    }
    if (!sharedFFmpeg.isLoaded()) {
      if (logFn) logFn('Inicializando motor FFmpeg WASM...');
      await sharedFFmpeg.load();
    }
    return { ffmpeg: sharedFFmpeg, fetchFile: window.FFmpeg.fetchFile };
  }

  function triggerDownload(url, filename) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function setAlert(box, type, message) {
    if (!box) return;
    box.className = `alert-box visible ${type}`;
    box.textContent = message;
  }

  function clearAlert(box) {
    if (!box) return;
    box.className = 'alert-box';
    box.textContent = '';
  }

  return {
    VIDEO_EXTS,
    IMAGE_EXTS,
    AUDIO_EXTS,
    formatBytes,
    formatDuration,
    formatClock,
    sanitizeStem,
    readJsonSafe,
    friendlyHttpError,
    loadScriptOnce,
    detectMediaType,
    computeTargetDims,
    uploadChunks,
    encodeBmpFromImageData,
    encodeIcoFromPngBytes,
    encodeWavFromAudioBuffer,
    ensureFFmpeg,
    triggerDownload,
    setAlert,
    clearAlert
  };
})();
