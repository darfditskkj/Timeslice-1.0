window.initUpscaleTab = function initUpscaleTab() {
  const S = window.StudioShared;
  const PRESETS = {
    balanced: { label: 'Equilibrado', scaler: 'spline36', sharpness: 48, denoise: 22, deblock: true, deband: false, deinterlace: false, colorBoost: false, crf: 17, imgQuality: 94 },
    sharp: { label: 'Máxima Nitidez', scaler: 'lanczos', sharpness: 74, denoise: 12, deblock: true, deband: false, deinterlace: false, colorBoost: true, crf: 16, imgQuality: 96 },
    anime: { label: 'Anime / 2D', scaler: 'spline36', sharpness: 60, denoise: 54, deblock: true, deband: true, deinterlace: false, colorBoost: true, crf: 16, imgQuality: 95 },
    denoise: { label: 'Recuperar', scaler: 'lanczos', sharpness: 38, denoise: 62, deblock: true, deband: true, deinterlace: false, colorBoost: false, crf: 18, imgQuality: 92 },
    custom: { label: 'Manual' }
  };

  const VIDEO_SCALES = [
    { id: '2x', label: '2× (Máx 4K)' },
    { id: '1080p', label: '1080p' },
    { id: '1440p', label: '1440p' },
    { id: '2160p', label: '4K (2160p)' },
    { id: 'original', label: 'Original' }
  ];
  const IMAGE_CLASSIC_SCALES = [
    { id: '2x', label: '2× (Máx 4K)' },
    { id: '4k', label: '4K UHD' },
    { id: '1440p', label: '1440p' },
    { id: '1080p', label: '1080p' },
    { id: 'original', label: 'Original' }
  ];
  const IMAGE_AI_SCALES = [
    { id: '2x', label: 'IA 2× (ESRGAN-Slim)' },
    { id: '4x', label: 'IA 4× (ESRGAN-Slim)' }
  ];

  const VIDEO_FORMATS = ['mp4', 'mov', 'mkv', 'webm'];
  const IMAGE_CLASSIC_FORMATS = ['png', 'webp', 'jpg', 'avif', 'tiff'];
  const IMAGE_AI_FORMATS = ['png', 'webp', 'jpg'];

  const el = {
    dropzone: document.getElementById('up-dropzone'),
    dropTitle: document.getElementById('up-drop-title'),
    dropSub: document.getElementById('up-drop-sub'),
    fileInput: document.getElementById('up-file-input'),
    videoInput: document.getElementById('up-video-input'),
    imageInput: document.getElementById('up-image-input'),
    pickVideoBtn: document.getElementById('up-pick-video-btn'),
    pickImageBtn: document.getElementById('up-pick-image-btn'),
    detectedBar: document.getElementById('up-detected-bar'),
    previewBox: document.getElementById('up-preview-box'),
    detectedKind: document.getElementById('up-detected-kind'),
    fileName: document.getElementById('up-file-name'),
    fileDetails: document.getElementById('up-file-details'),
    clearBtn: document.getElementById('up-clear-btn'),

    engineSection: document.getElementById('up-engine-section'),
    engineBtns: document.querySelectorAll('[data-up-engine]'),
    aiNotice: document.getElementById('up-ai-notice'),
    aiPreResizeWrap: document.getElementById('up-ai-preresize-wrap'),
    aiPreResize: document.getElementById('up-ai-preresize'),

    compareSection: document.getElementById('up-compare-section'),
    compareHint: document.getElementById('up-compare-hint'),
    compareStage: document.getElementById('up-compare-stage'),
    compareAfterWrap: document.getElementById('up-compare-after-wrap'),
    compareDivider: document.getElementById('up-compare-divider'),
    compareHandle: document.getElementById('up-compare-handle'),
    compareRightTag: document.getElementById('up-compare-right-tag'),
    compareFallback: document.getElementById('up-compare-fallback'),
    canvasBefore: document.getElementById('up-canvas-before'),
    canvasAfter: document.getElementById('up-canvas-after'),

    presetSection: document.getElementById('up-preset-section'),
    presetGrid: document.getElementById('up-preset-grid'),
    activePresetLabel: document.getElementById('up-active-preset-label'),
    scaleGrid: document.getElementById('up-scale-grid'),
    formatGrid: document.getElementById('up-format-grid'),
    resolutionPreview: document.getElementById('up-resolution-preview'),

    fineSection: document.getElementById('up-fine-section'),
    sharpnessRange: document.getElementById('up-sharpness-range'),
    sharpnessVal: document.getElementById('up-sharpness-val'),
    denoiseRange: document.getElementById('up-denoise-range'),
    denoiseVal: document.getElementById('up-denoise-val'),
    scalerSelect: document.getElementById('up-scaler-select'),
    crfRange: document.getElementById('up-crf-range'),
    crfVal: document.getElementById('up-crf-val'),
    imgQualityRange: document.getElementById('up-img-quality-range'),
    imgQualityVal: document.getElementById('up-img-quality-val'),
    speedSelect: document.getElementById('up-speed-select'),
    fpsSelect: document.getElementById('up-fps-select'),
    videoCrfField: document.getElementById('up-video-crf-field'),
    videoSpeedField: document.getElementById('up-video-speed-field'),
    videoFpsField: document.getElementById('up-video-fps-field'),
    imageQualityField: document.getElementById('up-image-quality-field'),
    optDeblockWrap: document.getElementById('up-opt-deblock-wrap'),
    optDebandWrap: document.getElementById('up-opt-deband-wrap'),
    optDeinterlaceWrap: document.getElementById('up-opt-deinterlace-wrap'),
    optDeblock: document.getElementById('up-opt-deblock'),
    optDeband: document.getElementById('up-opt-deband'),
    optDeinterlace: document.getElementById('up-opt-deinterlace'),
    optColor: document.getElementById('up-opt-color'),
    modeNotice: document.getElementById('up-mode-notice'),

    priorityBox: document.getElementById('up-priority-box'),
    priorityKeyInput: document.getElementById('up-priority-key-input'),
    priorityStatusTag: document.getElementById('up-priority-status-tag'),
    toggleKeyBtn: document.getElementById('up-toggle-key-btn'),
    jumpQueueBtn: document.getElementById('up-jump-queue-btn'),

    startBtn: document.getElementById('up-start-btn'),
    sampleBtn: document.getElementById('up-sample-btn'),
    cancelBtn: document.getElementById('up-cancel-btn'),
    downloadBtn: document.getElementById('up-download-btn'),
    statusPanel: document.getElementById('up-status-panel'),
    statusTitle: document.getElementById('up-status-title'),
    statusPct: document.getElementById('up-status-pct'),
    progressBar: document.getElementById('up-progress-bar'),
    statusMeta: document.getElementById('up-status-meta'),
    alertBox: document.getElementById('up-alert'),

    specIn: document.getElementById('up-spec-in'),
    specOut: document.getElementById('up-spec-out'),
    specEngine: document.getElementById('up-spec-engine'),
    specPreset: document.getElementById('up-spec-preset'),
    specQueueActive: document.getElementById('up-spec-queue-active'),
    specQueueWait: document.getElementById('up-spec-queue-wait')
  };

  const state = {
    file: null,
    kind: 'video', // 'video' | 'image'
    imageEngine: 'ai', // 'ai' | 'classic' (AI is only available for images)
    inputFmt: '',
    localW: null,
    localH: null,
    localDurationSec: null,
    previewUrl: null,
    previewFrameCanvas: null,
    aiResultReady: false,
    preset: 'balanced',
    scale: '2x',
    outputFormat: 'mp4',
    serverChunkSize: 1024 * 1024,
    activeJobId: null,
    pollTimer: null,
    aborted: false,
    busy: false,
    localBlobUrl: null,
    localDownloadName: null,
    comparePos: 50,
    draggingCompare: false,
    upscalerCache: new Map()
  };

  function isAiActive() {
    return state.kind === 'image' && state.imageEngine === 'ai';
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

  function setPriorityTag(isPriority) {
    el.priorityStatusTag.textContent = isPriority ? 'Prioridade ativa' : 'Fila normal · 1 por vez';
    el.priorityStatusTag.classList.toggle('active', isPriority);
  }

  function renderScaleAndFormatButtons() {
    const aiMode = isAiActive();
    const scales = state.kind === 'image'
      ? (aiMode ? IMAGE_AI_SCALES : IMAGE_CLASSIC_SCALES)
      : VIDEO_SCALES;
    if (!scales.some((s) => s.id === state.scale)) state.scale = '2x';

    el.scaleGrid.replaceChildren();
    for (const s of scales) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-btn' + (state.scale === s.id ? ' active' : '');
      btn.textContent = s.label;
      btn.addEventListener('click', () => {
        state.scale = s.id;
        renderScaleAndFormatButtons();
        updateSpecs();
      });
      el.scaleGrid.appendChild(btn);
    }

    const fmts = state.kind === 'image'
      ? (aiMode ? IMAGE_AI_FORMATS : IMAGE_CLASSIC_FORMATS)
      : VIDEO_FORMATS;
    if (!fmts.includes(state.outputFormat)) state.outputFormat = fmts[0];

    el.formatGrid.replaceChildren();
    for (const f of fmts) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-btn' + (state.outputFormat === f ? ' active' : '');
      btn.textContent = f.toUpperCase();
      btn.addEventListener('click', () => {
        state.outputFormat = f;
        renderScaleAndFormatButtons();
        updateSpecs();
      });
      el.formatGrid.appendChild(btn);
    }
  }

  function syncModeVisibility() {
    const isVideo = state.kind === 'video';
    const aiMode = isAiActive();

    el.engineSection.classList.toggle('hidden', isVideo);
    for (const btn of el.engineBtns) {
      btn.classList.toggle('active', btn.dataset.upEngine === state.imageEngine);
    }

    el.aiNotice.classList.toggle('hidden', !aiMode);
    el.aiPreResizeWrap.classList.toggle('hidden', !aiMode);
    el.presetSection.classList.toggle('hidden', aiMode);
    el.fineSection.classList.toggle('hidden', false);
    el.priorityBox.classList.toggle('hidden', aiMode);

    el.videoCrfField.classList.toggle('hidden', !isVideo || aiMode);
    el.videoSpeedField.classList.toggle('hidden', !isVideo || aiMode);
    el.videoFpsField.classList.toggle('hidden', !isVideo || aiMode);
    el.imageQualityField.classList.toggle('hidden', isVideo);

    el.sharpnessRange.parentElement.classList.toggle('hidden', aiMode);
    el.denoiseRange.parentElement.classList.toggle('hidden', aiMode);
    el.scalerSelect.parentElement.classList.toggle('hidden', aiMode);
    el.optDeblockWrap.classList.toggle('hidden', !isVideo || aiMode);
    el.optDebandWrap.classList.toggle('hidden', !isVideo || aiMode);
    el.optDeinterlaceWrap.classList.toggle('hidden', !isVideo || aiMode);
    el.optColor.parentElement.classList.toggle('hidden', aiMode);
    el.sampleBtn.classList.toggle('hidden', !isVideo);

    el.specEngine.textContent = aiMode
      ? 'IA Local (ESRGAN-Slim)'
      : (isVideo ? 'FFmpeg (Servidor)' : 'ImageMagick (Servidor)');
    el.specPreset.textContent = aiMode ? 'Super-resolução neural' : PRESETS[state.preset].label;
    el.startBtn.textContent = aiMode ? 'Aplicar Upscale IA' : 'Aplicar Upscale';

    renderScaleAndFormatButtons();
    syncControlLabels();
    updateSpecs();
  }

  function applyPreset(presetKey) {
    state.preset = presetKey;
    el.activePresetLabel.textContent = PRESETS[presetKey].label;
    el.specPreset.textContent = isAiActive() ? 'Super-resolução neural' : PRESETS[presetKey].label;
    for (const btn of el.presetGrid.querySelectorAll('.option-card-btn')) {
      btn.classList.toggle('active', btn.dataset.preset === presetKey);
    }
    const p = PRESETS[presetKey];
    if (presetKey !== 'custom') {
      el.scalerSelect.value = p.scaler;
      el.sharpnessRange.value = String(p.sharpness);
      el.denoiseRange.value = String(p.denoise);
      el.optDeblock.checked = p.deblock;
      el.optDeband.checked = p.deband;
      el.optDeinterlace.checked = p.deinterlace;
      el.optColor.checked = p.colorBoost;
      el.crfRange.value = String(p.crf);
      el.imgQualityRange.value = String(p.imgQuality);
    }
    syncControlLabels();
    if (!state.aiResultReady) drawComparisonPreview();
  }

  function markCustomPreset() {
    if (state.preset !== 'custom') {
      state.preset = 'custom';
      el.activePresetLabel.textContent = PRESETS.custom.label;
      for (const btn of el.presetGrid.querySelectorAll('.option-card-btn')) {
        btn.classList.toggle('active', btn.dataset.preset === 'custom');
      }
    }
    syncControlLabels();
    if (!state.aiResultReady) drawComparisonPreview();
  }

  function syncControlLabels() {
    el.sharpnessVal.textContent = `${el.sharpnessRange.value}%`;
    el.denoiseVal.textContent = `${el.denoiseRange.value}%`;
    el.crfVal.textContent = el.crfRange.value;
    el.imgQualityVal.textContent = `${el.imgQualityRange.value}%`;
    if (isAiActive()) {
      el.compareRightTag.textContent = state.aiResultReady ? `IA ${state.scale.toUpperCase()} Real` : `Prévia original`;
    } else {
      el.compareRightTag.textContent = `Upscale · ${el.sharpnessRange.value}% nitidez`;
    }
  }

  function getAiInputDimensions(srcW, srcH) {
    if (!el.aiPreResize.checked) return { w: srcW, h: srcH, resized: false };
    const maxEdge = 1024;
    if (Math.max(srcW, srcH) <= maxEdge) return { w: srcW, h: srcH, resized: false };
    const r = maxEdge / Math.max(srcW, srcH);
    return { w: Math.max(2, Math.round(srcW * r)), h: Math.max(2, Math.round(srcH * r)), resized: true };
  }

  function updateSpecs() {
    if (!state.localW || !state.localH) {
      el.specIn.textContent = state.file ? S.formatBytes(state.file.size) : '—';
      el.specOut.textContent = `${state.scale === 'original' ? 'Original' : state.scale.toUpperCase()} · ${state.outputFormat.toUpperCase()}`;
      el.resolutionPreview.textContent = isAiActive() ? 'Rede neural local (máx. 4K)' : 'Máx. 3840×2160 (4K)';
      el.modeNotice.classList.add('hidden');
      return;
    }

    if (isAiActive()) {
      const inDim = getAiInputDimensions(state.localW, state.localH);
      const factor = state.scale === '4x' ? 4 : 2;
      const isLand = inDim.w >= inDim.h;
      const capW = isLand ? 3840 : 2160;
      const capH = isLand ? 2160 : 3840;
      let tw = inDim.w * factor;
      let th = inDim.h * factor;
      if (tw > capW || th > capH) {
        const cr = Math.min(capW / tw, capH / th);
        tw = Math.round(tw * cr);
        th = Math.round(th * cr);
      }
      el.specIn.textContent = `${state.localW}×${state.localH}`;
      el.specOut.textContent = `${tw}×${th} (${state.outputFormat.toUpperCase()})`;
      el.resolutionPreview.textContent = `${inDim.resized ? `${inDim.w}×${inDim.h} (ajust.)` : `${state.localW}×${state.localH}`} → ${tw}×${th} (IA ${factor}×)`;

      if (Math.max(state.localW, state.localH) > 1024 && !el.aiPreResize.checked) {
        el.modeNotice.className = 'info-inline warn';
        el.modeNotice.textContent = `Atenção: imagens maiores que 1024 px podem ficar lentas ou travar a memória do celular na IA local. Ative o ajuste automático acima ou use o modo Clássico (Servidor).`;
        el.modeNotice.classList.remove('hidden');
      } else {
        el.modeNotice.classList.add('hidden');
      }
      return;
    }

    const target = S.computeTargetDims(state.localW, state.localH, state.scale, state.kind === 'video');
    el.specIn.textContent = `${state.localW}×${state.localH}`;
    el.specOut.textContent = `${target.w}×${target.h} (${state.outputFormat.toUpperCase()})`;
    const ratio = (target.w / state.localW).toFixed(2).replace('.', ',');
    el.resolutionPreview.textContent = `${state.localW}×${state.localH} → ${target.w}×${target.h} (${ratio}×)`;
    if (state.scale !== 'original' && target.w < state.localW) {
      el.modeNotice.className = 'info-inline warn';
      el.modeNotice.textContent = `O arquivo original (${state.localW}×${state.localH}) já é maior que o teto de 4K e será ajustado para ${target.w}×${target.h}. Escolha "Original" para manter a resolução.`;
      el.modeNotice.classList.remove('hidden');
    } else {
      el.modeNotice.classList.add('hidden');
    }
  }

  function updateButtons() {
    const hasFile = Boolean(state.file);
    const durExceeded = state.kind === 'video' && Number.isFinite(state.localDurationSec) && state.localDurationSec > 3 * 3600;
    const maxBytes = state.kind === 'video' ? 5 * 1024 * 1024 * 1024 : 400 * 1024 * 1024;
    const sizeExceeded = hasFile && state.file.size > maxBytes;
    const blocked = !hasFile || state.busy || durExceeded || sizeExceeded;
    el.startBtn.disabled = blocked;
    el.sampleBtn.disabled = blocked || state.kind !== 'video';
    el.cancelBtn.classList.toggle('hidden', !state.busy);
  }

  function updateCompareSplit(pct) {
    const clamped = Math.max(2, Math.min(98, pct));
    state.comparePos = clamped;
    el.compareAfterWrap.style.clipPath = `inset(0 0 0 ${clamped}%)`;
    el.compareDivider.style.left = `${clamped}%`;
    el.compareHandle.style.left = `${clamped}%`;
  }

  function drawComparisonPreview() {
    const src = state.previewFrameCanvas;
    if (!src) return;
    const w = src.width;
    const h = src.height;
    el.canvasBefore.width = w;
    el.canvasBefore.height = h;
    el.canvasAfter.width = w;
    el.canvasAfter.height = h;

    el.canvasBefore.getContext('2d').drawImage(src, 0, 0, w, h);
    const ctxA = el.canvasAfter.getContext('2d');
    if (isAiActive()) {
      ctxA.drawImage(src, 0, 0, w, h);
      el.compareHint.textContent = 'Ao concluir o Upscale IA, este comparador mostrará o antes e o depois neural real.';
      updateCompareSplit(state.comparePos);
      return;
    }

    el.compareHint.textContent = 'Arraste a barra para comparar nitidez e cor';
    const colorBoost = el.optColor.checked;
    ctxA.filter = colorBoost ? 'contrast(1.06) saturate(1.10)' : 'none';
    ctxA.drawImage(src, 0, 0, w, h);
    ctxA.filter = 'none';

    const strength = (Number(el.sharpnessRange.value) / 100) * 0.72;
    if (strength > 0.03) {
      try {
        const imgData = ctxA.getImageData(0, 0, w, h);
        const srcData = new Uint8ClampedArray(imgData.data);
        const out = imgData.data;
        const k = strength;
        const center = 1 + 4 * k;
        for (let y = 1; y < h - 1; y++) {
          const row = y * w;
          for (let x = 1; x < w - 1; x++) {
            const idx = (row + x) * 4;
            const up = ((row - w) + x) * 4;
            const dn = ((row + w) + x) * 4;
            const lf = idx - 4;
            const rt = idx + 4;
            out[idx] = srcData[idx] * center - k * (srcData[up] + srcData[dn] + srcData[lf] + srcData[rt]);
            out[idx + 1] = srcData[idx + 1] * center - k * (srcData[up + 1] + srcData[dn + 1] + srcData[lf + 1] + srcData[rt + 1]);
            out[idx + 2] = srcData[idx + 2] * center - k * (srcData[up + 2] + srcData[dn + 2] + srcData[lf + 2] + srcData[rt + 2]);
          }
        }
        ctxA.putImageData(imgData, 0, 0);
      } catch {}
    }
    updateCompareSplit(state.comparePos);
  }

  function showRealAiComparison(origCanvas, aiCanvas) {
    state.aiResultReady = true;
    const maxEdge = 1280;
    const ratio = Math.min(1, maxEdge / Math.max(aiCanvas.width, aiCanvas.height));
    const dw = Math.max(2, Math.round(aiCanvas.width * ratio));
    const dh = Math.max(2, Math.round(aiCanvas.height * ratio));

    el.canvasBefore.width = dw;
    el.canvasBefore.height = dh;
    const ctxB = el.canvasBefore.getContext('2d');
    ctxB.imageSmoothingEnabled = false;
    ctxB.drawImage(origCanvas, 0, 0, dw, dh);

    el.canvasAfter.width = dw;
    el.canvasAfter.height = dh;
    const ctxA = el.canvasAfter.getContext('2d');
    ctxA.imageSmoothingEnabled = true;
    ctxA.imageSmoothingQuality = 'high';
    ctxA.drawImage(aiCanvas, 0, 0, dw, dh);

    el.compareFallback.classList.add('hidden');
    el.compareSection.classList.add('visible');
    el.compareRightTag.textContent = `IA ${state.scale.toUpperCase()} Real`;
    el.compareHint.textContent = 'Comparação real: Original (esq.) vs Rede Neural ESRGAN-Slim (dir.)';
    updateCompareSplit(50);
  }

  function captureCanvasFromElement(sourceEl, srcW, srcH) {
    const maxEdge = 960;
    const ratio = Math.min(1, maxEdge / Math.max(srcW, srcH));
    const cw = Math.max(2, Math.round(srcW * ratio));
    const ch = Math.max(2, Math.round(srcH * ratio));
    const off = document.createElement('canvas');
    off.width = cw;
    off.height = ch;
    off.getContext('2d').drawImage(sourceEl, 0, 0, cw, ch);
    state.previewFrameCanvas = off;
    state.aiResultReady = false;
    el.compareFallback.classList.add('hidden');
    el.compareSection.classList.add('visible');
    drawComparisonPreview();
  }

  function clearResultUrls() {
    if (state.localBlobUrl) {
      URL.revokeObjectURL(state.localBlobUrl);
      state.localBlobUrl = null;
    }
    state.localDownloadName = null;
    el.downloadBtn.classList.add('hidden');
    el.downloadBtn.onclick = null;
  }

  function clearFile() {
    if (state.pollTimer) { clearTimeout(state.pollTimer); state.pollTimer = null; }
    if (state.previewUrl) { URL.revokeObjectURL(state.previewUrl); state.previewUrl = null; }
    clearResultUrls();
    state.file = null;
    state.localW = null;
    state.localH = null;
    state.localDurationSec = null;
    state.previewFrameCanvas = null;
    state.aiResultReady = false;
    el.fileInput.value = '';
    el.previewBox.replaceChildren();
    el.detectedBar.classList.remove('visible');
    el.compareSection.classList.remove('visible');
    el.compareFallback.classList.add('hidden');
    el.dropzone.classList.remove('compact');
    el.dropTitle.textContent = 'Clique ou arraste um vídeo ou imagem';
    el.dropSub.textContent = 'Imagens ganham IA Local (ESRGAN-Slim) · vídeos usam restauração até 4K';
    el.statusPanel.classList.remove('visible');
    S.clearAlert(el.alertBox);
    updateSpecs();
    updateButtons();
  }

  async function handleFileSelected(file) {
    if (!file) return;
    clearFile();
    S.clearAlert(el.alertBox);
    state.file = file;

    const detected = await S.detectMediaType(file);
    if (detected.kind === 'audio') {
      S.setAlert(el.alertBox, 'info', 'Arquivo de áudio detectado! Use a aba Áudio para converter e visualizar a onda sonora.');
      state.file = null;
      updateButtons();
      return;
    }

    state.kind = detected.kind === 'image' ? 'image' : 'video';
    state.inputFmt = detected.fmt;

    const isImage = state.kind === 'image';
    const maxBytes = isImage ? 400 * 1024 * 1024 : 5 * 1024 * 1024 * 1024;
    if (file.size > maxBytes) {
      S.setAlert(el.alertBox, 'error', `Este arquivo excede o limite de ${isImage ? '400 MB para imagem' : '5 GB para vídeo'}.`);
    }

    el.dropzone.classList.add('compact');
    el.dropTitle.textContent = 'Trocar arquivo';
    el.dropSub.textContent = `${file.name} (${S.formatBytes(file.size)})`;
    el.detectedKind.textContent = isImage
      ? `Imagem detectada · ${detected.fmt.toUpperCase()}`
      : `Vídeo detectado · ${detected.fmt.toUpperCase()}`;
    el.fileName.textContent = file.name;
    el.fileDetails.textContent = `${S.formatBytes(file.size)} · lendo dimensões...`;
    el.detectedBar.classList.add('visible');

    syncModeVisibility();

    state.previewUrl = URL.createObjectURL(file);
    if (isImage) {
      const imgThumb = document.createElement('img');
      imgThumb.alt = 'Miniatura';
      imgThumb.src = state.previewUrl;
      el.previewBox.appendChild(imgThumb);

      const probeImg = new Image();
      probeImg.onload = () => {
        if (state.file !== file) return;
        state.localW = probeImg.naturalWidth;
        state.localH = probeImg.naturalHeight;
        el.fileDetails.textContent = `${S.formatBytes(file.size)} · ${state.localW}×${state.localH} px`;
        captureCanvasFromElement(probeImg, state.localW, state.localH);
        updateSpecs();
        updateButtons();
      };
      probeImg.onerror = () => {
        if (state.file !== file) return;
        el.fileDetails.textContent = `${S.formatBytes(file.size)} · prévia indisponível (use o modo Clássico no servidor)`;
        el.compareFallback.classList.remove('hidden');
        el.compareSection.classList.add('visible');
      };
      probeImg.src = state.previewUrl;
    } else {
      const vidThumb = document.createElement('video');
      vidThumb.muted = true;
      vidThumb.playsInline = true;
      vidThumb.preload = 'metadata';
      vidThumb.src = state.previewUrl;
      el.previewBox.appendChild(vidThumb);

      const probeVid = document.createElement('video');
      probeVid.muted = true;
      probeVid.playsInline = true;
      probeVid.preload = 'metadata';
      probeVid.onloadedmetadata = () => {
        if (state.file !== file) return;
        state.localW = probeVid.videoWidth || null;
        state.localH = probeVid.videoHeight || null;
        state.localDurationSec = Number.isFinite(probeVid.duration) ? probeVid.duration : null;
        const parts = [S.formatBytes(file.size)];
        if (state.localW && state.localH) parts.push(`${state.localW}×${state.localH}`);
        if (state.localDurationSec && state.localDurationSec > 0) parts.push(S.formatDuration(state.localDurationSec));
        el.fileDetails.textContent = parts.join(' · ');
        updateSpecs();
        updateButtons();
        if (state.localW && state.localH) {
          const targetTime = state.localDurationSec && state.localDurationSec > 0.5
            ? Math.min(1.0, state.localDurationSec * 0.25) : 0;
          try { probeVid.currentTime = targetTime; } catch {}
        }
      };
      probeVid.onloadeddata = () => {
        if (state.file !== file || state.previewFrameCanvas) return;
        if (probeVid.videoWidth && probeVid.videoHeight) captureCanvasFromElement(probeVid, probeVid.videoWidth, probeVid.videoHeight);
      };
      probeVid.onseeked = () => {
        if (state.file !== file) return;
        if (probeVid.videoWidth && probeVid.videoHeight) captureCanvasFromElement(probeVid, probeVid.videoWidth, probeVid.videoHeight);
      };
      probeVid.onerror = () => {
        if (state.file !== file) return;
        el.fileDetails.textContent = `${S.formatBytes(file.size)} · prévia indisponível neste navegador (servidor processa normalmente)`;
        el.compareFallback.classList.remove('hidden');
        el.compareSection.classList.add('visible');
      };
      probeVid.src = state.previewUrl;
    }

    updateButtons();
  }

  // --- Browser-Local Neural AI Image Upscaling (TensorFlow.js + UpscalerJS + ESRGAN-Slim) ---
  async function getLocalUpscaler(scaleStr) {
    const scaleNum = scaleStr === '4x' ? 4 : 2;
    const key = `x${scaleNum}`;
    if (state.upscalerCache.has(key)) return state.upscalerCache.get(key);

    setProgress(5, 'Carregando motor neural (TensorFlow.js)...', 'Processamento 100% no seu navegador');
    await S.loadScriptOnce('./vendor/tfjs/tf.min.js');
    if (state.aborted) throw new Error('Cancelado');

    setProgress(10, 'Carregando biblioteca UpscalerJS...');
    await S.loadScriptOnce('./vendor/upscaler/upscaler.min.js');
    if (state.aborted) throw new Error('Cancelado');

    if (!window.Upscaler) {
      throw new Error('Falha ao inicializar UpscalerJS.');
    }

    setProgress(15, `Baixando modelo ESRGAN-Slim ${scaleNum}×...`, scaleNum === 4 ? 'Aprox. 912 KB (cacheado)' : 'Aprox. 868 KB (cacheado)');
    const modelConfig = {
      scale: scaleNum,
      modelType: 'layers',
      path: `./vendor/esrgan-slim/x${scaleNum}/model.json`,
      inputRange: [0, 255],
      outputRange: [0, 255]
    };

    const instance = new window.Upscaler({ model: modelConfig });
    state.upscalerCache.set(key, instance);
    return instance;
  }

  async function runAiImageUpscale() {
    if (!state.file || state.kind !== 'image') return;
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('O navegador não conseguiu decodificar esta imagem para a IA. Tente o modo Clássico (Servidor).'));
      img.src = state.previewUrl;
    });

    const inDim = getAiInputDimensions(img.naturalWidth, img.naturalHeight);
    const workCanvas = document.createElement('canvas');
    workCanvas.width = inDim.w;
    workCanvas.height = inDim.h;
    const wCtx = workCanvas.getContext('2d');
    wCtx.imageSmoothingEnabled = true;
    wCtx.imageSmoothingQuality = 'high';
    wCtx.drawImage(img, 0, 0, inDim.w, inDim.h);

    const upscaler = await getLocalUpscaler(state.scale);
    if (state.aborted) throw new Error('Cancelado');

    setProgress(18, 'Executando super-resolução neural...', `Entrada ${inDim.w}×${inDim.h} px · blocos seguros`);
    const resultDataUrl = await upscaler.upscale(workCanvas, {
      patchSize: 64,
      padding: 4,
      awaitNextFrame: true,
      progress: (amount) => {
        if (state.aborted) return;
        const pct = Math.min(95, 18 + Math.round((amount || 0) * 77));
        setProgress(pct, 'Reconstruindo detalhes com IA...', `ESRGAN-Slim ${state.scale.toUpperCase()} · ${Math.round((amount || 0) * 100)}% dos blocos`);
      }
    });

    if (state.aborted) throw new Error('Cancelado');

    const aiImg = new Image();
    await new Promise((resolve, reject) => {
      aiImg.onload = resolve;
      aiImg.onerror = () => reject(new Error('Falha ao ler imagem gerada pela IA.'));
      aiImg.src = resultDataUrl;
    });

    // Enforce safe 4K max output canvas
    const isLand = aiImg.naturalWidth >= aiImg.naturalHeight;
    const capW = isLand ? 3840 : 2160;
    const capH = isLand ? 2160 : 3840;
    let outW = aiImg.naturalWidth;
    let outH = aiImg.naturalHeight;
    if (outW > capW || outH > capH) {
      const cr = Math.min(capW / outW, capH / outH);
      outW = Math.round(outW * cr);
      outH = Math.round(outH * cr);
    }

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext('2d');
    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(aiImg, 0, 0, outW, outH);

    // Update the interactive Before / After slider with the REAL neural result!
    showRealAiComparison(workCanvas, outCanvas);

    const outMime = state.outputFormat === 'jpg'
      ? 'image/jpeg'
      : (state.outputFormat === 'webp' ? 'image/webp' : 'image/png');
    const outExt = state.outputFormat === 'jpg' ? 'jpg' : (state.outputFormat === 'webp' ? 'webp' : 'png');
    const q = Math.max(0.5, Math.min(1, Number(el.imgQualityRange.value) / 100));
    const blob = await new Promise((resolve) => outCanvas.toBlob(resolve, outMime, q));
    if (!blob) throw new Error('Não foi possível exportar a imagem gerada.');

    state.localBlobUrl = URL.createObjectURL(blob);
    state.localDownloadName = `${S.sanitizeStem(state.file.name)}_upscale_ia_${state.scale}.${outExt}`;
    el.downloadBtn.classList.remove('hidden');
    el.downloadBtn.onclick = () => S.triggerDownload(state.localBlobUrl, state.localDownloadName);
    setProgress(100, 'Upscale IA concluído', `${inDim.w}×${inDim.h} → ${outW}×${outH} · ${S.formatBytes(blob.size)}`, true);
    S.setAlert(el.alertBox, 'success', 'Imagem ampliada com rede neural real no navegador! Arraste o comparador acima para ver a diferença.');
  }

  function buildServerOptions(sampleOnly) {
    const upscale = {
      enabled: true,
      preset: state.preset,
      scale: state.scale,
      scaler: el.scalerSelect.value,
      sharpness: Number(el.sharpnessRange.value),
      denoise: Number(el.denoiseRange.value),
      deblock: el.optDeblock.checked,
      deband: el.optDeband.checked,
      deinterlace: el.optDeinterlace.checked,
      colorBoost: el.optColor.checked,
      sampleOnly: state.kind === 'video' && Boolean(sampleOnly)
    };
    if (state.kind === 'image') {
      return { quality: Number(el.imgQualityRange.value), stripMetadata: true, autoFit4k: true, upscale };
    }
    return { crf: Number(el.crfRange.value), speed: el.speedSelect.value, fps: el.fpsSelect.value, audioBitrate: '256k', upscale };
  }

  async function refreshQueueSummary() {
    try {
      const res = await fetch('/api/convert/capabilities');
      const parsed = await S.readJsonSafe(res);
      if (res.ok && parsed.data && parsed.data.queue) {
        const q = parsed.data.queue;
        el.specQueueActive.textContent = `${q.activeUpscale || 0} / ${q.maxConcurrentUpscale || 1}`;
        el.specQueueWait.textContent = String(q.queuedUpscale || 0);
      }
      if (res.ok && parsed.data && parsed.data.limits) {
        state.serverChunkSize = parsed.data.limits.chunkSizeBytes || state.serverChunkSize;
      }
    } catch {}
  }

  function pollJob(jobId) {
    state.pollTimer = setTimeout(async () => {
      if (state.aborted || state.activeJobId !== jobId) return;
      try {
        const res = await fetch(`/api/convert/jobs/${jobId}`);
        const parsed = await S.readJsonSafe(res);
        if (!res.ok || !parsed.data) throw new Error(S.friendlyHttpError(res, parsed, 'Erro ao consultar progresso.'));
        const job = parsed.data;
        setPriorityTag(Boolean(job.priority));
        el.jumpQueueBtn.classList.toggle('hidden', !(job.status === 'queued' && !job.priority));
        el.specQueueActive.textContent = `${Number.isFinite(job.activeUpscale) ? job.activeUpscale : 0} / 1`;

        if (job.status === 'completed') {
          state.busy = false;
          state.activeJobId = null;
          el.jumpQueueBtn.classList.add('hidden');
          updateButtons();
          refreshQueueSummary();
          const info = job.mediaInfo || {};
          const resText = (info.width && info.targetWidth) ? `${info.width}×${info.height} → ${info.targetWidth}×${info.targetHeight}` : '';
          setProgress(100, info.sampleOnly ? 'Amostra de 5s concluída' : 'Upscale concluído', [resText, S.formatBytes(job.outputSize)].filter(Boolean).join(' · '), true);
          el.downloadBtn.classList.remove('hidden');
          el.downloadBtn.onclick = () => S.triggerDownload(job.downloadUrl, job.downloadName);
          S.setAlert(el.alertBox, 'success', info.sampleOnly ? 'Amostra pronta para conferir antes de renderizar tudo!' : 'Arquivo pronto para download.');
          return;
        }
        if (job.status === 'error') throw new Error(job.error || 'Erro ao aplicar upscale.');
        const meta = [
          job.priority ? 'Prioridade' : '',
          job.speed ? `Velocidade: ${job.speed}` : '',
          Number.isFinite(job.etaSec) && job.etaSec > 0 ? `Restante: ~${S.formatDuration(job.etaSec)}` : '',
          job.upscaleQueuePosition > 0 ? `Fila de upscale: #${job.upscaleQueuePosition}` : '',
          job.preemptedCount > 0 && job.status === 'queued' ? 'Arquivo salvo · retomada automática' : ''
        ].filter(Boolean).join(' · ');
        setProgress(job.progress || 0, job.stage || 'Processando...', meta);
        pollJob(jobId);
      } catch (err) {
        state.busy = false;
        state.activeJobId = null;
        el.jumpQueueBtn.classList.add('hidden');
        updateButtons();
        S.setAlert(el.alertBox, 'error', err.message || 'Erro de comunicação.');
      }
    }, 900);
  }

  async function promoteActiveJob() {
    if (!state.activeJobId) return;
    const key = el.priorityKeyInput.value.trim();
    if (!key) {
      S.setAlert(el.alertBox, 'error', 'Digite a palavra secreta antes de clicar em "Pular para a vez".');
      el.priorityKeyInput.focus();
      return;
    }
    S.clearAlert(el.alertBox);
    el.jumpQueueBtn.disabled = true;
    try {
      const res = await fetch(`/api/convert/jobs/${state.activeJobId}/priority`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ priorityKey: key })
      });
      const parsed = await S.readJsonSafe(res);
      if (!res.ok || !parsed.data) throw new Error(S.friendlyHttpError(res, parsed, 'Palavra secreta recusada.'));
      setPriorityTag(true);
      el.jumpQueueBtn.classList.add('hidden');
      S.setAlert(el.alertBox, 'success', 'Prioridade confirmada! Você assumiu a vez na fila.');
    } catch (err) {
      S.setAlert(el.alertBox, 'error', err.message || 'Não foi possível aplicar prioridade.');
    } finally {
      el.jumpQueueBtn.disabled = false;
    }
  }

  async function startUpscale(sampleOnly = false) {
    if (!state.file || state.busy) return;
    S.clearAlert(el.alertBox);
    clearResultUrls();
    state.busy = true;
    state.aborted = false;
    el.jumpQueueBtn.classList.add('hidden');
    updateButtons();

    try {
      if (isAiActive() && !sampleOnly) {
        await runAiImageUpscale();
        state.busy = false;
        updateButtons();
        return;
      }

      const priorityKey = el.priorityKeyInput.value.trim();
      setPriorityTag(false);
      setProgress(0, sampleOnly ? 'Preparando amostra de 5s...' : 'Iniciando trabalho de upscale...');
      const payload = {
        kind: state.kind,
        filename: state.file.name,
        fileSize: state.file.size,
        targetFormat: state.outputFormat,
        options: buildServerOptions(sampleOnly)
      };
      if (priorityKey) payload.priorityKey = priorityKey;

      const res = await fetch('/api/convert/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const parsed = await S.readJsonSafe(res);
      if (!res.ok || !parsed.data) {
        throw new Error(S.friendlyHttpError(res, parsed, 'Não foi possível iniciar o upscale.'));
      }

      state.activeJobId = parsed.data.jobId;
      setPriorityTag(Boolean(parsed.data.priority));
      await S.uploadChunks(state.activeJobId, state.file, parsed.data.chunkSizeBytes || state.serverChunkSize, {
        isAborted: () => state.aborted,
        onProgress: (done, total) => setProgress((done / total) * 100, 'Enviando em blocos seguros...', `${S.formatBytes(done)} / ${S.formatBytes(total)}`)
      });

      const startRes = await fetch(`/api/convert/jobs/${state.activeJobId}/start`, { method: 'POST' });
      const startParsed = await S.readJsonSafe(startRes);
      if (!startRes.ok) throw new Error(S.friendlyHttpError(startRes, startParsed, 'Falha ao iniciar no servidor.'));
      const started = startParsed.data || {};
      el.jumpQueueBtn.classList.toggle('hidden', !(started.status === 'queued' && !started.priority));
      setProgress(started.progress || 1, started.stage || 'Processando upscale no servidor...', started.upscaleQueuePosition > 0 ? `Fila: #${started.upscaleQueuePosition}` : '');
      refreshQueueSummary();
      pollJob(state.activeJobId);
    } catch (err) {
      state.busy = false;
      state.activeJobId = null;
      el.jumpQueueBtn.classList.add('hidden');
      updateButtons();
      if (err && err.message === 'Cancelado') {
        setProgress(0, 'Cancelado', 'Processamento interrompido.');
        return;
      }
      S.setAlert(el.alertBox, 'error', err.message || 'Erro inesperado no upscale.');
    }
  }

  async function cancelCurrentJob() {
    state.aborted = true;
    if (state.pollTimer) { clearTimeout(state.pollTimer); state.pollTimer = null; }
    if (state.activeJobId) {
      try { await fetch(`/api/convert/jobs/${state.activeJobId}`, { method: 'DELETE' }); } catch {}
      state.activeJobId = null;
    }
    state.busy = false;
    el.jumpQueueBtn.classList.add('hidden');
    updateButtons();
    setProgress(0, 'Cancelado', 'Operação interrompida.');
  }

  // Wiring
  el.fileInput.addEventListener('change', (e) => { if (e.target.files && e.target.files[0]) handleFileSelected(e.target.files[0]); });
  el.videoInput.addEventListener('change', (e) => { if (e.target.files && e.target.files[0]) handleFileSelected(e.target.files[0]); el.videoInput.value = ''; });
  el.imageInput.addEventListener('change', (e) => { if (e.target.files && e.target.files[0]) handleFileSelected(e.target.files[0]); el.imageInput.value = ''; });
  el.pickVideoBtn.addEventListener('click', () => el.videoInput.click());
  el.pickImageBtn.addEventListener('click', () => el.imageInput.click());

  el.dropzone.addEventListener('dragover', (e) => { e.preventDefault(); el.dropzone.classList.add('dragover'); });
  el.dropzone.addEventListener('dragleave', () => el.dropzone.classList.remove('dragover'));
  el.dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    el.dropzone.classList.remove('dragover');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) handleFileSelected(e.dataTransfer.files[0]);
  });

  for (const btn of el.engineBtns) {
    btn.addEventListener('click', () => {
      state.imageEngine = btn.dataset.upEngine;
      state.aiResultReady = false;
      syncModeVisibility();
      drawComparisonPreview();
    });
  }
  el.aiPreResize.addEventListener('change', updateSpecs);

  el.clearBtn.addEventListener('click', clearFile);
  el.startBtn.addEventListener('click', () => startUpscale(false));
  el.sampleBtn.addEventListener('click', () => startUpscale(true));
  el.cancelBtn.addEventListener('click', cancelCurrentJob);
  el.jumpQueueBtn.addEventListener('click', promoteActiveJob);
  el.toggleKeyBtn.addEventListener('click', () => {
    const showing = el.priorityKeyInput.type === 'text';
    el.priorityKeyInput.type = showing ? 'password' : 'text';
    el.toggleKeyBtn.textContent = showing ? 'Mostrar' : 'Ocultar';
  });

  for (const btn of el.presetGrid.querySelectorAll('.option-card-btn')) {
    btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
  }
  [el.sharpnessRange, el.denoiseRange, el.scalerSelect, el.crfRange, el.imgQualityRange, el.optDeblock, el.optDeband, el.optDeinterlace, el.optColor].forEach((input) => {
    input.addEventListener('input', markCustomPreset);
    input.addEventListener('change', markCustomPreset);
  });

  // Before/After pointer slider
  function moveSliderFromEvent(e) {
    const rect = el.compareStage.getBoundingClientRect();
    if (!rect.width) return;
    updateCompareSplit(((e.clientX - rect.left) / rect.width) * 100);
  }
  el.compareStage.addEventListener('pointerdown', (e) => {
    state.draggingCompare = true;
    try { el.compareStage.setPointerCapture(e.pointerId); } catch {}
    moveSliderFromEvent(e);
  });
  el.compareStage.addEventListener('pointermove', (e) => {
    if (!state.draggingCompare) return;
    moveSliderFromEvent(e);
  });
  ['pointerup', 'pointercancel'].forEach((ev) => {
    el.compareStage.addEventListener(ev, () => { state.draggingCompare = false; });
  });

  refreshQueueSummary();
  syncModeVisibility();
  updateButtons();
};
