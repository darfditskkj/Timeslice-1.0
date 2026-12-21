window.initAudioTab = function initAudioTab() {
  const S = window.StudioShared;
  const AUDIO_FORMATS = [
    { id: 'mp3', label: 'MP3', desc: 'MP3 universal (LAME)', supportsBitrate: true },
    { id: 'wav', label: 'WAV', desc: 'PCM 16-bit sem perdas', supportsBitrate: false },
    { id: 'flac', label: 'FLAC', desc: 'Compactação sem perdas', supportsBitrate: false },
    { id: 'aac', label: 'M4A (AAC)', desc: 'Alta eficiência (iOS/Web)', supportsBitrate: true },
    { id: 'ogg', label: 'OGG', desc: 'Vorbis código aberto', supportsBitrate: true },
    { id: 'opus', label: 'OPUS', desc: 'Máxima eficiência em voz e música', supportsBitrate: true },
    { id: 'aiff', label: 'AIFF', desc: 'PCM de estúdio (DAW/macOS)', supportsBitrate: false }
  ];

  const el = {
    dropzone: document.getElementById('au-dropzone'),
    dropTitle: document.getElementById('au-drop-title'),
    dropSub: document.getElementById('au-drop-sub'),
    fileInput: document.getElementById('au-file-input'),
    audioPicker: document.getElementById('au-audio-picker'),
    videoPicker: document.getElementById('au-video-picker'),
    pickAudioBtn: document.getElementById('au-pick-audio-btn'),
    pickVideoBtn: document.getElementById('au-pick-video-btn'),
    detectedBar: document.getElementById('au-detected-bar'),
    detectedKind: document.getElementById('au-detected-kind'),
    fileName: document.getElementById('au-file-name'),
    fileDetails: document.getElementById('au-file-details'),
    clearBtn: document.getElementById('au-clear-btn'),

    vizModeBtns: document.querySelectorAll('[data-au-viz]'),
    sourceToggleWrap: document.getElementById('au-source-toggle'),
    srcOrigBtn: document.getElementById('au-src-orig'),
    srcConvBtn: document.getElementById('au-src-conv'),
    waveWrap: document.getElementById('au-wave-wrap'),
    canvas: document.getElementById('au-wave-canvas'),
    waveEmpty: document.getElementById('au-wave-empty'),
    hoverTime: document.getElementById('au-hover-time'),

    playBtn: document.getElementById('au-play-btn'),
    back5Btn: document.getElementById('au-back5-btn'),
    fwd5Btn: document.getElementById('au-fwd5-btn'),
    loopBtn: document.getElementById('au-loop-btn'),
    speedSelect: document.getElementById('au-speed-select'),
    timeDisplay: document.getElementById('au-time-display'),
    muteBtn: document.getElementById('au-mute-btn'),
    volRange: document.getElementById('au-vol-range'),

    trimEnable: document.getElementById('au-trim-enable'),
    trimStart: document.getElementById('au-trim-start'),
    trimEnd: document.getElementById('au-trim-end'),
    markStartBtn: document.getElementById('au-mark-start-btn'),
    markEndBtn: document.getElementById('au-mark-end-btn'),
    resetTrimBtn: document.getElementById('au-reset-trim-btn'),

    formatGrid: document.getElementById('au-format-grid'),
    formatDesc: document.getElementById('au-format-desc'),
    bitrateField: document.getElementById('au-bitrate-field'),
    bitrateSelect: document.getElementById('au-bitrate'),
    sampleRateSelect: document.getElementById('au-samplerate'),
    channelsSelect: document.getElementById('au-channels'),
    fadeInInput: document.getElementById('au-fadein'),
    fadeOutInput: document.getElementById('au-fadeout'),
    normalizeCheck: document.getElementById('au-normalize'),

    startBtn: document.getElementById('au-start-btn'),
    cancelBtn: document.getElementById('au-cancel-btn'),
    downloadBtn: document.getElementById('au-download-btn'),
    listenConvBtn: document.getElementById('au-listen-conv-btn'),

    statusPanel: document.getElementById('au-status-panel'),
    statusTitle: document.getElementById('au-status-title'),
    statusPct: document.getElementById('au-status-pct'),
    progressBar: document.getElementById('au-progress-bar'),
    statusMeta: document.getElementById('au-status-meta'),
    alertBox: document.getElementById('au-alert'),

    specFormat: document.getElementById('au-spec-format'),
    specDuration: document.getElementById('au-spec-duration'),
    specRate: document.getElementById('au-spec-rate'),
    specChannels: document.getElementById('au-spec-channels'),
    specOutput: document.getElementById('au-spec-output')
  };

  const state = {
    file: null,
    inputKind: 'audio', // 'audio' | 'video'
    targetFormat: 'mp3',
    vizMode: 'wave', // 'wave' | 'spectrum' | 'scope'
    activeSource: 'original', // 'original' | 'converted'

    audioEl: new Audio(),
    audioCtx: null,
    analyser: null,
    mediaSource: null,
    origObjectUrl: null,
    convObjectUrl: null,
    convDownloadName: null,

    peaksOrig: null,
    peaksConv: null,
    decodedBuffer: null,
    durationSec: 0,
    isPlaying: false,
    rafId: null,

    jobId: null,
    pollTimer: null,
    aborted: false,
    busy: false
  };

  state.audioEl.preload = 'metadata';
  state.audioEl.crossOrigin = 'anonymous';

  function ensureAudioContext() {
    if (!state.audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      state.audioCtx = new AC();
      state.analyser = state.audioCtx.createAnalyser();
      state.analyser.fftSize = 2048;
      state.analyser.smoothingTimeConstant = 0.8;
      try {
        state.mediaSource = state.audioCtx.createMediaElementSource(state.audioEl);
        state.mediaSource.connect(state.analyser);
        state.analyser.connect(state.audioCtx.destination);
      } catch {
        // Already attached
      }
    }
    if (state.audioCtx && state.audioCtx.state === 'suspended') {
      state.audioCtx.resume().catch(() => {});
    }
    return state.audioCtx;
  }

  function extractPeaks(audioBuffer, numBars = 240) {
    const ch0 = audioBuffer.getChannelData(0);
    const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;
    const blockSize = Math.max(1, Math.floor(ch0.length / numBars));
    const peaks = new Float32Array(numBars);
    let maxVal = 0.001;
    for (let i = 0; i < numBars; i++) {
      const start = i * blockSize;
      const end = Math.min(ch0.length, start + blockSize);
      let peak = 0;
      const step = Math.max(1, Math.floor((end - start) / 64));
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

  async function decodeWaveformForBlob(blob, targetSlot) {
    if (blob.size > 160 * 1024 * 1024) {
      el.waveEmpty.textContent = 'Arquivo grande demais para decodificar a onda localmente — reprodução e conversão continuam disponíveis.';
      el.waveEmpty.classList.remove('hidden');
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const arr = await blob.arrayBuffer();
      const buffer = await ctx.decodeAudioData(arr);
      const peaks = extractPeaks(buffer, 240);
      if (targetSlot === 'original') {
        state.decodedBuffer = buffer;
        state.peaksOrig = peaks;
        state.durationSec = buffer.duration;
        el.specDuration.textContent = S.formatClock(buffer.duration, true);
        el.specRate.textContent = `${buffer.sampleRate.toLocaleString('pt-BR')} Hz`;
        el.specChannels.textContent = buffer.numberOfChannels === 1 ? 'Mono (1)' : `Estéreo (${buffer.numberOfChannels})`;
        el.trimEnd.value = buffer.duration.toFixed(1);
        el.trimStart.max = buffer.duration.toFixed(1);
        el.trimEnd.max = buffer.duration.toFixed(1);
      } else {
        state.peaksConv = peaks;
      }
      el.waveEmpty.classList.add('hidden');
      try { await ctx.close(); } catch {}
      drawVisualizer();
    } catch {
      if (targetSlot === 'original') {
        el.waveEmpty.textContent = 'Codec não suportado pelo visualizador do navegador. Você ainda pode converter pelo servidor.';
        el.waveEmpty.classList.remove('hidden');
      }
    }
  }

  function resizeCanvasHiDpi() {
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

  function drawVisualizer() {
    const { w, h, dpr } = resizeCanvasHiDpi();
    const ctx = el.canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    // Subtle horizontal midline
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = Math.max(1, dpr);
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    if (state.vizMode === 'spectrum' && state.analyser && state.isPlaying) {
      const freq = new Uint8Array(state.analyser.frequencyBinCount);
      state.analyser.getByteFrequencyData(freq);
      const barCount = Math.min(96, Math.floor(w / (6 * dpr)));
      const gap = 2 * dpr;
      const bw = Math.max(2 * dpr, (w - gap * (barCount - 1)) / barCount);
      for (let i = 0; i < barCount; i++) {
        const idx = Math.floor((i / barCount) * (freq.length * 0.65));
        const val = freq[idx] / 255;
        const bh = Math.max(3 * dpr, val * (h * 0.86));
        const x = i * (bw + gap);
        ctx.fillStyle = val > 0.72 ? '#f59e0b' : (val > 0.4 ? '#d97706' : '#78350f');
        ctx.fillRect(x, h - bh, bw, bh);
      }
      return;
    }

    if (state.vizMode === 'scope' && state.analyser && state.isPlaying) {
      const timeData = new Uint8Array(state.analyser.fftSize);
      state.analyser.getByteTimeDomainData(timeData);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      const sliceW = w / timeData.length;
      for (let i = 0; i < timeData.length; i++) {
        const v = timeData[i] / 128.0;
        const y = (v * h) / 2;
        if (i === 0) ctx.moveTo(0, y);
        else ctx.lineTo(i * sliceW, y);
      }
      ctx.stroke();
      return;
    }

    // Default: crisp static waveform + playhead + trim region
    const peaks = state.activeSource === 'converted' ? (state.peaksConv || state.peaksOrig) : state.peaksOrig;
    if (!peaks || peaks.length === 0) return;

    const dur = state.audioEl.duration || state.durationSec || 1;
    const progress = Math.max(0, Math.min(1, (state.audioEl.currentTime || 0) / dur));

    // Trim highlight overlay
    if (el.trimEnable.checked && dur > 0) {
      const ts = Math.max(0, Math.min(dur, Number(el.trimStart.value) || 0));
      const te = Math.max(ts, Math.min(dur, Number(el.trimEnd.value) || dur));
      const sx = (ts / dur) * w;
      const ex = (te / dur) * w;
      ctx.fillStyle = 'rgba(245, 158, 11, 0.12)';
      ctx.fillRect(sx, 0, Math.max(2, ex - sx), h);
      ctx.fillStyle = '#f59e0b';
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
      ctx.fillStyle = frac <= progress
        ? (state.activeSource === 'converted' ? '#32d74b' : '#f59e0b')
        : 'rgba(161, 161, 170, 0.42)';
      ctx.fillRect(x, mid - amp, barW, amp * 2);
    }

    // Playhead line
    const px = progress * w;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px - dpr, 0, 2 * dpr, h);
  }

  function startAnimationLoop() {
    if (state.rafId) cancelAnimationFrame(state.rafId);
    const tick = () => {
      const cur = state.audioEl.currentTime || 0;
      const dur = Number.isFinite(state.audioEl.duration) ? state.audioEl.duration : state.durationSec;
      el.timeDisplay.textContent = `${S.formatClock(cur, true)} / ${S.formatClock(dur, false)}`;
      drawVisualizer();
      if (state.isPlaying) {
        state.rafId = requestAnimationFrame(tick);
      } else {
        state.rafId = null;
      }
    };
    state.rafId = requestAnimationFrame(tick);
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

  function renderFormats() {
    el.formatGrid.replaceChildren();
    for (const fmt of AUDIO_FORMATS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-btn' + (state.targetFormat === fmt.id ? ' active' : '');
      btn.textContent = fmt.label;
      btn.disabled = state.busy;
      btn.addEventListener('click', () => {
        state.targetFormat = fmt.id;
        renderFormats();
        syncFormatOptions();
      });
      el.formatGrid.appendChild(btn);
    }
    syncFormatOptions();
  }

  function syncFormatOptions() {
    const fmt = AUDIO_FORMATS.find((f) => f.id === state.targetFormat) || AUDIO_FORMATS[0];
    el.formatDesc.textContent = fmt.desc;
    el.bitrateField.classList.toggle('hidden', !fmt.supportsBitrate);
    el.specOutput.textContent = fmt.supportsBitrate ? `${fmt.label} · ${el.bitrateSelect.value}` : fmt.label;
    el.startBtn.textContent = state.file ? `Converter para ${fmt.label}` : 'Selecione um áudio ou vídeo';
  }

  function switchAudioSource(source) {
    if (source === 'converted' && !state.convObjectUrl) return;
    if (source === 'original' && !state.origObjectUrl) return;
    const wasPlaying = state.isPlaying;
    const prevTime = state.audioEl.currentTime || 0;
    state.audioEl.pause();
    state.activeSource = source;
    state.audioEl.src = source === 'converted' ? state.convObjectUrl : state.origObjectUrl;
    el.srcOrigBtn.classList.toggle('active', source === 'original');
    el.srcConvBtn.classList.toggle('active', source === 'converted');
    state.audioEl.onloadedmetadata = () => {
      state.audioEl.currentTime = Math.min(prevTime, state.audioEl.duration || prevTime);
      drawVisualizer();
      if (wasPlaying) state.audioEl.play().catch(() => {});
    };
  }

  function clearFile() {
    state.audioEl.pause();
    state.isPlaying = false;
    el.playBtn.textContent = 'Reproduzir';
    if (state.rafId) { cancelAnimationFrame(state.rafId); state.rafId = null; }
    if (state.pollTimer) { clearTimeout(state.pollTimer); state.pollTimer = null; }
    if (state.origObjectUrl) { URL.revokeObjectURL(state.origObjectUrl); state.origObjectUrl = null; }
    if (state.convObjectUrl) { URL.revokeObjectURL(state.convObjectUrl); state.convObjectUrl = null; }
    state.audioEl.removeAttribute('src');
    state.file = null;
    state.peaksOrig = null;
    state.peaksConv = null;
    state.decodedBuffer = null;
    state.durationSec = 0;
    state.activeSource = 'original';
    el.fileInput.value = '';
    el.detectedBar.classList.remove('visible');
    el.dropzone.classList.remove('compact');
    el.dropTitle.textContent = 'Clique ou arraste um áudio ou vídeo';
    el.dropSub.textContent = 'MP3, WAV, FLAC, OGG, M4A, OPUS, AIFF ou vídeo para extrair áudio (até 500 MB / 3 h)';
    el.waveEmpty.textContent = 'Carregue um áudio ou vídeo para ver a onda sonora interativa';
    el.waveEmpty.classList.remove('hidden');
    el.sourceToggleWrap.classList.add('hidden');
    el.listenConvBtn.classList.add('hidden');
    el.downloadBtn.classList.add('hidden');
    el.statusPanel.classList.remove('visible');
    S.clearAlert(el.alertBox);
    [el.playBtn, el.back5Btn, el.fwd5Btn, el.startBtn].forEach((b) => { b.disabled = true; });
    el.timeDisplay.textContent = '00:00.0 / 00:00';
    el.specFormat.textContent = '—';
    el.specDuration.textContent = '—';
    el.specRate.textContent = '—';
    el.specChannels.textContent = '—';
    el.trimEnable.checked = false;
    el.trimStart.value = '0';
    el.trimEnd.value = '0';
    drawVisualizer();
    syncFormatOptions();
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

    state.inputKind = detected.kind === 'video' ? 'video' : 'audio';
    el.dropzone.classList.add('compact');
    el.dropTitle.textContent = 'Trocar arquivo';
    el.dropSub.textContent = `${file.name} (${S.formatBytes(file.size)})`;
    el.detectedKind.textContent = state.inputKind === 'video'
      ? `Vídeo detectado · extração de áudio (${detected.fmt.toUpperCase()})`
      : `Áudio detectado · ${detected.fmt.toUpperCase()}`;
    el.fileName.textContent = file.name;
    el.fileDetails.textContent = S.formatBytes(file.size);
    el.detectedBar.classList.add('visible');
    el.specFormat.textContent = detected.fmt.toUpperCase();

    state.origObjectUrl = URL.createObjectURL(file);
    state.audioEl.src = state.origObjectUrl;
    state.audioEl.onloadedmetadata = () => {
      if (state.file !== file) return;
      if (Number.isFinite(state.audioEl.duration) && state.audioEl.duration > 0) {
        state.durationSec = state.audioEl.duration;
        el.specDuration.textContent = S.formatClock(state.durationSec, true);
        el.timeDisplay.textContent = `00:00.0 / ${S.formatClock(state.durationSec, false)}`;
        el.trimEnd.value = state.durationSec.toFixed(1);
        el.fileDetails.textContent = `${S.formatBytes(file.size)} · ${S.formatDuration(state.durationSec)}`;
      }
    };

    [el.playBtn, el.back5Btn, el.fwd5Btn, el.startBtn].forEach((b) => { b.disabled = false; });
    syncFormatOptions();

    el.waveEmpty.textContent = 'Decodificando onda sonora...';
    el.waveEmpty.classList.remove('hidden');
    await decodeWaveformForBlob(file, 'original');
  }

  function collectAudioOptions() {
    const trimEnabled = el.trimEnable.checked;
    const tStart = trimEnabled ? Number(el.trimStart.value) : null;
    const tEnd = trimEnabled ? Number(el.trimEnd.value) : null;
    return {
      audioBitrate: el.bitrateSelect.value,
      sampleRate: el.sampleRateSelect.value,
      channels: el.channelsSelect.value,
      normalize: el.normalizeCheck.checked,
      fadeIn: Number(el.fadeInInput.value) || 0,
      fadeOut: Number(el.fadeOutInput.value) || 0,
      trimStart: Number.isFinite(tStart) && tStart > 0 ? tStart : null,
      trimEnd: Number.isFinite(tEnd) && tEnd > 0 ? tEnd : null
    };
  }

  async function runLocalWavFallback() {
    if (!state.decodedBuffer) {
      throw new Error('Decodificação de áudio não disponível localmente. Use o servidor Node.js para este formato.');
    }
    const opts = collectAudioOptions();
    const ch = opts.channels === '1' ? 1 : (opts.channels === '2' ? 2 : null);
    setProgress(50, 'Codificando WAV localmente...', 'Sem envio para servidor');
    const wavBlob = S.encodeWavFromAudioBuffer(state.decodedBuffer, opts.trimStart || 0, opts.trimEnd, ch);
    if (state.convObjectUrl) URL.revokeObjectURL(state.convObjectUrl);
    state.convObjectUrl = URL.createObjectURL(wavBlob);
    state.convDownloadName = `${S.sanitizeStem(state.file.name)}_audio.wav`;
    el.downloadBtn.href = state.convObjectUrl;
    el.downloadBtn.download = state.convDownloadName;
    el.downloadBtn.classList.remove('hidden');
    el.listenConvBtn.classList.remove('hidden');
    el.sourceToggleWrap.classList.remove('hidden');
    await decodeWaveformForBlob(wavBlob, 'converted');
    setProgress(100, 'Áudio WAV pronto (local)', S.formatBytes(wavBlob.size), true);
    S.setAlert(el.alertBox, 'success', 'Modo local gerou WAV sem perdas! Clique em "Ouvir convertido" para comparar na onda.');
  }

  function pollJob(jobId) {
    state.pollTimer = setTimeout(async () => {
      if (state.aborted || state.jobId !== jobId) return;
      try {
        const res = await fetch(`/api/convert/jobs/${jobId}`);
        const parsed = await S.readJsonSafe(res);
        if (!res.ok || !parsed.data) throw new Error(S.friendlyHttpError(res, parsed, 'Erro ao consultar progresso.'));
        const job = parsed.data;
        if (job.status === 'completed') {
          state.busy = false;
          state.jobId = null;
          el.startBtn.disabled = false;
          el.cancelBtn.classList.add('hidden');
          renderFormats();
          el.downloadBtn.href = job.downloadUrl;
          el.downloadBtn.download = job.downloadName;
          el.downloadBtn.classList.remove('hidden');
          setProgress(100, 'Conversão de áudio concluída', S.formatBytes(job.outputSize), true);
          S.setAlert(el.alertBox, 'success', `Pronto! ${job.downloadName} disponível para download.`);

          // Load converted audio into waveform player for A/B comparison (skip if huge)
          if (job.outputSize <= 100 * 1024 * 1024) {
            try {
              const dlRes = await fetch(job.downloadUrl);
              if (dlRes.ok) {
                const convBlob = await dlRes.blob();
                if (state.convObjectUrl) URL.revokeObjectURL(state.convObjectUrl);
                state.convObjectUrl = URL.createObjectURL(convBlob);
                state.convDownloadName = job.downloadName;
                el.listenConvBtn.classList.remove('hidden');
                el.sourceToggleWrap.classList.remove('hidden');
                await decodeWaveformForBlob(convBlob, 'converted');
              }
            } catch {}
          }
          return;
        }
        if (job.status === 'error') throw new Error(job.error || 'Erro ao converter áudio.');
        updateMetaProgress(job);
        pollJob(jobId);
      } catch (err) {
        state.busy = false;
        state.jobId = null;
        el.startBtn.disabled = false;
        el.cancelBtn.classList.add('hidden');
        renderFormats();
        S.setAlert(el.alertBox, 'error', err.message || 'Erro de comunicação.');
      }
    }, 800);
  }

  function updateMetaProgress(job) {
    const meta = [job.speed ? `Velocidade: ${job.speed}` : '', job.queuePosition > 0 ? `Fila: #${job.queuePosition}` : ''].filter(Boolean).join(' · ');
    setProgress(job.progress || 0, job.stage || 'Convertendo áudio...', meta);
  }

  async function startConversion() {
    if (!state.file || state.busy) return;
    S.clearAlert(el.alertBox);
    el.downloadBtn.classList.add('hidden');
    el.listenConvBtn.classList.add('hidden');
    el.sourceToggleWrap.classList.add('hidden');
    state.busy = true;
    state.aborted = false;
    el.startBtn.disabled = true;
    el.cancelBtn.classList.remove('hidden');
    renderFormats();

    try {
      setProgress(0, 'Iniciando conversão de áudio...');
      const useVideoExtract = state.inputKind === 'video' && ['mp3', 'wav', 'flac', 'aac', 'ogg', 'opus'].includes(state.targetFormat) && !el.trimEnable.checked && !el.normalizeCheck.checked && Number(el.fadeInInput.value) === 0 && Number(el.fadeOutInput.value) === 0 && el.sampleRateSelect.value === 'original' && el.channelsSelect.value === 'original';

      const payload = useVideoExtract
        ? {
            kind: 'video',
            filename: state.file.name,
            fileSize: state.file.size,
            targetFormat: state.targetFormat,
            options: { audioBitrate: el.bitrateSelect.value }
          }
        : {
            kind: 'audio',
            filename: state.file.name,
            fileSize: state.file.size,
            targetFormat: state.targetFormat,
            options: collectAudioOptions()
          };

      const res = await fetch('/api/convert/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (res.status === 404 || res.status === 405) {
        await runLocalWavFallback();
        state.busy = false;
        el.startBtn.disabled = false;
        el.cancelBtn.classList.add('hidden');
        renderFormats();
        return;
      }

      const parsed = await S.readJsonSafe(res);
      if (!res.ok || !parsed.data || !parsed.data.jobId) {
        throw new Error(S.friendlyHttpError(res, parsed, 'Não foi possível iniciar a conversão de áudio.'));
      }

      state.jobId = parsed.data.jobId;
      await S.uploadChunks(state.jobId, state.file, parsed.data.chunkSizeBytes || 1024 * 1024, {
        isAborted: () => state.aborted,
        onProgress: (done, total) => setProgress((done / total) * 100, 'Enviando em blocos seguros...', `${S.formatBytes(done)} / ${S.formatBytes(total)}`)
      });

      const startRes = await fetch(`/api/convert/jobs/${state.jobId}/start`, { method: 'POST' });
      const startParsed = await S.readJsonSafe(startRes);
      if (!startRes.ok) throw new Error(S.friendlyHttpError(startRes, startParsed, 'Falha ao iniciar conversão de áudio.'));
      setProgress(2, 'Processando áudio no servidor...');
      pollJob(state.jobId);
    } catch (err) {
      state.busy = false;
      state.jobId = null;
      el.startBtn.disabled = false;
      el.cancelBtn.classList.add('hidden');
      renderFormats();
      if (err && err.message === 'Cancelado') {
        setProgress(0, 'Cancelado', 'Arquivos temporários removidos.');
        return;
      }
      S.setAlert(el.alertBox, 'error', err.message || 'Erro inesperado.');
    }
  }

  async function cancelConversion() {
    state.aborted = true;
    if (state.pollTimer) { clearTimeout(state.pollTimer); state.pollTimer = null; }
    if (state.jobId) {
      try { await fetch(`/api/convert/jobs/${state.jobId}`, { method: 'DELETE' }); } catch {}
      state.jobId = null;
    }
    state.busy = false;
    el.startBtn.disabled = !state.file;
    el.cancelBtn.classList.add('hidden');
    renderFormats();
    setProgress(0, 'Cancelado', 'Arquivos temporários removidos.');
  }

  // Player events
  el.playBtn.addEventListener('click', () => {
    if (!state.origObjectUrl && !state.convObjectUrl) return;
    ensureAudioContext();
    if (state.audioEl.paused) {
      state.audioEl.play().catch((err) => S.setAlert(el.alertBox, 'error', `Erro ao reproduzir: ${err.message}`));
    } else {
      state.audioEl.pause();
    }
  });
  state.audioEl.addEventListener('play', () => {
    state.isPlaying = true;
    el.playBtn.textContent = 'Pausar';
    startAnimationLoop();
  });
  state.audioEl.addEventListener('pause', () => {
    state.isPlaying = false;
    el.playBtn.textContent = 'Reproduzir';
    drawVisualizer();
  });
  state.audioEl.addEventListener('ended', () => {
    state.isPlaying = false;
    el.playBtn.textContent = 'Reproduzir';
    drawVisualizer();
  });
  el.back5Btn.addEventListener('click', () => {
    state.audioEl.currentTime = Math.max(0, (state.audioEl.currentTime || 0) - 5);
    drawVisualizer();
  });
  el.fwd5Btn.addEventListener('click', () => {
    const dur = state.audioEl.duration || state.durationSec || 0;
    state.audioEl.currentTime = Math.min(dur, (state.audioEl.currentTime || 0) + 5);
    drawVisualizer();
  });
  el.loopBtn.addEventListener('click', () => {
    state.audioEl.loop = !state.audioEl.loop;
    el.loopBtn.classList.toggle('active', state.audioEl.loop);
  });
  el.speedSelect.addEventListener('change', () => {
    state.audioEl.playbackRate = Number(el.speedSelect.value) || 1;
  });
  el.volRange.addEventListener('input', () => {
    state.audioEl.volume = Number(el.volRange.value);
    state.audioEl.muted = false;
    el.muteBtn.textContent = state.audioEl.volume === 0 ? 'Mudo' : 'Som';
  });
  el.muteBtn.addEventListener('click', () => {
    state.audioEl.muted = !state.audioEl.muted;
    el.muteBtn.textContent = state.audioEl.muted ? 'Mudo' : 'Som';
  });

  // Waveform seek & hover timestamp
  function seekFromPointer(e) {
    const rect = el.waveWrap.getBoundingClientRect();
    const dur = state.audioEl.duration || state.durationSec;
    if (!rect.width || !dur) return;
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    state.audioEl.currentTime = pct * dur;
    el.timeDisplay.textContent = `${S.formatClock(pct * dur, true)} / ${S.formatClock(dur, false)}`;
    drawVisualizer();
  }
  let draggingWave = false;
  el.waveWrap.addEventListener('pointerdown', (e) => {
    if (!state.origObjectUrl && !state.convObjectUrl) return;
    draggingWave = true;
    try { el.waveWrap.setPointerCapture(e.pointerId); } catch {}
    seekFromPointer(e);
  });
  el.waveWrap.addEventListener('pointermove', (e) => {
    const rect = el.waveWrap.getBoundingClientRect();
    const dur = state.audioEl.duration || state.durationSec;
    if (rect.width && dur) {
      const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      el.hoverTime.textContent = S.formatClock(pct * dur, true);
      el.hoverTime.style.left = `${pct * 100}%`;
      el.hoverTime.classList.remove('hidden');
    }
    if (draggingWave) seekFromPointer(e);
  });
  el.waveWrap.addEventListener('pointerleave', () => el.hoverTime.classList.add('hidden'));
  ['pointerup', 'pointercancel'].forEach((ev) => el.waveWrap.addEventListener(ev, () => { draggingWave = false; }));

  // Viz modes
  for (const btn of el.vizModeBtns) {
    btn.addEventListener('click', () => {
      state.vizMode = btn.dataset.auViz;
      for (const b of el.vizModeBtns) b.classList.toggle('active', b === btn);
      drawVisualizer();
    });
  }

  // Trim controls
  el.markStartBtn.addEventListener('click', () => {
    el.trimEnable.checked = true;
    el.trimStart.value = (state.audioEl.currentTime || 0).toFixed(1);
    drawVisualizer();
  });
  el.markEndBtn.addEventListener('click', () => {
    el.trimEnable.checked = true;
    el.trimEnd.value = (state.audioEl.currentTime || state.durationSec || 0).toFixed(1);
    drawVisualizer();
  });
  el.resetTrimBtn.addEventListener('click', () => {
    el.trimEnable.checked = false;
    el.trimStart.value = '0';
    el.trimEnd.value = (state.durationSec || 0).toFixed(1);
    drawVisualizer();
  });
  [el.trimEnable, el.trimStart, el.trimEnd].forEach((node) => {
    node.addEventListener('input', drawVisualizer);
    node.addEventListener('change', drawVisualizer);
  });

  // Source A/B switch
  el.srcOrigBtn.addEventListener('click', () => switchAudioSource('original'));
  el.srcConvBtn.addEventListener('click', () => switchAudioSource('converted'));
  el.listenConvBtn.addEventListener('click', () => {
    switchAudioSource('converted');
    ensureAudioContext();
    state.audioEl.play().catch(() => {});
  });

  // File & button wiring
  el.fileInput.addEventListener('change', (e) => { if (e.target.files && e.target.files[0]) handleFileSelected(e.target.files[0]); });
  el.audioPicker.addEventListener('change', (e) => { if (e.target.files && e.target.files[0]) handleFileSelected(e.target.files[0]); el.audioPicker.value = ''; });
  el.videoPicker.addEventListener('change', (e) => { if (e.target.files && e.target.files[0]) handleFileSelected(e.target.files[0]); el.videoPicker.value = ''; });
  el.pickAudioBtn.addEventListener('click', () => el.audioPicker.click());
  el.pickVideoBtn.addEventListener('click', () => el.videoPicker.click());
  el.dropzone.addEventListener('dragover', (e) => { e.preventDefault(); el.dropzone.classList.add('dragover'); });
  el.dropzone.addEventListener('dragleave', () => el.dropzone.classList.remove('dragover'));
  el.dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    el.dropzone.classList.remove('dragover');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) handleFileSelected(e.dataTransfer.files[0]);
  });
  el.clearBtn.addEventListener('click', clearFile);
  el.startBtn.addEventListener('click', startConversion);
  el.cancelBtn.addEventListener('click', cancelConversion);
  el.bitrateSelect.addEventListener('change', syncFormatOptions);

  window.addEventListener('resize', drawVisualizer);

  renderFormats();
  drawVisualizer();
};
