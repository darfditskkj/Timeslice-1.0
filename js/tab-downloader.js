window.initDownloaderTab = function initDownloaderTab() {
  const S = window.StudioShared;
  const $ = (id) => document.getElementById(id);

  const el = {
    urlInput: $('dl-url-input'),
    pasteBtn: $('dl-paste-btn'),
    probeBtn: $('dl-probe-btn'),
    detectedLabel: $('dl-detected-label'),
    previewCard: $('dl-preview-card'),
    thumbWrap: $('dl-thumb-wrap'),
    thumbPlaceholder: $('dl-thumb-placeholder'),
    thumbImg: $('dl-thumb-img'),
    previewPlatform: $('dl-preview-platform'),
    previewTitle: $('dl-preview-title'),
    previewSub: $('dl-preview-sub'),
    clearBtn: $('dl-clear-btn'),
    modeVideoBtn: $('dl-mode-video'),
    modeAudioBtn: $('dl-mode-audio'),
    modeSummary: $('dl-mode-summary'),
    videoOptions: $('dl-video-options'),
    audioOptions: $('dl-audio-options'),
    qualityGrid: $('dl-quality-grid'),
    qualityHint: $('dl-quality-hint'),
    containerSelect: $('dl-container-select'),
    audioFormatGrid: $('dl-audio-format-grid'),
    audioBitrateWrap: $('dl-audio-bitrate-wrap'),
    audioBitrate: $('dl-audio-bitrate'),
    multiNote: $('dl-multi-note'),
    liveNote: $('dl-live-note'),
    startBtn: $('dl-start-btn'),
    cancelBtn: $('dl-cancel-btn'),
    downloadBtn: $('dl-download-btn'),
    statusPanel: $('dl-status-panel'),
    statusTitle: $('dl-status-title'),
    statusPct: $('dl-status-pct'),
    progressBar: $('dl-progress-bar'),
    statusMeta: $('dl-status-meta'),
    alertBox: $('dl-alert'),
    specPlatform: $('dl-spec-platform'),
    specDuration: $('dl-spec-duration'),
    specOutput: $('dl-spec-output'),
    engineNote: $('dl-engine-note'),
    serverBanner: $('dl-server-banner')
  };

  const DEFAULT_QUALITIES = ['1080', '720', '480', '360'];
  const QUALITY_LABELS = {
    best: 'Máxima',
    '2160': '4K',
    '1440': '1440p',
    '1080': '1080p',
    '720': '720p',
    '480': '480p',
    '360': '360p'
  };
  const AUDIO_FORMATS = [
    { id: 'mp3', label: 'MP3' },
    { id: 'm4a', label: 'M4A' },
    { id: 'wav', label: 'WAV' },
    { id: 'opus', label: 'OPUS' }
  ];

  const state = {
    mode: 'video',
    quality: 'best',
    availableQualities: [...DEFAULT_QUALITIES],
    audioFormat: 'mp3',
    probed: null,
    probing: false,
    busy: false,
    aborted: false,
    jobId: null,
    pollTimer: null,
    backendAvailable: null
  };

  function detectPlatform(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return null;
    try {
      const u = new URL(trimmed);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
      const host = u.hostname.toLowerCase();
      const match = (domain) => host === domain || host.endsWith(`.${domain}`);
      if (['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'youtube-nocookie.com'].some(match)) {
        return { id: 'youtube', label: 'YouTube' };
      }
      if (['instagram.com', 'm.instagram.com'].some(match)) {
        return { id: 'instagram', label: 'Instagram' };
      }
      if (['twitter.com', 'mobile.twitter.com', 'x.com', 'mobile.x.com'].some(match)) {
        return { id: 'twitter', label: 'Twitter / X' };
      }
    } catch {
      return null;
    }
    return null;
  }

  function getActiveUrl() {
    return el.urlInput.value.trim() || (state.probed ? state.probed.url : '');
  }

  function updatePlatformIndicators() {
    const inputVal = el.urlInput.value.trim();
    const detected = inputVal ? detectPlatform(inputVal) : null;
    const activePlatform = detected ? detected.id : (state.probed ? state.probed.platform : null);
    const items = document.querySelectorAll('#view-downloader .dl-platform-item');
    items.forEach((item) => {
      item.classList.toggle('matched', Boolean(activePlatform && item.dataset.platform === activePlatform));
    });

    if (detected) {
      el.detectedLabel.textContent = `Detectado: ${detected.label}`;
      if (!state.probed) el.specPlatform.textContent = detected.label;
    } else if (inputVal) {
      el.detectedLabel.textContent = 'Plataforma não reconhecida';
      if (!state.probed) el.specPlatform.textContent = '—';
    } else if (state.probed) {
      el.detectedLabel.textContent = `Pronto: ${state.probed.platformLabel}`;
    } else {
      el.detectedLabel.textContent = 'Aguardando URL';
      el.specPlatform.textContent = '—';
    }

    syncStartButton();
  }

  function setProgress(pct, title, meta = '', done = false) {
    el.statusPanel.classList.add('visible');
    const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
    el.statusPct.textContent = `${Math.round(clamped)}%`;
    el.progressBar.style.width = `${clamped}%`;
    el.progressBar.classList.toggle('done', done);
    el.statusTitle.textContent = title;
    el.statusMeta.textContent = meta;
  }

  function resetProgress() {
    el.statusPanel.classList.remove('visible');
    el.progressBar.style.width = '0%';
    el.progressBar.classList.remove('done');
    el.statusMeta.textContent = '';
  }

  function renderQualityChoices() {
    const options = ['best', ...state.availableQualities];
    if (!options.includes(state.quality)) state.quality = 'best';

    el.qualityGrid.replaceChildren();
    options.forEach((q) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `choice-btn${state.quality === q ? ' active' : ''}`;
      btn.textContent = QUALITY_LABELS[q] || `${q}p`;
      btn.disabled = state.busy;
      btn.addEventListener('click', () => {
        state.quality = q;
        renderQualityChoices();
        updateOutputSummary();
      });
      el.qualityGrid.appendChild(btn);
    });

    el.qualityHint.textContent = state.quality === 'best' ? 'Melhor disponível' : `Até ${QUALITY_LABELS[state.quality] || `${state.quality}p`}`;
  }

  function renderAudioFormatChoices() {
    el.audioFormatGrid.replaceChildren();
    AUDIO_FORMATS.forEach((fmt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `choice-btn${state.audioFormat === fmt.id ? ' active' : ''}`;
      btn.textContent = fmt.label;
      btn.disabled = state.busy;
      btn.addEventListener('click', () => {
        state.audioFormat = fmt.id;
        el.audioBitrateWrap.classList.toggle('hidden', fmt.id === 'wav');
        renderAudioFormatChoices();
        updateOutputSummary();
      });
      el.audioFormatGrid.appendChild(btn);
    });
  }

  function updateOutputSummary() {
    if (state.mode === 'audio') {
      const fmtLabel = state.audioFormat.toUpperCase();
      el.specOutput.textContent = state.audioFormat === 'wav' ? `${fmtLabel} · Sem perdas` : `${fmtLabel} · ${el.audioBitrate.value}k`;
      el.modeSummary.textContent = 'Extração de áudio';
    } else {
      const cLabel = el.containerSelect.value.toUpperCase();
      const qLabel = QUALITY_LABELS[state.quality] || `${state.quality}p`;
      el.specOutput.textContent = `${cLabel} · ${qLabel}`;
      el.modeSummary.textContent = 'Vídeo com áudio';
    }
  }

  function setMode(nextMode) {
    state.mode = nextMode === 'audio' ? 'audio' : 'video';
    el.modeVideoBtn.classList.toggle('active', state.mode === 'video');
    el.modeAudioBtn.classList.toggle('active', state.mode === 'audio');
    el.videoOptions.classList.toggle('hidden', state.mode !== 'video');
    el.audioOptions.classList.toggle('hidden', state.mode !== 'audio');
    updateOutputSummary();
    syncStartButton();
  }

  function syncStartButton() {
    if (state.busy) {
      el.startBtn.disabled = true;
      el.startBtn.textContent = 'Baixando...';
      return;
    }
    const detected = detectPlatform(getActiveUrl());
    if (!detected) {
      el.startBtn.disabled = true;
      el.startBtn.textContent = 'Cole um link para baixar';
      return;
    }
    if (state.probed && state.probed.isLive && !el.urlInput.value.trim()) {
      el.startBtn.disabled = true;
      el.startBtn.textContent = 'Live não suportada';
      return;
    }
    el.startBtn.disabled = false;
    el.startBtn.textContent = state.mode === 'audio' ? 'Baixar áudio' : 'Baixar vídeo';
  }

  function showPreview(info) {
    el.previewCard.classList.add('visible');
    el.previewPlatform.textContent = info.platformLabel;
    el.previewTitle.textContent = info.title || 'Vídeo sem título';

    const subParts = [];
    if (info.author) subParts.push(info.author);
    if (info.durationSec) subParts.push(S.formatDuration(info.durationSec));
    if (info.isLive) subParts.push('AO VIVO');
    el.previewSub.textContent = subParts.join(' · ') || 'Informações disponíveis';

    // Only allow same-origin proxied thumbnail URLs
    if (info.thumbnailUrl && /^\/api\/download\/thumb\/[a-f0-9]{32}$/.test(info.thumbnailUrl)) {
      el.thumbImg.src = info.thumbnailUrl;
      el.thumbImg.classList.remove('hidden');
      el.thumbPlaceholder.classList.add('hidden');
    } else {
      el.thumbImg.removeAttribute('src');
      el.thumbImg.classList.add('hidden');
      el.thumbPlaceholder.classList.remove('hidden');
    }

    el.specPlatform.textContent = info.platformLabel;
    el.specDuration.textContent = info.durationSec ? S.formatDuration(info.durationSec) : (info.isLive ? 'Ao vivo' : '—');
    el.multiNote.classList.toggle('hidden', !info.hasMultipleItems);
    el.liveNote.classList.toggle('hidden', !info.isLive);

    state.availableQualities = Array.isArray(info.qualities) && info.qualities.length ? info.qualities : [...DEFAULT_QUALITIES];
    renderQualityChoices();
    updateOutputSummary();
    syncStartButton();
  }

  function clearPreview({ clearInput = false } = {}) {
    state.probed = null;
    if (clearInput) el.urlInput.value = '';
    el.previewCard.classList.remove('visible');
    el.thumbImg.removeAttribute('src');
    el.thumbImg.classList.add('hidden');
    el.thumbPlaceholder.classList.remove('hidden');
    el.multiNote.classList.add('hidden');
    el.liveNote.classList.add('hidden');
    el.downloadBtn.classList.add('hidden');
    el.specDuration.textContent = '—';
    state.availableQualities = [...DEFAULT_QUALITIES];
    renderQualityChoices();
    updatePlatformIndicators();
    resetProgress();
    S.clearAlert(el.alertBox);
  }

  async function probeCurrentUrl() {
    if (state.probing || state.busy) return;
    const raw = el.urlInput.value.trim();
    const detected = detectPlatform(raw);
    S.clearAlert(el.alertBox);
    el.downloadBtn.classList.add('hidden');

    if (!detected) {
      S.setAlert(el.alertBox, 'error', 'Cole um link válido do YouTube, Instagram ou Twitter / X.');
      return;
    }

    state.probing = true;
    el.probeBtn.disabled = true;
    el.probeBtn.textContent = 'Analisando...';
    resetProgress();

    try {
      const res = await fetch('/api/download/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: raw })
      });
      const parsed = await S.readJsonSafe(res);
      if (res.status === 404 || res.status === 405 || (res.ok && !parsed.data)) {
        state.backendAvailable = false;
        if (el.serverBanner) el.serverBanner.classList.remove('hidden');
        throw new Error('Este endereço está em hospedagem estática (como o GitHub Pages), sem servidor Node.js ativo. Para baixar vídeos do YouTube, Instagram ou X, use a versão com servidor Node.js ou rode npm start no computador.');
      }
      if (!res.ok || !parsed.data) {
        throw new Error(S.friendlyHttpError(res, parsed, 'Não foi possível analisar este link.'));
      }
      state.probed = parsed.data;
      showPreview(parsed.data);
      el.urlInput.value = '';
      updatePlatformIndicators();
      if (!parsed.data.isLive) {
        S.setAlert(el.alertBox, 'success', 'Link analisado! Escolha a qualidade e clique para baixar.');
      }
    } catch (err) {
      state.probed = null;
      el.previewCard.classList.remove('visible');
      S.setAlert(el.alertBox, 'error', err.message || 'Erro ao analisar o link.');
    } finally {
      state.probing = false;
      el.probeBtn.disabled = false;
      el.probeBtn.textContent = 'Analisar link';
      syncStartButton();
    }
  }

  function pollJob(jobId) {
    state.pollTimer = setTimeout(async () => {
      if (state.aborted || state.jobId !== jobId) return;
      try {
        const res = await fetch(`/api/download/jobs/${jobId}`);
        const parsed = await S.readJsonSafe(res);
        if (!res.ok || !parsed.data) {
          throw new Error(S.friendlyHttpError(res, parsed, 'Erro ao consultar progresso do download.'));
        }
        const job = parsed.data;
        if (job.status === 'completed') {
          state.busy = false;
          state.jobId = null;
          el.cancelBtn.classList.add('hidden');
          renderQualityChoices();
          renderAudioFormatChoices();
          syncStartButton();

          if (job.downloadUrl && /^\/api\/download\/jobs\/[a-f0-9-]{36}\/file$/.test(job.downloadUrl)) {
            el.downloadBtn.href = job.downloadUrl;
            el.downloadBtn.download = job.downloadName || 'video';
            el.downloadBtn.classList.remove('hidden');
          }
          setProgress(100, 'Download concluído', S.formatBytes(job.outputSize), true);
          S.setAlert(el.alertBox, 'success', `Arquivo pronto! Clique em "Baixar arquivo" para salvar ${job.downloadName || ''}.`);
          return;
        }
        if (job.status === 'error') {
          throw new Error(job.error || 'Falha ao baixar o vídeo.');
        }

        const metaParts = [];
        if (job.queuePosition > 0) metaParts.push(`Fila: #${job.queuePosition}`);
        if (job.speed) metaParts.push(job.speed);
        if (job.eta) metaParts.push(`Restante: ${job.eta}`);
        if (job.totalSizeText) metaParts.push(job.totalSizeText);
        setProgress(job.progress || 0, job.stage || 'Baixando...', metaParts.join(' · '));
        pollJob(jobId);
      } catch (err) {
        state.busy = false;
        state.jobId = null;
        el.cancelBtn.classList.add('hidden');
        renderQualityChoices();
        renderAudioFormatChoices();
        syncStartButton();
        S.setAlert(el.alertBox, 'error', err.message || 'Erro de comunicação.');
      }
    }, 800);
  }

  async function startDownload() {
    if (state.busy) return;
    const raw = getActiveUrl();
    const detected = detectPlatform(raw);
    if (!detected) {
      S.setAlert(el.alertBox, 'error', 'Cole um link válido do YouTube, Instagram ou Twitter / X.');
      return;
    }

    S.clearAlert(el.alertBox);
    el.downloadBtn.classList.add('hidden');
    state.busy = true;
    state.aborted = false;
    el.cancelBtn.classList.remove('hidden');
    renderQualityChoices();
    renderAudioFormatChoices();
    syncStartButton();
    setProgress(1, `Preparando download (${detected.label})...`);

    try {
      const res = await fetch('/api/download/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: raw,
          title: state.probed ? state.probed.title : '',
          mode: state.mode,
          quality: state.quality,
          container: el.containerSelect.value,
          audioFormat: state.audioFormat,
          audioBitrate: el.audioBitrate.value
        })
      });
      const parsed = await S.readJsonSafe(res);
      if (res.status === 404 || res.status === 405 || (res.ok && !parsed.data)) {
        state.backendAvailable = false;
        if (el.serverBanner) el.serverBanner.classList.remove('hidden');
        throw new Error('Este endereço está em hospedagem estática (como o GitHub Pages), sem servidor Node.js ativo. Para baixar vídeos do YouTube, Instagram ou X, use a versão com servidor Node.js ou rode npm start no computador.');
      }
      if (!res.ok || !parsed.data || !parsed.data.jobId) {
        throw new Error(S.friendlyHttpError(res, parsed, 'Não foi possível iniciar o download.'));
      }
      state.jobId = parsed.data.jobId;
      el.urlInput.value = '';
      updatePlatformIndicators();
      pollJob(state.jobId);
    } catch (err) {
      state.busy = false;
      state.jobId = null;
      el.cancelBtn.classList.add('hidden');
      renderQualityChoices();
      renderAudioFormatChoices();
      syncStartButton();
      resetProgress();
      S.setAlert(el.alertBox, 'error', err.message || 'Erro ao iniciar o download.');
    }
  }

  async function cancelDownload() {
    state.aborted = true;
    if (state.pollTimer) {
      clearTimeout(state.pollTimer);
      state.pollTimer = null;
    }
    if (state.jobId) {
      try {
        await fetch(`/api/download/jobs/${state.jobId}`, { method: 'DELETE' });
      } catch {}
      state.jobId = null;
    }
    state.busy = false;
    el.cancelBtn.classList.add('hidden');
    renderQualityChoices();
    renderAudioFormatChoices();
    syncStartButton();
    setProgress(0, 'Cancelado', 'Arquivos temporários removidos.');
  }

  async function loadCapabilities() {
    try {
      const res = await fetch('/api/download/capabilities', { cache: 'no-store' });
      const parsed = await S.readJsonSafe(res);
      if (!res.ok || !parsed.data) {
        state.backendAvailable = false;
        if (el.serverBanner) el.serverBanner.classList.remove('hidden');
        if (el.engineNote) {
          el.engineNote.textContent = 'O GitHub Pages hospeda apenas arquivos estáticos e não executa o motor de download. Use a versão com servidor Node.js ativo ou rode npm start localmente.';
        }
        return;
      }
      state.backendAvailable = true;
      if (el.serverBanner) el.serverBanner.classList.add('hidden');
      if (parsed.data.cookiesConfigured) {
        el.engineNote.textContent = 'Autenticação de servidor configurada para ampliar a compatibilidade com links restritos.';
      }
    } catch {
      state.backendAvailable = false;
      if (el.serverBanner) el.serverBanner.classList.remove('hidden');
      if (el.engineNote) {
        el.engineNote.textContent = 'O GitHub Pages hospeda apenas arquivos estáticos e não executa o motor de download. Use a versão com servidor Node.js ativo ou rode npm start localmente.';
      }
    }
  }

  // Event wiring
  el.urlInput.addEventListener('input', () => {
    const typed = el.urlInput.value.trim();
    if (typed && state.probed && state.probed.url !== typed) {
      state.probed = null;
      el.previewCard.classList.remove('visible');
      el.multiNote.classList.add('hidden');
      el.liveNote.classList.add('hidden');
      el.specDuration.textContent = '—';
    }
    updatePlatformIndicators();
  });

  el.urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      probeCurrentUrl();
    }
  });

  el.pasteBtn.addEventListener('click', async () => {
    try {
      if (!navigator.clipboard || !navigator.clipboard.readText) {
        el.urlInput.focus();
        S.setAlert(el.alertBox, 'info', 'Seu navegador não liberou leitura automática. Pressione Ctrl+V / segure para colar.');
        return;
      }
      const text = (await navigator.clipboard.readText()).trim();
      if (text) {
        el.urlInput.value = text;
        updatePlatformIndicators();
        if (detectPlatform(text)) probeCurrentUrl();
      }
    } catch {
      el.urlInput.focus();
      S.setAlert(el.alertBox, 'info', 'Cole o link manualmente no campo acima.');
    }
  });

  el.probeBtn.addEventListener('click', probeCurrentUrl);
  el.clearBtn.addEventListener('click', () => clearPreview({ clearInput: true }));
  el.modeVideoBtn.addEventListener('click', () => setMode('video'));
  el.modeAudioBtn.addEventListener('click', () => setMode('audio'));
  el.containerSelect.addEventListener('change', updateOutputSummary);
  el.audioBitrate.addEventListener('change', updateOutputSummary);
  el.startBtn.addEventListener('click', startDownload);
  el.cancelBtn.addEventListener('click', cancelDownload);

  el.thumbImg.addEventListener('error', () => {
    el.thumbImg.classList.add('hidden');
    el.thumbPlaceholder.classList.remove('hidden');
  });

  renderQualityChoices();
  renderAudioFormatChoices();
  updateOutputSummary();
  updatePlatformIndicators();
  loadCapabilities();
};
