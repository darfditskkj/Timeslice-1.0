/* TimeSlice Studio Seasonal Snow & Holiday Instrumental Soundtrack
 * - Smooth, lightweight snowfall canvas (pointer-events: none, respects prefers-reduced-motion)
 * - Original royalty-free cozy 80s holiday instrumental synthesized via Web Audio API
 *   (warm Rhodes chords, soft bass, celesta melody, and gentle sleigh bells — zero external files)
 * - Compact floating control bar (Play/Pause, Volume, Snow ON/OFF) persisted in localStorage
 * - Synced with TimeSlice Studio's 4-language switcher (PT / EN / RU / ES)
 */
(() => {
  const SNOW_KEY = 'timeslice.snow.v1';
  const MUSIC_KEY = 'timeslice.music.v1';
  const VOL_KEY = 'timeslice.musicVol.v1';
  const LANG_KEY = 'timeslice.lang.v1';

  const CUSTOM_URL_KEY = 'timeslice.musicCustomUrl.v1';
  const IDB_NAME = 'timeslice_bgm_db';
  const IDB_STORE = 'tracks';
  const IDB_KEY = 'custom';

  const UI_TEXT = {
    pt: {
      snow: 'Neve',
      snowOn: 'Desativar neve de fundo',
      snowOff: 'Ativar neve de fundo',
      play: 'Tocar música natalina instrumental',
      pause: 'Pausar música natalina',
      music: 'Natal',
      volume: 'Volume da música',
      pickBtn: 'MP3',
      pickTitle: 'Escolher sua música de fundo',
      pickDesc: 'Carregue seu próprio arquivo de áudio (ex.: Last Christmas instrumental) — fica salvo só no seu navegador.',
      chooseFile: 'Escolher arquivo de áudio',
      urlPlaceholder: 'Ou cole link direto (.mp3, .m4a, .ogg)',
      useUrl: 'Usar link',
      resetDefault: 'Usar instrumental padrão',
      activeCustom: 'Faixa personalizada:',
      activeDefault: 'Ativa: instrumental natalino original',
      close: 'Fechar',
      badUrl: 'Informe um link http:// ou https:// válido.',
      loadErr: 'Não foi possível reproduzir este áudio.'
    },
    en: {
      snow: 'Snow',
      snowOn: 'Disable background snow',
      snowOff: 'Enable background snow',
      play: 'Play holiday instrumental music',
      pause: 'Pause holiday music',
      music: 'Holiday',
      volume: 'Music volume',
      pickBtn: 'MP3',
      pickTitle: 'Choose your background track',
      pickDesc: 'Load your own audio file (e.g., Last Christmas instrumental) — saved privately in your browser.',
      chooseFile: 'Choose audio file',
      urlPlaceholder: 'Or paste direct audio URL (.mp3, .m4a, .ogg)',
      useUrl: 'Use URL',
      resetDefault: 'Use built-in instrumental',
      activeCustom: 'Custom track:',
      activeDefault: 'Active: original holiday instrumental',
      close: 'Close',
      badUrl: 'Enter a valid http:// or https:// URL.',
      loadErr: 'Could not play this audio.'
    },
    ru: {
      snow: 'Снег',
      snowOn: 'Выключить снег на фоне',
      snowOff: 'Включить снег на фоне',
      play: 'Включить праздничную инструментальную музыку',
      pause: 'Пауза',
      music: 'Музыка',
      volume: 'Громкость музыки',
      pickBtn: 'MP3',
      pickTitle: 'Выберите свой трек для фона',
      pickDesc: 'Загрузите свой аудиофайл (например, инструментал Last Christmas) — сохраняется только в вашем браузере.',
      chooseFile: 'Выбрать аудиофайл',
      urlPlaceholder: 'Или вставьте прямую ссылку (.mp3, .m4a, .ogg)',
      useUrl: 'Применить',
      resetDefault: 'Вернуть встроенный трек',
      activeCustom: 'Свой трек:',
      activeDefault: 'Активен: встроенный праздничный инструментал',
      close: 'Закрыть',
      badUrl: 'Введите корректную ссылку http:// или https://.',
      loadErr: 'Не удалось воспроизвести этот файл.'
    },
    es: {
      snow: 'Nieve',
      snowOn: 'Desactivar nieve de fondo',
      snowOff: 'Activar nieve de fondo',
      play: 'Reproducir música navideña instrumental',
      pause: 'Pausar música navideña',
      music: 'Navidad',
      volume: 'Volumen de la música',
      pickBtn: 'MP3',
      pickTitle: 'Elegir tu música de fondo',
      pickDesc: 'Carga tu propio archivo de audio (por ej., instrumental de Last Christmas) — se guarda solo en tu navegador.',
      chooseFile: 'Elegir archivo de audio',
      urlPlaceholder: 'O pega un enlace directo (.mp3, .m4a, .ogg)',
      useUrl: 'Usar enlace',
      resetDefault: 'Usar instrumental integrado',
      activeCustom: 'Pista personalizada:',
      activeDefault: 'Activa: instrumental navideño original',
      close: 'Cerrar',
      badUrl: 'Introduce una URL http:// o https:// válida.',
      loadErr: 'No se pudo reproducir este audio.'
    }
  };

  // -------------------- CUSTOM AUDIO PERSISTENCE (IndexedDB) --------------------
  function openTrackDb() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('IndexedDB unavailable'));
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveCustomFile(file) {
    const db = await openTrackDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put({ name: file.name || 'audio', blob: file }, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function loadCustomFile() {
    try {
      const db = await openTrackDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return null;
    }
  }

  async function clearCustomFile() {
    try {
      const db = await openTrackDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(IDB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {}
  }

  function getLang() {
    if (window.TimeSliceI18n && typeof window.TimeSliceI18n.getLang === 'function') {
      return window.TimeSliceI18n.getLang();
    }
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === 'pt' || saved === 'en' || saved === 'ru' || saved === 'es') return saved;
    } catch {}
    const nav = String(navigator.language || '').toLowerCase();
    if (nav.startsWith('pt')) return 'pt';
    if (nav.startsWith('ru')) return 'ru';
    if (nav.startsWith('es')) return 'es';
    return 'en';
  }

  function readBool(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      if (v === '1') return true;
      if (v === '0') return false;
    } catch {}
    return fallback;
  }

  function readVol(fallback = 0.28) {
    try {
      const v = parseFloat(localStorage.getItem(VOL_KEY));
      if (Number.isFinite(v)) return Math.max(0, Math.min(1, v));
    } catch {}
    return fallback;
  }

  // -------------------- SNOWFALL ENGINE --------------------
  function createSnowEngine() {
    const prefersReduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    let enabled = readBool(SNOW_KEY, !prefersReduced);
    let canvas = null;
    let ctx = null;
    let rafId = 0;
    let flakes = [];
    let width = 0;
    let height = 0;
    let lastTs = 0;

    function resize() {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = Math.max(28, Math.min(90, Math.floor((width * height) / 16000)));
      while (flakes.length < targetCount) flakes.push(spawnFlake(true));
      if (flakes.length > targetCount) flakes.length = targetCount;
    }

    function spawnFlake(randomY = false) {
      const depth = 0.35 + Math.random() * 0.85;
      return {
        x: Math.random() * (width || window.innerWidth || 800),
        y: randomY ? Math.random() * (height || window.innerHeight || 600) : -10 - Math.random() * 30,
        r: (0.9 + Math.random() * 2.1) * depth,
        vy: (18 + Math.random() * 28) * depth,
        vx: (Math.random() - 0.5) * 14,
        phase: Math.random() * Math.PI * 2,
        wobble: 0.4 + Math.random() * 1.1,
        alpha: 0.22 + depth * 0.42
      };
    }

    function tick(ts) {
      if (!enabled || !ctx) {
        rafId = 0;
        return;
      }
      if (document.hidden) {
        lastTs = ts;
        rafId = requestAnimationFrame(tick);
        return;
      }
      const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
      lastTs = ts;

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#f4f8ff';

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.phase += dt * f.wobble;
        f.x += (f.vx + Math.sin(f.phase) * 12) * dt;
        f.y += f.vy * dt;

        if (f.y > height + 12) {
          flakes[i] = spawnFlake(false);
          continue;
        }
        if (f.x < -12) f.x = width + 10;
        else if (f.x > width + 12) f.x = -10;

        ctx.globalAlpha = f.alpha;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(tick);
    }

    function mount() {
      canvas = document.createElement('canvas');
      canvas.id = 'ts-snow-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:5;opacity:0.9;';
      document.body.appendChild(canvas);
      ctx = canvas.getContext('2d');
      resize();
      window.addEventListener('resize', resize);
      if (enabled) rafId = requestAnimationFrame(tick);
    }

    function setEnabled(next) {
      enabled = !!next;
      try { localStorage.setItem(SNOW_KEY, enabled ? '1' : '0'); } catch {}
      if (!ctx) return;
      if (enabled) {
        canvas.style.display = 'block';
        lastTs = 0;
        if (!rafId) rafId = requestAnimationFrame(tick);
      } else {
        canvas.style.display = 'none';
        ctx.clearRect(0, 0, width, height);
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      }
    }

    return {
      mount,
      isEnabled: () => enabled,
      toggle: () => { setEnabled(!enabled); return enabled; }
    };
  }

  // -------------------- ORIGINAL HOLIDAY INSTRUMENTAL SYNTH --------------------
  function createHolidaySynth() {
    let audioCtx = null;
    let masterGain = null;
    let noiseBuf = null;
    let timerId = null;
    let isPlaying = false;
    let step = 0;
    let volume = readVol(0.28);
    // Desired state: ON by default until user pauses; waits for first user gesture to unlock audio.
    let wantAutoplay = readBool(MUSIC_KEY, true);

    const BPM = 104;
    const BEAT_SEC = 60 / BPM;
    const EIGHTH_SEC = BEAT_SEC / 2;

    const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

    // Warm original cozy 80s holiday chord progression in D major (Dmaj7 - Bm7 - Em7 - A9sus4)
    const CHORDS = [
      { bass: 38, notes: [62, 66, 69, 73] }, // Dmaj7
      { bass: 35, notes: [59, 62, 66, 69] }, // Bm7
      { bass: 40, notes: [59, 64, 67, 74] }, // Em7
      { bass: 33, notes: [62, 64, 67, 71] }  // A9sus4
    ];

    // Original gentle celesta / music-box melody over the 32 eighth-note loop (4 bars)
    const MELODY = new Map([
      [0, [78, 1.5]], [3, [76, 1.0]], [5, [74, 1.0]], [7, [73, 1.0]],
      [8, [74, 2.0]], [12, [76, 1.0]], [14, [78, 1.5]],
      [16, [79, 1.5]], [19, [78, 1.0]], [21, [76, 1.0]], [23, [74, 1.0]],
      [24, [76, 2.0]], [28, [73, 1.5]], [30, [74, 1.5]]
    ]);

    function ensureCtx() {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        audioCtx = new AC();
        masterGain = audioCtx.createGain();
        masterGain.gain.value = volume * 0.65;
        masterGain.connect(audioCtx.destination);

        // Pre-build short noise buffer for soft sleigh-bell shimmer
        const len = Math.floor(audioCtx.sampleRate * 0.08);
        noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }
      return true;
    }

    function playChord(chord, t, dur) {
      // Soft Rhodes electric piano pad
      const lp = audioCtx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1050, t);
      lp.connect(masterGain);

      for (const midi of chord.notes) {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(midiToFreq(midi), t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.07, t + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
        osc.connect(g);
        g.connect(lp);
        osc.start(t);
        osc.stop(t + dur + 0.05);
      }

      // Warm bass tone
      const bass = audioCtx.createOscillator();
      const bg = audioCtx.createGain();
      bass.type = 'sine';
      bass.frequency.setValueAtTime(midiToFreq(chord.bass), t);
      bg.gain.setValueAtTime(0.0001, t);
      bg.gain.linearRampToValueAtTime(0.18, t + 0.05);
      bg.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.95);
      bass.connect(bg);
      bg.connect(masterGain);
      bass.start(t);
      bass.stop(t + dur + 0.05);
    }

    function playBell(midi, t, durSec) {
      const freq = midiToFreq(midi);
      const osc = audioCtx.createOscillator();
      const harm = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      harm.type = 'sine';
      harm.frequency.setValueAtTime(freq * 2, t);

      const hg = audioCtx.createGain();
      hg.gain.setValueAtTime(0.025, t);
      hg.gain.exponentialRampToValueAtTime(0.0002, t + durSec * 0.45);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0006, t + durSec);

      osc.connect(g);
      harm.connect(hg);
      hg.connect(g);
      g.connect(masterGain);
      osc.start(t);
      harm.start(t);
      osc.stop(t + durSec + 0.04);
      harm.stop(t + durSec + 0.04);
    }

    function playSleigh(t, strong) {
      if (!noiseBuf) return;
      const src = audioCtx.createBufferSource();
      src.buffer = noiseBuf;
      const hp = audioCtx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(strong ? 7600 : 8800, t);
      hp.Q.value = 3.2;
      const g = audioCtx.createGain();
      g.gain.setValueAtTime(strong ? 0.055 : 0.028, t);
      g.gain.exponentialRampToValueAtTime(0.0004, t + 0.075);
      src.connect(hp);
      hp.connect(g);
      g.connect(masterGain);
      src.start(t);
    }

    function tickStep() {
      if (!isPlaying || !audioCtx) return;
      const t = audioCtx.currentTime + 0.03;
      const idx = step % 32;

      if (idx % 8 === 0) {
        const chord = CHORDS[Math.floor(idx / 8)];
        playChord(chord, t, BEAT_SEC * 3.9);
      }

      const mel = MELODY.get(idx);
      if (mel) {
        playBell(mel[0], t, mel[1] * BEAT_SEC);
      }

      // Soft sleigh bells on every beat and delicate offbeat
      playSleigh(t, idx % 2 === 0);

      step = (step + 1) % 32;
    }

    async function start() {
      if (!ensureCtx()) return false;
      try {
        if (audioCtx.state === 'suspended') await audioCtx.resume();
      } catch {}
      if (isPlaying) return true;
      isPlaying = true;
      wantAutoplay = true;
      try { localStorage.setItem(MUSIC_KEY, '1'); } catch {}
      tickStep();
      timerId = setInterval(tickStep, EIGHTH_SEC * 1000);
      return true;
    }

    function pause() {
      isPlaying = false;
      wantAutoplay = false;
      try { localStorage.setItem(MUSIC_KEY, '0'); } catch {}
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    }

    function setVolume(v) {
      volume = Math.max(0, Math.min(1, Number(v)));
      try { localStorage.setItem(VOL_KEY, String(volume)); } catch {}
      if (masterGain && audioCtx) {
        masterGain.gain.setTargetAtTime(volume * 0.65, audioCtx.currentTime, 0.04);
      }
    }

    return {
      start,
      pause,
      toggle: async () => (isPlaying ? (pause(), false) : start()),
      isPlaying: () => isPlaying,
      wantsAutoplay: () => wantAutoplay,
      getVolume: () => volume,
      setVolume
    };
  }

  // -------------------- FLOATING CONTROL BAR --------------------
  function initSeasonalTheme() {
    const snow = createSnowEngine();
    const synth = createHolidaySynth();
    snow.mount();

    // Custom audio element (local IndexedDB file or direct URL)
    const audioEl = new Audio();
    audioEl.loop = true;
    audioEl.preload = 'auto';
    audioEl.volume = synth.getVolume();
    let customMode = false;
    let customName = '';
    let customObjectUrl = null;
    let customPlaying = false;
    let pickerOpen = false;
    let pickerStatus = '';

    function releaseObjectUrl() {
      if (customObjectUrl) {
        URL.revokeObjectURL(customObjectUrl);
        customObjectUrl = null;
      }
    }

    function setCustomSource(src, label) {
      releaseObjectUrl();
      if (src.startsWith('blob:')) customObjectUrl = src;
      audioEl.src = src;
      audioEl.volume = synth.getVolume();
      customMode = true;
      customName = label;
    }

    async function loadSavedCustomTrack() {
      const savedFile = await loadCustomFile();
      if (savedFile && savedFile.blob) {
        const blobUrl = URL.createObjectURL(savedFile.blob);
        setCustomSource(blobUrl, savedFile.name || 'audio');
        syncUI();
        return;
      }
      try {
        const savedUrl = localStorage.getItem(CUSTOM_URL_KEY) || '';
        if (/^https?:\/\//i.test(savedUrl)) {
          const cleanName = savedUrl.split('/').pop()?.split('?')[0] || 'URL';
          setCustomSource(savedUrl, cleanName);
          syncUI();
        }
      } catch {}
    }

    async function startActiveMusic() {
      if (customMode) {
        synth.pause();
        try { localStorage.setItem(MUSIC_KEY, '1'); } catch {}
        try {
          audioEl.volume = synth.getVolume();
          await audioEl.play();
          customPlaying = true;
          pickerStatus = '';
          return true;
        } catch {
          customPlaying = false;
          pickerStatus = (UI_TEXT[getLang()] || UI_TEXT.en).loadErr;
          return false;
        }
      }
      customPlaying = false;
      audioEl.pause();
      return synth.start();
    }

    function pauseActiveMusic() {
      customPlaying = false;
      audioEl.pause();
      synth.pause();
    }

    async function toggleActiveMusic() {
      const active = customMode ? customPlaying : synth.isPlaying();
      if (active) {
        pauseActiveMusic();
        return false;
      }
      return startActiveMusic();
    }

    function setActiveVolume(v) {
      synth.setVolume(v);
      audioEl.volume = synth.getVolume();
    }

    const style = document.createElement('style');
    style.textContent = `
      .ts-xmas-dock {
        position: fixed;
        right: max(12px, env(safe-area-inset-right));
        bottom: max(12px, env(safe-area-inset-bottom));
        z-index: 65;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 8px;
        border-radius: 999px;
        background: rgba(14, 15, 22, 0.86);
        border: 1px solid rgba(255, 255, 255, 0.14);
        box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        font-family: inherit;
      }
      .ts-xmas-btn {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        min-height: 30px;
        padding: 0 10px;
        border-radius: 999px;
        border: 1px solid transparent;
        background: rgba(255, 255, 255, 0.05);
        color: #d4d4d8;
        font-size: 0.74rem;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
        transition: background 140ms ease, border-color 140ms ease, color 140ms ease;
      }
      .ts-xmas-btn:hover {
        background: rgba(255, 255, 255, 0.12);
        color: #fff;
      }
      .ts-xmas-btn.is-on {
        background: rgba(10, 132, 255, 0.22);
        border-color: rgba(10, 132, 255, 0.5);
        color: #e0f0ff;
      }
      .ts-xmas-btn.is-music-on {
        background: rgba(244, 114, 182, 0.2);
        border-color: rgba(244, 114, 182, 0.48);
        color: #fce7f3;
      }
      .ts-xmas-vol {
        width: 56px;
        accent-color: #f472b6;
        cursor: pointer;
      }
      .ts-xmas-popover {
        position: fixed;
        right: max(12px, env(safe-area-inset-right));
        bottom: max(58px, calc(env(safe-area-inset-bottom) + 52px));
        z-index: 66;
        width: min(320px, calc(100vw - 24px));
        padding: 14px;
        border-radius: 14px;
        background: rgba(18, 18, 24, 0.96);
        border: 1px solid rgba(255, 255, 255, 0.16);
        box-shadow: 0 20px 52px rgba(0, 0, 0, 0.6);
        color: #e4e4e7;
        font-family: inherit;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .ts-xmas-popover[hidden] { display: none !important; }
      .ts-xmas-pop-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .ts-xmas-pop-head strong { font-size: 0.86rem; color: #fff; }
      .ts-xmas-pop-desc {
        margin: 0;
        font-size: 0.76rem;
        line-height: 1.4;
        color: #a1a1aa;
      }
      .ts-xmas-pop-status {
        margin: 0;
        font-size: 0.74rem;
        color: #f9a8d4;
        word-break: break-word;
      }
      .ts-xmas-pop-row {
        display: flex;
        gap: 6px;
      }
      .ts-xmas-pop-input {
        flex: 1;
        min-width: 0;
        min-height: 32px;
        padding: 0 9px;
        border-radius: 8px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(0, 0, 0, 0.35);
        color: #fff;
        font-size: 0.76rem;
      }
      .ts-xmas-file-label {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-height: 34px;
        padding: 0 12px;
        border-radius: 9px;
        background: rgba(244, 114, 182, 0.22);
        border: 1px solid rgba(244, 114, 182, 0.5);
        color: #fff;
        font-size: 0.78rem;
        font-weight: 600;
        cursor: pointer;
      }
      @media (max-width: 520px) {
        .ts-xmas-vol { display: none; }
        .ts-xmas-dock {
          right: 10px;
          bottom: 10px;
          padding: 4px 6px;
        }
      }
    `;
    document.head.appendChild(style);

    const dock = document.createElement('div');
    dock.className = 'ts-xmas-dock ts-lang-ignore';
    dock.id = 'ts-xmas-dock';

    const musicBtn = document.createElement('button');
    musicBtn.type = 'button';
    musicBtn.className = 'ts-xmas-btn';

    const volSlider = document.createElement('input');
    volSlider.type = 'range';
    volSlider.min = '0';
    volSlider.max = '1';
    volSlider.step = '0.02';
    volSlider.value = String(synth.getVolume());
    volSlider.className = 'ts-xmas-vol';

    const pickBtn = document.createElement('button');
    pickBtn.type = 'button';
    pickBtn.className = 'ts-xmas-btn';

    const snowBtn = document.createElement('button');
    snowBtn.type = 'button';
    snowBtn.className = 'ts-xmas-btn';

    const popover = document.createElement('div');
    popover.className = 'ts-xmas-popover ts-lang-ignore';
    popover.hidden = true;
    popover.innerHTML = `
      <div class="ts-xmas-pop-head">
        <strong id="ts-xmas-pop-title"></strong>
        <button type="button" class="ts-xmas-btn" id="ts-xmas-pop-close"></button>
      </div>
      <p class="ts-xmas-pop-desc" id="ts-xmas-pop-desc"></p>
      <p class="ts-xmas-pop-status" id="ts-xmas-pop-status"></p>
      <label class="ts-xmas-file-label">
        <span id="ts-xmas-file-text"></span>
        <input type="file" id="ts-xmas-file-input" accept="audio/*" hidden>
      </label>
      <div class="ts-xmas-pop-row">
        <input type="url" class="ts-xmas-pop-input" id="ts-xmas-url-input">
        <button type="button" class="ts-xmas-btn is-music-on" id="ts-xmas-url-btn"></button>
      </div>
      <button type="button" class="ts-xmas-btn" id="ts-xmas-reset-btn" hidden></button>
    `;

    function syncUI() {
      const T = UI_TEXT[getLang()] || UI_TEXT.en;
      const playing = customMode ? customPlaying : synth.isPlaying();
      const snowing = snow.isEnabled();

      musicBtn.textContent = `${playing ? '⏸' : '♫'} ${T.music}`;
      musicBtn.classList.toggle('is-music-on', playing);
      musicBtn.setAttribute('aria-label', playing ? T.pause : T.play);
      musicBtn.setAttribute('aria-pressed', String(playing));

      volSlider.setAttribute('aria-label', T.volume);

      pickBtn.textContent = T.pickBtn;
      pickBtn.classList.toggle('is-music-on', customMode || pickerOpen);
      pickBtn.setAttribute('aria-label', T.pickTitle);

      snowBtn.textContent = `❄ ${T.snow}`;
      snowBtn.classList.toggle('is-on', snowing);
      snowBtn.setAttribute('aria-label', snowing ? T.snowOn : T.snowOff);
      snowBtn.setAttribute('aria-pressed', String(snowing));

      popover.hidden = !pickerOpen;
      const titleEl = popover.querySelector('#ts-xmas-pop-title');
      const closeEl = popover.querySelector('#ts-xmas-pop-close');
      const descEl = popover.querySelector('#ts-xmas-pop-desc');
      const statusEl = popover.querySelector('#ts-xmas-pop-status');
      const fileTextEl = popover.querySelector('#ts-xmas-file-text');
      const urlInput = popover.querySelector('#ts-xmas-url-input');
      const urlBtn = popover.querySelector('#ts-xmas-url-btn');
      const resetBtn = popover.querySelector('#ts-xmas-reset-btn');
      if (titleEl) titleEl.textContent = T.pickTitle;
      if (closeEl) closeEl.textContent = T.close;
      if (descEl) descEl.textContent = T.pickDesc;
      if (statusEl) {
        statusEl.textContent = pickerStatus || (customMode ? `${T.activeCustom} ${customName}` : T.activeDefault);
      }
      if (fileTextEl) fileTextEl.textContent = T.chooseFile;
      if (urlInput) urlInput.placeholder = T.urlPlaceholder;
      if (urlBtn) urlBtn.textContent = T.useUrl;
      if (resetBtn) {
        resetBtn.textContent = T.resetDefault;
        resetBtn.hidden = !customMode;
      }
    }

    musicBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await toggleActiveMusic();
      syncUI();
    });

    volSlider.addEventListener('input', () => {
      setActiveVolume(volSlider.value);
    });

    pickBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      pickerOpen = !pickerOpen;
      pickerStatus = '';
      syncUI();
    });

    snowBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      snow.toggle();
      syncUI();
    });

    popover.querySelector('#ts-xmas-pop-close')?.addEventListener('click', () => {
      pickerOpen = false;
      syncUI();
    });

    popover.querySelector('#ts-xmas-file-input')?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        await saveCustomFile(file);
        try { localStorage.removeItem(CUSTOM_URL_KEY); } catch {}
        const blobUrl = URL.createObjectURL(file);
        setCustomSource(blobUrl, file.name || 'audio');
        await startActiveMusic();
      } catch {
        pickerStatus = (UI_TEXT[getLang()] || UI_TEXT.en).loadErr;
      }
      syncUI();
    });

    popover.querySelector('#ts-xmas-url-btn')?.addEventListener('click', async () => {
      const input = popover.querySelector('#ts-xmas-url-input');
      const raw = String(input?.value || '').trim();
      const T = UI_TEXT[getLang()] || UI_TEXT.en;
      if (!/^https?:\/\//i.test(raw)) {
        pickerStatus = T.badUrl;
        syncUI();
        return;
      }
      await clearCustomFile();
      try { localStorage.setItem(CUSTOM_URL_KEY, raw); } catch {}
      const cleanName = raw.split('/').pop()?.split('?')[0] || 'URL';
      setCustomSource(raw, cleanName);
      await startActiveMusic();
      syncUI();
    });

    popover.querySelector('#ts-xmas-reset-btn')?.addEventListener('click', async () => {
      audioEl.pause();
      audioEl.removeAttribute('src');
      releaseObjectUrl();
      await clearCustomFile();
      try { localStorage.removeItem(CUSTOM_URL_KEY); } catch {}
      customMode = false;
      customName = '';
      customPlaying = false;
      pickerStatus = '';
      await startActiveMusic();
      syncUI();
    });

    dock.appendChild(musicBtn);
    dock.appendChild(volSlider);
    dock.appendChild(pickBtn);
    dock.appendChild(snowBtn);
    document.body.appendChild(dock);
    document.body.appendChild(popover);

    // Load saved custom track (if any), then start gently on first user gesture
    loadSavedCustomTrack();

    let unlocked = false;
    function unlockOnFirstGesture(e) {
      if (unlocked) return;
      unlocked = true;
      document.removeEventListener('pointerdown', unlockOnFirstGesture, true);
      document.removeEventListener('keydown', unlockOnFirstGesture, true);
      if (e && (dock.contains(e.target) || popover.contains(e.target))) return;
      if (synth.wantsAutoplay() && !(customMode ? customPlaying : synth.isPlaying())) {
        startActiveMusic().then(syncUI).catch(() => {});
      }
    }
    document.addEventListener('pointerdown', unlockOnFirstGesture, true);
    document.addEventListener('keydown', unlockOnFirstGesture, true);

    window.addEventListener('timeslice:langchange', syncUI);
    syncUI();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSeasonalTheme);
  } else {
    initSeasonalTheme();
  }
})();
