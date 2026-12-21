(() => {
  const VALID_TABS = new Set(['home', 'timeslice', 'quality', 'converter', 'upscale', 'audio', 'downloader', 'effectcraft', 'photocraft', 'vocal']);
  const initialized = new Set();

  const INITIALIZERS = {
    timeslice: () => window.initTimeSliceTab && window.initTimeSliceTab(),
    quality: () => window.initQualityTab && window.initQualityTab(),
    converter: () => window.initConverterTab && window.initConverterTab(),
    upscale: () => window.initUpscaleTab && window.initUpscaleTab(),
    audio: () => window.initAudioTab && window.initAudioTab(),
    downloader: () => window.initDownloaderTab && window.initDownloaderTab(),
    effectcraft: () => window.initEffectCraftTab && window.initEffectCraftTab(),
    photocraft: () => window.initPhotoCraftTab && window.initPhotoCraftTab(),
    vocal: () => window.initVocalTab && window.initVocalTab()
  };

  function getInitialTab() {
    const params = new URLSearchParams(window.location.search);
    const t = (params.get('tab') || '').toLowerCase();
    return VALID_TABS.has(t) ? t : 'home';
  }

  function switchStudioTab(tabId, { pushUrl = true } = {}) {
    const target = VALID_TABS.has(tabId) ? tabId : 'home';

    document.body.classList.toggle('ec-active', target === 'effectcraft');

    for (const btn of document.querySelectorAll('.nav-tab')) {
      const isActive = btn.dataset.target === target;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
      if (isActive && typeof btn.scrollIntoView === 'function') {
        btn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
      }
    }

    for (const view of document.querySelectorAll('.tab-view')) {
      view.classList.toggle('active', view.id === `view-${target}`);
    }

    if (!initialized.has(target) && INITIALIZERS[target]) {
      initialized.add(target);
      try {
        INITIALIZERS[target]();
      } catch (err) {
        console.error(`Error initializing tab ${target}:`, err);
      }
    }

    if (pushUrl) {
      const url = new URL(window.location.href);
      if (target === 'home') url.searchParams.delete('tab');
      else url.searchParams.set('tab', target);
      window.history.replaceState({ tab: target }, '', url.toString());
    }

    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  window.switchStudioTab = switchStudioTab;

  document.addEventListener('DOMContentLoaded', () => {
    for (const btn of document.querySelectorAll('[data-target]')) {
      btn.addEventListener('click', () => switchStudioTab(btn.dataset.target));
    }
    for (const card of document.querySelectorAll('[data-open-tab]')) {
      card.addEventListener('click', () => switchStudioTab(card.dataset.openTab));
    }

    window.addEventListener('popstate', () => {
      switchStudioTab(getInitialTab(), { pushUrl: false });
    });

    switchStudioTab(getInitialTab(), { pushUrl: false });
  });
})();
