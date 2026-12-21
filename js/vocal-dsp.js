// Dual-engine client-side Vocal / Instrumental Separator
// 1) Fast local STFT Center/Side soft-mask DSP (0 MB download, works offline)
// 2) Neural MDX-Net v3 (UVR_MDXNET_3_9662.onnx, ~28.3 MB, cached in Cache Storage, WebGPU/WASM)

window.VocalDSP = (() => {
  const MODEL_URL = 'https://huggingface.co/notabilia/uvr5-models/resolve/main/UVR_MDXNET_3_9662.onnx';
  const MODEL_SIZE_BYTES = 29704436;
  const MODEL_CACHE_NAME = 'timeslice-vocal-mdxnet-v1';
  const ORT_CDN = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
  const ORT_SCRIPT = `${ORT_CDN}ort.webgpu.min.js`;

  // Verified against TRvlvr UVR5 model_data_new.json (hash d7bff498db9324db933d913388cba6be)
  const MDX_CONFIG = {
    sampleRate: 44100,
    nFft: 6144,
    hopLength: 1024,
    dimF: 2048,
    dimT: 256, // 2 ** 8
    compensate: 1.035,
    primaryStem: 'Vocals'
  };

  // =========================================================================
  // Radix-2 FFT (power-of-two sizes, e.g. 2048)
  // =========================================================================
  const fftPlans = new Map();

  function getRadix2Plan(n) {
    if (fftPlans.has(n)) return fftPlans.get(n);
    const bits = Math.round(Math.log2(n));
    const rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      let x = i;
      let r = 0;
      for (let b = 0; b < bits; b++) {
        r = (r << 1) | (x & 1);
        x >>>= 1;
      }
      rev[i] = r;
    }
    const cosTable = new Float32Array(n / 2);
    const sinTable = new Float32Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      const ang = (-2 * Math.PI * i) / n;
      cosTable[i] = Math.cos(ang);
      sinTable[i] = Math.sin(ang);
    }
    const plan = { n, rev, cosTable, sinTable };
    fftPlans.set(n, plan);
    return plan;
  }

  function fftRadix2(re, im, inverse = false) {
    const n = re.length;
    const plan = getRadix2Plan(n);
    const { rev, cosTable, sinTable } = plan;
    const sign = inverse ? -1 : 1;

    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        const tr = re[i]; re[i] = re[j]; re[j] = tr;
        const ti = im[i]; im[i] = im[j]; im[j] = ti;
      }
    }

    for (let size = 2; size <= n; size <<= 1) {
      const half = size >>> 1;
      const step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let k = 0; k < half; k++) {
          const idx = k * step;
          const wr = cosTable[idx];
          const wi = sign * sinTable[idx];
          const p = i + k;
          const q = p + half;
          const tr = wr * re[q] - wi * im[q];
          const ti = wr * im[q] + wi * re[q];
          re[q] = re[p] - tr;
          im[q] = im[p] - ti;
          re[p] += tr;
          im[p] += ti;
        }
      }
    }

    if (inverse) {
      const invN = 1 / n;
      for (let i = 0; i < n; i++) {
        re[i] *= invN;
        im[i] *= invN;
      }
    }
  }

  // =========================================================================
  // Mixed-Radix FFT for N = 6144 = 3 * 2048 (exact size for MDX-Net v3)
  // =========================================================================
  const mixedPlan6144 = (() => {
    const N = 6144;
    const M = 2048;
    const cosW = new Float32Array(2 * M);
    const sinW = new Float32Array(2 * M);
    for (let k = 0; k < M; k++) {
      const a1 = (-2 * Math.PI * k) / N;
      const a2 = (-4 * Math.PI * k) / N;
      cosW[k] = Math.cos(a1);
      sinW[k] = Math.sin(a1);
      cosW[M + k] = Math.cos(a2);
      sinW[M + k] = Math.sin(a2);
    }
    const r0 = new Float32Array(M);
    const i0 = new Float32Array(M);
    const r1 = new Float32Array(M);
    const i1 = new Float32Array(M);
    const r2 = new Float32Array(M);
    const i2 = new Float32Array(M);
    return { N, M, cosW, sinW, r0, i0, r1, i1, r2, i2 };
  })();

  const SQRT3_2 = 0.8660254037844386;

  function fft6144(re, im, inverse = false) {
    const { N, M, cosW, sinW, r0, i0, r1, i1, r2, i2 } = mixedPlan6144;
    for (let n = 0; n < M; n++) {
      const j = 3 * n;
      r0[n] = re[j];
      i0[n] = im[j];
      r1[n] = re[j + 1];
      i1[n] = im[j + 1];
      r2[n] = re[j + 2];
      i2[n] = im[j + 2];
    }

    fftRadix2(r0, i0, inverse);
    fftRadix2(r1, i1, inverse);
    fftRadix2(r2, i2, inverse);

    const sign = inverse ? -1 : 1;
    const s32 = inverse ? SQRT3_2 : -SQRT3_2;

    for (let k = 0; k < M; k++) {
      const c1 = cosW[k];
      const s1 = sign * sinW[k];
      const c2 = cosW[M + k];
      const s2 = sign * sinW[M + k];

      const aR = r0[k];
      const aI = i0[k];
      const bR = r1[k] * c1 - i1[k] * s1;
      const bI = r1[k] * s1 + i1[k] * c1;
      const dR = r2[k] * c2 - i2[k] * s2;
      const dI = r2[k] * s2 + i2[k] * c2;

      const sumR = bR + dR;
      const sumI = bI + dI;
      const diffR = bR - dR;
      const diffI = bI - dI;

      const hR = aR - 0.5 * sumR;
      const hI = aI - 0.5 * sumI;

      // W3^(k) * (b - d) = s32 * i * (diffR + i*diffI) = (-s32*diffI) + i*(s32*diffR)
      const qR = -s32 * diffI;
      const qI = s32 * diffR;

      re[k] = aR + sumR;
      im[k] = aI + sumI;
      re[k + M] = hR + qR;
      im[k + M] = hI + qI;
      re[k + 2 * M] = hR - qR;
      im[k + 2 * M] = hI - qI;
    }

    if (inverse) {
      // fftRadix2 already divided by M=2048; divide remaining factor of 3
      const inv3 = 1 / 3;
      for (let i = 0; i < N; i++) {
        re[i] *= inv3;
        im[i] *= inv3;
      }
    }
  }

  function makeHannWindow(n, periodic = true) {
    const win = new Float32Array(n);
    const denom = periodic ? n : n - 1;
    for (let i = 0; i < n; i++) {
      win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / denom));
    }
    return win;
  }

  const yieldToUI = () => new Promise((r) => setTimeout(r, 0));

  // =========================================================================
  // Audio resampling helper (to 44100 Hz stereo for MDX-Net)
  // =========================================================================
  async function resampleToStereo(audioBuffer, targetRate, startSec = 0, endSec = null) {
    const maxSec = audioBuffer.duration;
    const s = Math.max(0, Math.min(maxSec, startSec || 0));
    const e = (endSec !== null && endSec > s) ? Math.min(maxSec, endSec) : maxSec;
    const segDur = Math.max(0.05, e - s);

    if (audioBuffer.sampleRate === targetRate && audioBuffer.numberOfChannels >= 2 && s === 0 && e === maxSec) {
      return {
        left: new Float32Array(audioBuffer.getChannelData(0)),
        right: new Float32Array(audioBuffer.getChannelData(1)),
        sampleRate: targetRate,
        length: audioBuffer.length
      };
    }

    const OfflineAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const targetLen = Math.max(1, Math.round(segDur * targetRate));
    const offline = new OfflineAC(2, targetLen, targetRate);
    const src = offline.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(offline.destination);
    src.start(0, s, segDur);
    const rendered = await offline.startRendering();
    return {
      left: new Float32Array(rendered.getChannelData(0)),
      right: new Float32Array(rendered.getChannelData(1)),
      sampleRate: targetRate,
      length: rendered.length
    };
  }

  function sliceStereo(audioBuffer, startSec = 0, endSec = null) {
    const sr = audioBuffer.sampleRate;
    const maxSec = audioBuffer.duration;
    const s = Math.max(0, Math.min(maxSec, startSec || 0));
    const e = (endSec !== null && endSec > s) ? Math.min(maxSec, endSec) : maxSec;
    const sIdx = Math.floor(s * sr);
    const eIdx = Math.max(sIdx + 1, Math.min(audioBuffer.length, Math.floor(e * sr)));
    const len = eIdx - sIdx;
    const left = audioBuffer.getChannelData(0).slice(sIdx, eIdx);
    const right = audioBuffer.numberOfChannels > 1
      ? audioBuffer.getChannelData(1).slice(sIdx, eIdx)
      : left.slice();
    return { left, right, sampleRate: sr, length: len, isMono: audioBuffer.numberOfChannels === 1 };
  }

  function createAudioBufferFromStereo(left, right, sampleRate) {
    const AC = window.AudioContext || window.webkitAudioContext;
    const tmp = new AC({ sampleRate });
    const buf = tmp.createBuffer(2, left.length, sampleRate);
    buf.getChannelData(0).set(left);
    buf.getChannelData(1).set(right);
    try { tmp.close(); } catch {}
    return buf;
  }

  function normalizePeak(left, right, ceiling = 0.96) {
    let peak = 0;
    for (let i = 0; i < left.length; i++) {
      const a = Math.abs(left[i]);
      const b = Math.abs(right[i]);
      if (a > peak) peak = a;
      if (b > peak) peak = b;
    }
    if (peak > ceiling && peak > 0) {
      const g = ceiling / peak;
      for (let i = 0; i < left.length; i++) {
        left[i] *= g;
        right[i] *= g;
      }
    }
  }

  // =========================================================================
  // ENGINE 1: Fast Local STFT Spectral Center/Side Soft-Mask Separator
  // Preserves bass/kick below bassCutoffHz and stereo ambiance cleanly.
  // =========================================================================
  async function separateDSP(audioBuffer, options = {}, { onProgress, isAborted } = {}) {
    const strength = Math.max(0.1, Math.min(1, (options.strength ?? 85) / 100));
    const bassCutoffHz = Math.max(40, Math.min(350, options.bassCutoffHz ?? 150));
    const vocalHighHz = Math.max(3000, Math.min(16000, options.vocalHighHz ?? 9500));
    const smoothing = Math.max(0, Math.min(1, (options.smoothing ?? 55) / 100));

    const { left, right, sampleRate, length, isMono } = sliceStereo(
      audioBuffer,
      options.startSec || 0,
      options.endSec ?? null
    );

    const nFft = 2048;
    const hop = 512; // 75% overlap
    const bins = nFft / 2 + 1;
    const win = makeHannWindow(nFft, true);

    const pad = nFft / 2;
    const paddedLen = length + pad * 2;
    const totalFrames = Math.ceil((paddedLen - nFft) / hop) + 1;

    const vocL = new Float32Array(paddedLen);
    const vocR = new Float32Array(paddedLen);
    const insL = new Float32Array(paddedLen);
    const insR = new Float32Array(paddedLen);
    const normAcc = new Float32Array(paddedLen);

    const lRe = new Float32Array(nFft);
    const lIm = new Float32Array(nFft);
    const rRe = new Float32Array(nFft);
    const rIm = new Float32Array(nFft);
    const vReL = new Float32Array(nFft);
    const vImL = new Float32Array(nFft);
    const vReR = new Float32Array(nFft);
    const vImR = new Float32Array(nFft);
    const iReL = new Float32Array(nFft);
    const iImL = new Float32Array(nFft);
    const iReR = new Float32Array(nFft);
    const iImR = new Float32Array(nFft);

    const binFreq = new Float32Array(bins);
    const bandWeight = new Float32Array(bins);
    for (let k = 0; k < bins; k++) {
      const f = (k * sampleRate) / nFft;
      binFreq[k] = f;
      // Smooth bandpass ramp protecting low-end kick/bass and airy cymbals
      let lowW = 1;
      if (f < bassCutoffHz * 0.65) lowW = 0;
      else if (f < bassCutoffHz * 1.45) {
        const t = (f - bassCutoffHz * 0.65) / (bassCutoffHz * 0.8);
        lowW = 0.5 - 0.5 * Math.cos(Math.PI * t);
      }
      let highW = 1;
      if (f > vocalHighHz * 1.25) highW = 0.08;
      else if (f > vocalHighHz * 0.82) {
        const t = (f - vocalHighHz * 0.82) / (vocalHighHz * 0.43);
        highW = 1 - 0.92 * (0.5 - 0.5 * Math.cos(Math.PI * t));
      }
      // Subtle vocal formant boost (300 Hz - 4.2 kHz)
      const presence = (f >= 280 && f <= 4200) ? 1.0 : 0.86;
      bandWeight[k] = lowW * highW * presence;
    }

    const maskCur = new Float32Array(bins);
    const maskSmooth = new Float32Array(bins);
    const maskPrev = new Float32Array(bins);
    const maskSharpness = 1.4 + strength * 2.8;
    const tempAlpha = smoothing * 0.62;
    const eps = 1e-10;

    let lastYield = performance.now();

    for (let frame = 0; frame < totalFrames; frame++) {
      if (isAborted && isAborted()) throw new Error('Cancelado');

      const offset = frame * hop;
      for (let i = 0; i < nFft; i++) {
        const srcIdx = offset + i - pad;
        const w = win[i];
        if (srcIdx >= 0 && srcIdx < length) {
          lRe[i] = left[srcIdx] * w;
          rRe[i] = right[srcIdx] * w;
        } else {
          lRe[i] = 0;
          rRe[i] = 0;
        }
        lIm[i] = 0;
        rIm[i] = 0;
      }

      fftRadix2(lRe, lIm, false);
      fftRadix2(rRe, rIm, false);

      // Compute soft vocal mask per frequency bin
      for (let k = 0; k < bins; k++) {
        const lr = lRe[k];
        const li = lIm[k];
        const rr = rRe[k];
        const ri = rIm[k];

        if (isMono) {
          // Mono fallback: spectral formant isolation only
          const w = bandWeight[k] * (0.35 + 0.55 * strength);
          maskCur[k] = w;
          continue;
        }

        // Mid/Side energy + phase-coherence panning index
        const midR = 0.5 * (lr + rr);
        const midI = 0.5 * (li + ri);
        const sideR = 0.5 * (lr - rr);
        const sideI = 0.5 * (li - ri);

        const midPow = midR * midR + midI * midI;
        const sidePow = sideR * sideR + sideI * sideI;
        const totalPow = midPow + sidePow + eps;

        // Normalized cross-correlation magnitude (1.0 when perfectly centered panned)
        const centerRatio = midPow / totalPow;
        const sideRatio = sidePow / totalPow;

        // Wiener-like soft vocal mask: strongly favors centered energy inside vocal band
        const rawExcess = Math.max(0, centerRatio - sideRatio * (1.25 - 0.55 * strength));
        const shaped = Math.pow(rawExcess, maskSharpness * 0.5);

        // Apply band weight (protects sub-bass/kick and extreme highs)
        maskCur[k] = Math.min(1, shaped * bandWeight[k]);
      }

      // Frequency-axis smoothing (3-tap triangular kernel) reduces musical noise
      const fBlend = smoothing * 0.5;
      for (let k = 0; k < bins; k++) {
        const prevB = maskCur[k > 0 ? k - 1 : 0];
        const nextB = maskCur[k < bins - 1 ? k + 1 : bins - 1];
        const fSm = 0.25 * prevB + 0.5 * maskCur[k] + 0.25 * nextB;
        const mixed = maskCur[k] * (1 - fBlend) + fSm * fBlend;
        // Temporal exponential smoothing across consecutive STFT frames
        const tSm = frame === 0 ? mixed : (tempAlpha * maskPrev[k] + (1 - tempAlpha) * mixed);
        maskSmooth[k] = tSm;
        maskPrev[k] = tSm;
      }

      // Build complementary Vocal and Instrumental spectra
      for (let k = 0; k < bins; k++) {
        const mVoc = maskSmooth[k] * (0.2 + 0.8 * strength);
        const mIns = Math.max(0.02 * (1 - strength), 1 - mVoc);

        const lr = lRe[k];
        const li = lIm[k];
        const rr = rRe[k];
        const ri = rIm[k];

        if (isMono) {
          vReL[k] = lr * mVoc; vImL[k] = li * mVoc;
          vReR[k] = rr * mVoc; vImR[k] = ri * mVoc;
          iReL[k] = lr * mIns; iImL[k] = li * mIns;
          iReR[k] = rr * mIns; iImR[k] = ri * mIns;
        } else {
          // Keep vocal cleanly centered, keep full stereo image on instrumental
          const midR = 0.5 * (lr + rr);
          const midI = 0.5 * (li + ri);
          const vR = midR * mVoc;
          const vI = midI * mVoc;
          vReL[k] = vR; vImL[k] = vI;
          vReR[k] = vR; vImR[k] = vI;

          // Complementary subtraction preserves exact energy sum + stereo reverb tails
          const instFactor = 1 - mVoc * (0.35 + 0.65 * strength);
          iReL[k] = lr - vR * (0.85 + 0.15 * strength) + (midR - vR) * (instFactor - 1) * 0.15;
          iImL[k] = li - vI * (0.85 + 0.15 * strength) + (midI - vI) * (instFactor - 1) * 0.15;
          iReR[k] = rr - vR * (0.85 + 0.15 * strength) + (midR - vR) * (instFactor - 1) * 0.15;
          iImR[k] = ri - vI * (0.85 + 0.15 * strength) + (midI - vI) * (instFactor - 1) * 0.15;
        }

        // Mirror conjugate symmetry for inverse real FFT
        if (k > 0 && k < nFft / 2) {
          const mk = nFft - k;
          vReL[mk] = vReL[k]; vImL[mk] = -vImL[k];
          vReR[mk] = vReR[k]; vImR[mk] = -vImR[k];
          iReL[mk] = iReL[k]; iImL[mk] = -iImL[k];
          iReR[mk] = iReR[k]; iImR[mk] = -iImR[k];
        }
      }

      fftRadix2(vReL, vImL, true);
      fftRadix2(vReR, vImR, true);
      fftRadix2(iReL, iImL, true);
      fftRadix2(iReR, iImR, true);

      for (let i = 0; i < nFft; i++) {
        const w = win[i];
        const pos = offset + i;
        if (pos < paddedLen) {
          vocL[pos] += vReL[i] * w;
          vocR[pos] += vReR[i] * w;
          insL[pos] += iReL[i] * w;
          insR[pos] += iReR[i] * w;
          normAcc[pos] += w * w;
        }
      }

      const now = performance.now();
      if (now - lastYield > 45 || frame === totalFrames - 1) {
        lastYield = now;
        const pct = Math.round(((frame + 1) / totalFrames) * 96);
        onProgress?.({
          percent: pct,
          stage: 'Separando vocal e instrumental (STFT espectral)…',
          meta: `Quadro ${frame + 1} / ${totalFrames}`
        });
        await yieldToUI();
      }
    }

    const outVocL = new Float32Array(length);
    const outVocR = new Float32Array(length);
    const outInsL = new Float32Array(length);
    const outInsR = new Float32Array(length);

    for (let i = 0; i < length; i++) {
      const p = i + pad;
      const n = normAcc[p] > 1e-6 ? 1 / normAcc[p] : 1;
      outVocL[i] = vocL[p] * n;
      outVocR[i] = vocR[p] * n;
      outInsL[i] = insL[p] * n;
      outInsR[i] = insR[p] * n;
    }

    normalizePeak(outVocL, outVocR, 0.96);
    normalizePeak(outInsL, outInsR, 0.96);

    onProgress?.({ percent: 100, stage: 'Separação espectral concluída', meta: isMono ? 'Áudio mono: filtro por faixa vocal aplicado.' : 'Pronto para ouvir e baixar' });

    return {
      vocalBuffer: createAudioBufferFromStereo(outVocL, outVocR, sampleRate),
      instrumentalBuffer: createAudioBufferFromStereo(outInsL, outInsR, sampleRate),
      sampleRate,
      engineUsed: 'dsp',
      isMono
    };
  }

  // =========================================================================
  // ENGINE 2: Neural MDX-Net v3 (UVR_MDXNET_3_9662.onnx, ~28.3 MB)
  // Cached persistently in Cache Storage, WebGPU with WASM fallback.
  // =========================================================================
  let cachedSession = null;
  let cachedBackend = null;

  async function isModelCached() {
    if (!('caches' in window)) return { cached: false, sizeBytes: 0 };
    try {
      const cache = await caches.open(MODEL_CACHE_NAME);
      const hit = await cache.match(MODEL_URL);
      if (hit && hit.ok) {
        return {
          cached: true,
          sizeBytes: Number(hit.headers.get('Content-Length')) || MODEL_SIZE_BYTES
        };
      }
    } catch {}
    return { cached: false, sizeBytes: 0 };
  }

  async function clearModelCache() {
    if (!('caches' in window)) return false;
    try {
      cachedSession = null;
      cachedBackend = null;
      return await caches.delete(MODEL_CACHE_NAME);
    } catch {
      return false;
    }
  }

  async function fetchModelBytes({ onProgress, isAborted } = {}) {
    if ('caches' in window) {
      try {
        const cache = await caches.open(MODEL_CACHE_NAME);
        const hit = await cache.match(MODEL_URL);
        if (hit && hit.ok) {
          onProgress?.({ percent: 18, stage: 'Carregando modelo neural do cache local…', meta: 'Sem download adicional' });
          return new Uint8Array(await hit.arrayBuffer());
        }
      } catch {}
    }

    onProgress?.({ percent: 2, stage: 'Baixando modelo neural MDX-Net (~28,3 MB)…', meta: 'Ficará salvo no navegador para próximas vezes' });
    const res = await fetch(MODEL_URL, { mode: 'cors', credentials: 'omit' });
    if (!res.ok || !res.body) {
      throw new Error(`Não foi possível baixar o modelo neural (HTTP ${res.status}).`);
    }

    const total = Number(res.headers.get('Content-Length')) || MODEL_SIZE_BYTES;
    const reader = res.body.getReader();
    const chunks = [];
    let received = 0;
    let lastReport = 0;

    try {
      while (true) {
        if (isAborted && isAborted()) throw new Error('Cancelado');
        const { value, done } = await reader.read();
        if (done) break;
        if (value && value.byteLength) {
          chunks.push(value);
          received += value.byteLength;
          const now = performance.now();
          if (now - lastReport > 90 || received >= total) {
            lastReport = now;
            const mbDone = (received / (1024 * 1024)).toFixed(1).replace('.', ',');
            const mbTot = (total / (1024 * 1024)).toFixed(1).replace('.', ',');
            onProgress?.({
              percent: Math.round(2 + (received / total) * 26),
              stage: 'Baixando modelo neural MDX-Net…',
              meta: `${mbDone} MB / ${mbTot} MB`
            });
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    const merged = new Uint8Array(received);
    let pos = 0;
    for (const c of chunks) {
      merged.set(c, pos);
      pos += c.byteLength;
    }

    // Save persistently into Cache Storage (request persistent quota silently)
    if ('caches' in window) {
      try {
        if (navigator.storage && typeof navigator.storage.persist === 'function') {
          navigator.storage.persist().catch(() => {});
        }
        const cache = await caches.open(MODEL_CACHE_NAME);
        await cache.put(
          MODEL_URL,
          new Response(merged.slice(0), {
            status: 200,
            headers: {
              'Content-Type': 'application/octet-stream',
              'Content-Length': String(merged.byteLength)
            }
          })
        );
      } catch {}
    }

    return merged;
  }

  async function ensureOrtLoaded() {
    if (!window.ort) {
      await window.StudioShared.loadScriptOnce(ORT_SCRIPT, 'anonymous');
    }
    const ort = window.ort;
    ort.env.wasm.wasmPaths = ORT_CDN;
    // Keep single-threaded when not isolated to avoid cross-origin worker issues on Safari/iOS
    ort.env.wasm.numThreads = (window.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined')
      ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))
      : 1;
    ort.env.wasm.proxy = false;
    return ort;
  }

  async function getOrCreateSession({ onProgress, isAborted } = {}) {
    if (cachedSession) return { session: cachedSession, backend: cachedBackend };

    const ort = await ensureOrtLoaded();
    const modelBytes = await fetchModelBytes({ onProgress, isAborted });

    onProgress?.({ percent: 30, stage: 'Inicializando rede neural no navegador…', meta: 'Verificando aceleração WebGPU / WASM' });
    await yieldToUI();

    const tries = [];
    if (navigator.gpu) tries.push(['webgpu']);
    tries.push(['wasm']);

    let lastErr = null;
    for (const eps of tries) {
      try {
        const session = await ort.InferenceSession.create(modelBytes, {
          executionProviders: eps,
          graphOptimizationLevel: 'all'
        });
        cachedSession = session;
        cachedBackend = eps[0].toUpperCase();
        return { session, backend: cachedBackend };
      } catch (err) {
        lastErr = err;
      }
    }
    throw new Error(`Falha ao iniciar o motor neural: ${lastErr?.message || 'erro desconhecido'}`);
  }

  async function downloadNeuralModelOnly({ onProgress, isAborted } = {}) {
    await fetchModelBytes({ onProgress, isAborted });
    onProgress?.({ percent: 100, stage: 'Modelo neural salvo no navegador', meta: '28,3 MB em Cache Storage' });
    return isModelCached();
  }

  async function separateNeural(audioBuffer, options = {}, { onProgress, isAborted } = {}) {
    const { nFft, hopLength, dimF, dimT, compensate, sampleRate } = MDX_CONFIG;
    const chunkSize = hopLength * (dimT - 1); // 261120 samples (~5.92 s per chunk)
    const overlap = Math.floor(chunkSize * 0.25); // 25% overlap between chunks for smooth joins
    const step = chunkSize - overlap;
    const trimPad = nFft / 2;

    const { left: mixL, right: mixR, length: origLen } = await resampleToStereo(
      audioBuffer,
      sampleRate,
      options.startSec || 0,
      options.endSec ?? null
    );

    const { session, backend } = await getOrCreateSession({ onProgress, isAborted });
    const ort = window.ort;

    // Periodic Hann window matching torch.hann_window(6144)
    const win = makeHannWindow(nFft, true);

    // Output accumulators with triangular crossfade weighting between overlapping chunks
    const vocLAcc = new Float32Array(origLen);
    const vocRAcc = new Float32Array(origLen);
    const weightAcc = new Float32Array(origLen);

    const numChunks = Math.max(1, Math.ceil(Math.max(0, origLen - overlap) / step));

    // Reusable STFT buffers for a single chunk
    const stftRe = new Float32Array(nFft);
    const stftIm = new Float32Array(nFft);
    const inputData = new Float32Array(4 * dimF * dimT);
    const outChunkL = new Float32Array(chunkSize + trimPad * 2);
    const outChunkR = new Float32Array(chunkSize + trimPad * 2);
    const winSum = new Float32Array(chunkSize + trimPad * 2);

    // Precompute crossfade ramp across chunk boundaries
    const fadeLen = overlap;

    for (let c = 0; c < numChunks; c++) {
      if (isAborted && isAborted()) throw new Error('Cancelado');

      const start = c * step;
      const chunkLenWithPad = chunkSize + trimPad * 2;

      // 1) Forward STFT -> [1, 4, dimF, dimT]
      for (let t = 0; t < dimT; t++) {
        const frameCenter = t * hopLength;

        // Left channel
        for (let i = 0; i < nFft; i++) {
          const srcIdx = start + frameCenter + i - trimPad;
          stftRe[i] = (srcIdx >= 0 && srcIdx < origLen) ? mixL[srcIdx] * win[i] : 0;
          stftIm[i] = 0;
        }
        fft6144(stftRe, stftIm, false);
        for (let f = 0; f < dimF; f++) {
          const idx = f * dimT + t;
          inputData[idx] = stftRe[f];                       // ch0: L real
          inputData[dimF * dimT + idx] = stftIm[f];         // ch1: L imag
        }

        // Right channel
        for (let i = 0; i < nFft; i++) {
          const srcIdx = start + frameCenter + i - trimPad;
          stftRe[i] = (srcIdx >= 0 && srcIdx < origLen) ? mixR[srcIdx] * win[i] : 0;
          stftIm[i] = 0;
        }
        fft6144(stftRe, stftIm, false);
        for (let f = 0; f < dimF; f++) {
          const idx = f * dimT + t;
          inputData[2 * dimF * dimT + idx] = stftRe[f];     // ch2: R real
          inputData[3 * dimF * dimT + idx] = stftIm[f];     // ch3: R imag
        }
      }

      const pctBase = 32 + Math.round((c / numChunks) * 62);
      onProgress?.({
        percent: pctBase,
        stage: `Separando com IA neural (${backend})…`,
        meta: `Trecho ${c + 1} / ${numChunks}`
      });
      await yieldToUI();

      // 2) Run MDX-Net ONNX inference
      const tensor = new ort.Tensor('float32', inputData, [1, 4, dimF, dimT]);
      const feeds = { input: tensor };
      const results = await session.run(feeds);
      const outData = results.output.data;

      // 3) Inverse STFT back to stereo waveform
      outChunkL.fill(0);
      outChunkR.fill(0);
      winSum.fill(0);

      for (let t = 0; t < dimT; t++) {
        const frameStart = t * hopLength;

        // Left channel iSTFT
        stftRe.fill(0);
        stftIm.fill(0);
        for (let f = 0; f < dimF; f++) {
          const idx = f * dimT + t;
          const r = outData[idx];
          const im = outData[dimF * dimT + idx];
          stftRe[f] = r;
          stftIm[f] = im;
          if (f > 0 && f < nFft / 2) {
            stftRe[nFft - f] = r;
            stftIm[nFft - f] = -im;
          }
        }
        fft6144(stftRe, stftIm, true);
        for (let i = 0; i < nFft; i++) {
          const w = win[i];
          const p = frameStart + i;
          if (p < chunkLenWithPad) {
            outChunkL[p] += stftRe[i] * w;
            winSum[p] += w * w;
          }
        }

        // Right channel iSTFT
        stftRe.fill(0);
        stftIm.fill(0);
        for (let f = 0; f < dimF; f++) {
          const idx = f * dimT + t;
          const r = outData[2 * dimF * dimT + idx];
          const im = outData[3 * dimF * dimT + idx];
          stftRe[f] = r;
          stftIm[f] = im;
          if (f > 0 && f < nFft / 2) {
            stftRe[nFft - f] = r;
            stftIm[nFft - f] = -im;
          }
        }
        fft6144(stftRe, stftIm, true);
        for (let i = 0; i < nFft; i++) {
          const w = win[i];
          const p = frameStart + i;
          if (p < chunkLenWithPad) {
            outChunkR[p] += stftRe[i] * w;
          }
        }
      }

      // Overlap-add into final track with smooth linear crossfade at chunk seams
      for (let i = 0; i < chunkSize; i++) {
        const dst = start + i;
        if (dst >= origLen) break;
        const p = i + trimPad;
        const n = winSum[p] > 1e-6 ? 1 / winSum[p] : 1;
        let fade = 1;
        if (c > 0 && i < fadeLen) fade = i / fadeLen;
        else if (c < numChunks - 1 && i >= chunkSize - fadeLen) fade = (chunkSize - 1 - i) / fadeLen;
        vocLAcc[dst] += outChunkL[p] * n * fade;
        vocRAcc[dst] += outChunkR[p] * n * fade;
        weightAcc[dst] += fade;
      }

      try { tensor.dispose(); } catch {}
      try { results.output.dispose(); } catch {}
    }

    const vocL = new Float32Array(origLen);
    const vocR = new Float32Array(origLen);
    const insL = new Float32Array(origLen);
    const insR = new Float32Array(origLen);

    for (let i = 0; i < origLen; i++) {
      const w = weightAcc[i] > 1e-6 ? 1 / weightAcc[i] : 1;
      const vl = vocLAcc[i] * w * compensate;
      const vr = vocRAcc[i] * w * compensate;
      vocL[i] = vl;
      vocR[i] = vr;
      insL[i] = mixL[i] - vl;
      insR[i] = mixR[i] - vr;
    }

    normalizePeak(vocL, vocR, 0.98);
    normalizePeak(insL, insR, 0.98);

    onProgress?.({ percent: 100, stage: `Separação neural concluída (${backend})`, meta: 'Pronto para ouvir e baixar' });

    return {
      vocalBuffer: createAudioBufferFromStereo(vocL, vocR, sampleRate),
      instrumentalBuffer: createAudioBufferFromStereo(insL, insR, sampleRate),
      sampleRate,
      engineUsed: `ai-${backend.toLowerCase()}`,
      isMono: audioBuffer.numberOfChannels === 1
    };
  }

  // Mix vocal + instrumental buffers with custom gains into a single AudioBuffer (for WAV/MP3 export)
  function mixBuffers(vocalBuffer, instBuffer, vocGain = 1, instGain = 1) {
    const sr = vocalBuffer.sampleRate;
    const len = Math.min(vocalBuffer.length, instBuffer.length);
    const vl = vocalBuffer.getChannelData(0);
    const vr = vocalBuffer.numberOfChannels > 1 ? vocalBuffer.getChannelData(1) : vl;
    const il = instBuffer.getChannelData(0);
    const ir = instBuffer.numberOfChannels > 1 ? instBuffer.getChannelData(1) : il;

    const outL = new Float32Array(len);
    const outR = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      outL[i] = Math.max(-1, Math.min(1, vl[i] * vocGain + il[i] * instGain));
      outR[i] = Math.max(-1, Math.min(1, vr[i] * vocGain + ir[i] * instGain));
    }
    return createAudioBufferFromStereo(outL, outR, sr);
  }

  return {
    MODEL_SIZE_BYTES,
    MDX_CONFIG,
    fftRadix2,
    fft6144,
    makeHannWindow,
    isModelCached,
    clearModelCache,
    downloadNeuralModelOnly,
    separateDSP,
    separateNeural,
    mixBuffers
  };
})();
