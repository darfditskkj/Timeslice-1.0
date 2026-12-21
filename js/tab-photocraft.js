window.initPhotoCraftTab = function initPhotoCraftTab() {
  const $ = (id) => document.getElementById(id);

  const el = {
    openLink: $('pc-open-link'),
    specRenderer: $('pc-spec-renderer'),
    specCache: $('pc-spec-cache'),
    specPersist: $('pc-spec-persist'),
    cacheCard: $('pc-cache-card'),
    cacheBadge: $('pc-cache-badge'),
    cacheTitle: $('pc-cache-title'),
    cacheMeta: $('pc-cache-meta'),
    cacheProgress: $('pc-cache-progress'),
    cacheProgressBar: $('pc-cache-progress-bar'),
    cacheBtn: $('pc-cache-btn'),
    cacheClearBtn: $('pc-cache-clear-btn'),
    cacheAlert: $('pc-cache-alert'),
    modeButtons: document.querySelectorAll('#view-photocraft [data-pc-mode]')
  };

  const MODES = {
    auto: {
      href: './photocraft/',
      label: 'Automático (WebGPU / WebGL2)'
    },
    webgl: {
      href: './photocraft/?webgl',
      label: 'WebGL2'
    },
    cpu: {
      href: './photocraft/?cpu',
      label: 'CPU (compatibilidade)'
    }
  };

  let cacheModulePromise = null;
  let busy = false;
  let lastStatus = null;

  function loadCacheModule() {
    if (!cacheModulePromise) {
      const moduleUrl = new URL('./photocraft/cache.js', window.location.href).href;
      cacheModulePromise = import(moduleUrl);
    }
    return cacheModulePromise;
  }

  function showAlert(message) {
    if (!el.cacheAlert) return;
    if (!message) {
      el.cacheAlert.textContent = '';
      el.cacheAlert.classList.remove('visible');
      return;
    }
    el.cacheAlert.textContent = message;
    el.cacheAlert.classList.add('visible');
  }

  function setProgress(percent, label) {
    if (!el.cacheProgress || !el.cacheProgressBar) return;
    if (percent === null) {
      el.cacheProgress.classList.remove('is-active');
      el.cacheProgressBar.style.width = '0%';
      return;
    }
    el.cacheProgress.classList.add('is-active');
    el.cacheProgressBar.style.width = `${Math.max(4, Math.min(100, percent))}%`;
    if (el.cacheMeta && label) {
      el.cacheMeta.textContent = label;
    }
  }

  function selectMode(mode) {
    const key = Object.prototype.hasOwnProperty.call(MODES, mode) ? mode : 'auto';
    const config = MODES[key];

    el.modeButtons.forEach((btn) => {
      const active = btn.dataset.pcMode === key;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (el.openLink) el.openLink.href = config.href;
    if (el.specRenderer) el.specRenderer.textContent = config.label;
  }

  function renderStatus(status, formatMB) {
    lastStatus = status;
    if (!status || !status.supported) {
      if (el.cacheCard) el.cacheCard.dataset.state = 'unsupported';
      if (el.cacheBadge) el.cacheBadge.textContent = 'Indisponível';
      if (el.cacheTitle) el.cacheTitle.textContent = 'Cache local indisponível';
      if (el.cacheMeta) {
        el.cacheMeta.textContent = 'Este navegador ou modo anônimo bloqueia armazenamento persistente. O PhotoCraft ainda funciona, mas baixa ao abrir.';
      }
      if (el.cacheBtn) el.cacheBtn.disabled = true;
      if (el.cacheClearBtn) el.cacheClearBtn.hidden = true;
      if (el.specCache) el.specCache.textContent = 'Indisponível';
      if (el.specPersist) el.specPersist.textContent = 'Não suportado';
      return;
    }

    const quotaNote = status.quotaBytes > 0
      ? ` · Espaço usado: ${formatMB(status.usageBytes)} de ${formatMB(status.quotaBytes)}`
      : '';

    if (status.partsCached) {
      if (el.cacheCard) el.cacheCard.dataset.state = 'ready';
      if (el.cacheBadge) el.cacheBadge.textContent = status.persisted ? 'Salvo · Protegido' : 'Salvo no navegador';
      if (el.cacheTitle) el.cacheTitle.textContent = 'PhotoCraft pronto na memória do navegador';
      if (el.cacheMeta) {
        el.cacheMeta.textContent = `Motor salvo (${formatMB(status.partsBytes)}) + ${status.shellCount}/${status.shellTotal} arquivos offline. Abre direto do cache local sem baixar novamente${quotaNote}.`;
      }
      if (el.cacheBtn) {
        el.cacheBtn.textContent = 'Reinstalar cache';
        el.cacheBtn.disabled = busy;
      }
      if (el.cacheClearBtn) {
        el.cacheClearBtn.hidden = false;
        el.cacheClearBtn.disabled = busy;
      }
      if (el.specCache) el.specCache.textContent = `Salvo (${formatMB(status.partsBytes)})`;
    } else {
      if (el.cacheCard) el.cacheCard.dataset.state = 'empty';
      if (el.cacheBadge) el.cacheBadge.textContent = 'Não baixado';
      if (el.cacheTitle) el.cacheTitle.textContent = 'Baixar e salvar no navegador';
      if (el.cacheMeta) {
        el.cacheMeta.textContent = `Baixa ~33 MB uma única vez e deixa os arquivos salvos na memória do navegador para abrir rápido e com mais estabilidade em projetos pesados${quotaNote}.`;
      }
      if (el.cacheBtn) {
        el.cacheBtn.textContent = 'Baixar e salvar no navegador';
        el.cacheBtn.disabled = busy;
      }
      if (el.cacheClearBtn) {
        el.cacheClearBtn.hidden = status.shellCount === 0 && status.partsCount === 0;
        el.cacheClearBtn.disabled = busy;
      }
      if (el.specCache) el.specCache.textContent = 'Não baixado';
    }

    if (el.specPersist) {
      el.specPersist.textContent = status.persisted ? 'Protegido' : 'Padrão do navegador';
    }
  }

  async function refreshStatus() {
    try {
      const mod = await loadCacheModule();
      const status = await mod.getCacheStatus();
      renderStatus(status, mod.formatMB);
    } catch (err) {
      showAlert('Não foi possível consultar o cache local do navegador.');
      console.warn('PhotoCraft cache status error:', err);
    }
  }

  async function handleDownload() {
    if (busy) return;
    busy = true;
    showAlert('');
    if (el.cacheBtn) {
      el.cacheBtn.disabled = true;
      el.cacheBtn.textContent = 'Baixando e salvando…';
    }
    if (el.cacheClearBtn) el.cacheClearBtn.disabled = true;
    if (el.cacheCard) el.cacheCard.dataset.state = 'working';
    if (el.cacheBadge) el.cacheBadge.textContent = 'Salvando…';
    setProgress(4, 'Preparando download…');

    try {
      const mod = await loadCacheModule();
      const force = Boolean(lastStatus && lastStatus.partsCached);
      const status = await mod.downloadAndCache({
        force,
        onProgress: (p) => {
          setProgress(typeof p.percent === 'number' ? p.percent : 50, p.label);
        }
      });
      setProgress(null);
      busy = false;
      renderStatus(status, mod.formatMB);
    } catch (err) {
      setProgress(null);
      busy = false;
      showAlert(err && err.message ? err.message : 'Falha ao salvar o PhotoCraft no navegador. Verifique espaço livre e conexão.');
      await refreshStatus();
    }
  }

  async function handleClear() {
    if (busy) return;
    busy = true;
    showAlert('');
    if (el.cacheBtn) el.cacheBtn.disabled = true;
    if (el.cacheClearBtn) el.cacheClearBtn.disabled = true;
    try {
      const mod = await loadCacheModule();
      const status = await mod.clearPhotoCraftCache();
      busy = false;
      renderStatus(status, mod.formatMB);
    } catch (err) {
      busy = false;
      showAlert(err && err.message ? err.message : 'Não foi possível limpar o cache local.');
      await refreshStatus();
    }
  }

  el.modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectMode(btn.dataset.pcMode || 'auto');
    });
  });

  if (el.cacheBtn) el.cacheBtn.addEventListener('click', handleDownload);
  if (el.cacheClearBtn) el.cacheClearBtn.addEventListener('click', handleClear);

  selectMode('auto');
  refreshStatus();
};
