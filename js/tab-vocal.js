window.initVocalTab = function initVocalTab() {
  const S = window.StudioShared;
  const DSP = window.VocalDSP;

  const el = {
    dropzone: document.getElementById('vc-dropzone'),
    dropTitle: document.getElementById('vc-drop-title'),
    dropSub: document.getElementById('vc-drop-sub'),
    fileInput: document.getElementById('vc-file-input'),
    audioPicker: document.getElementById('vc-audio-picker'),
    videoPicker: document.getElementById('vc-video-picker'),
    pickAudioBtn: document.getElementById('vc-pick-audio-btn'),
    pickVideoBtn: document.getElementById('vc-pick-video-btn'),
    detectedBar: document.getElementById('vc-detected-bar'),
    detectedKind: document.getElementById('vc-detected-kind'),
    fileName: document.getElementById('vc-file-name'),
    fileDetails: document.getElementById('vc-file-details'),
    clearBtn: document.getElementById('vc-clear-btn'),

    engineBtns: document.querySelectorAll('[data-vc-engine]'),
    modeBtns: document.querySelectorAll('[data-vc-mode]'),
    formatSelect: document.getElementById('vc-export-format'),

    aiCacheCard: document.getElementById('vc-ai-cache-card'),
    aiCacheTitle: document.getElementById('vc-ai-cache-title'),
    aiCacheMeta: document.getElementById('vc-ai-cache-meta'),
    aiCacheBadge: document.getElementById('vc-ai-cache-badge'),
    aiCacheProgress: document.getElementById('vc-ai-cache-progress'),
    aiCacheProgressBar: document.getElementById('vc-ai-cache-progress-bar'),
    aiCacheBtn: document.getElementById('vc-ai-cache-btn'),
    aiCacheClearBtn: document.getElementById('vc-ai-cache-clear-btn'),

    dspOptions: document.getElementById('vc-dsp-options'),
    strengthRange: document.getElementById('vc-strength'),
    strengthVal: document.getElementById('vc-strength-val'),
    bassRange: document.getElementById('vc-bass'),
    bassVal: document.getElementById('vc-bass-val'),
    highRange: document.getElementById('vc-high'),
    highVal: document.getElementById('vc-high-val'),
    smoothRange: document.getElementById('vc-smooth'),
    smoothVal: document.getElementById('vc-smooth-val'),

    trimEnable: document.getElementById('vc-trim-enable'),
    trimStart: document.getElementById('vc-trim-start'),
    trimEnd: document.getElementById('vc-trim-end'),
    markStartBtn: document.getElementById('vc-mark-start-btn'),
    markEndBtn: document.getElementById('vc-mark-end-btn'),
    resetTrimBtn: document.getElementById('vc-reset-trim-btn'),

    startBtn: document.getElementById('vc-start-btn'),
    cancelBtn: document.getElementById('vc-cancel-btn'),
    statusPanel: document.getElementById('vc-status-panel'),
    statusTitle: document.getElementById('vc-status-title'),
    statusPct: document.getElementById('vc-status-pct'),
    progressBar: document.getElementById('vc-progress-bar'),
    statusMeta: document.getElementById('vc-status-meta'),
    alertBox: document.getElementById('vc-alert'),

    mixerCard: document.getElementById('vc-mixer-card'),
    presetBtns: document.querySelectorAll('[data-vc-listen]'),
    waveWrap: document.getElementById('vc-wave-wrap'),
    canvas: document.getElementById('vc-wave-canvas'),
    waveEmpty: document.getElementById('vc-wave-empty'),
    hoverTime: document.getElementById('vc-hover-time'),
    playBtn: document.getElementById('vc-play-btn'),
    back5Btn: document.getElementById('vc-back5-btn'),
    fwd5Btn: document.getElementById('vc-fwd5-btn'),
    loopBtn: document.getElementById('vc-loop-btn'),
    timeDisplay: document.getElementById('vc-time-display'),

    stemSliders: document.getElementById('vc-stem-sliders'),
    instGainRange: document.getElementById('vc-inst-gain'),
    instGainVal: document.getElementById('vc-inst-gain-val'),
    instMuteBtn: document.getElementById('vc-inst-mute'),
    vocGainRange: document.getElementById('vc-voc-gain'),
    vocGainVal: document.getElementById('vc-voc-gain-val'),
    vocMuteBtn: document.getElementById('vc-voc-mute'),

    downloadsRow: document.getElementById('vc-downloads-row'),
    dlInstBtn: document.getElementById('vc-dl-inst-btn'),
    dlVocBtn: document.getElementById('vc-dl-voc-btn'),
    dlMixBtn: document.getElementById('vc-dl-mix-btn'),

    specEngine: document.getElementById('vc-spec-engine'),
    specMode: document.getElementById('vc-spec-mode'),
    specDuration: document.getElementById('vc-spec-duration'),
    specRate: document.getElementById('vc-spec-rate'),
    specChannels: document.getElementById('vc-spec-channels'),
    specCache: document.getElementById('vc-spec-cache')
  };

  const state = {
    file: null,
    engine: 'dsp', // 'dsp' | 'ai'
    mode: 'both',  // 'both' | 'instrumental' | 'vocal'
    decodedBuffer: null,
    durationSec: 0,
    peaksOrig: null,
    peaksInst: null,
    peaksVoc: null,

    vocalBuffer: null,
    instBuffer: null,
    resultTrimStartSec: 0,
    hasResults: false,

    listenPreset: 'original', // 'original' | 'instrumental' | 'vocal' | 'mix'
    instGain: 1,
    vocGain: 1,
    instMuted: false,
    vocMuted: false,

    // Synchronized Web Audio playback
    audioCtx: null,
    nodes: [],
    gainOrig: null,
    gainInst: null,
    gainVoc: null,
    isPlaying: false,
    loop: false,
    startedAtCtx: 0,
    offsetSec: 0,
    activeDuration: 0,
    rafId: null,

    busy: false,
    aborted: false,
    cachingModel: false
  };

  function ensureAudioCtx() {
    if (!state.audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      state.audioCtx = new AC();
    }
    if (state.audioCtx.state === 'suspended') {
      state.audioCtx.resume().catch(() => {});
    }
    return state.audioCtx;
  }

  function extractPeaks(audioBuffer, numBars = 220) {
    if (!audioBuffer) return null;
    const ch0 = audioBuffer.getChannelData(0);
    const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;
    const blockSize = Math.max(1, Math.floor(ch0.length / numBars));
    const peaks = new Float32Array(numBars);
    let maxVal = 0.001;
    for (let i = 0; i < numBars; i++) {
      const start = i * blockSize;
      const end = Math.min(ch0.length, start + blockSize);
      let peak = 0;
      const step = Math.max(1, Math.floor((end - start) / 48));
      for (let j = start; j < end; j += step) {
        const s = ch1 ? Math.max(Math.abs(ch0[j]), Math.abs(ch1[j])) : Math.abs(ch0[j]);
        if (s > peak) peak = s;
      }
      peaks[i] = peak;
      if (peak > maxVal) maxVal = peak;
    }
    for (let i = 0; i < numBars; i++) peaks[i] /= maxVal;
    return peaks;
  }

  function getCurrentTime() {
    if (!state.isPlaying || !state.audioCtx) return state.offsetSec;
    const elapsed = state.audioCtx.currentTime - state.startedAtCtx;
    const dur = state.activeDuration || state.durationSec || 1;
    if (state.loop && dur > 0) return (state.offsetSec + elapsed) % dur;
    return Math.min(dur, state.offsetSec + elapsed);
  }

  function stopSources() {
    for (const n of state.nodes) {
      try { n.onended = null; n.stop(); n.disconnect(); } catch {}
    }
    state.nodes = [];
    state.gainOrig = null;
    state.gainInst = null;
    state.gainVoc = null;
  }

  function applyGainsLive() {
    if (!state.audioCtx) return;
    const now = state.audioCtx.currentTime;
    const useOrig = state.listenPreset === 'original' || !state.hasResults;
    if (state.gainOrig) state.gainOrig.gain.setTargetAtTime(useOrig ? 1 : 0, now, 0.015);
    if (state.gainInst) {
      const g = useOrig ? 0 : (state.instMuted ? 0 : state.instGain);
      state.gainInst.gain.setTargetAtTime(g, now, 0.015);
    }
    if (state.gainVoc) {
      const g = useOrig ? 0 : (state.vocMuted ? 0 : state.vocGain);
      state.gainVoc.gain.setTargetAtTime(g, now, 0.015);
    }
  }

  function startPlaybackAt(sec) {
    if (!state.decodedBuffer) return;
    const ctx = ensureAudioCtx();
    if (!ctx) return;
    stopSources();

    const refBuf = state.hasResults ? (state.instBuffer || state.vocalBuffer || state.decodedBuffer) : state.decodedBuffer;
    const dur = refBuf.duration;
    state.activeDuration = dur;
    const clamped = Math.max(0, Math.min(Math.max(0, dur - 0.02), sec));
    state.offsetSec = clamped;
    state.startedAtCtx = ctx.currentTime;

    const addStem = (buf) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = state.loop;
      const gain = ctx.createGain();
      src.connect(gain);
      gain.connect(ctx.destination);
      state.nodes.push(src);
      return { src, gain };
    };

    const orig = addStem(state.decodedBuffer);
    state.gainOrig = orig.gain;

    if (state.hasResults && state.instBuffer && state.vocalBuffer) {
      const inst = addStem(state.instBuffer);
      const voc = addStem(state.vocalBuffer);
      state.gainInst = inst.gain;
      state.gainVoc = voc.gain;
      orig.src.start(0, Math.min(state.resultTrimStartSec + clamped, Math.max(0, state.decodedBuffer.duration - 0.02)));
      inst.src.start(0, clamped);
      voc.src.start(0, clamped);
      inst.src.onended = () => {
        if (!state.loop && state.isPlaying) {
          state.isPlaying = false;
          state.offsetSec = 0;
          el.playBtn.textContent = 'Reproduzir';
          drawWaveform();
          updateTimeLabel();
        }
      };
    } else {
      orig.src.start(0, clamped);
      orig.src.onended = () => {
        if (!state.loop && state.isPlaying) {
          state.isPlaying = false;
          state.offsetSec = 0;
          el.playBtn.textContent = 'Reproduzir';
          drawWaveform();
          updateTimeLabel();
        }
      };
    }

    state.isPlaying = true;
    applyGainsLive();
    el.playBtn.textContent = 'Pausar';
    startRaf();
  }

  function pausePlayback() {
    if (!state.isPlaying) return;
    state.offsetSec = getCurrentTime();
    stopSources();
    state.isPlaying = false;
    el.playBtn.textContent = 'Reproduzir';
    if (state.rafId) { cancelAnimationFrame(state.rafId); state.rafId = null; }
    drawWaveform();
    updateTimeLabel();
  }

  function updateTimeLabel() {
    const cur = getCurrentTime();
    const dur = state.activeDuration || state.durationSec || 0;
    el.timeDisplay.textContent = `${S.formatClock(cur, true)} / ${S.formatClock(dur, false)}`;
  }

  function startRaf() {
    if (state.rafId) cancelAnimationFrame(state.rafId);
    const tick = () => {
      updateTimeLabel();
      drawWaveform();
      if (state.isPlaying) state.rafId = requestAnimationFrame(tick);
      else state.rafId = null;
    };
    state.rafId = requestAnimationFrame(tick);
  }

  function resizeCanvas() {
    const rect = el.waveWrap.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(100, Math.round(rect.width * dpr));
    const h = Math.max(80, Math.round(rect.height * dpr));
    if (el.canvas.width !== w || el.canvas.height !== h) {
      el.canvas.width = w;
      el.canvas.height = h;
    }
    return { w, h, dpr };
  }

  function drawWaveform() {
    const { w, h, dpr } = resizeCanvas();
    const ctx = el.canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = Math.max(1, dpr);
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    let peaks = state.peaksOrig;
    let activeColor = '#2dd4bf';
    if (state.hasResults) {
      if (state.listenPreset === 'instrumental') {
        peaks = state.peaksInst || state.peaksOrig;
        activeColor = '#2dd4bf';
      } else if (state.listenPreset === 'vocal') {
        peaks = state.peaksVoc || state.peaksOrig;
        activeColor = '#f472b6';
      } else if (state.listenPreset === 'mix') {
        peaks = state.peaksInst || state.peaksOrig;
        activeColor = '#38bdf8';
      }
    }
    if (!peaks) return;

    const dur = state.activeDuration || state.durationSec || 1;
    const progress = Math.max(0, Math.min(1, getCurrentTime() / dur));

    if (!state.hasResults && el.trimEnable.checked && dur > 0) {
      const ts = Math.max(0, Math.min(dur, Number(el.trimStart.value) || 0));
      const te = Math.max(ts, Math.min(dur, Number(el.trimEnd.value) || dur));
      const sx = (ts / dur) * w;
      const ex = (te / dur) * w;
      ctx.fillStyle = 'rgba(45, 212, 191, 0.14)';
      ctx.fillRect(sx, 0, Math.max(2, ex - sx), h);
      ctx.fillStyle = '#2dd4bf';
      ctx.fillRect(sx, 0, 2 * dpr, h);
      ctx.fillRect(ex - 2 * dpr, 0, 2 * dpr, h);
    }

    const barGap = Math.max(1, 1.5 * dpr);
    const barW = Math.max(1.5 * dpr, (w - barGap * (peaks.length - 1)) / peaks.length);
    const mid = h / 2;
    const maxAmp = h * 0.42;

    for (let i = 0; i < peaks.length; i++) {
      const frac = i / peaks.length;
      const x = i * (barW + barGap);
      const amp = Math.max(2 * dpr, peaks[i] * maxAmp);
      ctx.fillStyle = frac <= progress ? activeColor : 'rgba(161, 161, 170, 0.36)';
      ctx.fillRect(x, mid - amp, barW, amp * 2);
    }

    const px = progress * w;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px - dpr, 0, 2 * dpr, h);
  }

  function setProgress(pct, title, meta = '', done = false) {
    const safe = Math.max(0, Math.min(100, Math.round(pct)));
    el.statusPanel.classList.add('visible');
    el.statusTitle.textContent = title;
    el.statusPct.textContent = `${safe}%`;
    el.progressBar.style.width = `${safe}%`;
    el.progressBar.classList.toggle('done', done);
    el.statusMeta.textContent = meta;
  }

  function syncSlidersUI() {
    el.strengthVal.textContent = `${el.strengthRange.value}%`;
    el.bassVal.textContent = `${el.bassRange.value} Hz`;
    el.highVal.textContent = `${(Number(el.highRange.value) / 1000).toFixed(1).replace('.', ',')} kHz`;
    el.smoothVal.textContent = `${el.smoothRange.value}%`;

    el.instGainVal.textContent = state.instMuted ? 'Mudo' : `${Math.round(state.instGain * 100)}%`;
    el.vocGainVal.textContent = state.vocMuted ? 'Mudo' : `${Math.round(state.vocGain * 100)}%`;
    el.instMuteBtn.classList.toggle('active', state.instMuted);
    el.vocMuteBtn.classList.toggle('active', state.vocMuted);
    el.instGainRange.value = String(Math.round(state.instGain * 100));
    el.vocGainRange.value = String(Math.round(state.vocGain * 100));
  }

  function setListenPreset(preset) {
    state.listenPreset = preset;
    if (preset === 'instrumental') {
      state.instGain = 1; state.instMuted = false;
      state.vocGain = 0; state.vocMuted = true;
    } else if (preset === 'vocal') {
      state.instGain = 0; state.instMuted = true;
      state.vocGain = 1; state.vocMuted = false;
    } else if (preset === 'original') {
      state.instGain = 1; state.instMuted = false;
      state.vocGain = 1; state.vocMuted = false;
    }
    for (const b of el.presetBtns) {
      b.classList.toggle('active', b.dataset.vcListen === preset);
    }
    syncSlidersUI();
    applyGainsLive();
    drawWaveform();
  }

  function syncEngineAndModeUI() {
    for (const b of el.engineBtns) {
      b.classList.toggle('active', b.dataset.vcEngine === state.engine);
      b.setAttribute('aria-pressed', String(b.dataset.vcEngine === state.engine));
    }
    for (const b of el.modeBtns) {
      b.classList.toggle('active', b.dataset.vcMode === state.mode);
      b.setAttribute('aria-pressed', String(b.dataset.vcMode === state.mode));
    }
    el.dspOptions.classList.toggle('hidden', state.engine !== 'dsp');
    el.aiCacheCard.classList.toggle('hidden', state.engine !== 'ai');

    el.specEngine.textContent = state.engine === 'ai' ? 'IA Neural (MDX-Net v3)' : 'Rápido (STFT Espectral)';
    el.specMode.textContent = state.mode === 'both'
      ? 'Vocal + Instrumental'
      : (state.mode === 'instrumental' ? 'Só Instrumental' : 'Só Vocal');

    if (state.file && state.decodedBuffer) {
      el.startBtn.disabled = state.busy;
      el.startBtn.textContent = state.mode === 'both'
        ? 'Separar vocal e instrumental'
        : (state.mode === 'instrumental' ? 'Remover vocal (Karaokê)' : 'Isolar somente vocal');
    } else {
      el.startBtn.disabled = true;
      el.startBtn.textContent = 'Selecione uma música ou vídeo';
    }
  }

  async function refreshModelCacheUI() {
    const info = await DSP.isModelCached();
    if (info.cached) {
      const mb = (info.sizeBytes / (1024 * 1024)).toFixed(1).replace('.', ',');
      el.aiCacheCard.dataset.state = 'ready';
      el.aiCacheBadge.textContent = 'Salvo';
      el.aiCacheTitle.textContent = 'Modelo neural pronto no navegador';
      el.aiCacheMeta.textContent = `MDX-Net v3 (${mb} MB) salvo localmente. Abre sem baixar novamente.`;
      el.aiCacheBtn.textContent = 'Baixado ✓';
      el.aiCacheBtn.disabled = true;
      el.aiCacheClearBtn.hidden = false;
      el.specCache.textContent = `Salvo (${mb} MB)`;
    } else {
      el.aiCacheCard.dataset.state = 'empty';
      el.aiCacheBadge.textContent = 'Opcional';
      el.aiCacheTitle.textContent = 'Baixar modelo IA neural (~28,3 MB)';
      el.aiCacheMeta.textContent = 'Baixado uma única vez e salvo no navegador. Você também pode iniciar a separação direto.';
      el.aiCacheBtn.textContent = 'Baixar e salvar modelo';
      el.aiCacheBtn.disabled = false;
      el.aiCacheClearBtn.hidden = true;
      el.specCache.textContent = 'Não baixado';
    }
  }

  function clearFile() {
    pausePlayback();
    state.file = null;
    state.decodedBuffer = null;
    state.durationSec = 0;
    state.activeDuration = 0;
    state.peaksOrig = null;
    state.peaksInst = null;
    state.peaksVoc = null;
    state.vocalBuffer = null;
    state.instBuffer = null;
    state.resultTrimStartSec = 0;
    state.hasResults = false;
    state.offsetSec = 0;
    el.fileInput.value = '';
    el.detectedBar.classList.remove('visible');
    el.dropzone.classList.remove('compact');
    el.dropTitle.textContent = 'Clique ou arraste uma música, áudio ou vídeo';
    el.dropSub.textContent = 'MP3, WAV, FLAC, M4A, OGG, OPUS ou vídeo (MP4, MOV, WEBM) — processamento 100% local';
    el.waveEmpty.textContent = 'Carregue uma faixa para ouvir e separar vocal do instrumental';
    el.waveEmpty.classList.remove('hidden');
    el.stemSliders.classList.add('hidden');
    el.downloadsRow.classList.add('hidden');
    el.statusPanel.classList.remove('visible');
    S.clearAlert(el.alertBox);
    [el.playBtn, el.back5Btn, el.fwd5Btn].forEach((b) => { b.disabled = true; });
    el.timeDisplay.textContent = '00:00.0 / 00:00';
    el.specDuration.textContent = '—';
    el.specRate.textContent = '—';
    el.specChannels.textContent = '—';
    el.trimEnable.checked = false;
    el.trimStart.value = '0';
    el.trimEnd.value = '0';
    setListenPreset('original');
    syncEngineAndModeUI();
    drawWaveform();
  }

  async function handleFileSelected(file) {
    if (!file) return;
    clearFile();
    state.file = file;

    const detected = await S.detectMediaType(file);
    if (detected.kind === 'image') {
      S.setAlert(el.alertBox, 'error', 'Este arquivo é uma imagem. Envie um arquivo de áudio ou vídeo.');
      state.file = null;
      return;
    }

    el.dropzone.classList.add('compact');
    el.dropTitle.textContent = 'Trocar arquivo';
    el.dropSub.textContent = `${file.name} (${S.formatBytes(file.size)})`;
    el.detectedKind.textContent = detected.kind === 'video'
      ? `Vídeo detectado · extração local (${detected.fmt.toUpperCase()})`
      : `Áudio detectado · ${detected.fmt.toUpperCase()}`;
    el.fileName.textContent = file.name;
    el.fileDetails.textContent = `${S.formatBytes(file.size)} · Decodificando…`;
    el.detectedBar.classList.add('visible');
    el.waveEmpty.textContent = 'Decodificando áudio no navegador…';
    el.waveEmpty.classList.remove('hidden');

    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      const arr = await file.arrayBuffer();
      const buf = await ctx.decodeAudioData(arr);
      try { await ctx.close(); } catch {}

      if (state.file !== file) return;
      state.decodedBuffer = buf;
      state.durationSec = buf.duration;
      state.activeDuration = buf.duration;
      state.peaksOrig = extractPeaks(buf, 220);

      el.fileDetails.textContent = `${S.formatBytes(file.size)} · ${S.formatDuration(buf.duration)}`;
      el.specDuration.textContent = S.formatClock(buf.duration, true);
      el.specRate.textContent = `${buf.sampleRate.toLocaleString('pt-BR')} Hz`;
      el.specChannels.textContent = buf.numberOfChannels === 1 ? 'Mono (1)' : `Estéreo (${buf.numberOfChannels})`;
      el.trimStart.value = '0';
      el.trimEnd.value = buf.duration.toFixed(1);
      el.trimStart.max = buf.duration.toFixed(1);
      el.trimEnd.max = buf.duration.toFixed(1);

      el.waveEmpty.classList.add('hidden');
      [el.playBtn, el.back5Btn, el.fwd5Btn].forEach((b) => { b.disabled = false; });
      updateTimeLabel();
      drawWaveform();
      syncEngineAndModeUI();

      if (buf.numberOfChannels === 1 && state.engine === 'dsp') {
        S.setAlert(el.alertBox, 'info', 'Este áudio é mono. Para melhores resultados, use o motor IA Neural (MDX-Net v3).');
      }
    } catch {
      el.waveEmpty.textContent = 'Não foi possível decodificar este formato diretamente no navegador.';
      S.setAlert(el.alertBox, 'error', 'Formato não suportado pelo decodificador do navegador. Tente MP3, WAV, M4A, OGG ou MP4.');
      state.file = null;
      syncEngineAndModeUI();
    }
  }

  async function runSeparation() {
    if (!state.decodedBuffer || state.busy) return;
    pausePlayback();
    S.clearAlert(el.alertBox);

    state.busy = true;
    state.aborted = false;
    el.startBtn.disabled = true;
    el.cancelBtn.classList.remove('hidden');

    const trimOn = el.trimEnable.checked;
    const startSec = trimOn ? Math.max(0, Number(el.trimStart.value) || 0) : 0;
    const endSec = trimOn ? Math.max(startSec + 0.5, Number(el.trimEnd.value) || state.durationSec) : null;

    try {
      let result;
      if (state.engine === 'ai') {
        result = await DSP.separateNeural(
          state.decodedBuffer,
          { startSec, endSec },
          {
            isAborted: () => state.aborted,
            onProgress: (p) => setProgress(p.percent, p.stage, p.meta || '')
          }
        );
        refreshModelCacheUI().catch(() => {});
      } else {
        result = await DSP.separateDSP(
          state.decodedBuffer,
          {
            strength: Number(el.strengthRange.value),
            bassCutoffHz: Number(el.bassRange.value),
            vocalHighHz: Number(el.highRange.value),
            smoothing: Number(el.smoothRange.value),
            startSec,
            endSec
          },
          {
            isAborted: () => state.aborted,
            onProgress: (p) => setProgress(p.percent, p.stage, p.meta || '')
          }
        );
      }

      state.vocalBuffer = result.vocalBuffer;
      state.instBuffer = result.instrumentalBuffer;
      state.resultTrimStartSec = startSec;
      state.peaksVoc = extractPeaks(result.vocalBuffer, 220);
      state.peaksInst = extractPeaks(result.instrumentalBuffer, 220);
      state.hasResults = true;
      state.activeDuration = result.instrumentalBuffer.duration;
      state.offsetSec = 0;

      el.stemSliders.classList.remove('hidden');
      el.downloadsRow.classList.remove('hidden');
      el.dlInstBtn.classList.toggle('hidden', state.mode === 'vocal');
      el.dlVocBtn.classList.toggle('hidden', state.mode === 'instrumental');
      el.dlMixBtn.classList.toggle('hidden', state.mode !== 'both');

      if (state.mode === 'vocal') setListenPreset('vocal');
      else setListenPreset('instrumental');

      setProgress(
        100,
        result.engineUsed.startsWith('ai-')
          ? 'Separação neural concluída'
          : 'Separação espectral concluída',
        `Duração processada: ${S.formatDuration(result.instrumentalBuffer.duration)}`,
        true
      );
      S.setAlert(
        el.alertBox,
        'success',
        'Pronto! Alterne entre Original, Instrumental e Vocal acima ou ajuste os volumes das faixas em tempo real.'
      );
      updateTimeLabel();
      drawWaveform();
    } catch (err) {
      if (err && err.message === 'Cancelado') {
        setProgress(0, 'Cancelado', 'Você pode ajustar as opções e tentar novamente.');
      } else {
        S.setAlert(el.alertBox, 'error', err?.message || 'Erro ao separar vocal e instrumental.');
      }
    } finally {
      state.busy = false;
      el.cancelBtn.classList.add('hidden');
      syncEngineAndModeUI();
    }
  }

  async function exportBufferAs(audioBuffer, suffix, triggerBtn) {
    if (!audioBuffer) return;
    const fmt = el.formatSelect.value;
    const stem = S.sanitizeStem(state.file?.name || 'audio');
    const prevLabel = triggerBtn.textContent;
    triggerBtn.disabled = true;

    try {
      const wavBlob = S.encodeWavFromAudioBuffer(audioBuffer, 0, audioBuffer.duration, 2);
      if (fmt === 'wav') {
        const url = URL.createObjectURL(wavBlob);
        S.triggerDownload(url, `${stem}_${suffix}.wav`);
        setTimeout(() => URL.revokeObjectURL(url), 15000);
        return;
      }

      triggerBtn.textContent = 'Convertendo MP3…';
      setProgress(50, `Codificando ${suffix} em MP3 192 kbps…`, 'Processamento local via FFmpeg WASM');
      const { ffmpeg, fetchFile } = await S.ensureFFmpeg((msg) => setProgress(35, msg, ''));
      const inName = `vc_in_${Date.now()}.wav`;
      const outName = `vc_out_${Date.now()}.mp3`;
      ffmpeg.FS('writeFile', inName, await fetchFile(wavBlob));
      await ffmpeg.run('-i', inName, '-vn', '-c:a', 'libmp3lame', '-b:a', '192k', outName);
      const data = ffmpeg.FS('readFile', outName);
      try { ffmpeg.FS('unlink', inName); } catch {}
      try { ffmpeg.FS('unlink', outName); } catch {}
      const mp3Blob = new Blob([data.buffer], { type: 'audio/mpeg' });
      const url = URL.createObjectURL(mp3Blob);
      S.triggerDownload(url, `${stem}_${suffix}.mp3`);
      setTimeout(() => URL.revokeObjectURL(url), 15000);
      setProgress(100, 'MP3 pronto!', S.formatBytes(mp3Blob.size), true);
    } catch (err) {
      S.setAlert(el.alertBox, 'error', `Erro ao exportar: ${err?.message || 'falha desconhecida'}`);
    } finally {
      triggerBtn.textContent = prevLabel;
      triggerBtn.disabled = false;
    }
  }

  // Wire events
  el.fileInput.addEventListener('change', (e) => { if (e.target.files?.[0]) handleFileSelected(e.target.files[0]); });
  el.audioPicker.addEventListener('change', (e) => { if (e.target.files?.[0]) handleFileSelected(e.target.files[0]); el.audioPicker.value = ''; });
  el.videoPicker.addEventListener('change', (e) => { if (e.target.files?.[0]) handleFileSelected(e.target.files[0]); el.videoPicker.value = ''; });
  el.pickAudioBtn.addEventListener('click', () => el.audioPicker.click());
  el.pickVideoBtn.addEventListener('click', () => el.videoPicker.click());
  el.clearBtn.addEventListener('click', clearFile);

  el.dropzone.addEventListener('dragover', (e) => { e.preventDefault(); el.dropzone.classList.add('dragover'); });
  el.dropzone.addEventListener('dragleave', () => el.dropzone.classList.remove('dragover'));
  el.dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    el.dropzone.classList.remove('dragover');
    if (e.dataTransfer?.files?.[0]) handleFileSelected(e.dataTransfer.files[0]);
  });

  for (const b of el.engineBtns) {
    b.addEventListener('click', () => {
      state.engine = b.dataset.vcEngine;
      syncEngineAndModeUI();
      if (state.engine === 'ai') refreshModelCacheUI().catch(() => {});
    });
  }
  for (const b of el.modeBtns) {
    b.addEventListener('click', () => {
      state.mode = b.dataset.vcMode;
      syncEngineAndModeUI();
    });
  }

  [el.strengthRange, el.bassRange, el.highRange, el.smoothRange].forEach((r) => {
    r.addEventListener('input', syncSlidersUI);
  });

  el.aiCacheBtn.addEventListener('click', async () => {
    if (state.cachingModel) return;
    state.cachingModel = true;
    el.aiCacheCard.dataset.state = 'working';
    el.aiCacheBadge.textContent = 'Baixando';
    el.aiCacheBtn.disabled = true;
    el.aiCacheProgress.classList.add('is-active');
    try {
      await DSP.downloadNeuralModelOnly({
        onProgress: (p) => {
          el.aiCacheProgressBar.style.width = `${p.percent}%`;
          el.aiCacheMeta.textContent = p.meta ? `${p.stage} (${p.meta})` : p.stage;
        }
      });
    } catch (err) {
      el.aiCacheCard.dataset.state = 'empty';
      el.aiCacheBadge.textContent = 'Erro';
      el.aiCacheMeta.textContent = err?.message || 'Não foi possível baixar o modelo.';
      el.aiCacheBtn.disabled = false;
    } finally {
      el.aiCacheProgress.classList.remove('is-active');
      el.aiCacheProgressBar.style.width = '0%';
      state.cachingModel = false;
      refreshModelCacheUI().catch(() => {});
    }
  });

  el.aiCacheClearBtn.addEventListener('click', async () => {
    await DSP.clearModelCache();
    refreshModelCacheUI().catch(() => {});
  });

  el.markStartBtn.addEventListener('click', () => {
    el.trimEnable.checked = true;
    el.trimStart.value = getCurrentTime().toFixed(1);
    drawWaveform();
  });
  el.markEndBtn.addEventListener('click', () => {
    el.trimEnable.checked = true;
    el.trimEnd.value = (getCurrentTime() || state.durationSec).toFixed(1);
    drawWaveform();
  });
  el.resetTrimBtn.addEventListener('click', () => {
    el.trimEnable.checked = false;
    el.trimStart.value = '0';
    el.trimEnd.value = (state.durationSec || 0).toFixed(1);
    drawWaveform();
  });
  [el.trimEnable, el.trimStart, el.trimEnd].forEach((n) => {
    n.addEventListener('input', drawWaveform);
    n.addEventListener('change', drawWaveform);
  });

  el.startBtn.addEventListener('click', runSeparation);
  el.cancelBtn.addEventListener('click', () => { state.aborted = true; });

  // Playback controls
  el.playBtn.addEventListener('click', () => {
    if (!state.decodedBuffer) return;
    if (state.isPlaying) pausePlayback();
    else startPlaybackAt(state.offsetSec >= (state.activeDuration - 0.05) ? 0 : state.offsetSec);
  });
  el.back5Btn.addEventListener('click', () => {
    const next = Math.max(0, getCurrentTime() - 5);
    if (state.isPlaying) startPlaybackAt(next);
    else { state.offsetSec = next; updateTimeLabel(); drawWaveform(); }
  });
  el.fwd5Btn.addEventListener('click', () => {
    const dur = state.activeDuration || state.durationSec || 0;
    const next = Math.min(dur, getCurrentTime() + 5);
    if (state.isPlaying) startPlaybackAt(next);
    else { state.offsetSec = next; updateTimeLabel(); drawWaveform(); }
  });
  el.loopBtn.addEventListener('click', () => {
    state.loop = !state.loop;
    el.loopBtn.classList.toggle('active', state.loop);
    for (const n of state.nodes) {
      try { n.loop = state.loop; } catch {}
    }
  });

  for (const b of el.presetBtns) {
    b.addEventListener('click', () => setListenPreset(b.dataset.vcListen));
  }

  el.instGainRange.addEventListener('input', () => {
    state.instGain = Number(el.instGainRange.value) / 100;
    state.instMuted = state.instGain === 0;
    state.listenPreset = 'mix';
    for (const b of el.presetBtns) b.classList.remove('active');
    syncSlidersUI();
    applyGainsLive();
    drawWaveform();
  });
  el.vocGainRange.addEventListener('input', () => {
    state.vocGain = Number(el.vocGainRange.value) / 100;
    state.vocMuted = state.vocGain === 0;
    state.listenPreset = 'mix';
    for (const b of el.presetBtns) b.classList.remove('active');
    syncSlidersUI();
    applyGainsLive();
    drawWaveform();
  });
  el.instMuteBtn.addEventListener('click', () => {
    state.instMuted = !state.instMuted;
    state.listenPreset = 'mix';
    for (const b of el.presetBtns) b.classList.remove('active');
    syncSlidersUI();
    applyGainsLive();
  });
  el.vocMuteBtn.addEventListener('click', () => {
    state.vocMuted = !state.vocMuted;
    state.listenPreset = 'mix';
    for (const b of el.presetBtns) b.classList.remove('active');
    syncSlidersUI();
    applyGainsLive();
  });

  // Waveform seek
  let dragging = false;
  const seekAt = (e) => {
    const rect = el.waveWrap.getBoundingClientRect();
    const dur = state.activeDuration || state.durationSec;
    if (!rect.width || !dur) return;
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const sec = pct * dur;
    if (state.isPlaying) startPlaybackAt(sec);
    else { state.offsetSec = sec; updateTimeLabel(); drawWaveform(); }
  };
  el.waveWrap.addEventListener('pointerdown', (e) => {
    if (!state.decodedBuffer) return;
    dragging = true;
    try { el.waveWrap.setPointerCapture(e.pointerId); } catch {}
    seekAt(e);
  });
  el.waveWrap.addEventListener('pointermove', (e) => {
    const rect = el.waveWrap.getBoundingClientRect();
    const dur = state.activeDuration || state.durationSec;
    if (rect.width && dur) {
      const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      el.hoverTime.textContent = S.formatClock(pct * dur, true);
      el.hoverTime.style.left = `${pct * 100}%`;
      el.hoverTime.classList.remove('hidden');
    }
    if (dragging) seekAt(e);
  });
  el.waveWrap.addEventListener('pointerleave', () => el.hoverTime.classList.add('hidden'));
  ['pointerup', 'pointercancel'].forEach((ev) => el.waveWrap.addEventListener(ev, () => { dragging = false; }));

  // Downloads
  el.dlInstBtn.addEventListener('click', () => exportBufferAs(state.instBuffer, 'instrumental', el.dlInstBtn));
  el.dlVocBtn.addEventListener('click', () => exportBufferAs(state.vocalBuffer, 'vocal', el.dlVocBtn));
  el.dlMixBtn.addEventListener('click', () => {
    if (!state.vocalBuffer || !state.instBuffer) return;
    const mixBuf = DSP.mixBuffers(
      state.vocalBuffer,
      state.instBuffer,
      state.vocMuted ? 0 : state.vocGain,
      state.instMuted ? 0 : state.instGain
    );
    exportBufferAs(mixBuf, 'mix_personalizado', el.dlMixBtn);
  });

  window.addEventListener('resize', drawWaveform);

  syncSlidersUI();
  syncEngineAndModeUI();
  refreshModelCacheUI().catch(() => {});
  drawWaveform();
};
