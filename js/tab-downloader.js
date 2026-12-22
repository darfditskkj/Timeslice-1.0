window.initDownloaderTab = function initDownloaderTab() {
  const S = window.StudioShared;
  const $ = (id) => document.getElementById(id);

  const REMOTE_API_STORAGE_KEY = 'timeslice.downloader.remoteApi.v1';
  const CLIENT_ID_STORAGE_KEY = 'timeslice.downloader.clientId.v1';
  const DEFAULT_REMOTE_API_URL = 'https://timeslice-api.onrender.com';

  function getOrCreateClientId() {
    try {
      const existing = localStorage.getItem(CLIENT_ID_STORAGE_KEY);
      if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) return existing;
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      const id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(CLIENT_ID_STORAGE_KEY, id);
      return id;
    } catch {
      return `tab_${Math.random().toString(36).slice(2, 14)}`;
    }
  }

  const queueClientId = getOrCreateClientId();

  function unwrapApiData(data) {
    if (data && typeof data === 'object' && !Array.isArray(data) && data.data && typeof data.data === 'object') {
      return data.data;
    }
    return data;
  }

  function friendlyRemoteError(rawMsg) {
    const msg = String(rawMsg || '').trim();
    if (!msg) return '';
    if (/height<=\s*best|Invalid filter specification/i.test(msg)) {
      return 'A API remota rejeitou o filtro de qualidade "Máxima". Selecione uma resolução (ex: 1080p ou 720p) e tente novamente.';
    }
    if (/sign in to confirm you['’]?re not a bot/i.test(msg)) {
      return 'O YouTube bloqueou o servidor da API remota no Render pedindo verificação/cookies. Configure YTDLP_COOKIES_BASE64 nas variáveis do Render ou conecte sua própria API abaixo.';
    }
    if (/instagram sent an empty media response|login required|requires login/i.test(msg)) {
      return 'O Instagram exigiu login/cookies na API remota do Render (ou o post é privado/indisponível). Configure YTDLP_COOKIES_BASE64 no Render ou tente outro link público.';
    }
    if (/http error 429|too many requests|rate[- ]limit/i.test(msg)) {
      return 'A plataforma limitou temporariamente as requisições do IP compartilhado do Render (HTTP 429). Aguarde alguns minutos, configure cookies (YTDLP_COOKIES_BASE64) no Render ou conecte sua própria API abaixo.';
    }
    if (/no video could be found in this tweet/i.test(msg)) {
      return 'Nenhum vídeo foi encontrado neste post do X / Twitter.';
    }
    if (/video unavailable|this video is unavailable|removed by the uploader/i.test(msg)) {
      return 'Este vídeo está indisponível ou foi removido.';
    }
    if (/private video|this video is private/i.test(msg)) {
      return 'Este vídeo é privado e não pode ser baixado.';
    }
    if (/age-restricted|confirm your age/i.test(msg)) {
      return 'Este vídeo tem restrição de idade e exige cookies configurados na API remota.';
    }
    return msg;
  }

  function extractApiError(parsed, res, fallback) {
    const d = parsed && parsed.data;
    if (d && typeof d === 'object') {
      if (typeof d.error === 'string' && d.error.trim()) return friendlyRemoteError(d.error);
      if (d.error && typeof d.error === 'object' && typeof d.error.message === 'string' && d.error.message.trim()) {
        return friendlyRemoteError(d.error.message);
      }
      if (typeof d.message === 'string' && d.message.trim()) return friendlyRemoteError(d.message);
    }
    return S.friendlyHttpError(res, parsed, fallback);
  }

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
    shareBtn: $('dl-share-btn'),
    statusPanel: $('dl-status-panel'),
    statusTitle: $('dl-status-title'),
    statusPct: $('dl-status-pct'),
    progressBar: $('dl-progress-bar'),
    statusMeta: $('dl-status-meta'),
    alertBox: $('dl-alert'),
    specPlatform: $('dl-spec-platform'),
    specDuration: $('dl-spec-duration'),
    specOutput: $('dl-spec-output'),
    specApi: $('dl-spec-api'),
    specQueue: $('dl-spec-queue'),
    engineNote: $('dl-engine-note'),
    serverBanner: $('dl-server-banner'),
    remotePanel: $('dl-remote-panel'),
    apiUrlInput: $('dl-api-url-input'),
    apiTypeSelect: $('dl-api-type-select'),
    apiKeyInput: $('dl-api-key-input'),
    apiSaveBtn: $('dl-api-save-btn'),
    apiClearBtn: $('dl-api-clear-btn'),
    apiStatus: $('dl-api-status')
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

  const isIOSDevice = (() => {
    const ua = navigator.userAgent || '';
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  })();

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
    queueTimer: null,
    backendMode: 'default-remote', // 'default-remote' | 'default-direct' | 'remote-timeslice' | 'remote-cobalt'
    remoteApi: {
      url: '',
      type: 'auto',
      key: ''
    },
    abortController: null,
    lastObjectUrl: null,
    lastBlob: null,
    lastFilename: '',
    thumbRetryDone: false
  };

  function normalizeRemoteBaseUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return { ok: false, error: 'Informe a URL da API remota.' };
    let candidate = trimmed;
    if (!/^https?:\/\//i.test(candidate)) {
      candidate = `https://${candidate}`;
    }
    let parsed;
    try {
      parsed = new URL(candidate);
    } catch {
      return { ok: false, error: 'URL da API inválida. Use o formato https://seu-servidor.com' };
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'A API remota deve usar HTTPS ou HTTP.' };
    }
    if (parsed.username || parsed.password) {
      return { ok: false, error: 'Não inclua usuário ou senha na URL da API.' };
    }
    if (window.location.protocol === 'https:' && parsed.protocol === 'http:') {
      return {
        ok: false,
        error: 'Em páginas HTTPS (como o GitHub Pages), o navegador bloqueia APIs HTTP. Use um endereço HTTPS.'
      };
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return {
      ok: true,
      url: `${parsed.origin}${cleanPath}`
    };
  }

  function isSafeHttpUrl(raw) {
    try {
      const u = new URL(String(raw || '').trim());
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
      if (u.username || u.password) return false;
      return true;
    } catch {
      return false;
    }
  }

  function readSavedRemoteApi() {
    try {
      const raw = localStorage.getItem(REMOTE_API_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.url !== 'string') return null;
      const check = normalizeRemoteBaseUrl(parsed.url);
      if (!check.ok) return null;
      return {
        url: check.url,
        type: ['auto', 'timeslice', 'cobalt'].includes(parsed.type) ? parsed.type : 'auto',
        key: typeof parsed.key === 'string' ? parsed.key.slice(0, 256) : ''
      };
    } catch {
      return null;
    }
  }

  function saveRemoteApiConfig(cfg) {
    try {
      if (!cfg || !cfg.url) {
        localStorage.removeItem(REMOTE_API_STORAGE_KEY);
        return;
      }
      localStorage.setItem(REMOTE_API_STORAGE_KEY, JSON.stringify({
        url: cfg.url,
        type: cfg.type || 'auto',
        key: cfg.key || ''
      }));
    } catch {
      // Ignore storage quota/privacy mode failures.
    }
  }

  function syncRemoteApiInputs() {
    if (!el.apiUrlInput) return;
    el.apiUrlInput.value = state.remoteApi.url || '';
    if (el.apiTypeSelect) el.apiTypeSelect.value = state.remoteApi.type || 'auto';
    if (el.apiKeyInput) el.apiKeyInput.value = state.remoteApi.key || '';
    if (el.apiClearBtn) el.apiClearBtn.classList.toggle('hidden', !state.remoteApi.url);
  }

  function getApiBase() {
    if (state.backendMode === 'default-direct') return DEFAULT_REMOTE_API_URL;
    return state.backendMode === 'remote-timeslice' ? state.remoteApi.url : '';
  }

  function apiEndpoint(path) {
    if (state.backendMode === 'default-remote') {
      return path.replace(/^\/api\/download(?=\/|$)/, '/api/remote-download');
    }
    return `${getApiBase()}${path}`;
  }

  function isMissingProxyResponse(res, parsed) {
    if (!res) return false;
    if (res.status === 404 || res.status === 405) return true;
    const ct = (res.headers && res.headers.get('content-type')) || '';
    if (res.ok && !parsed?.data && !ct.includes('application/json')) return true;
    return false;
  }

  function buildApiHeaders(extra = {}) {
    const headers = { ...extra };
    if (state.backendMode === 'default-remote') {
      headers['X-Queue-Client-Id'] = queueClientId;
    }
    return headers;
  }

  function updateQueueSpecs(info = {}) {
    if (state.backendMode === 'remote-timeslice' || state.backendMode === 'remote-cobalt') {
      if (el.specApi) el.specApi.textContent = state.backendMode === 'remote-cobalt' ? 'Própria (Cobalt)' : 'Própria (sem fila)';
      if (el.specQueue) el.specQueue.textContent = 'Sem fila';
      return;
    }
    if (el.specApi) el.specApi.textContent = 'Padrão (Render)';
    if (el.specQueue) {
      if (state.backendMode === 'default-direct') {
        const queued = Number.isFinite(Number(info.queuedDownloads)) ? Number(info.queuedDownloads) : 0;
        el.specQueue.textContent = queued > 0 ? `Direta · ${queued} na fila` : 'Direta (até 5/vez)';
        return;
      }
      const active = Number.isFinite(Number(info.queueActive)) ? Number(info.queueActive) : 0;
      const max = Number.isFinite(Number(info.queueMax)) ? Number(info.queueMax) : 5;
      const waiting = Number.isFinite(Number(info.queueWaiting)) ? Number(info.queueWaiting) : 0;
      el.specQueue.textContent = waiting > 0 ? `${active}/${max} · ${waiting} na espera` : `${active}/${max} ativos`;
    }
  }

  function hasServerBackend() {
    return state.backendMode === 'default-remote' || state.backendMode === 'default-direct' || state.backendMode === 'remote-timeslice';
  }

  function isCobaltMode() {
    return state.backendMode === 'remote-cobalt';
  }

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
    state.lastBlob = null;
    state.lastFilename = '';
    if (el.shareBtn) el.shareBtn.classList.add('hidden');
  }

  function canShareFile(blob, filename) {
    if (!blob || typeof File === 'undefined' || !navigator.share || !navigator.canShare) return false;
    try {
      const file = new File([blob], filename || 'video.mp4', { type: blob.type || 'video/mp4' });
      return navigator.canShare({ files: [file] });
    } catch {
      return false;
    }
  }

  function updateShareButton(blob, filename) {
    if (!el.shareBtn) return;
    if (blob && canShareFile(blob, filename)) {
      state.lastBlob = blob;
      state.lastFilename = filename || 'video.mp4';
      el.shareBtn.textContent = isIOSDevice ? 'Salvar no iPhone / iPad' : 'Compartilhar / Salvar';
      el.shareBtn.classList.remove('hidden');
    } else {
      state.lastBlob = null;
      state.lastFilename = '';
      el.shareBtn.classList.add('hidden');
    }
  }

  function setDownloadLink(href, filename, { external = false } = {}) {
    el.downloadBtn.href = href;
    if (external) {
      el.downloadBtn.removeAttribute('download');
      el.downloadBtn.target = '_blank';
      el.downloadBtn.rel = 'noopener noreferrer';
      el.downloadBtn.referrerPolicy = 'no-referrer';
      el.downloadBtn.textContent = isIOSDevice ? 'Abrir vídeo para salvar' : 'Abrir vídeo direto';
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

  async function probeTwitterViaFx(statusId, rawUrl) {
    const res = await fetch(`https://api.fxtwitter.com/i/status/${statusId}`, {
      mode: 'cors',
      cache: 'no-store'
    });
    const parsed = await S.readJsonSafe(res);
    if (!res.ok || !parsed.data || !parsed.data.tweet) {
      if (res.status === 404) {
        const err = new Error('Post não encontrado, apagado ou de conta privada no X / Twitter.');
        err.terminal = true;
        throw err;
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
      const err = new Error('Nenhum vídeo foi encontrado neste post do X / Twitter.');
      err.terminal = true;
      throw err;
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

  async function probeTwitterViaVx(statusId, rawUrl) {
    const res = await fetch(`https://api.vxtwitter.com/Twitter/status/${statusId}`, {
      mode: 'cors',
      cache: 'no-store'
    });
    const parsed = await S.readJsonSafe(res);
    if (!res.ok || !parsed.data) {
      throw new Error('Não foi possível consultar este link do X / Twitter agora.');
    }

    const data = parsed.data;
    const extended = Array.isArray(data.media_extended) ? data.media_extended : [];
    const videos = extended.filter((m) => m && (m.type === 'video' || m.type === 'gif') && m.url && isSafeTwimgUrl(m.url, 'video.twimg.com'));
    if (!videos.length) {
      throw new Error('Nenhum vídeo MP4 direto foi encontrado neste post do X / Twitter.');
    }

    const video = videos[0];
    const dims = parseVariantDims(video.url, video.size && video.size.width, video.size && video.size.height);
    const bucket = bucketQuality(dims.shortSide);
    const thumb = video.thumbnail_url && isSafeTwimgUrl(video.thumbnail_url, 'pbs.twimg.com')
      ? video.thumbnail_url
      : null;

    const cleanTitle = String(data.text || '')
      .replace(/https?:\/\/t\.co\/\S+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120) || `Video X ${statusId}`;

    return {
      source: 'static-twitter',
      url: rawUrl,
      statusId,
      platform: 'twitter',
      platformLabel: 'Twitter / X',
      title: cleanTitle,
      author: data.user_screen_name ? `@${data.user_screen_name}` : (data.user_name || ''),
      durationSec: Number(video.duration_millis) > 0 ? Number(video.duration_millis) / 1000 : 0,
      thumbnailUrl: thumb,
      hasMultipleItems: videos.length > 1,
      isLive: false,
      qualities: bucket ? [bucket] : ['720', '480', '360'],
      variants: [{
        url: video.url,
        bitrate: 0,
        width: dims.width,
        height: dims.height,
        shortSide: dims.shortSide,
        bucket
      }]
    };
  }

  async function probeTwitterStatic(rawUrl) {
    const statusId = extractTwitterStatusId(rawUrl);
    if (!statusId) {
      throw new Error('Cole o link completo de um post do X / Twitter contendo /status/...');
    }

    try {
      return await probeTwitterViaFx(statusId, rawUrl);
    } catch (fxErr) {
      if (fxErr && fxErr.terminal) throw fxErr;
      return probeTwitterViaVx(statusId, rawUrl);
    }
  }

  function pickStaticVariant(variants, targetQuality) {
    if (!Array.isArray(variants) || !variants.length) return null;
    if (targetQuality === 'best') return variants[0];
    const limit = Number(targetQuality);
    if (!Number.isFinite(limit) || limit <= 0) return variants[0];
    const match = variants.find((v) => v.shortSide && v.shortSide <= limit);
    return match || variants[variants.length - 1];
  }

  function staticBackendMessage() {
    return 'Conecte uma API remota (servidor TimeSlice online ou instância Cobalt) no campo "API remota" acima para analisar e baixar vídeos do YouTube, Instagram e Twitter / X.';
  }

  function focusRemotePanelForSetup() {
    if (el.remotePanel) el.remotePanel.classList.remove('hidden');
    if (el.serverBanner) el.serverBanner.classList.remove('hidden');
    if (el.apiUrlInput && !state.remoteApi.url) {
      setTimeout(() => {
        try {
          el.apiUrlInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch {}
      }, 60);
    }
  }

  async function probeRemoteApiConfig(rawUrl, preferredType = 'auto', apiKey = '') {
    const check = normalizeRemoteBaseUrl(rawUrl);
    if (!check.ok) return { ok: false, error: check.error };
    const base = check.url;

    const tryTimeSlice = async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(`${base}/api/download/capabilities`, {
          mode: 'cors',
          cache: 'no-store',
          signal: controller.signal
        });
        const parsed = await S.readJsonSafe(res);
        const body = unwrapApiData(parsed.data);
        if (res.ok && body && (Array.isArray(body.platforms) || body.limits)) {
          return {
            ok: true,
            mode: 'remote-timeslice',
            url: base,
            type: 'timeslice',
            cookiesConfigured: Boolean(body.cookiesConfigured)
          };
        }
        return null;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };

    const tryCobalt = async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const headers = { Accept: 'application/json' };
        if (apiKey) headers.Authorization = `Api-Key ${apiKey}`;
        const res = await fetch(`${base}/`, {
          mode: 'cors',
          cache: 'no-store',
          headers,
          signal: controller.signal
        });
        const parsed = await S.readJsonSafe(res);
        if (res.ok && parsed.data && (parsed.data.cobalt || parsed.data.version)) {
          return {
            ok: true,
            mode: 'remote-cobalt',
            url: base,
            type: 'cobalt',
            version: (parsed.data.cobalt && parsed.data.cobalt.version) || parsed.data.version || ''
          };
        }
        // Some proxies block GET / while allowing POST / — accept if user explicitly picked Cobalt.
        if (preferredType === 'cobalt' && (res.status === 401 || res.status === 403 || res.status === 405)) {
          return {
            ok: true,
            mode: 'remote-cobalt',
            url: base,
            type: 'cobalt',
            version: ''
          };
        }
        return null;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };

    if (preferredType === 'timeslice') {
      const ts = await tryTimeSlice();
      if (ts) return ts;
      return { ok: false, error: 'Não foi possível conectar ao servidor TimeSlice (verifique URL e CORS).' };
    }

    if (preferredType === 'cobalt') {
      const cb = await tryCobalt();
      if (cb) return cb;
      return { ok: false, error: 'Não foi possível validar a instância Cobalt nesse endereço (verifique URL, chave API e CORS).' };
    }

    const ts = await tryTimeSlice();
    if (ts) return ts;
    const cb = await tryCobalt();
    if (cb) return cb;

    return {
      ok: false,
      error: 'Nenhuma API compatível (TimeSlice ou Cobalt) respondeu com CORS nesse endereço.'
    };
  }

  function applyRemoteStatusUI({ connected = false, label = 'Usando API padrão', note = '' } = {}) {
    if (el.apiStatus) el.apiStatus.textContent = label;
    if (el.apiClearBtn) el.apiClearBtn.classList.toggle('hidden', !state.remoteApi.url);
    if (el.remotePanel) el.remotePanel.classList.remove('hidden');
    if (note && el.engineNote) {
      el.engineNote.textContent = note;
    }
    updateQueueSpecs({});
  }

  async function requestCobaltDownload(rawUrl, controller) {
    const base = state.remoteApi.url;
    const key = state.remoteApi.key;
    const headers = {
      Accept: 'application/json',
      'Content-Type': 'application/json'
    };
    if (key) {
      headers.Authorization = /^Bearer\s+/i.test(key) ? key : `Api-Key ${key}`;
    }

    const vQuality = state.quality === 'best' ? 'max' : String(state.quality);
    const aFmt = state.audioFormat === 'm4a' ? 'mp3' : state.audioFormat;
    const v10Body = {
      url: rawUrl,
      downloadMode: state.mode === 'audio' ? 'audio' : 'auto',
      videoQuality: vQuality,
      audioFormat: aFmt,
      audioBitrate: String(el.audioBitrate.value || '192'),
      filenameStyle: 'basic'
    };

    let res = await fetch(`${base}/`, {
      method: 'POST',
      mode: 'cors',
      headers,
      body: JSON.stringify(v10Body),
      signal: controller.signal
    });
    let parsed = await S.readJsonSafe(res);

    // Fallback for legacy Cobalt v7 (/api/json)
    if (res.status === 404 || res.status === 405) {
      const legacyBody = {
        url: rawUrl,
        vQuality: state.quality === 'best' ? 'max' : String(state.quality),
        aFormat: aFmt,
        isAudioOnly: state.mode === 'audio',
        filenamePattern: 'basic'
      };
      res = await fetch(`${base}/api/json`, {
        method: 'POST',
        mode: 'cors',
        headers,
        body: JSON.stringify(legacyBody),
        signal: controller.signal
      });
      parsed = await S.readJsonSafe(res);
    }

    if (!res.ok || !parsed.data) {
      const errCode = parsed.data && parsed.data.error && parsed.data.error.code;
      if (errCode) throw new Error(`A API remota retornou erro: ${errCode}.`);
      throw new Error(S.friendlyHttpError(res, parsed, 'Falha na API remota Cobalt.'));
    }

    const data = parsed.data;
    if (data.status === 'error') {
      const code = (data.error && data.error.code) || data.text || 'erro desconhecido';
      throw new Error(`A API remota não conseguiu baixar este link (${code}).`);
    }

    let mediaUrl = null;
    let filename = data.filename || '';
    let hasMultiple = false;

    if ((data.status === 'tunnel' || data.status === 'redirect' || data.status === 'stream') && data.url) {
      mediaUrl = data.url;
    } else if (data.status === 'picker' && Array.isArray(data.picker) && data.picker.length) {
      hasMultiple = data.picker.length > 1;
      const picked = state.mode === 'audio' && data.audio
        ? { url: data.audio }
        : (data.picker.find((item) => item && item.type === 'video') || data.picker[0]);
      mediaUrl = picked && picked.url ? picked.url : null;
    }

    if (!mediaUrl || !isSafeHttpUrl(mediaUrl)) {
      throw new Error('A API remota não retornou um link de mídia válido.');
    }

    return {
      url: mediaUrl,
      filename: filename || (state.mode === 'audio' ? `audio.${state.audioFormat}` : 'video.mp4'),
      status: data.status,
      hasMultiple
    };
  }

  async function downloadViaCobalt(rawUrl) {
    const controller = new AbortController();
    state.abortController = controller;

    setProgress(15, 'Solicitando vídeo à API remota...');
    const result = await requestCobaltDownload(rawUrl, controller);

    if (result.hasMultiple) {
      el.multiNote.classList.remove('hidden');
    }

    // On iOS or when redirect URL points to third-party CDN, direct download link is safest;
    // still try CORS blob read so Share Sheet ("Salvar vídeo") works seamlessly on iPhone/iPad!
    let blobSaved = false;
    try {
      setProgress(35, 'Preparando arquivo...');
      const mediaRes = await fetch(result.url, {
        mode: 'cors',
        credentials: 'omit',
        signal: controller.signal
      });
      if (mediaRes.ok && mediaRes.body) {
        const totalBytes = Number(mediaRes.headers.get('content-length')) || 0;
        // Skip full RAM buffering for very large files on mobile/iOS (> 80 MB)
        if (!isIOSDevice || totalBytes === 0 || totalBytes <= 80 * 1024 * 1024) {
          const reader = mediaRes.body.getReader();
          const chunks = [];
          let received = 0;
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              if (value && value.byteLength) {
                chunks.push(value);
                received += value.byteLength;
                if (isIOSDevice && received > 90 * 1024 * 1024) {
                  try { await reader.cancel(); } catch {}
                  chunks.length = 0;
                  throw new Error('FILE_TOO_LARGE_FOR_IOS_RAM');
                }
                const pct = totalBytes > 0 ? Math.min(98, 35 + (received / totalBytes) * 63) : 65;
                const meta = totalBytes > 0
                  ? `${S.formatBytes(received)} de ${S.formatBytes(totalBytes)}`
                  : S.formatBytes(received);
                setProgress(pct, 'Baixando mídia...', meta);
              }
            }
          } finally {
            reader.releaseLock();
          }

          if (state.aborted) throw new Error('Cancelado');
          const mime = mediaRes.headers.get('content-type') || (state.mode === 'audio' ? 'audio/mpeg' : 'video/mp4');
          const blob = new Blob(chunks, { type: mime });
          chunks.length = 0;
          revokeLastObjectUrl();
          const objectUrl = URL.createObjectURL(blob);
          state.lastObjectUrl = objectUrl;
          blobSaved = true;

          state.busy = false;
          state.abortController = null;
          el.cancelBtn.classList.add('hidden');
          renderQualityChoices();
          renderAudioFormatChoices();
          syncStartButton();

          setDownloadLink(objectUrl, result.filename);
          updateShareButton(blob, result.filename);
          if (!isIOSDevice) {
            S.triggerDownload(objectUrl, result.filename);
          }
          setProgress(100, 'Download concluído', S.formatBytes(blob.size), true);
          S.setAlert(
            el.alertBox,
            'success',
            isIOSDevice
              ? `Pronto (${S.formatBytes(blob.size)})! Toque em "Salvar no iPhone / iPad" para guardar em Fotos/Arquivos, ou em "Baixar arquivo".`
              : `Pronto! ${result.filename} salvo (${S.formatBytes(blob.size)}).`
          );
        }
      }
    } catch (err) {
      if (state.aborted || (err && err.name === 'AbortError')) throw new Error('Cancelado');
    }

    if (!blobSaved) {
      state.busy = false;
      state.abortController = null;
      el.cancelBtn.classList.add('hidden');
      renderQualityChoices();
      renderAudioFormatChoices();
      syncStartButton();
      setDownloadLink(result.url, result.filename, { external: true });
      setProgress(100, 'Link pronto para download', result.filename, true);
      S.setAlert(
        el.alertBox,
        'success',
        isIOSDevice
          ? 'Link direto pronto! Toque em "Abrir vídeo para salvar" e depois use o botão de compartilhar do Safari para salvar.'
          : 'Link pronto pela API remota! Clique em "Abrir vídeo direto" para baixar o arquivo.'
      );
    }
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

    state.thumbRetryDone = false;
    const isProxiedThumb = info.thumbnailUrl && /^\/api\/(?:remote-)?download\/thumb\/[a-f0-9]{16,64}$/i.test(info.thumbnailUrl);
    const isTwimgThumb = info.thumbnailUrl && isSafeTwimgUrl(info.thumbnailUrl, 'pbs.twimg.com');
    if (isProxiedThumb || isTwimgThumb) {
      const thumbSrc = isProxiedThumb
        ? (info.thumbnailUrl.startsWith('/api/remote-download/') ? info.thumbnailUrl : apiEndpoint(info.thumbnailUrl))
        : info.thumbnailUrl;
      if (isTwimgThumb) {
        el.thumbImg.removeAttribute('crossorigin');
      } else {
        el.thumbImg.setAttribute('crossorigin', 'anonymous');
      }
      el.thumbImg.src = thumbSrc;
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
    if (el.shareBtn) el.shareBtn.classList.add('hidden');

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

      if (isCobaltMode()) {
        // Cobalt endpoints resolve directly during download; expose ready preview immediately.
        data = {
          source: 'cobalt',
          url: raw,
          platform: detected.id,
          platformLabel: detected.label,
          title: `Mídia ${detected.label} pronta`,
          author: 'API remota Cobalt',
          durationSec: 0,
          thumbnailUrl: null,
          hasMultipleItems: false,
          isLive: false,
          qualities: ['2160', '1440', '1080', '720', '480', '360']
        };
      } else {
        let res = await fetch(apiEndpoint('/api/download/probe'), {
          method: 'POST',
          headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ url: raw })
        });
        let parsed = await S.readJsonSafe(res);
        // If running on static hosting (no Node.js proxy), switch directly to the default Render API
        if (state.backendMode === 'default-remote' && isMissingProxyResponse(res, parsed)) {
          state.backendMode = 'default-direct';
          updateQueueSpecs({});
          res = await fetch(apiEndpoint('/api/download/probe'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: raw })
          });
          parsed = await S.readJsonSafe(res);
        }
        if (!res.ok || !parsed.data) {
          throw new Error(extractApiError(parsed, res, 'Não foi possível analisar este link.'));
        }
        data = unwrapApiData(parsed.data);
        if (data && typeof data === 'object') {
          updateQueueSpecs(data);
        }
      }

      state.probed = data;
      showPreview(data);
      el.urlInput.value = '';
      updatePlatformIndicators();
      if (!data.isLive) {
        let msg = 'Link analisado! Escolha a qualidade e clique para baixar.';
        if (data.source === 'static-twitter') {
          msg = 'Vídeo do X encontrado direto no navegador! Escolha a qualidade e clique em baixar.';
        } else if (data.source === 'cobalt') {
          msg = 'API remota conectada! Escolha a qualidade e clique em baixar.';
        }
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
        const res = await fetch(apiEndpoint(`/api/download/jobs/${jobId}`), {
          headers: buildApiHeaders()
        });
        const parsed = await S.readJsonSafe(res);
        if (!res.ok || !parsed.data) {
          throw new Error(extractApiError(parsed, res, 'Erro ao consultar progresso do download.'));
        }
        const job = unwrapApiData(parsed.data);
        updateQueueSpecs(job);
        const jobStatus = String(job.status || '').toLowerCase();
        if (jobStatus === 'completed' || jobStatus === 'done') {
          state.busy = false;
          state.jobId = null;
          el.cancelBtn.classList.add('hidden');
          renderQualityChoices();
          renderAudioFormatChoices();
          syncStartButton();

          if (job.downloadUrl && /^\/api\/(?:remote-)?download\/jobs\/(?:q-)?[a-zA-Z0-9-]{8,64}\/file$/.test(job.downloadUrl)) {
            revokeLastObjectUrl();
            const fullUrl = job.downloadUrl.startsWith('/api/remote-download/') ? job.downloadUrl : apiEndpoint(job.downloadUrl);
            const isDirectCrossOrigin = state.backendMode === 'remote-timeslice' || state.backendMode === 'default-direct';
            setDownloadLink(fullUrl, job.downloadName || 'video', {
              external: isDirectCrossOrigin && isIOSDevice
            });
          }
          setProgress(100, 'Download concluído', S.formatBytes(job.outputSize), true);
          S.setAlert(
            el.alertBox,
            'success',
            isIOSDevice && (state.backendMode === 'remote-timeslice' || state.backendMode === 'default-direct')
              ? `Arquivo pronto (${S.formatBytes(job.outputSize)})! Toque em "Abrir vídeo para salvar" e use o menu de compartilhamento do Safari.`
              : `Arquivo pronto! Clique em "Baixar arquivo" para salvar ${job.downloadName || ''}.`
          );
          return;
        }
        if (jobStatus === 'error' || jobStatus === 'failed') {
          const errMsg = typeof job.error === 'string' ? job.error : (job.error && job.error.message);
          throw new Error(friendlyRemoteError(errMsg) || 'Falha ao baixar o vídeo.');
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

    if (isIOSDevice) {
      throw new Error('No iPhone / iPad, o navegador tem limite de memória para converter MP3/M4A/OPUS localmente. Use WAV ou baixe o MP4.');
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
      updateShareButton(null, '');
      setProgress(100, 'Link direto pronto', 'Abrir MP4 na qualidade escolhida', true);
      if (state.mode === 'audio') {
        S.setAlert(
          el.alertBox,
          'info',
          `O X bloqueou a leitura automática para extrair o áudio (${reason}). Toque em "${isIOSDevice ? 'Abrir vídeo para salvar' : 'Abrir vídeo direto'}" para salvar o MP4 e depois converta na aba Áudio.`
        );
      } else {
        S.setAlert(
          el.alertBox,
          'success',
          isIOSDevice
            ? `Link direto do MP4 pronto (${reason})! Toque em "Abrir vídeo para salvar" e use Compartilhar → Salvar vídeo no iOS.`
            : `O X bloqueou o download automático (${reason}), mas o link direto está pronto! Clique em "Abrir vídeo direto" para abrir e salvar o MP4.`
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
    updateShareButton(outputBlob, fileName);
    if (!isIOSDevice) {
      S.triggerDownload(objectUrl, fileName);
    }
    setProgress(100, 'Download concluído', S.formatBytes(outputBlob.size), true);
    S.setAlert(
      el.alertBox,
      'success',
      isIOSDevice
        ? `Pronto (${S.formatBytes(outputBlob.size)})! Toque em "Salvar no iPhone / iPad" para guardar direto no app Fotos ou Arquivos.`
        : `Pronto! ${fileName} salvo (${S.formatBytes(outputBlob.size)}).`
    );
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
    if (el.shareBtn) el.shareBtn.classList.add('hidden');
    state.busy = true;
    state.aborted = false;
    el.cancelBtn.classList.remove('hidden');
    renderQualityChoices();
    renderAudioFormatChoices();
    syncStartButton();
    setProgress(1, `Preparando download (${detected.label})...`);

    try {
      if (isCobaltMode()) {
        await downloadViaCobalt(raw);
        return;
      }

      const jobPayload = {
        url: raw,
        title: state.probed ? state.probed.title : '',
        mode: state.mode,
        // Live Render API crashes yt-dlp with "SyntaxError: Invalid filter specification 'height<=best'"
        quality: (state.quality === 'best' || !/^\d{3,4}$/.test(String(state.quality || ''))) ? '2160' : String(state.quality),
        container: el.containerSelect.value,
        audioFormat: state.audioFormat,
        audioBitrate: el.audioBitrate.value
      };
      let res = await fetch(apiEndpoint('/api/download/jobs'), {
        method: 'POST',
        headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(jobPayload)
      });
      let parsed = await S.readJsonSafe(res);
      if (state.backendMode === 'default-remote' && isMissingProxyResponse(res, parsed)) {
        state.backendMode = 'default-direct';
        updateQueueSpecs({});
        res = await fetch(apiEndpoint('/api/download/jobs'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(jobPayload)
        });
        parsed = await S.readJsonSafe(res);
      }
      const jobData = unwrapApiData(parsed.data);
      const resolvedId = jobData && (jobData.jobId || jobData.id);
      if (!res.ok || !resolvedId) {
        throw new Error(extractApiError(parsed, res, 'Não foi possível iniciar o download.'));
      }
      updateQueueSpecs(jobData);
      state.jobId = resolvedId;
      el.urlInput.value = '';
      updatePlatformIndicators();
      if (jobData.queuePosition > 0 && String(resolvedId).startsWith('q-')) {
        setProgress(0, jobData.stage || `Na fila compartilhada (#${jobData.queuePosition})`, 'Até 5 pessoas por vez · conecte sua própria API abaixo para não pegar fila.');
      }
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
    if (state.jobId && hasServerBackend()) {
      try {
        await fetch(apiEndpoint(`/api/download/jobs/${state.jobId}`), {
          method: 'DELETE',
          headers: buildApiHeaders()
        });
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

  async function handleConnectRemoteApi() {
    const rawUrl = el.apiUrlInput ? el.apiUrlInput.value.trim() : '';
    const prefType = el.apiTypeSelect ? el.apiTypeSelect.value : 'auto';
    const apiKey = el.apiKeyInput ? el.apiKeyInput.value.trim() : '';
    S.clearAlert(el.alertBox);

    if (!rawUrl) {
      S.setAlert(el.alertBox, 'error', 'Informe a URL HTTPS da API remota.');
      return;
    }

    if (el.apiSaveBtn) {
      el.apiSaveBtn.disabled = true;
      el.apiSaveBtn.textContent = 'Testando...';
    }

    try {
      const result = await probeRemoteApiConfig(rawUrl, prefType, apiKey);
      if (!result.ok) {
        S.setAlert(el.alertBox, 'error', result.error || 'Falha ao conectar à API remota.');
        if (el.apiStatus) el.apiStatus.textContent = 'Falha na conexão';
        return;
      }

      state.remoteApi = {
        url: result.url,
        type: prefType === 'auto' ? result.type : prefType,
        key: apiKey
      };
      state.backendMode = result.mode;
      saveRemoteApiConfig(state.remoteApi);
      syncRemoteApiInputs();

      const label = result.mode === 'remote-cobalt'
        ? 'API própria (Cobalt · sem fila)'
        : 'API própria (sem fila)';
      applyRemoteStatusUI({
        connected: true,
        label,
        note: result.mode === 'remote-cobalt'
          ? 'API própria Cobalt conectada: downloads diretos sem entrar na fila compartilhada.'
          : 'Sua API remota própria está ativa: downloads diretos sem entrar na fila compartilhada.'
      });
      S.setAlert(el.alertBox, 'success', `API própria conectada (${label})! Agora você baixa sem fila.`);
    } finally {
      if (el.apiSaveBtn) {
        el.apiSaveBtn.disabled = false;
        el.apiSaveBtn.textContent = 'Usar minha API';
      }
    }
  }

  function handleClearRemoteApi() {
    state.remoteApi = { url: '', type: 'auto', key: '' };
    saveRemoteApiConfig(null);
    syncRemoteApiInputs();
    state.backendMode = 'default-remote';
    applyRemoteStatusUI({
      connected: true,
      label: 'Usando API padrão',
      note: 'Usando a API remota padrão com fila compartilhada de até 5 pessoas por vez.'
    });
    void refreshDefaultQueueCapabilities();
    S.setAlert(el.alertBox, 'info', 'Voltando para a API remota padrão (fila compartilhada de até 5 pessoas por vez).');
  }

  function startQueueTicker() {
    if (state.queueTimer) return;
    state.queueTimer = setInterval(async () => {
      if (state.backendMode !== 'default-remote') return;
      try {
        const res = await fetch('/api/remote-download/queue-status', {
          cache: 'no-store',
          headers: buildApiHeaders()
        });
        if (!res.ok) return;
        const parsed = await S.readJsonSafe(res);
        if (parsed.data) updateQueueSpecs(parsed.data);
      } catch {
        // Ignore transient polling error
      }
    }, 12000);
  }

  async function refreshDefaultQueueCapabilities() {
    state.backendMode = 'default-remote';
    applyRemoteStatusUI({
      connected: true,
      label: 'Usando API padrão',
      note: 'Usando a API remota padrão (Render) com fila compartilhada de até 5 pessoas por vez. Quer baixar sem fila? Conecte sua própria API abaixo.'
    });
    startQueueTicker();
    try {
      const res = await fetch('/api/remote-download/capabilities', {
        cache: 'no-store',
        headers: buildApiHeaders()
      });
      const parsed = await S.readJsonSafe(res);
      if (res.ok && parsed.data && typeof parsed.data === 'object' && Array.isArray(parsed.data.platforms)) {
        updateQueueSpecs(parsed.data);
        if (parsed.data.waking) {
          el.engineNote.textContent = 'A API padrão no Render está acordando (pode levar ~30s na primeira requisição). Se preferir sem fila e dedicada, conecte sua própria API abaixo.';
        } else if (parsed.data.cookiesConfigured) {
          el.engineNote.textContent = 'API padrão online com cookies configurados e fila de até 5 pessoas por vez.';
        }
        return;
      }
      if (isMissingProxyResponse(res, parsed)) {
        // Static host without Node.js proxy: talk directly to the default Render API
        state.backendMode = 'default-direct';
        updateQueueSpecs({});
        el.engineNote.textContent = 'Conectado diretamente à API padrão no Render. Quer baixar sem fila? Conecte sua própria API abaixo.';
      }
    } catch {
      // Keep default-remote on transient network errors when served behind a Node proxy
    }
  }

  async function trySavedOrQueryRemoteApi() {
    const params = new URLSearchParams(window.location.search);
    const queryApi = params.get('api');
    const saved = readSavedRemoteApi();
    const candidate = queryApi
      ? { url: queryApi, type: 'auto', key: '' }
      : saved;

    if (!candidate || !candidate.url) {
      await refreshDefaultQueueCapabilities();
      return;
    }

    state.remoteApi = candidate;
    syncRemoteApiInputs();
    if (el.apiStatus) el.apiStatus.textContent = 'Conectando API própria...';

    const result = await probeRemoteApiConfig(candidate.url, candidate.type, candidate.key);
    if (result.ok) {
      state.remoteApi = {
        url: result.url,
        type: candidate.type === 'auto' ? result.type : candidate.type,
        key: candidate.key || ''
      };
      state.backendMode = result.mode;
      saveRemoteApiConfig(state.remoteApi);
      syncRemoteApiInputs();
      const label = result.mode === 'remote-cobalt' ? 'API própria (Cobalt · sem fila)' : 'API própria (sem fila)';
      applyRemoteStatusUI({
        connected: true,
        label,
        note: result.mode === 'remote-cobalt'
          ? 'API própria Cobalt conectada: downloads diretos sem fila compartilhada.'
          : 'Sua API remota própria está ativa: downloads diretos sem fila compartilhada.'
      });
    } else {
      state.remoteApi = { url: '', type: 'auto', key: '' };
      syncRemoteApiInputs();
      await refreshDefaultQueueCapabilities();
      if (el.apiStatus) el.apiStatus.textContent = 'API própria falhou — usando padrão';
    }
  }

  async function loadCapabilities() {
    await trySavedOrQueryRemoteApi();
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

  if (el.shareBtn) {
    el.shareBtn.addEventListener('click', async () => {
      if (!state.lastBlob || !navigator.share) return;
      try {
        const file = new File([state.lastBlob], state.lastFilename || 'video.mp4', {
          type: state.lastBlob.type || 'video/mp4'
        });
        await navigator.share({ files: [file], title: state.lastFilename || 'TimeSlice' });
      } catch (err) {
        if (err && err.name !== 'AbortError') {
          S.setAlert(el.alertBox, 'info', 'Use o botão "Baixar arquivo" para salvar manualmente.');
        }
      }
    });
  }

  if (el.apiSaveBtn) el.apiSaveBtn.addEventListener('click', handleConnectRemoteApi);
  if (el.apiClearBtn) el.apiClearBtn.addEventListener('click', handleClearRemoteApi);
  if (el.apiUrlInput) {
    el.apiUrlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleConnectRemoteApi();
      }
    });
  }

  el.probeBtn.addEventListener('click', probeCurrentUrl);
  el.clearBtn.addEventListener('click', () => clearPreview({ clearInput: true }));
  el.modeVideoBtn.addEventListener('click', () => setMode('video'));
  el.modeAudioBtn.addEventListener('click', () => setMode('audio'));
  el.containerSelect.addEventListener('change', updateOutputSummary);
  el.audioBitrate.addEventListener('change', updateOutputSummary);
  el.startBtn.addEventListener('click', startDownload);
  el.cancelBtn.addEventListener('click', cancelDownload);

  el.thumbImg.addEventListener('error', () => {
    if (!state.thumbRetryDone && el.thumbImg.hasAttribute('crossorigin')) {
      state.thumbRetryDone = true;
      const src = el.thumbImg.src;
      el.thumbImg.removeAttribute('crossorigin');
      el.thumbImg.src = src;
      return;
    }
    el.thumbImg.classList.add('hidden');
    el.thumbPlaceholder.classList.remove('hidden');
  });

  renderQualityChoices();
  renderAudioFormatChoices();
  updateOutputSummary();
  updatePlatformIndicators();
  loadCapabilities();
};
