window.initEffectCraftTab = function initEffectCraftTab() {
  const $ = (id) => document.getElementById(id);

  const el = {
    openLink: $('ec-open-link'),
    specRenderer: $('ec-spec-renderer'),
    modeButtons: document.querySelectorAll('#view-effectcraft [data-ec-mode]')
  };

  const MODES = {
    auto: {
      href: './effectcraft/',
      label: 'Automático (WebGPU / WebGL2)'
    },
    webgl: {
      href: './effectcraft/?webgl',
      label: 'WebGL2'
    },
    cpu: {
      href: './effectcraft/?cpu',
      label: 'CPU (compatibilidade)'
    }
  };

  function selectMode(mode) {
    const key = Object.prototype.hasOwnProperty.call(MODES, mode) ? mode : 'auto';
    const config = MODES[key];

    el.modeButtons.forEach((btn) => {
      const active = btn.dataset.ecMode === key;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (el.openLink) {
      el.openLink.href = config.href;
    }
    if (el.specRenderer) {
      el.specRenderer.textContent = config.label;
    }
  }

  el.modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectMode(btn.dataset.ecMode || 'auto');
    });
  });

  selectMode('auto');
};

