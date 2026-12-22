/* TimeSlice Studio PWA / Add-to-Home-Screen helper (iOS & Android)
 * Preserves coi-serviceworker.js intact so SharedArrayBuffer / FFmpeg WASM continue working.
 */
(() => {
  const BANNER_DISMISS_KEY = 'timeslice.installBannerDismissed.v1';

  function isStandaloneMode() {
    try {
      return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        window.navigator.standalone === true;
    } catch {
      return false;
    }
  }

  function detectPlatform() {
    const ua = (navigator.userAgent || '').toLowerCase();
    const isIOS = /iphone|ipad|ipod/.test(ua) ||
      (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
    const isAndroid = /android/.test(ua);
    return { isIOS, isAndroid, isMobile: isIOS || isAndroid };
  }

  function isDismissed() {
    try {
      return localStorage.getItem(BANNER_DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  }

  function setDismissed() {
    try {
      localStorage.setItem(BANNER_DISMISS_KEY, '1');
    } catch {}
  }

  function initPWAInstall() {
    const banner = document.getElementById('ts-install-banner');
    const bannerOpenBtn = document.getElementById('ts-install-banner-btn');
    const bannerDismissBtn = document.getElementById('ts-install-banner-dismiss');
    const topBtn = document.getElementById('ts-install-top-btn');
    const modal = document.getElementById('ts-install-modal');
    const closeBtn = document.getElementById('ts-install-modal-close');
    const doneBtn = document.getElementById('ts-install-modal-done');
    const nativeBtn = document.getElementById('ts-install-native-btn');
    const tabIOS = document.getElementById('ts-install-tab-ios');
    const tabAndroid = document.getElementById('ts-install-tab-android');
    const panelIOS = document.getElementById('ts-install-panel-ios');
    const panelAndroid = document.getElementById('ts-install-panel-android');
    const offlineToast = document.getElementById('ts-offline-toast');

    let deferredPrompt = null;
    let installed = isStandaloneMode();
    const platform = detectPlatform();

    function selectPlatformTab(target) {
      const showIOS = target === 'ios';
      if (tabIOS) {
        tabIOS.classList.toggle('active', showIOS);
        tabIOS.setAttribute('aria-selected', String(showIOS));
      }
      if (tabAndroid) {
        tabAndroid.classList.toggle('active', !showIOS);
        tabAndroid.setAttribute('aria-selected', String(!showIOS));
      }
      if (panelIOS) panelIOS.hidden = !showIOS;
      if (panelAndroid) panelAndroid.hidden = showIOS;
    }

    function syncVisibility() {
      if (installed) {
        if (banner) banner.hidden = true;
        if (topBtn) topBtn.hidden = true;
        if (modal) modal.hidden = true;
        return;
      }
      if (banner) banner.hidden = isDismissed();
      if (topBtn) topBtn.hidden = false;
      if (nativeBtn) nativeBtn.hidden = !deferredPrompt;
    }

    function openGuide() {
      if (!modal) return;
      selectPlatformTab(platform.isIOS ? 'ios' : 'android');
      if (nativeBtn) nativeBtn.hidden = !deferredPrompt;
      modal.hidden = false;
      if (window.TimeSliceI18n) window.TimeSliceI18n.apply();
      if (typeof closeBtn?.focus === 'function') closeBtn.focus();
    }

    function closeGuide() {
      if (modal) modal.hidden = true;
    }

    async function triggerInstallOrGuide() {
      if (deferredPrompt) {
        try {
          deferredPrompt.prompt();
          const { outcome } = await deferredPrompt.userChoice;
          if (outcome === 'accepted') {
            installed = true;
            deferredPrompt = null;
            syncVisibility();
            return;
          }
        } catch {
          // Fall back to manual instructions modal
        }
        deferredPrompt = null;
        syncVisibility();
      }
      openGuide();
    }

    function syncOnline() {
      if (!offlineToast) return;
      offlineToast.hidden = navigator.onLine !== false;
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      syncVisibility();
    });

    window.addEventListener('appinstalled', () => {
      installed = true;
      deferredPrompt = null;
      syncVisibility();
    });

    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);

    if (bannerOpenBtn) bannerOpenBtn.addEventListener('click', triggerInstallOrGuide);
    if (topBtn) topBtn.addEventListener('click', triggerInstallOrGuide);
    if (bannerDismissBtn) {
      bannerDismissBtn.addEventListener('click', () => {
        setDismissed();
        if (banner) banner.hidden = true;
      });
    }
    if (nativeBtn) nativeBtn.addEventListener('click', triggerInstallOrGuide);
    if (closeBtn) closeBtn.addEventListener('click', closeGuide);
    if (doneBtn) doneBtn.addEventListener('click', closeGuide);
    if (tabIOS) tabIOS.addEventListener('click', () => selectPlatformTab('ios'));
    if (tabAndroid) tabAndroid.addEventListener('click', () => selectPlatformTab('android'));
    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeGuide();
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal && !modal.hidden) closeGuide();
    });

    selectPlatformTab(platform.isIOS ? 'ios' : 'android');
    syncVisibility();
    syncOnline();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPWAInstall);
  } else {
    initPWAInstall();
  }
})();
