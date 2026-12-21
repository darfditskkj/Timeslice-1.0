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
    backendAvailable: null,
    abortController: null,
    lastObjectUrl: null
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

  function extractTwitterStatusId(raw) {
    try {
      const u = new URL(String(raw || '').trim());
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
      const host = u.hostname.toLowerCase();
      const isX = ['twitter.com', 'mobile.twitter.com', 'x.com', 'mobile.x.com'].some(
        (d) => host === d || host.endsWith(`.${d}`)
      );
      if (!isX) return null;
      const m = u.pathname.match(/\/status\/(\d{5,25})/);
      return m ? m[1] : null;
    } catch {
      return null;
    }
  }

  function isSafeTwimgUrl(raw, allowedSuffix) {
    try {
      const u = new URL(String(raw || '').trim());
      if (u.protocol !== 'https:') return false;
      if (u.username || u.password) return false;
      if (u.port && u.port !== '443') return false;
      const host = u.hostname.toLowerCase();
      return host === allowedSuffix || host.endsWith(`.${allowedSuffix}`);
    } catch {
      return false;
    }
  }

  function revokeLastObjectUrl() {
    if (state.lastObjectUrl) {
      URL.revokeObjectURL(state.lastObjectUrl);
      state.lastObjectUrl = null;
    }
  }

  function setDownloadLink(href, filename, { external = false } = {}) {
    el.downloadBtn.href = href;
    if (external) {
      el.downloadBtn.removeAttribute('download');
      el.downloadBtn.target = '_blank';
      el.downloadBtn.rel = 'noopener noreferrer';
      el.downloadBtn.referrerPolicy = 'no-referrer';
      el.downloadBtn.textContent = 'Abrir vídeo direto';
    } else {
      el.downloadBtn.download = filename || 'video.mp4';
      el.downloadBtn.removeAttribute('target');
      el.downloadBtn.removeAttribute('rel');
      el.downloadBtn.removeAttribute('referrerpolicy');
      el.downloadBtn.textContent = 'Baixar arquivo';
    }
    el.downloadBtn.classList.remove('hidden');
  }

  function parseVariantDims(url, fallbackW, fallbackH) {
    const m = String(url || '').match(/\/(\d{2,5})x(\d{2,5})\//);
    if (m) {
      const w = Number(m[1]);
      const h = Number(m[2]);
      if (w > 0 && h > 0) return { width: w, height: h, shortSide: Math.min(w, h) };
    }
    const fw = Number(fallbackW) || 0;
    const fh = Number(fallbackH) || 0;
    return { width: fw, height: fh, shortSide: fw && fh ? Math.min(fw, fh) : fh || fw };
  }

  function bucketQuality(shortSide) {
    if (!shortSide) return null;
    if (shortSide >= 1800) return '2160';
    if (shortSide >= 1250) return '1440';
    if (shortSide >= 900) return '1080';
    if (shortSide >= 600) return '720';
    if (shortSide >= 420) return '480';
    return '360';
  }

  async function probeTwitterStatic(rawUrl) {
    const statusId = extractTwitterStatusId(rawUrl);
    if (!statusId) {
      throw new Error('Cole o link completo de um post do X / Twitter contendo /status/...');
    }

    const res = await fetch(`https://api.fxtwitter.com/i/status/${statusId}`, {
      mode: 'cors',
      cache: 'no-store'
    });
    const parsed = await S.readJsonSafe(res);
    if (!res.ok || !parsed.data || !parsed.data.tweet) {
      if (res.status === 404) {
        throw new Error('Post não encontrado, apagado ou de conta privada no X / Twitter.');
      }
      throw new Error('Não foi possível consultar este link do X / Twitter agora.');
    }

    const tweet = parsed.data.tweet;
    const media = tweet.media || {};
    let videos = Array.isArray(media.videos) ? media.videos : [];
    if (!videos.length && Array.isArray(media.all)) {
      videos = media.all.filter((item) => item && (item.type === 'video' || item.type === 'gif'));
    }
    if (!videos.length) {
      throw new Error('Nenhum vídeo foi encontrado neste post do X / Twitter.');
    }

    const video = videos[0];
    const rawVariants = Array.isArray(video.variants) && video.variants.length
      ? video.variants
      : (video.url ? [{ content_type: 'video/mp4', url: video.url, bitrate: 0 }] : []);

    const variants = rawVariants
      .filter((v) => v && v.url && isSafeTwimgUrl(v.url, 'video.twimg.com'))
      .filter((v) => String(v.content_type || '').toLowerCase() === 'video/mp4' || /\.mp4(?:\?|$)/i.test(v.url))
      .map((v) => {
        const dims = parseVariantDims(v.url, video.width, video.height);
        return {
          url: v.url,
          bitrate: Number(v.bitrate) || 0,
          width: dims.width,
          height: dims.height,
          shortSide: dims.shortSide,
          bucket: bucketQuality(dims.shortSide)
        };
      })
      .sort((a, b) => (b.shortSide - a.shortSide) || (b.bitrate - a.bitrate));

    if (!variants.length && video.url && isSafeTwimgUrl(video.url, 'video.twimg.com')) {
      const dims = parseVariantDims(video.url, video.width, video.height);
      variants.push({
        url: video.url,
        bitrate: 0,
        width: dims.width,
        height: dims.height,
        shortSide: dims.shortSide,
        bucket: bucketQuality(dims.shortSide)
      });
    }

    if (!variants.length) {
      throw new Error('O vídeo deste post não possui arquivo MP4 direto disponível.');
    }

    const uniqueBuckets = [...new Set(variants.map((v) => v.bucket).filter(Boolean))]
      .sort((a, b) => Number(b) - Number(a));
    const thumb = video.thumbnail_url && isSafeTwimgUrl(video.thumbnail_url, 'pbs.twimg.com')
      ? video.thumbnail_url
      : null;

    const cleanTitle = String(tweet.text || '')
      .replace(/https?:\/\/t\.co\/\S+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120) || `Video X ${statusId}`;

    const authorName = tweet.author && tweet.author.screen_name
      ? `@${tweet.author.screen_name}`
      : (tweet.author && tweet.author.name ? tweet.author.name : '');

    return {
      source: 'static-twitter',
      url: rawUrl,
      statusId,
      platform: 'twitter',
      platformLabel: 'Twitter / X',
      title: cleanTitle,
      author: authorName,
      durationSec: Number(video.duration) || 0,
      thumbnailUrl: thumb,
      hasMultipleItems: videos.length > 1,
      isLive: false,
      qualities: uniqueBuckets.length ? uniqueBuckets : ['720', '480', '360'],
      variants
    };
  }

  function pickStaticVariant(variants, targetQuality) {
    if (!Array.isArray(variants) || !variants.length) return null;
    if (targetQuality === 'best') return variants[0];
    const limit = Number(targetQuality);
    if (!Number.isFinite(limit) || limit <= 0) return variants[0];
    const match = variants.find((v) => v.shortSide && v.shortSide <= limit);
    return match || variants[variants.length - 1];
  }

  function staticBackendMessage(platformId) {
    if (platformId === 'twitter') {
      return 'O servidor Node.js não está ativo neste endereço. Tentando baixar do X / Twitter direto no navegador…';
    }
    return 'No modo estático (como o GitHub Pages), apenas links do Twitter / X baixam direto no navegador. YouTube e Instagram ainda precisam do servidor Node.js ativo ou npm start no computador.';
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

    // Only allow same-origin proxied thumbnails or validated HTTPS Twitter CDN thumbnails
    const isProxiedThumb = info.thumbnailUrl && /^\/api\/download\/thumb\/[a-f0-9]{32}$/.test(info.thumbnailUrl);
    const isTwimgThumb = info.thumbnailUrl && isSafeTwimgUrl(info.thumbnailUrl, 'pbs.twimg.com');
    if (isProxiedThumb || isTwimgThumb) {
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
    revokeLastObjectUrl();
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
      let data = null;
      if (state.backendAvailable === false) {
        if (detected.id !== 'twitter') {
          throw new Error(staticBackendMessage(detected.id));
        }
        data = await probeTwitterStatic(raw);
      } else {
        const res = await fetch('/api/download/probe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: raw })
        });
        const parsed = await S.readJsonSafe(res);
        if (res.status === 404 || res.status === 405 || (res.ok && !parsed.data)) {
          state.backendAvailable = false;
          if (el.serverBanner) el.serverBanner.classList.remove('hidden');
          if (detected.id !== 'twitter') {
            throw new Error(staticBackendMessage(detected.id));
          }
          data = await probeTwitterStatic(raw);
        } else if (!res.ok || !parsed.data) {
          throw new Error(S.friendlyHttpError(res, parsed, 'Não foi possível analisar este link.'));
        } else {
          data = parsed.data;
        }
      }

      state.probed = data;
      showPreview(data);
      el.urlInput.value = '';
      updatePlatformIndicators();
      if (!data.isLive) {
        const msg = data.source === 'static-twitter'
          ? 'Vídeo do X encontrado direto no navegador! Escolha a qualidade e clique em baixar.'
          : 'Link analisado! Escolha a qualidade e clique para baixar.';
        S.setAlert(el.alertBox, 'success', msg);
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
            revokeLastObjectUrl();
            setDownloadLink(job.downloadUrl, job.downloadName || 'video');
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

  async function extractAudioBlobInBrowser(mp4Blob, audioFmt, bitrateKbps) {
    if (audioFmt === 'wav') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) throw new Error('Seu navegador não suporta extração de áudio WAV.');
      const ctx = new AudioCtx();
      try {
        const ab = await mp4Blob.arrayBuffer();
        const audioBuffer = await ctx.decodeAudioData(ab);
        return {
          blob: S.encodeWavFromAudioBuffer(audioBuffer),
          ext: 'wav'
        };
      } finally {
        try { await ctx.close(); } catch {}
      }
    }

    const { ffmpeg, fetchFile } = await S.ensureFFmpeg((msg) => setProgress(82, msg));
    const inName = 'x_in.mp4';
    const outExt = audioFmt === 'm4a' ? 'm4a' : (audioFmt === 'opus' ? 'opus' : 'mp3');
    const outName = `x_out.${outExt}`;
    const br = `${bitrateKbps || '192'}k`;
    ffmpeg.FS('writeFile', inName, await fetchFile(mp4Blob));
    try {
      const args = ['-i', inName, '-vn'];
      if (outExt === 'mp3') args.push('-c:a', 'libmp3lame', '-b:a', br);
      else if (outExt === 'm4a') args.push('-c:a', 'aac', '-b:a', br);
      else args.push('-c:a', 'libopus', '-b:a', br);
      args.push(outName);
      await ffmpeg.run(...args);
      const outData = ffmpeg.FS('readFile', outName);
      const mime = outExt === 'mp3' ? 'audio/mpeg' : (outExt === 'm4a' ? 'audio/mp4' : 'audio/ogg');
      return {
        blob: new Blob([outData], { type: mime }),
        ext: outExt
      };
    } finally {
      try { ffmpeg.FS('unlink', inName); } catch {}
      try { ffmpeg.FS('unlink', outName); } catch {}
    }
  }

  async function downloadTwitterStatic(rawUrl) {
    let info = (state.probed && state.probed.source === 'static-twitter' && state.probed.url === rawUrl)
      ? state.probed
      : null;

    if (!info) {
      setProgress(5, 'Buscando vídeo no X / Twitter...');
      info = await probeTwitterStatic(rawUrl);
      state.probed = info;
      showPreview(info);
    }

    el.urlInput.value = '';
    updatePlatformIndicators();

    const variant = pickStaticVariant(info.variants, state.quality);
    if (!variant || !variant.url) {
      throw new Error('Nenhuma qualidade MP4 disponível para este vídeo.');
    }

    const controller = new AbortController();
    state.abortController = controller;

    const qualityTag = variant.bucket ? `${variant.bucket}p` : 'max';
    const baseName = `${S.sanitizeStem(info.title || `x_${info.statusId}`)}_${qualityTag}`;

    const finishWithDirectLink = (reason) => {
      state.busy = false;
      state.abortController = null;
      el.cancelBtn.classList.add('hidden');
      renderQualityChoices();
      renderAudioFormatChoices();
      syncStartButton();
      setDownloadLink(variant.url, `${baseName}.mp4`, { external: true });
      setProgress(100, 'Link direto pronto', 'Abrir MP4 na qualidade escolhida', true);
      if (state.mode === 'audio') {
        S.setAlert(
          el.alertBox,
          'info',
          `O X bloqueou a leitura automática para extrair o áudio (${reason}). Clique em "Abrir vídeo direto" para salvar o MP4 e depois converta na aba Áudio.`
        );
      } else {
        S.setAlert(
          el.alertBox,
          'success',
          `O X bloqueou o download automático (${reason}), mas o link direto está pronto! Clique em "Abrir vídeo direto" para abrir e salvar o MP4.`
        );
      }
    };

    const fetchAttempts = [
      { mode: 'cors', credentials: 'omit', signal: controller.signal },
      { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal }
    ];

    let response = null;
    let lastHttpStatus = null;
    for (let i = 0; i < fetchAttempts.length; i++) {
      try {
        setProgress(10, i === 0 ? 'Baixando vídeo direto no navegador...' : 'Tentando sem referrer...');
        const attemptRes = await fetch(variant.url, fetchAttempts[i]);
        if (attemptRes.ok && attemptRes.body) {
          response = attemptRes;
          break;
        }
        lastHttpStatus = attemptRes.status;
        if (![400, 401, 403, 405, 451].includes(attemptRes.status)) {
          break;
        }
      } catch (err) {
        if (err && err.name === 'AbortError') throw new Error('Cancelado');
        // Continue to next attempt / direct link fallback on CORS or network error.
      }
    }

    if (!response) {
      finishWithDirectLink(lastHttpStatus ? `HTTP ${lastHttpStatus}` : 'CORS');
      return;
    }

    const totalBytes = Number(response.headers.get('content-length')) || 0;
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value && value.byteLength) {
          chunks.push(value);
          received += value.byteLength;
          const pct = totalBytes > 0 ? Math.min(state.mode === 'audio' ? 75 : 98, 10 + (received / totalBytes) * (state.mode === 'audio' ? 65 : 88)) : 50;
          const meta = totalBytes > 0
            ? `${S.formatBytes(received)} de ${S.formatBytes(totalBytes)}`
            : S.formatBytes(received);
          setProgress(pct, 'Baixando vídeo do X...', meta);
        }
      }
    } finally {
      reader.releaseLock();
    }

    let outputBlob = new Blob(chunks, { type: 'video/mp4' });
    chunks.length = 0;
    let fileName = `${baseName}.mp4`;

    if (state.mode === 'audio') {
      setProgress(80, `Convertendo para ${state.audioFormat.toUpperCase()}...`);
      const extracted = await extractAudioBlobInBrowser(outputBlob, state.audioFormat, el.audioBitrate.value);
      outputBlob = extracted.blob;
      fileName = `${baseName}.${extracted.ext}`;
    }

    if (state.aborted) throw new Error('Cancelado');

    revokeLastObjectUrl();
    const objectUrl = URL.createObjectURL(outputBlob);
    state.lastObjectUrl = objectUrl;

    state.busy = false;
    state.abortController = null;
    el.cancelBtn.classList.add('hidden');
    renderQualityChoices();
    renderAudioFormatChoices();
    syncStartButton();

    setDownloadLink(objectUrl, fileName);
    S.triggerDownload(objectUrl, fileName);
    setProgress(100, 'Download concluído', S.formatBytes(outputBlob.size), true);
    S.setAlert(el.alertBox, 'success', `Pronto! ${fileName} salvo (${S.formatBytes(outputBlob.size)}).`);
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
      if (state.backendAvailable === false) {
        if (detected.id !== 'twitter') {
          throw new Error(staticBackendMessage(detected.id));
        }
        await downloadTwitterStatic(raw);
        return;
      }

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
        if (detected.id !== 'twitter') {
          throw new Error(staticBackendMessage(detected.id));
        }
        await downloadTwitterStatic(raw);
        return;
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
      state.abortController = null;
      el.cancelBtn.classList.add('hidden');
      renderQualityChoices();
      renderAudioFormatChoices();
      syncStartButton();
      resetProgress();
      if (!state.aborted && err.message !== 'Cancelado') {
        S.setAlert(el.alertBox, 'error', err.message || 'Erro ao iniciar o download.');
      }
    }
  }

  async function cancelDownload() {
    state.aborted = true;
    if (state.pollTimer) {
      clearTimeout(state.pollTimer);
      state.pollTimer = null;
    }
    if (state.abortController) {
      try { state.abortController.abort(); } catch {}
      state.abortController = null;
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

  function applyStaticModeNotice() {
    state.backendAvailable = false;
    if (el.serverBanner) el.serverBanner.classList.remove('hidden');
    if (el.engineNote) {
      el.engineNote.textContent = 'Modo estático ativo: Twitter / X baixa direto no navegador sem servidor. YouTube e Instagram ainda precisam do servidor Node.js ativo ou npm start local.';
    }
  }

  async function loadCapabilities() {
    try {
      const res = await fetch('/api/download/capabilities', { cache: 'no-store' });
      const parsed = await S.readJsonSafe(res);
      if (!res.ok || !parsed.data) {
        applyStaticModeNotice();
        return;
      }
      state.backendAvailable = true;
      if (el.serverBanner) el.serverBanner.classList.add('hidden');
      if (parsed.data.cookiesConfigured) {
        el.engineNote.textContent = 'Autenticação de servidor configurada para ampliar a compatibilidade com links restritos.';
      }
    } catch {
      applyStaticModeNotice();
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
