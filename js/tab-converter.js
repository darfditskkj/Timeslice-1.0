window.initConverterTab = function initConverterTab() {
  const S = window.StudioShared;
  const FORMATS = {
    video: [
      { id: 'mp4', label: 'MP4', category: 'video', desc: 'H.264 + AAC · máxima compatibilidade em qualquer aparelho' },
      { id: 'mkv', label: 'MKV', category: 'video', desc: 'H.264 ou H.265 + AAC · contêiner moderno e flexível' },
      { id: 'webm', label: 'WEBM', category: 'video', desc: 'VP9 + Opus · otimizado para web' },
      { id: 'mov', label: 'MOV', category: 'video', desc: 'H.264 + AAC · QuickTime / macOS / iOS' },
      { id: 'avi', label: 'AVI', category: 'video', desc: 'MPEG-4 + MP3 · players legados' },
      { id: 'flv', label: 'FLV', category: 'video', desc: 'Flash Video + AAC' },
      { id: 'wmv', label: 'WMV', category: 'video', desc: 'Windows Media Video 8 + WMA' },
      { id: 'ogv', label: 'OGV', category: 'video', desc: 'Theora + Vorbis · código aberto' },
      { id: 'gif', label: 'GIF', category: 'animated', desc: 'Animação em loop (até 720p, paleta de 128 cores)' },
      { id: 'webp', label: 'WEBP', category: 'animated', desc: 'WebP animado em loop' },
      { id: 'apng', label: 'APNG', category: 'animated', desc: 'PNG animado sem perdas' },
      { id: 'mp3', label: 'MP3', category: 'audio', desc: 'Extrai áudio em MP3 (LAME)' },
      { id: 'aac', label: 'AAC', category: 'audio', desc: 'Extrai áudio em AAC (.m4a)' },
      { id: 'wav', label: 'WAV', category: 'audio', desc: 'Extrai áudio PCM sem perdas' },
      { id: 'flac', label: 'FLAC', category: 'audio', desc: 'Extrai áudio FLAC sem perdas' },
      { id: 'ogg', label: 'OGG', category: 'audio', desc: 'Extrai áudio Vorbis' },
      { id: 'opus', label: 'OPUS', category: 'audio', desc: 'Extrai áudio Opus de alta eficiência' }
    ],
    image: [
      { id: 'webp', label: 'WEBP', desc: 'Compacto para web com alta fidelidade', supportsQuality: true, supportsTransparency: true },
      { id: 'png', label: 'PNG', desc: 'Sem perdas com transparência', supportsQuality: false, supportsTransparency: true },
      { id: 'jpg', label: 'JPG', desc: 'Universal para fotos (sem transparência)', supportsQuality: true, supportsTransparency: false },
      { id: 'avif', label: 'AVIF', desc: 'Compressão moderna', supportsQuality: true, supportsTransparency: true },
      { id: 'heic', label: 'HEIC', desc: 'Alta eficiência (iOS/macOS)', supportsQuality: true, supportsTransparency: true },
      { id: 'gif', label: 'GIF', desc: 'Animações simples', supportsQuality: false, supportsTransparency: true },
      { id: 'bmp', label: 'BMP', desc: 'Bitmap sem compressão', supportsQuality: false, supportsTransparency: false },
      { id: 'tiff', label: 'TIFF', desc: 'Arquivo e impressão', supportsQuality: true, supportsTransparency: true },
      { id: 'ico', label: 'ICO', desc: 'Ícone Windows (16 a 256 px)', supportsQuality: false, supportsTransparency: true },
      { id: 'jp2', label: 'JP2', desc: 'JPEG 2000', supportsQuality: true, supportsTransparency: true },
      { id: 'tga', label: 'TGA', desc: 'Texturas gráficas', supportsQuality: false, supportsTransparency: true },
      { id: 'ppm', label: 'PPM', desc: 'RGB portátil bruto', supportsQuality: false, supportsTransparency: false }
    ]
  };

  const dropzone = document.getElementById('cv-dropzone');
  const fileInput = document.getElementById('cv-file-input');
  const pickVideoBtn = document.getElementById('cv-pick-video-btn');
  const pickImageBtn = document.getElementById('cv-pick-image-btn');
  const videoPicker = document.getElementById('cv-video-picker');
  const imagePicker = document.getElementById('cv-image-picker');
  const dropTitle = document.getElementById('cv-drop-title');
  const dropSub = document.getElementById('cv-drop-sub');
  const detectedBar = document.getElementById('cv-detected-bar');
  const previewBox = document.getElementById('cv-preview-box');
  const detectedKind = document.getElementById('cv-detected-kind');
  const fileNameEl = document.getElementById('cv-file-name');
  const fileDetailsEl = document.getElementById('cv-file-details');
  const clearBtn = document.getElementById('cv-clear-btn');

  const tabVideoBtn = document.getElementById('cv-tab-video');
  const tabImageBtn = document.getElementById('cv-tab-image');
  const formatGrid = document.getElementById('cv-format-grid');
  const formatDesc = document.getElementById('cv-format-desc');

  const videoOptions = document.getElementById('cv-video-options');
  const imageOptions = document.getElementById('cv-image-options');
  const videoRes = document.getElementById('cv-video-res');
  const videoFps = document.getElementById('cv-video-fps');
  const videoCrf = document.getElementById('cv-video-crf');
  const videoCrfVal = document.getElementById('cv-video-crf-val');
  const videoSpeed = document.getElementById('cv-video-speed');
  const videoAudioBr = document.getElementById('cv-video-audio-br');
  const videoCodecField = document.getElementById('cv-video-codec-field');
  const videoCodec = document.getElementById('cv-video-codec');
  const videoMute = document.getElementById('cv-video-mute');
  const videoNote = document.getElementById('cv-video-note');

  const imgResize = document.getElementById('cv-img-resize');
  const imgQuality = document.getElementById('cv-img-quality');
  const imgQualityVal = document.getElementById('cv-img-quality-val');
  const imgAutofit = document.getElementById('cv-img-autofit');
  const imgStripMeta = document.getElementById('cv-img-strip-meta');
  const imgNote = document.getElementById('cv-img-note');

  const startBtn = document.getElementById('cv-start-btn');
  const cancelBtn = document.getElementById('cv-cancel-btn');
  const downloadBtn = document.getElementById('cv-download-btn');
  const statusPanel = document.getElementById('cv-status-panel');
  const statusTitle = document.getElementById('cv-status-title');
  const statusPct = document.getElementById('cv-status-pct');
  const progressBar = document.getElementById('cv-progress-bar');
  const statusMeta = document.getElementById('cv-status-meta');
  const alertBox = document.getElementById('cv-alert');

  const engineSelect = document.getElementById('cv-engine');
  const engineNote = document.getElementById('cv-engine-note');
  const engineInfo = document.getElementById('cv-engine-info');
  const queueInfo = document.getElementById('cv-queue-info');
  const diskInfo = document.getElementById('cv-disk-info');

  const state = {
    mode: 'video',
    selectedFormat: { video: 'mp4', image: 'webp' },
    file: null,
    previewUrl: null,
    outputUrl: null,
    jobId: null,
    pollTimer: null,
    aborted: false,
    busy: false,
    chunkSize: 1024 * 1024,
    serverAvailable: false,
    engineMode: 'auto'
  };

  try {
    const savedEngine = localStorage.getItem('timeslice.converter.engine.v1');
    if (savedEngine === 'auto' || savedEngine === 'device' || savedEngine === 'server') {
      state.engineMode = savedEngine;
    }
  } catch {}
  if (engineSelect) {
    engineSelect.value = state.engineMode;
  }

  function updateEngineNote() {
    if (!engineNote) return;
    const DC = window.DeviceConverter;
    const capText = DC ? DC.getCapabilitySummary() : 'CPU/GPU local';
    if (state.engineMode === 'device') {
      engineNote.textContent = `Execução 100% no seu aparelho (${capText}). Nenhum arquivo é enviado ao servidor.`;
    } else if (state.engineMode === 'server') {
      engineNote.textContent = 'Execução direta no servidor Node.js (FFmpeg / ImageMagick) com todos os 29 formatos.';
    } else {
      engineNote.textContent = `Prioriza sua GPU/CPU (${capText}) e usa o servidor automaticamente se algum formato não for suportado pelo navegador.`;
    }
  }

  function updateProgress(pct, title, meta = '', done = false) {
    const safe = Math.max(0, Math.min(100, Math.round(pct)));
    statusPanel.classList.add('visible');
    statusTitle.textContent = title;
    statusPct.textContent = `${safe}%`;
    progressBar.style.width = `${safe}%`;
    progressBar.classList.toggle('done', done);
    statusMeta.textContent = meta;
  }

  function renderFormats() {
    formatGrid.replaceChildren();
    const list = FORMATS[state.mode];
    const activeId = state.selectedFormat[state.mode];
    for (const fmt of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-btn' + (fmt.id === activeId ? ' active' : '');
      btn.textContent = fmt.label;
      btn.disabled = state.busy;
      btn.addEventListener('click', () => {
        state.selectedFormat[state.mode] = fmt.id;
        renderFormats();
        syncOptions();
      });
      formatGrid.appendChild(btn);
    }
    const chosen = list.find((f) => f.id === activeId);
    formatDesc.textContent = chosen ? chosen.desc : '';
  }

  function syncOptions() {
    const isVideo = state.mode === 'video';
    tabVideoBtn.classList.toggle('active', isVideo);
    tabImageBtn.classList.toggle('active', !isVideo);
    videoOptions.classList.toggle('hidden', !isVideo);
    imageOptions.classList.toggle('hidden', isVideo);

    if (isVideo) {
      const fmtId = state.selectedFormat.video;
      const fmtObj = FORMATS.video.find((f) => f.id === fmtId);
      videoCodecField.classList.toggle('hidden', fmtId !== 'mkv');
      if (fmtId === 'gif') {
        videoNote.textContent = 'GIF gera saída em até 720p com paleta de 128 cores e loop infinito.';
        videoNote.classList.remove('hidden');
      } else if (fmtObj && fmtObj.category === 'audio') {
        videoNote.textContent = 'Apenas a trilha de áudio será extraída. Dica: use a aba Áudio para visualizar a onda sonora e cortar.';
        videoNote.classList.remove('hidden');
      } else {
        videoNote.classList.add('hidden');
      }
      startBtn.textContent = state.file ? `Converter para ${fmtId.toUpperCase()}` : 'Selecione um arquivo';
    } else {
      const fmtId = state.selectedFormat.image;
      const fmtObj = FORMATS.image.find((f) => f.id === fmtId);
      if (fmtId === 'ico') {
        imgNote.textContent = 'ICO gera ícone multi-resolução automático (16 a 256 px).';
        imgNote.classList.remove('hidden');
      } else if (fmtObj && !fmtObj.supportsTransparency) {
        imgNote.textContent = 'Este formato não preserva transparência; áreas transparentes receberão fundo preto.';
        imgNote.classList.remove('hidden');
      } else {
        imgNote.classList.add('hidden');
      }
      startBtn.textContent = state.file ? `Converter para ${fmtId.toUpperCase()}` : 'Selecione um arquivo';
    }
    videoCrfVal.textContent = videoCrf.value;
    imgQualityVal.textContent = `${imgQuality.value}%`;
  }

  function clearFile() {
    if (state.pollTimer) { clearTimeout(state.pollTimer); state.pollTimer = null; }
    if (state.previewUrl) { URL.revokeObjectURL(state.previewUrl); state.previewUrl = null; }
    if (state.outputUrl) { URL.revokeObjectURL(state.outputUrl); state.outputUrl = null; }
    state.file = null;
    fileInput.value = '';
    previewBox.replaceChildren();
    detectedBar.classList.remove('visible');
    dropzone.classList.remove('compact');
    dropTitle.textContent = 'Clique ou arraste um vídeo ou imagem';
    dropSub.textContent = 'Vídeo até 5 GB (3 h) · imagem até 400 MB (4K) · detecção automática';
    downloadBtn.classList.add('hidden');
    statusPanel.classList.remove('visible');
    S.clearAlert(alertBox);
    startBtn.disabled = true;
    syncOptions();
  }

  async function handleFile(file) {
    if (!file) return;
    clearFile();
    state.file = file;
    const detected = await S.detectMediaType(file);
    if (detected.kind === 'audio') {
      S.setAlert(alertBox, 'info', 'Arquivo de áudio detectado! Você pode convertê-lo com visualizador de onda sonora na aba Áudio.');
      startBtn.disabled = true;
      return;
    }
    state.mode = detected.kind === 'image' ? 'image' : 'video';
    dropzone.classList.add('compact');
    dropTitle.textContent = 'Trocar arquivo';
    dropSub.textContent = `${file.name} (${S.formatBytes(file.size)})`;
    detectedKind.textContent = state.mode === 'image'
      ? `Imagem detectada · ${detected.fmt.toUpperCase()}`
      : `Vídeo detectado · ${detected.fmt.toUpperCase()}`;
    fileNameEl.textContent = file.name;
    fileDetailsEl.textContent = S.formatBytes(file.size);
    detectedBar.classList.add('visible');

    state.previewUrl = URL.createObjectURL(file);
    if (state.mode === 'image') {
      const img = document.createElement('img');
      img.alt = 'Prévia da imagem';
      img.src = state.previewUrl;
      img.onload = () => {
        if (state.file === file) {
          fileDetailsEl.textContent = `${S.formatBytes(file.size)} · ${img.naturalWidth}×${img.naturalHeight} px`;
        }
      };
      previewBox.appendChild(img);
    } else {
      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.preload = 'metadata';
      v.src = state.previewUrl;
      v.onloadedmetadata = () => {
        if (state.file !== file) return;
        const parts = [S.formatBytes(file.size)];
        if (v.videoWidth && v.videoHeight) parts.push(`${v.videoWidth}×${v.videoHeight}`);
        if (Number.isFinite(v.duration) && v.duration > 0) parts.push(S.formatDuration(v.duration));
        fileDetailsEl.textContent = parts.join(' · ');
      };
      previewBox.appendChild(v);
    }

    renderFormats();
    syncOptions();
    startBtn.disabled = false;
  }

  function collectOptions() {
    if (state.mode === 'video') {
      return {
        resolution: videoRes.value,
        fps: videoFps.value,
        crf: Number(videoCrf.value),
        speed: videoSpeed.value,
        audioBitrate: videoAudioBr.value,
        codec: videoCodec.value,
        mute: videoMute.checked
      };
    }
    return {
      resize: imgResize.value,
      quality: Number(imgQuality.value),
      autoFit4k: imgAutofit.checked,
      stripMetadata: imgStripMeta.checked
    };
  }

  async function runLocalFallback() {
    const targetFormat = state.selectedFormat[state.mode];
    const opts = collectOptions();
    if (state.mode === 'image') {
      updateProgress(30, 'Convertendo imagem localmente...');
      const img = await new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => reject(new Error('O navegador não conseguiu abrir esta imagem.'));
        im.src = state.previewUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (targetFormat === 'jpg' || targetFormat === 'bmp') {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0);
      const q = opts.quality / 100;
      let blob;
      if (targetFormat === 'png') blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
      else if (targetFormat === 'jpg') blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', q));
      else if (targetFormat === 'webp') blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', q));
      else if (targetFormat === 'bmp') blob = S.encodeBmpFromImageData(ctx.getImageData(0, 0, canvas.width, canvas.height));
      else if (targetFormat === 'ico') {
        const side = Math.min(256, Math.max(canvas.width, canvas.height));
        const sq = document.createElement('canvas');
        sq.width = side; sq.height = side;
        const sqCtx = sq.getContext('2d');
        const ratio = Math.min(side / canvas.width, side / canvas.height);
        const dw = Math.max(1, Math.round(canvas.width * ratio));
        const dh = Math.max(1, Math.round(canvas.height * ratio));
        sqCtx.drawImage(canvas, Math.round((side - dw) / 2), Math.round((side - dh) / 2), dw, dh);
        const pngBlob = await new Promise((r) => sq.toBlob(r, 'image/png'));
        blob = S.encodeIcoFromPngBytes(new Uint8Array(await pngBlob.arrayBuffer()), side);
      } else {
        throw new Error(`O formato ${targetFormat.toUpperCase()} requer o servidor Node.js.`);
      }
      state.outputUrl = URL.createObjectURL(blob);
      const outName = `${S.sanitizeStem(state.file.name)}_convertido.${targetFormat}`;
      downloadBtn.href = state.outputUrl;
      downloadBtn.download = outName;
      downloadBtn.classList.remove('hidden');
      updateProgress(100, 'Conversão concluída (local)', S.formatBytes(blob.size), true);
      S.setAlert(alertBox, 'success', 'Imagem convertida localmente no navegador.');
      return;
    }

    const { ffmpeg, fetchFile } = await S.ensureFFmpeg((msg) => updateProgress(10, msg));
    ffmpeg.setProgress(({ ratio }) => {
      if (Number.isFinite(ratio)) updateProgress(Math.min(99, Math.max(12, Math.round(ratio * 100))), 'Convertendo localmente...');
    });
    const outExt = targetFormat === 'aac' ? 'm4a' : targetFormat;
    const outMimeMap = {
      mp4: 'video/mp4',
      mov: 'video/quicktime',
      mkv: 'video/x-matroska',
      webm: 'video/webm',
      avi: 'video/x-msvideo',
      mp3: 'audio/mpeg',
      aac: 'audio/mp4',
      wav: 'audio/wav',
      flac: 'audio/flac',
      ogg: 'audio/ogg',
      opus: 'audio/ogg'
    };
    ffmpeg.FS('writeFile', 'cv_in.bin', await fetchFile(state.file));
    const args = ['-i', 'cv_in.bin'];
    if (['mp3', 'aac', 'wav', 'flac', 'ogg', 'opus'].includes(targetFormat)) {
      args.push('-map', '0:a:0?', '-vn', '-dn', '-sn');
      if (targetFormat === 'wav') args.push('-c:a', 'pcm_s16le');
      else if (targetFormat === 'flac') args.push('-c:a', 'flac');
      else if (targetFormat === 'mp3') args.push('-c:a', 'libmp3lame', '-b:a', opts.audioBitrate);
      else if (targetFormat === 'ogg') args.push('-c:a', 'libvorbis', '-b:a', opts.audioBitrate);
      else if (targetFormat === 'opus') args.push('-c:a', 'libopus', '-b:a', opts.audioBitrate);
      else args.push('-c:a', 'aac', '-profile:a', 'aac_low', '-ar', '48000', '-b:a', opts.audioBitrate, '-movflags', '+faststart');
    } else {
      args.push('-map', '0:v:0');
      if (!opts.mute) args.push('-map', '0:a:0?');
      args.push(
        '-dn', '-sn',
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1,format=yuv420p',
        '-vsync', 'cfr',
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-crf', String(opts.crf),
        '-profile:v', 'high',
        '-level:v', '4.2',
        '-pix_fmt', 'yuv420p',
        '-tag:v', 'avc1',
        '-colorspace', 'bt709',
        '-color_primaries', 'bt709',
        '-color_trc', 'bt709',
        '-color_range', 'tv',
        '-video_track_timescale', '90000',
        '-movflags', '+faststart'
      );
      args.push(...(opts.mute ? ['-an'] : ['-c:a', 'aac', '-profile:a', 'aac_low', '-ar', '48000', '-ac', '2', '-b:a', opts.audioBitrate]));
    }
    args.push(`cv_out.${outExt}`);
    try {
      await ffmpeg.run(...args);
      const data = ffmpeg.FS('readFile', `cv_out.${outExt}`);
      const blob = new Blob([data], { type: outMimeMap[targetFormat] || 'application/octet-stream' });
      state.outputUrl = URL.createObjectURL(blob);
      const outName = `${S.sanitizeStem(state.file.name)}_convertido.${outExt}`;
      downloadBtn.href = state.outputUrl;
      downloadBtn.download = outName;
      downloadBtn.classList.remove('hidden');
      updateProgress(100, 'Conversão concluída (local)', S.formatBytes(blob.size), true);
      S.setAlert(alertBox, 'success', 'Arquivo convertido localmente no navegador.');
    } finally {
      try { ffmpeg.FS('unlink', 'cv_in.bin'); } catch {}
      try { ffmpeg.FS('unlink', `cv_out.${outExt}`); } catch {}
    }
  }

  function formatConversionSummary(job) {
    const mi = job.mediaInfo || {};
    const srcTag = mi.inputCodec
      ? String(mi.inputCodec).toUpperCase()
      : (mi.inputFormat ? String(mi.inputFormat).toUpperCase() : '');
    const dstTag = job.targetFormat ? String(job.targetFormat).toUpperCase() : '';
    const route = srcTag && dstTag ? `${srcTag} → ${dstTag}` : dstTag;
    const dims = (mi.width && mi.height) ? `${mi.width}×${mi.height}` : '';
    const audioTag = typeof mi.hasAudio === 'boolean'
      ? (mi.hasAudio ? 'Com áudio' : 'Sem áudio no original')
      : '';
    const outSize = S.formatBytes(job.outputSize);
    const inSize = Number.isFinite(job.expectedSize) && job.expectedSize > 0
      ? S.formatBytes(job.expectedSize)
      : '';
    const sizeText = inSize ? `${inSize} → ${outSize}` : outSize;
    return [route, dims, audioTag, sizeText].filter(Boolean).join(' · ');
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
          startBtn.disabled = false;
          cancelBtn.classList.add('hidden');
          renderFormats();
          downloadBtn.href = job.downloadUrl;
          downloadBtn.download = job.downloadName;
          downloadBtn.classList.remove('hidden');
          const summary = formatConversionSummary(job);
          updateProgress(100, 'Conversão concluída', summary, true);
          S.setAlert(alertBox, 'success', `Pronto! ${job.downloadName} (${summary}) disponível para download.`);
          refreshCaps();
          return;
        }
        if (job.status === 'error') throw new Error(job.error || 'Erro durante a conversão.');
        const convPct = Math.max(0, Math.min(100, Number(job.progress) || 0));
        const mappedPct = 30 + Math.round(convPct * 0.69);
        const etaText = Number.isFinite(job.etaSec) && job.etaSec > 0 ? `Restante: ${S.formatDuration(job.etaSec)}` : '';
        const meta = [
          `Conversão: ${Math.round(convPct)}%`,
          job.speed ? `Velocidade: ${job.speed}` : '',
          etaText,
          job.queuePosition > 0 ? `Fila: #${job.queuePosition}` : ''
        ].filter(Boolean).join(' · ');
        const stageLabel = job.stage || 'Convertendo...';
        updateProgress(mappedPct, `Etapa 2/2 · ${stageLabel}`, meta);
        pollJob(jobId);
      } catch (err) {
        state.busy = false;
        state.jobId = null;
        startBtn.disabled = false;
        cancelBtn.classList.add('hidden');
        renderFormats();
        S.setAlert(alertBox, 'error', err.message || 'Erro de comunicação.');
      }
    }, 850);
  }

  function finishDeviceResult(res, targetFormat) {
    state.outputUrl = URL.createObjectURL(res.blob);
    const outName = `${S.sanitizeStem(state.file.name)}_convertido.${res.ext || targetFormat}`;
    downloadBtn.href = state.outputUrl;
    downloadBtn.download = outName;
    downloadBtn.classList.remove('hidden');
    const summary = formatConversionSummary({
      mediaInfo: res.mediaInfo || {},
      targetFormat: res.ext || targetFormat,
      expectedSize: state.file.size,
      outputSize: res.blob.size
    });
    const label = res.engineLabel ? `${res.engineLabel} · ${summary}` : summary;
    updateProgress(100, 'Conversão concluída no seu aparelho', label, true);
    S.setAlert(alertBox, 'success', `Pronto! ${outName} (${label}) disponível para download.`);
  }

  async function runDeviceConversion() {
    const DC = window.DeviceConverter;
    const targetFormat = state.selectedFormat[state.mode];
    const opts = collectOptions();

    if (!DC) {
      await runLocalFallback();
      return;
    }

    if (state.mode === 'image') {
      const res = await DC.convertImageOnDevice(
        state.file,
        targetFormat,
        opts,
        (pct, title, meta) => updateProgress(pct, title, meta || '')
      );
      finishDeviceResult(res, targetFormat);
      return;
    }

    const res = await DC.convertVideoOnDevice(
      state.file,
      targetFormat,
      opts,
      (pct, title, meta) => updateProgress(pct, title, meta || ''),
      () => state.aborted
    );
    finishDeviceResult(res, targetFormat);
  }

  async function startConversion() {
    if (!state.file || state.busy) return;
    S.clearAlert(alertBox);
    downloadBtn.classList.add('hidden');
    if (state.outputUrl) { URL.revokeObjectURL(state.outputUrl); state.outputUrl = null; }
    state.busy = true;
    state.aborted = false;
    startBtn.disabled = true;
    cancelBtn.classList.remove('hidden');
    renderFormats();

    try {
      const useDeviceFirst = state.engineMode === 'device' || state.engineMode === 'auto';
      if (useDeviceFirst) {
        try {
          updateProgress(2, 'Preparando sua GPU/CPU...');
          await runDeviceConversion();
          state.busy = false;
          startBtn.disabled = false;
          cancelBtn.classList.add('hidden');
          renderFormats();
          refreshCaps();
          return;
        } catch (deviceErr) {
          if (deviceErr && deviceErr.message === 'Cancelado') throw deviceErr;
          if (state.engineMode === 'device') {
            throw deviceErr;
          }
          // In auto mode, gracefully fall back to the Node.js server
          updateProgress(2, 'Alternando para o servidor...', (deviceErr && deviceErr.message) || 'Formato não suportado localmente');
        }
      }

      updateProgress(0, 'Etapa 1/2 · Preparando envio...');
      const createRes = await fetch('/api/convert/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: state.mode,
          filename: state.file.name,
          fileSize: state.file.size,
          targetFormat: state.selectedFormat[state.mode],
          options: collectOptions()
        })
      });
      if (createRes.status === 404 || createRes.status === 405) {
        await runDeviceConversion();
        state.busy = false;
        startBtn.disabled = false;
        cancelBtn.classList.add('hidden');
        renderFormats();
        return;
      }
      const parsed = await S.readJsonSafe(createRes);
      if (!createRes.ok || !parsed.data || !parsed.data.jobId) {
        throw new Error(S.friendlyHttpError(createRes, parsed, 'Não foi possível iniciar a conversão.'));
      }
      state.jobId = parsed.data.jobId;
      await S.uploadChunks(state.jobId, state.file, parsed.data.chunkSizeBytes || state.chunkSize, {
        isAborted: () => state.aborted,
        onProgress: (done, total) => {
          const uploadPct = Math.round((done / total) * 30);
          updateProgress(uploadPct, 'Etapa 1/2 · Enviando arquivo...', `${S.formatBytes(done)} / ${S.formatBytes(total)} · a conversão começará em seguida`);
        }
      });
      const startRes = await fetch(`/api/convert/jobs/${state.jobId}/start`, { method: 'POST' });
      const startParsed = await S.readJsonSafe(startRes);
      if (!startRes.ok) throw new Error(S.friendlyHttpError(startRes, startParsed, 'Falha ao iniciar processamento.'));
      updateProgress(30, 'Etapa 2/2 · Iniciando conversão no servidor...', 'Envio concluído · aguardando FFmpeg/ImageMagick');
      pollJob(state.jobId);
    } catch (err) {
      state.busy = false;
      state.jobId = null;
      startBtn.disabled = false;
      cancelBtn.classList.add('hidden');
      renderFormats();
      if (err && err.message === 'Cancelado') {
        updateProgress(0, 'Cancelado', 'Arquivos temporários removidos.');
        return;
      }
      S.setAlert(alertBox, 'error', err.message || 'Erro inesperado.');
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
    startBtn.disabled = !state.file;
    cancelBtn.classList.add('hidden');
    renderFormats();
    updateProgress(0, 'Cancelado', 'Arquivos temporários removidos.');
  }

  async function refreshCaps() {
    const DC = window.DeviceConverter;
    const localSummary = DC ? DC.getCapabilitySummary() : 'Modo local';
    try {
      const res = await fetch('/api/convert/capabilities');
      const parsed = await S.readJsonSafe(res);
      if (res.ok && parsed.data) {
        const isEphemeral = parsed.data.mode === 'browser-ephemeral';
        state.serverAvailable = !isEphemeral;
        if (state.engineMode === 'server' && !isEphemeral) {
          engineInfo.textContent = 'Servidor FFmpeg / IM';
        } else {
          engineInfo.textContent = localSummary;
        }
        const q = parsed.data.queue || {};
        queueInfo.textContent = `${(q.activeVideo || 0) + (q.activeImage || 0) + (q.activeAudio || 0)} ativa(s)`;
        diskInfo.textContent = isEphemeral
          ? 'Memória da aba'
          : S.formatBytes(parsed.data.storage && parsed.data.storage.freeBytes);
        state.chunkSize = (parsed.data.limits && parsed.data.limits.chunkSizeBytes) || state.chunkSize;
      } else {
        state.serverAvailable = false;
        engineInfo.textContent = localSummary;
      }
    } catch {
      state.serverAvailable = false;
      engineInfo.textContent = localSummary;
    }
    updateEngineNote();
  }

  if (engineSelect) {
    engineSelect.addEventListener('change', () => {
      const val = engineSelect.value;
      if (val === 'auto' || val === 'device' || val === 'server') {
        state.engineMode = val;
        try { localStorage.setItem('timeslice.converter.engine.v1', val); } catch {}
        updateEngineNote();
        refreshCaps();
      }
    });
  }
  tabVideoBtn.addEventListener('click', () => { state.mode = 'video'; renderFormats(); syncOptions(); });
  tabImageBtn.addEventListener('click', () => { state.mode = 'image'; renderFormats(); syncOptions(); });
  fileInput.addEventListener('change', (e) => { if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]); });
  videoPicker.addEventListener('change', (e) => { if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]); videoPicker.value = ''; });
  imagePicker.addEventListener('change', (e) => { if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]); imagePicker.value = ''; });
  pickVideoBtn.addEventListener('click', () => videoPicker.click());
  pickImageBtn.addEventListener('click', () => imagePicker.click());
  dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
  });
  clearBtn.addEventListener('click', clearFile);
  startBtn.addEventListener('click', startConversion);
  cancelBtn.addEventListener('click', cancelConversion);
  videoCrf.addEventListener('input', syncOptions);
  imgQuality.addEventListener('input', syncOptions);

  renderFormats();
  syncOptions();
  updateEngineNote();
  refreshCaps();
};
