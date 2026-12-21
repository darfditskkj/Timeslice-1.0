window.initEffectCraftTab = function initEffectCraftTab() {
  const $ = (id) => document.getElementById(id);

  const el = {
    shell: $('ec-shell'),
    frame: $('ec-frame'),
    reloadBtn: $('ec-reload-btn'),
    fullscreenBtn: $('ec-fullscreen-btn'),
    openLink: $('ec-open-link'),
    modeButtons: document.querySelectorAll('#view-effectcraft [data-ec-mode]')
  };

  let currentMode = 'auto';
  let loaded = false;

  function buildSrc(mode) {
    if (mode === 'webgl') return './effectcraft/?webgl';
    if (mode === 'cpu') return './effectcraft/?cpu';
    return './effectcraft/';
  }

  function loadEditor(mode = currentMode, { forceReload = false } = {}) {
    currentMode = mode;
    const nextSrc = buildSrc(mode);

    el.modeButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ecMode === mode);
    });
    if (el.openLink) {
      el.openLink.href = nextSrc;
    }

    if (!loaded || forceReload || el.frame.getAttribute('src') !== nextSrc) {
      loaded = true;
      el.frame.src = nextSrc;
    }
  }

  function isFullscreen() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function syncFullscreenButton() {
    const active = isFullscreen();
    el.fullscreenBtn.textContent = active ? 'Sair da tela cheia' : 'Tela cheia';
    el.shell.classList.toggle('is-fullscreen', active);
  }

  async function toggleFullscreen() {
    try {
      if (isFullscreen()) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        try {
          if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
        } catch {}
        return;
      }

      if (el.shell.requestFullscreen) {
        await el.shell.requestFullscreen();
      } else if (el.shell.webkitRequestFullscreen) {
        el.shell.webkitRequestFullscreen();
      } else {
        // Fallback for browsers without element Fullscreen API (e.g. iOS Safari)
        el.openLink.click();
        return;
      }

      // Attempt landscape lock on supported mobile browsers (Android/Chromium)
      try {
        if (screen.orientation && typeof screen.orientation.lock === 'function') {
          await screen.orientation.lock('landscape');
        }
      } catch {
        // Ignored on desktop or browsers that restrict orientation lock
      }
    } catch {
      el.openLink.click();
    }
  }

  el.modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      loadEditor(btn.dataset.ecMode || 'auto', { forceReload: true });
    });
  });

  el.reloadBtn.addEventListener('click', () => {
    loadEditor(currentMode, { forceReload: true });
  });

  el.fullscreenBtn.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', syncFullscreenButton);
  document.addEventListener('webkitfullscreenchange', syncFullscreenButton);

  syncFullscreenButton();
  loadEditor('auto');
};
