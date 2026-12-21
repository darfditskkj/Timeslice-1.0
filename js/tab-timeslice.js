window.initTimeSliceTab = function initTimeSliceTab() {
  const S = window.StudioShared;
  const dropzone = document.getElementById('ts-dropzone');
  const fileInput = document.getElementById('ts-file-input');
  const dropTitle = document.getElementById('ts-drop-title');
  const dropSub = document.getElementById('ts-drop-sub');
  const detectedBar = document.getElementById('ts-detected-bar');
  const previewBox = document.getElementById('ts-preview-box');
  const fileNameEl = document.getElementById('ts-file-name');
  const fileDetailsEl = document.getElementById('ts-file-details');
  const clearBtn = document.getElementById('ts-clear-btn');

  const slicesInput = document.getElementById('ts-slices');
  const slicesVal = document.getElementById('ts-slices-val');
  const delayInput = document.getElementById('ts-delay');
  const modeSelect = document.getElementById('ts-mode');
  const flowSelect = document.getElementById('ts-flow');
  const mobileWarn = document.getElementById('ts-mobile-warn');

  const renderBtn = document.getElementById('ts-render-btn');
  const downloadBtn = document.getElementById('ts-download-btn');
  const statusPanel = document.getElementById('ts-status-panel');
  const statusTitle = document.getElementById('ts-status-title');
  const statusPct = document.getElementById('ts-status-pct');
  const progressBar = document.getElementById('ts-progress-bar');
  const statusMeta = document.getElementById('ts-status-meta');
  const alertBox = document.getElementById('ts-alert');
  const outVideo = document.getElementById('ts-output-video');

  const specSlices = document.getElementById('ts-spec-slices');
  const specDelay = document.getElementById('ts-spec-delay');
  const specMode = document.getElementById('ts-spec-mode');
  const specFlow = document.getElementById('ts-spec-flow');

  let selectedFile = null;
  let previewUrl = null;
  let outputUrl = null;
  let busy = false;

  function updateProgress(pct, title, meta = '', done = false) {
    const safe = Math.max(0, Math.min(100, Math.round(pct)));
    statusPanel.classList.add('visible');
    statusTitle.textContent = title;
    statusPct.textContent = `${safe}%`;
    progressBar.style.width = `${safe}%`;
    progressBar.classList.toggle('done', done);
    statusMeta.textContent = meta;
  }

  function syncSpecs() {
    const n = Number(slicesInput.value);
    slicesVal.textContent = String(n);
    specSlices.textContent = `${n} fatias`;
    specDelay.textContent = `${Number(delayInput.value || 0).toFixed(2)} s`;
    specMode.textContent = modeSelect.value === 'horizontal' ? 'Horizontal' : 'Vertical';
    specFlow.textContent = flowSelect.value === 'inverted' ? 'Invertido' : 'Normal';
    mobileWarn.classList.toggle('hidden', n <= 15);
  }

  function clearFile() {
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
    if (outputUrl) { URL.revokeObjectURL(outputUrl); outputUrl = null; }
    selectedFile = null;
    fileInput.value = '';
    previewBox.replaceChildren();
    detectedBar.classList.remove('visible');
    dropzone.classList.remove('compact');
    dropTitle.textContent = 'Clique ou arraste um vídeo';
    dropSub.textContent = 'Processamento 100% local via FFmpeg WebAssembly';
    outVideo.classList.add('hidden');
    outVideo.removeAttribute('src');
    downloadBtn.classList.add('hidden');
    statusPanel.classList.remove('visible');
    S.clearAlert(alertBox);
    renderBtn.disabled = true;
  }

  function handleFile(file) {
    if (!file) return;
    clearFile();
    selectedFile = file;
    dropzone.classList.add('compact');
    dropTitle.textContent = 'Trocar vídeo';
    dropSub.textContent = `${file.name} (${S.formatBytes(file.size)})`;
    fileNameEl.textContent = file.name;
    fileDetailsEl.textContent = S.formatBytes(file.size);
    detectedBar.classList.add('visible');

    previewUrl = URL.createObjectURL(file);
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
    renderBtn.disabled = false;
  }

  async function renderTimeSlice() {
    if (!selectedFile || busy) return;
    busy = true;
    renderBtn.disabled = true;
    downloadBtn.classList.add('hidden');
    outVideo.classList.add('hidden');
    S.clearAlert(alertBox);
    if (outputUrl) { URL.revokeObjectURL(outputUrl); outputUrl = null; }

    try {
      updateProgress(5, 'Inicializando motor FFmpeg WASM...', 'Carregamento local no navegador');
      const { ffmpeg, fetchFile } = await S.ensureFFmpeg((msg) => updateProgress(8, msg));

      ffmpeg.setProgress(({ ratio }) => {
        if (Number.isFinite(ratio)) {
          const pct = Math.min(99, Math.max(12, Math.round(ratio * 100)));
          updateProgress(pct, 'Renderizando fatias temporais...', `H.264 baseline · ${slicesInput.value} fatias`);
        }
      });

      updateProgress(10, 'Alocando vídeo na memória...', S.formatBytes(selectedFile.size));
      ffmpeg.FS('writeFile', 'ts_input.mp4', await fetchFile(selectedFile));

      const n = parseInt(slicesInput.value, 10);
      const d = Number.parseFloat(delayInput.value) || 0.05;
      const isHoriz = modeSelect.value === 'horizontal';
      const isInv = flowSelect.value === 'inverted';

      let filter = `split=${n}`;
      let labels = '';
      for (let i = 0; i < n; i++) labels += `[v${i}]`;
      filter += `${labels};`;

      let stack = '';
      for (let i = 0; i < n; i++) {
        const currentIdx = isInv ? (n - 1 - i) : i;
        const time = Math.max(0, currentIdx * d).toFixed(2);
        const crop = isHoriz
          ? `floor(iw/${n}):ih:floor(iw/${n}*${i}):0`
          : `iw:floor(ih/${n}):0:floor(ih/${n}*${i})`;
        filter += `[v${i}]crop=${crop},trim=start=${time},setpts=PTS-STARTPTS[s${i}];`;
        stack += `[s${i}]`;
      }
      const stackMode = isHoriz ? 'hstack' : 'vstack';
      filter += `${stack}${stackMode}=inputs=${n}:shortest=1,scale=trunc(iw/2)*2:trunc(ih/2)*2`;

      await ffmpeg.run(
        '-i', 'ts_input.mp4',
        '-vf', filter,
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-profile:v', 'baseline',
        '-level', '3.0',
        '-pix_fmt', 'yuv420p',
        '-threads', '0',
        'ts_output.mp4'
      );

      const data = ffmpeg.FS('readFile', 'ts_output.mp4');
      const blob = new Blob([data.buffer], { type: 'video/mp4' });
      outputUrl = URL.createObjectURL(blob);
      const outName = `${S.sanitizeStem(selectedFile.name)}_timeslice.mp4`;

      outVideo.src = outputUrl;
      outVideo.classList.remove('hidden');
      downloadBtn.href = outputUrl;
      downloadBtn.download = outName;
      downloadBtn.classList.remove('hidden');

      updateProgress(100, 'Processamento concluído', `${S.formatBytes(blob.size)} · MP4 pronto`, true);
      S.setAlert(alertBox, 'success', 'Vídeo fatiado com sucesso! Assista abaixo ou clique em Baixar MP4.');

      try { ffmpeg.FS('unlink', 'ts_input.mp4'); } catch {}
      try { ffmpeg.FS('unlink', 'ts_output.mp4'); } catch {}
    } catch (err) {
      console.error(err);
      updateProgress(0, 'Erro no processamento', 'Verifique memória ou reduza o número de fatias.');
      S.setAlert(alertBox, 'error', err && err.message ? err.message : 'Erro crítico de memória ao renderizar no navegador.');
    } finally {
      busy = false;
      renderBtn.disabled = !selectedFile;
    }
  }

  fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
  });
  dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
  });
  clearBtn.addEventListener('click', clearFile);
  renderBtn.addEventListener('click', renderTimeSlice);
  [slicesInput, delayInput, modeSelect, flowSelect].forEach((node) => {
    node.addEventListener('input', syncSpecs);
    node.addEventListener('change', syncSpecs);
  });

  syncSpecs();
};
