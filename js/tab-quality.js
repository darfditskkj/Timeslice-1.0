window.initQualityTab = function initQualityTab() {
  const S = window.StudioShared;
  const dropzone = document.getElementById('q-dropzone');
  const fileInput = document.getElementById('q-file-input');
  const videoPicker = document.getElementById('q-video-picker');
  const imagePicker = document.getElementById('q-image-picker');
  const pickVideoBtn = document.getElementById('q-pick-video-btn');
  const pickImageBtn = document.getElementById('q-pick-image-btn');
  const dropTitle = document.getElementById('q-drop-title');
  const dropSub = document.getElementById('q-drop-sub');
  const detectedBar = document.getElementById('q-detected-bar');
  const previewBox = document.getElementById('q-preview-box');
  const detectedKind = document.getElementById('q-detected-kind');
  const fileNameEl = document.getElementById('q-file-name');
  const fileDetailsEl = document.getElementById('q-file-details');
  const clearBtn = document.getElementById('q-clear-btn');

  const modeButtons = document.querySelectorAll('[data-q-mode]');
  const processBtn = document.getElementById('q-process-btn');
  const downloadBtn = document.getElementById('q-download-btn');
  const openUpscaleBtn = document.getElementById('q-open-upscale-btn');

  const statusPanel = document.getElementById('q-status-panel');
  const statusTitle = document.getElementById('q-status-title');
  const statusPct = document.getElementById('q-status-pct');
  const progressBar = document.getElementById('q-progress-bar');
  const statusMeta = document.getElementById('q-status-meta');
  const logBox = document.getElementById('q-log-box');
  const alertBox = document.getElementById('q-alert');

  const specMode = document.getElementById('q-spec-mode');
  const specKind = document.getElementById('q-spec-kind');
  const specOut = document.getElementById('q-spec-out');

  let currentMode = 'V1';
  let selectedFile = null;
  let selectedKind = 'video';
  let previewUrl = null;
  let outputUrl = null;
  let busy = false;

  function addLog(msg, type = '') {
    const line = document.createElement('div');
    line.className = `log-entry ${type}`.trim();
    line.textContent = `> ${msg}`;
    logBox.appendChild(line);
    logBox.scrollTop = logBox.scrollHeight;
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

  function setMode(mode) {
    currentMode = mode;
    for (const btn of modeButtons) {
      btn.classList.toggle('active', btn.dataset.qMode === mode);
    }
    const labels = {
      V1: 'V1 · Remux rápido',
      V2: 'V2 · Alta fidelidade (CRF 14)',
      V3: 'V3 · Upscale 2× + Nitidez'
    };
    specMode.textContent = labels[mode] || mode;
    specOut.textContent = mode === 'V3'
      ? (selectedKind === 'image' ? 'PNG 2×' : 'MP4 2×')
      : 'MP4 normalizado';
    processBtn.textContent = mode === 'V3' ? 'Aplicar Upscale 2×' : 'Iniciar otimização';
    addLog(`Modo alterado para ${labels[mode] || mode}.`);
  }

  function clearFile() {
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
    if (outputUrl) { URL.revokeObjectURL(outputUrl); outputUrl = null; }
    selectedFile = null;
    fileInput.value = '';
    previewBox.replaceChildren();
    detectedBar.classList.remove('visible');
    dropzone.classList.remove('compact');
    dropTitle.textContent = 'Clique ou arraste um vídeo ou imagem';
    dropSub.textContent = 'MP4/MOV para otimização V1/V2 ou vídeos e imagens para Upscale 2× (V3)';
    downloadBtn.classList.add('hidden');
    statusPanel.classList.remove('visible');
    S.clearAlert(alertBox);
    processBtn.disabled = true;
    specKind.textContent = '—';
  }

  async function onFileChosen(file) {
    if (!file) return;
    clearFile();
    selectedFile = file;
    const detected = await S.detectMediaType(file);
    selectedKind = detected.kind === 'image' ? 'image' : 'video';

    dropzone.classList.add('compact');
    dropTitle.textContent = 'Trocar arquivo';
    dropSub.textContent = `${file.name} (${S.formatBytes(file.size)})`;
    detectedKind.textContent = selectedKind === 'image'
      ? `Imagem detectada · ${detected.fmt.toUpperCase()}`
      : `Vídeo detectado · ${detected.fmt.toUpperCase()}`;
    fileNameEl.textContent = file.name;
    fileDetailsEl.textContent = S.formatBytes(file.size);
    detectedBar.classList.add('visible');
    specKind.textContent = selectedKind === 'image' ? 'Imagem' : 'Vídeo';

    previewUrl = URL.createObjectURL(file);
    if (selectedKind === 'image') {
      const img = document.createElement('img');
      img.alt = 'Prévia da imagem';
      img.src = previewUrl;
      img.onload = () => {
        if (selectedFile === file) {
          fileDetailsEl.textContent = `${S.formatBytes(file.size)} · ${img.naturalWidth}×${img.naturalHeight} px`;
        }
      };
      previewBox.appendChild(img);
      if (currentMode !== 'V3') {
        setMode('V3');
        addLog('Imagem detectada: modo V3 (Upscale 2×) ativado automaticamente.');
      }
    } else {
      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.preload = 'metadata';
      v.src = previewUrl;
      v.onloadedmetadata = () => {
        if (selectedFile !== file) return;
        const parts = [S.formatBytes(file.size)];
        if (v.videoWidth && v.videoHeight) parts.push(`${v.videoWidth}×${v.videoHeight}`);
        if (Number.isFinite(v.duration) && v.duration > 0) parts.push(S.formatDuration(v.duration));
        fileDetailsEl.textContent = parts.join(' · ');
      };
      previewBox.appendChild(v);
    }

    specOut.textContent = currentMode === 'V3'
      ? (selectedKind === 'image' ? 'PNG 2×' : 'MP4 2×')
      : 'MP4 normalizado';
    processBtn.disabled = false;
    addLog(`Arquivo selecionado: ${file.name}`);
  }

  async function applyBinaryNormalization(buffer) {
    const bytes = new Uint8Array(buffer);
    const hdlrSearch = [104, 100, 108, 114]; // 'hdlr'
    const limit = Math.min(bytes.length - 36, 10000);
    for (let i = 0; i < limit; i++) {
      if (bytes[i] === hdlrSearch[0] && bytes[i + 1] === hdlrSearch[1] &&
          bytes[i + 2] === hdlrSearch[2] && bytes[i + 3] === hdlrSearch[3]) {
        const pos = i + 24;
        const patch = 'VideoHandler';
        for (let j = 0; j < patch.length; j++) bytes[pos + j] = patch.charCodeAt(j);
        break;
      }
    }
    return bytes;
  }

  async function runServerUpscale(file, kind) {
    const targetFormat = kind === 'image' ? 'png' : 'mp4';
    const options = kind === 'image'
      ? { quality: 95, stripMetadata: true, autoFit4k: true, upscale: { enabled: true, preset: 'sharp', scale: '2x', scaler: 'lanczos', sharpness: 60, denoise: 20, colorBoost: false } }
      : { crf: 17, speed: 'fast', fps: 'original', audioBitrate: '256k', upscale: { enabled: true, preset: 'sharp', scale: '2x', scaler: 'lanczos', sharpness: 60, denoise: 20, deblock: true, deband: false, deinterlace: false, colorBoost: false, sampleOnly: false } };

    const createRes = await fetch('/api/convert/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, filename: file.name, fileSize: file.size, targetFormat, options })
    });
    if (createRes.status === 404 || createRes.status === 405) return false;
    const created = await S.readJsonSafe(createRes);
    if (!createRes.ok || !created.data || !created.data.jobId) {
      throw new Error(S.friendlyHttpError(createRes, created, 'Erro ao iniciar upscale.'));
    }

    const jobId = created.data.jobId;
    await S.uploadChunks(jobId, file, created.data.chunkSizeBytes || 1024 * 1024, {
      onProgress: (done, total) => updateProgress((done / total) * 40, 'Enviando arquivo ao servidor...', `${S.formatBytes(done)} / ${S.formatBytes(total)}`)
    });

    const startRes = await fetch(`/api/convert/jobs/${jobId}/start`, { method: 'POST' });
    if (!startRes.ok) throw new Error('Falha ao iniciar upscale no servidor.');
    addLog('Aplicando upscale 2× e nitidez no servidor...');

    while (true) {
      await new Promise((r) => setTimeout(r, 850));
      const stRes = await fetch(`/api/convert/jobs/${jobId}`);
      const st = await S.readJsonSafe(stRes);
      if (!stRes.ok || !st.data) throw new Error('Erro ao consultar progresso.');
      const job = st.data;
      if (job.status === 'completed') {
        updateProgress(100, 'Upscale 2× concluído', S.formatBytes(job.outputSize), true);
        downloadBtn.href = job.downloadUrl;
        downloadBtn.download = job.downloadName;
        downloadBtn.classList.remove('hidden');
        S.triggerDownload(job.downloadUrl, job.downloadName);
        const mi = job.mediaInfo || {};
        addLog(`Upscale concluído${mi.width && mi.targetWidth ? ` (${mi.width}×${mi.height} → ${mi.targetWidth}×${mi.targetHeight})` : ''}!`, 'success');
        S.setAlert(alertBox, 'success', 'Upscale 2× pronto! O download foi iniciado automaticamente.');
        return true;
      }
      if (job.status === 'error') throw new Error(job.error || 'Erro no upscale.');
      updateProgress(40 + Math.round((job.progress || 0) * 0.6), job.stage || 'Processando upscale 2×...', job.speed ? `Velocidade: ${job.speed}` : '');
    }
  }

  async function runLocalImageUpscale(file) {
    addLog('Aplicando upscale 2× local na imagem...');
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error('Imagem não suportada pelo navegador.'));
        img.src = url;
      });
      const target = S.computeTargetDims(img.naturalWidth, img.naturalHeight, '2x', false);
      const canvas = document.createElement('canvas');
      canvas.width = target.w;
      canvas.height = target.h;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, target.w, target.h);
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
      outputUrl = URL.createObjectURL(blob);
      const outName = `${S.sanitizeStem(file.name)}_upscale.png`;
      downloadBtn.href = outputUrl;
      downloadBtn.download = outName;
      downloadBtn.classList.remove('hidden');
      S.triggerDownload(outputUrl, outName);
      updateProgress(100, 'Upscale 2× concluído (local)', `${img.naturalWidth}×${img.naturalHeight} → ${target.w}×${target.h}`, true);
      addLog(`Imagem pronta (${img.naturalWidth}×${img.naturalHeight} → ${target.w}×${target.h})!`, 'success');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function startProcess() {
    if (!selectedFile || busy) {
      if (!selectedFile) addLog('Selecione um vídeo ou imagem primeiro!', 'error');
      return;
    }

    busy = true;
    processBtn.disabled = true;
    downloadBtn.classList.add('hidden');
    S.clearAlert(alertBox);
    if (outputUrl) { URL.revokeObjectURL(outputUrl); outputUrl = null; }

    try {
      updateProgress(4, `Preparando pipeline ${currentMode}...`);

      if (currentMode === 'V3' || selectedKind === 'image') {
        const handled = await runServerUpscale(selectedFile, selectedKind);
        if (handled) return;
        if (selectedKind === 'image') {
          await runLocalImageUpscale(selectedFile);
          return;
        }
      }

      const { ffmpeg, fetchFile } = await S.ensureFFmpeg((msg) => addLog(msg));
      ffmpeg.setProgress(({ ratio }) => {
        if (Number.isFinite(ratio)) {
          updateProgress(Math.min(99, Math.max(10, Math.round(ratio * 100))), `Executando ${currentMode}...`);
        }
      });

      addLog(`Iniciando pipeline ${currentMode}...`);
      ffmpeg.FS('writeFile', 'ast_in.bin', await fetchFile(selectedFile));

      if (currentMode === 'V1') {
        await ffmpeg.run('-i', 'ast_in.bin', '-c', 'copy', '-map_metadata', '-1', '-movflags', '+faststart', 'ast_out.mp4');
      } else if (currentMode === 'V2') {
        addLog('Re-encode de alta fidelidade (CRF 14)...');
        await ffmpeg.run('-i', 'ast_in.bin', '-c:v', 'libx264', '-crf', '14', '-preset', 'faster', '-pix_fmt', 'yuv420p', '-map_metadata', '-1', '-movflags', '+faststart', 'ast_out.mp4');
      } else {
        addLog('Upscale local 2× (Lanczos + nitidez)...');
        await ffmpeg.run(
          '-i', 'ast_in.bin',
          '-vf', 'scale=min(3840\\,iw*2):-2:flags=lanczos,unsharp=5:5:0.65:5:5:0.0',
          '-c:v', 'libx264', '-crf', '17', '-preset', 'veryfast',
          '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', 'ast_out.mp4'
        );
      }

      addLog('Aplicando normalização binária AST...');
      const data = ffmpeg.FS('readFile', 'ast_out.mp4');
      const finalData = currentMode === 'V3' ? data.buffer : await applyBinaryNormalization(data.buffer);
      const blob = new Blob([finalData], { type: 'video/mp4' });
      outputUrl = URL.createObjectURL(blob);
      const outName = `${currentMode === 'V3' ? 'upscale_2x_' : 'optimized_' + currentMode + '_'}${S.sanitizeStem(selectedFile.name)}.mp4`;

      downloadBtn.href = outputUrl;
      downloadBtn.download = outName;
      downloadBtn.classList.remove('hidden');
      S.triggerDownload(outputUrl, outName);

      updateProgress(100, 'Concluído com sucesso', S.formatBytes(blob.size), true);
      addLog('Concluído com sucesso!', 'success');
      S.setAlert(alertBox, 'success', 'Arquivo otimizado e download iniciado!');
      try { ffmpeg.FS('unlink', 'ast_in.bin'); } catch {}
      try { ffmpeg.FS('unlink', 'ast_out.mp4'); } catch {}
    } catch (err) {
      addLog(err && err.message ? err.message : 'Erro no processamento.', 'error');
      S.setAlert(alertBox, 'error', err && err.message ? err.message : 'Erro no processamento.');
      updateProgress(0, 'Falha no processamento');
    } finally {
      busy = false;
      processBtn.disabled = !selectedFile;
    }
  }

  for (const btn of modeButtons) {
    btn.addEventListener('click', () => setMode(btn.dataset.qMode));
  }
  fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) onFileChosen(e.target.files[0]);
  });
  videoPicker.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) onFileChosen(e.target.files[0]);
    videoPicker.value = '';
  });
  imagePicker.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) onFileChosen(e.target.files[0]);
    imagePicker.value = '';
  });
  pickVideoBtn.addEventListener('click', () => videoPicker.click());
  pickImageBtn.addEventListener('click', () => imagePicker.click());
  dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) onFileChosen(e.dataTransfer.files[0]);
  });
  clearBtn.addEventListener('click', clearFile);
  processBtn.addEventListener('click', startProcess);
  if (openUpscaleBtn) {
    openUpscaleBtn.addEventListener('click', () => window.switchStudioTab('upscale'));
  }
};
