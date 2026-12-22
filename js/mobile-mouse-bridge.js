/* Mobile Touch-to-Mouse Bridge & Floating Controls for PhotoCraft & EffectCraft
 * Translates touch gestures into accurate desktop mouse / wheel / contextmenu events:
 *   - 1-finger tap: Left click (or active button mode: Left / Right / Middle)
 *   - 1-finger double tap: Double click
 *   - 1-finger drag: Drag with active button (or move virtual cursor in Cursor/Trackpad mode)
 *   - 1-finger long press (~480 ms): Right click / Options (contextmenu)
 *   - 2-finger tap: Right click / Options (contextmenu) at midpoint
 *   - 2-finger drag: Scroll / Pan (wheel event)
 *   - 2-finger pinch: Zoom (ctrl + wheel event)
 *   - 3-finger tap: Undo (Ctrl+Z)
 */
(() => {
  const LANG_STORAGE_KEY = 'timeslice.lang.v1';

  function detectLang() {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'pt' || saved === 'en' || saved === 'ru' || saved === 'es') return saved;
    } catch {}
    const list = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language || ''];
    for (const raw of list) {
      const c = String(raw || '').toLowerCase();
      if (c.startsWith('pt')) return 'pt';
      if (c.startsWith('en')) return 'en';
      if (c.startsWith('ru')) return 'ru';
      if (c.startsWith('es')) return 'es';
    }
    return 'en';
  }

  const STRINGS = {
    pt: {
      mousePill: 'Mouse',
      left: 'Esq',
      hold: 'Arrastar',
      lockHold: 'Travar',
      releaseHold: 'Soltar',
      right: 'Dir',
      pan: 'Pan',
      cursor: 'Cursor',
      click: 'Clique',
      options: 'Opções',
      dbl: '2×',
      undo: 'Desfazer',
      space: 'Espaço',
      del: 'Del',
      esc: 'Esc',
      more: 'Mais',
      help: 'Tutorial',
      hide: 'Ocultar',
      tutorialBtn: 'Tutorial',
      tutKicker: 'Guia rápido',
      tutTitle: 'Tutorial do Editor no Celular',
      prev: 'Anterior',
      next: 'Próximo',
      done: 'Entendi',
      close: 'Fechar',
      steps: [
        {
          title: '1. Cliques e menu de opções',
          desc: 'Use os dedos como um mouse real direto sobre o editor:',
          items: [
            ['1 toque rápido', 'Clique esquerdo (selecionar / usar ferramenta)'],
            ['2 toques rápidos', 'Duplo clique (abrir / editar item)'],
            ['Toque com 2 dedos', 'Abre as opções (botão direito)'],
            ['Segurar 1 dedo', 'Também abre o menu de opções']
          ]
        },
        {
          title: '2. Segurar e arrastar (Arrastar / Travar)',
          desc: 'Perfeito para mover camadas, clipes, seleções e nós sem erro:',
          items: [
            ['Modo Arrastar', 'Ao tocar, já segura o clique esquerdo e arrasta sem abrir opções'],
            ['Botão Travar', 'Mantém o botão segurado mesmo ao levantar o dedo'],
            ['Botão Soltar', 'Toque em Soltar para largar o objeto no lugar exato'],
            ['Modo Esq normal', 'Arrastar rápido também segura e move normalmente']
          ]
        },
        {
          title: '3. Zoom, rolagem e Cursor preciso',
          desc: 'Navegue pela tela e acerte botões pequenos com facilidade:',
          items: [
            ['Pinça (2 dedos)', 'Aproxima ou afasta o zoom'],
            ['Arrastar 2 dedos', 'Rola painéis, timeline ou move a área (Pan)'],
            ['Botões − e +', 'Dão zoom rápido com um toque'],
            ['Modo Cursor', 'Arraste como touchpad para mirar e toque em Clique']
          ]
        },
        {
          title: '4. Atalhos e teclas extras',
          desc: 'Toque em Mais na barra inferior para mostrar teclas de teclado:',
          items: [
            ['Toque com 3 dedos', 'Desfazer (Ctrl+Z)'],
            ['Shift / Ctrl / Alt', 'Ative antes de clicar ou arrastar'],
            ['Espaço', 'Segura a mão (mover canvas)'],
            ['Del / Esc / 2×', 'Apagar, cancelar ou dar duplo clique']
          ]
        }
      ]
    },
    en: {
      mousePill: 'Mouse',
      left: 'Left',
      hold: 'Hold/Drag',
      lockHold: 'Lock',
      releaseHold: 'Release',
      right: 'Right',
      pan: 'Pan',
      cursor: 'Cursor',
      click: 'Click',
      options: 'Options',
      dbl: '2×',
      undo: 'Undo',
      space: 'Space',
      del: 'Del',
      esc: 'Esc',
      more: 'More',
      help: 'Tutorial',
      hide: 'Hide',
      tutorialBtn: 'Tutorial',
      tutKicker: 'Quick guide',
      tutTitle: 'Mobile Editor Tutorial',
      prev: 'Back',
      next: 'Next',
      done: 'Got it',
      close: 'Close',
      steps: [
        {
          title: '1. Clicks & options menu',
          desc: 'Use your fingers like a real mouse right on the editor:',
          items: [
            ['1-finger tap', 'Left click (select / use tool)'],
            ['Double tap', 'Double click (open / edit item)'],
            ['2-finger tap', 'Show options (right click)'],
            ['Long press (1 finger)', 'Also opens the options menu']
          ]
        },
        {
          title: '2. Hold & drag (Hold / Lock)',
          desc: 'Great for moving layers, clips, selections, and keyframes smoothly:',
          items: [
            ['Hold/Drag mode', 'Immediately holds left button while dragging (never triggers right-click)'],
            ['Lock button', 'Keeps the mouse button held even after lifting your finger'],
            ['Release button', 'Tap Release to drop the item at the exact spot'],
            ['Left mode', 'Moving while touching also drags normally']
          ]
        },
        {
          title: '3. Zoom, pan & Precision Cursor',
          desc: 'Navigate the canvas and hit small desktop buttons easily:',
          items: [
            ['2-finger pinch', 'Zoom in and out'],
            ['2-finger drag', 'Scroll panels, timeline, or pan canvas'],
            ['− / + buttons', 'Quick one-tap zoom'],
            ['Cursor mode', 'Drag like a trackpad to aim, then tap Click']
          ]
        },
        {
          title: '4. Shortcuts & extra keys',
          desc: 'Tap More on the bottom bar to reveal keyboard modifiers:',
          items: [
            ['3-finger tap', 'Undo (Ctrl+Z)'],
            ['Shift / Ctrl / Alt', 'Toggle before clicking or dragging'],
            ['Space', 'Hold hand tool to pan canvas'],
            ['Del / Esc / 2×', 'Delete, cancel, or double click']
          ]
        }
      ]
    },
    ru: {
      mousePill: 'Мышь',
      left: 'ЛКМ',
      hold: 'Тянуть',
      lockHold: 'Зажать',
      releaseHold: 'Отпустить',
      right: 'ПКМ',
      pan: 'Пан',
      cursor: 'Курсор',
      click: 'Клик',
      options: 'Опции',
      dbl: '2×',
      undo: 'Отмена',
      space: 'Пробел',
      del: 'Del',
      esc: 'Esc',
      more: 'Ещё',
      help: 'Обучение',
      hide: 'Скрыть',
      tutorialBtn: 'Обучение',
      tutKicker: 'Краткий гид',
      tutTitle: 'Как работать с редактором на телефоне',
      prev: 'Назад',
      next: 'Далее',
      done: 'Понятно',
      close: 'Закрыть',
      steps: [
        {
          title: '1. Клики и меню опций',
          desc: 'Используйте пальцы как настоящую мышь:',
          items: [
            ['1 касание', 'Левый клик (выбор / инструмент)'],
            ['Двойное касание', 'Двойной клик (открыть / изменить)'],
            ['Касание 2 пальцами', 'Показать опции (правый клик)'],
            ['Удержание 1 пальцем', 'Также открывает меню опций']
          ]
        },
        {
          title: '2. Зажать и тянуть (Тянуть / Зажать)',
          desc: 'Удобно для переноса слоёв, клипов, выделений и ключей:',
          items: [
            ['Режим Тянуть', 'Сразу удерживает левую кнопку при движении (без меню ПКМ)'],
            ['Кнопка Зажать', 'Удерживает кнопку мыши даже если поднять палец'],
            ['Кнопка Отпустить', 'Нажмите, чтобы отпустить объект в нужном месте'],
            ['Обычный ЛКМ', 'Быстрое движение также перетаскивает']
          ]
        },
        {
          title: '3. Масштаб, прокрутка и Курсор',
          desc: 'Легко попадайте по мелким кнопкам и двигайте холст:',
          items: [
            ['Щипок 2 пальцами', 'Приблизить / отдалить'],
            ['Движение 2 пальцами', 'Прокрутка панелей, таймлайна и сдвиг'],
            ['Кнопки − и +', 'Быстрый масштаб одним нажатием'],
            ['Режим Курсор', 'Ведите как тачпадом и нажмите Клик']
          ]
        },
        {
          title: '4. Горячие клавиши',
          desc: 'Нажмите «Ещё» на нижней панели, чтобы открыть клавиши:',
          items: [
            ['Касание 3 пальцами', 'Отменить (Ctrl+Z)'],
            ['Shift / Ctrl / Alt', 'Включайте перед кликом или перетаскиванием'],
            ['Пробел', 'Инструмент «Рука» для сдвига холста'],
            ['Del / Esc / 2×', 'Удалить, отмена, двойной клик']
          ]
        }
      ]
    },
    es: {
      mousePill: 'Mouse',
      left: 'Izq',
      hold: 'Arrastrar',
      lockHold: 'Fijar',
      releaseHold: 'Soltar',
      right: 'Der',
      pan: 'Pan',
      cursor: 'Cursor',
      click: 'Clic',
      options: 'Opciones',
      dbl: '2×',
      undo: 'Deshacer',
      space: 'Espacio',
      del: 'Del',
      esc: 'Esc',
      more: 'Más',
      help: 'Tutorial',
      hide: 'Ocultar',
      tutorialBtn: 'Tutorial',
      tutKicker: 'Guía rápida',
      tutTitle: 'Tutorial del Editor en el Móvil',
      prev: 'Anterior',
      next: 'Siguiente',
      done: 'Entendido',
      close: 'Cerrar',
      steps: [
        {
          title: '1. Clics y menú de opciones',
          desc: 'Usa tus dedos como un mouse real sobre el editor:',
          items: [
            ['1 toque', 'Clic izquierdo (seleccionar / usar herramienta)'],
            ['Doble toque', 'Doble clic (abrir / editar)'],
            ['Toque con 2 dedos', 'Mostrar opciones (clic derecho)'],
            ['Mantener 1 dedo', 'También abre el menú de opciones']
          ]
        },
        {
          title: '2. Mantener y arrastrar (Arrastrar / Fijar)',
          desc: 'Ideal para mover capas, clips, selecciones y nodos:',
          items: [
            ['Modo Arrastrar', 'Mantiene pulsado el clic izquierdo al mover sin abrir opciones'],
            ['Botón Fijar', 'Mantiene el botón pulsado incluso al levantar el dedo'],
            ['Botón Soltar', 'Toca Soltar para dejar el objeto en su sitio'],
            ['Modo Izq normal', 'Arrastrar rápido también mueve normalmente']
          ]
        },
        {
          title: '3. Zoom, desplazamiento y Cursor',
          desc: 'Navega por el lienzo y pulsa botones pequeños con precisión:',
          items: [
            ['Pellizco (2 dedos)', 'Acercar / alejar zoom'],
            ['Arrastrar 2 dedos', 'Desplazar paneles, línea de tiempo o lienzo'],
            ['Botones − y +', 'Zoom rápido con un toque'],
            ['Modo Cursor', 'Arrastra como touchpad y pulsa Clic']
          ]
        },
        {
          title: '4. Atajos y teclas extra',
          desc: 'Pulsa Más en la barra inferior para ver teclas:',
          items: [
            ['Toque con 3 dedos', 'Deshacer (Ctrl+Z)'],
            ['Shift / Ctrl / Alt', 'Actívalas antes de hacer clic o arrastrar'],
            ['Espacio', 'Herramienta mano para mover el lienzo'],
            ['Del / Esc / 2×', 'Borrar, cancelar o doble clic']
          ]
        }
      ]
    }
  };

  // Track which input event names the WASM editor registers so we emit the exact matching
  // family (PointerEvent OR MouseEvent) and never double-fire clicks.
  const registeredEvents = new Set();
  const origAddListener = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function patchedAddEventListener(type, listener, options) {
    if (typeof type === 'string' && /^(pointer|mouse|touch|wheel|contextmenu)/.test(type)) {
      registeredEvents.add(type);
    }
    return origAddListener.call(this, type, listener, options);
  };

  const SYNTH_FLAG = '__tsMobileSynth';
  const LONG_PRESS_MS = 480;
  const TAP_MOVE_LIMIT = 11;
  const TWO_TAP_MS = 340;
  const TWO_TAP_MOVE_LIMIT = 20;
  const DOUBLE_TAP_MS = 320;
  const DOUBLE_TAP_DIST = 28;

  function mount(options = {}) {
    const canvasId = options.canvasId;
    const accent = options.accent || '#60a5fa';
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    const T = STRINGS[detectLang()] || STRINGS.en;
    const params = new URLSearchParams(location.search);
    const forceShow = params.has('mobile') || params.has('touchbar');
    const isTouchCapable = forceShow ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
      (navigator.maxTouchPoints || 0) > 0;

    // State
    let mode = 'left'; // 'left' | 'hold' | 'right' | 'pan' | 'cursor'
    let mods = { shift: false, ctrl: false, alt: false, space: false };
    let cursorX = Math.round(window.innerWidth * 0.5);
    let cursorY = Math.round(window.innerHeight * 0.45);
    let expanded = false;
    let collapsed = false;
    let helpOpen = false;
    let holdLocked = false;
    let tutStep = 0;
    let activeButtons = 0;

    // Touch tracking
    let primaryId = null;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let movedMax = 0;
    let longPressTimer = null;
    let longPressFired = false;
    let downDispatched = false;
    let lastTapTime = 0;
    let lastTapX = 0;
    let lastTapY = 0;

    // Multi-touch state
    let multiStartTime = 0;
    let multiCount = 0;
    let multiMaxMove = 0;
    let prevMidX = 0;
    let prevMidY = 0;
    let prevPinchDist = 0;
    let multiStartMidX = 0;
    let multiStartMidY = 0;
    let gestureWasMulti = false;

    function modFlags() {
      return {
        ctrlKey: mods.ctrl,
        shiftKey: mods.shift,
        altKey: mods.alt,
        metaKey: false
      };
    }

    function buttonNumberForMode(m = mode) {
      if (m === 'right') return 2;
      if (m === 'pan') return 1;
      return 0;
    }

    function buttonsBitmask(btn) {
      if (btn === 0) return 1;
      if (btn === 2) return 2;
      if (btn === 1) return 4;
      return 0;
    }

    function usePointerEvents() {
      return registeredEvents.has('pointerdown') || !registeredEvents.has('mousedown');
    }

    function markSynth(ev) {
      try { ev[SYNTH_FLAG] = true; } catch {}
      return ev;
    }

    function dispatchPointerOrMouse(phase, x, y, btn, buttons, detail = 1) {
      const target = document.elementFromPoint(x, y) === canvas ? canvas : canvas;
      const base = {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
        clientX: x,
        clientY: y,
        screenX: x,
        screenY: y,
        button: btn,
        buttons,
        detail,
        ...modFlags()
      };

      const wantPointer = usePointerEvents();
      const wantMouse = !wantPointer;

      if (wantPointer && typeof PointerEvent === 'function') {
        const pType = phase === 'down' ? 'pointerdown'
          : phase === 'move' ? 'pointermove'
          : 'pointerup';
        target.dispatchEvent(markSynth(new PointerEvent(pType, {
          ...base,
          pointerId: 1,
          pointerType: 'mouse',
          isPrimary: true,
          pressure: phase === 'up' ? 0 : (buttons ? 0.5 : 0)
        })));
      }

      if (wantMouse) {
        const mType = phase === 'down' ? 'mousedown'
          : phase === 'move' ? 'mousemove'
          : 'mouseup';
        target.dispatchEvent(markSynth(new MouseEvent(mType, base)));
      }
    }

    function dispatchMove(x, y, buttons = activeButtons) {
      cursorX = Math.max(0, Math.min(window.innerWidth - 1, x));
      cursorY = Math.max(0, Math.min(window.innerHeight - 1, y));
      updateCursorEl();
      dispatchPointerOrMouse('move', cursorX, cursorY, buttons ? (buttons === 2 ? 2 : buttons === 4 ? 1 : 0) : -1, buttons, 0);
    }

    function dispatchClick(x, y, btn = 0, detail = 1) {
      cursorX = x;
      cursorY = y;
      updateCursorEl();
      try { canvas.focus({ preventScroll: true }); } catch {}
      const mask = buttonsBitmask(btn);
      dispatchPointerOrMouse('move', x, y, -1, 0, 0);
      activeButtons = mask;
      dispatchPointerOrMouse('down', x, y, btn, mask, detail);
      activeButtons = 0;
      dispatchPointerOrMouse('up', x, y, btn, 0, detail);
      if (btn === 2) {
        canvas.dispatchEvent(markSynth(new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          view: window,
          clientX: x,
          clientY: y,
          button: 2,
          buttons: 0,
          ...modFlags()
        })));
        showRipple(x, y, 'right');
        try { navigator.vibrate?.(16); } catch {}
      } else if (detail === 2) {
        canvas.dispatchEvent(markSynth(new MouseEvent('dblclick', {
          bubbles: true,
          cancelable: true,
          view: window,
          clientX: x,
          clientY: y,
          button: btn,
          buttons: 0,
          detail: 2,
          ...modFlags()
        })));
        showRipple(x, y, 'left');
      } else {
        showRipple(x, y, btn === 1 ? 'pan' : 'left');
      }
    }

    function dispatchWheel(x, y, deltaX, deltaY, ctrlKey = false) {
      canvas.dispatchEvent(markSynth(new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        view: window,
        clientX: x,
        clientY: y,
        deltaX,
        deltaY,
        deltaMode: 0,
        ctrlKey: ctrlKey || mods.ctrl,
        shiftKey: mods.shift,
        altKey: mods.alt
      })));
    }

    function dispatchKeyCombo(key, code, { ctrl = false, shift = false, alt = false } = {}) {
      try { canvas.focus({ preventScroll: true }); } catch {}
      const init = {
        key,
        code,
        bubbles: true,
        cancelable: true,
        ctrlKey: ctrl,
        shiftKey: shift,
        altKey: alt,
        metaKey: false
      };
      if (ctrl) {
        const downCtrl = markSynth(new KeyboardEvent('keydown', { key: 'Control', code: 'ControlLeft', ctrlKey: true, bubbles: true, cancelable: true }));
        canvas.dispatchEvent(downCtrl);
        window.dispatchEvent(downCtrl);
      }
      const downEv = markSynth(new KeyboardEvent('keydown', init));
      canvas.dispatchEvent(downEv);
      const upEv = markSynth(new KeyboardEvent('keyup', init));
      canvas.dispatchEvent(upEv);
      if (ctrl) {
        const upCtrl = markSynth(new KeyboardEvent('keyup', { key: 'Control', code: 'ControlLeft', ctrlKey: false, bubbles: true, cancelable: true }));
        canvas.dispatchEvent(upCtrl);
        window.dispatchEvent(upCtrl);
      }
    }

    function setModifierKey(name, enabled) {
      mods[name] = enabled;
      const map = {
        shift: { key: 'Shift', code: 'ShiftLeft' },
        ctrl: { key: 'Control', code: 'ControlLeft' },
        alt: { key: 'Alt', code: 'AltLeft' },
        space: { key: ' ', code: 'Space' }
      };
      const def = map[name];
      if (!def) return;
      const ev = markSynth(new KeyboardEvent(enabled ? 'keydown' : 'keyup', {
        key: def.key,
        code: def.code,
        bubbles: true,
        cancelable: true,
        ...modFlags()
      }));
      canvas.dispatchEvent(ev);
      window.dispatchEvent(ev);
    }

    function clearLongPress() {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    }

    function pinchDistance(t1, t2) {
      return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
    }

    // Inject scoped styles
    const style = document.createElement('style');
    style.textContent = `
      .ts-mb-cursor {
        position: fixed;
        top: 0;
        left: 0;
        width: 22px;
        height: 22px;
        pointer-events: none;
        z-index: 75;
        transform: translate(-3px, -2px);
        filter: drop-shadow(0 2px 6px rgba(0,0,0,0.65));
        display: none;
      }
      .ts-mb-cursor.is-visible { display: block; }
      .ts-mb-ripple {
        position: fixed;
        width: 34px;
        height: 34px;
        margin-left: -17px;
        margin-top: -17px;
        border-radius: 999px;
        pointer-events: none;
        z-index: 74;
        border: 2px solid ${accent};
        background: rgba(255,255,255,0.08);
        animation: ts-mb-pop 380ms ease-out forwards;
      }
      .ts-mb-ripple.is-right {
        border-color: #f59e0b;
        background: rgba(245,158,11,0.18);
      }
      .ts-mb-ripple.is-pan {
        border-color: #34d399;
        background: rgba(52,211,153,0.16);
      }
      @keyframes ts-mb-pop {
        from { transform: scale(0.45); opacity: 0.95; }
        to { transform: scale(1.45); opacity: 0; }
      }
      .ts-mb-dock {
        position: fixed;
        bottom: max(10px, env(safe-area-inset-bottom));
        left: 50%;
        transform: translateX(-50%);
        z-index: 80;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        max-width: calc(100vw - 16px);
        touch-action: manipulation;
      }
      .ts-mb-dock[hidden] { display: none !important; }
      .ts-mb-bar {
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 5px 6px;
        border-radius: 999px;
        background: rgba(12, 12, 16, 0.88);
        border: 1px solid rgba(255, 255, 255, 0.16);
        box-shadow: 0 12px 34px rgba(0, 0, 0, 0.52);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        overflow-x: auto;
        max-width: calc(100vw - 16px);
        scrollbar-width: none;
      }
      .ts-mb-bar::-webkit-scrollbar { display: none; }
      .ts-mb-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        min-height: 34px;
        min-width: 34px;
        padding: 0 9px;
        border-radius: 999px;
        border: 1px solid transparent;
        background: rgba(255, 255, 255, 0.05);
        color: #d4d4d8;
        font-size: 11.5px;
        font-weight: 600;
        line-height: 1;
        white-space: nowrap;
        cursor: pointer;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
      }
      .ts-mb-btn:active { transform: scale(0.95); }
      .ts-mb-btn.is-active {
        background: rgba(255, 255, 255, 0.16);
        border-color: ${accent};
        color: #fff;
      }
      .ts-mb-btn.is-accent {
        background: color-mix(in srgb, ${accent} 24%, transparent);
        border-color: color-mix(in srgb, ${accent} 58%, transparent);
        color: #fff;
      }
      .ts-mb-sep {
        width: 1px;
        height: 20px;
        background: rgba(255, 255, 255, 0.14);
        margin: 0 2px;
        flex-shrink: 0;
      }
      .ts-mb-pill {
        position: fixed;
        bottom: max(10px, env(safe-area-inset-bottom));
        right: max(10px, env(safe-area-inset-right));
        z-index: 80;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 36px;
        padding: 0 13px;
        border-radius: 999px;
        background: rgba(12, 12, 16, 0.84);
        border: 1px solid rgba(255, 255, 255, 0.18);
        color: #f4f4f5;
        font: 600 12px/1 system-ui, -apple-system, sans-serif;
        backdrop-filter: blur(10px);
        box-shadow: 0 10px 26px rgba(0, 0, 0, 0.45);
        cursor: pointer;
      }
      .ts-mb-pill[hidden] { display: none !important; }
      .ts-mb-help {
        position: fixed;
        bottom: max(64px, calc(env(safe-area-inset-bottom) + 56px));
        left: 50%;
        transform: translateX(-50%);
        z-index: 82;
        width: min(360px, calc(100vw - 24px));
        padding: 14px 16px;
        border-radius: 16px;
        background: rgba(16, 16, 20, 0.96);
        border: 1px solid rgba(255, 255, 255, 0.18);
        box-shadow: 0 20px 54px rgba(0, 0, 0, 0.65);
        color: #e4e4e7;
        font-family: system-ui, -apple-system, sans-serif;
      }
      .ts-mb-help[hidden] { display: none !important; }
      .ts-mb-help-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 10px;
      }
      .ts-mb-help-head strong { font-size: 13px; color: #fff; }
      .ts-mb-help-list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 6px;
        font-size: 12px;
      }
      .ts-mb-help-list li {
        display: flex;
        justify-content: space-between;
        gap: 10px;
        padding-bottom: 5px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.06);
      }
      .ts-mb-help-list li:last-child { border-bottom: none; padding-bottom: 0; }
      .ts-mb-help-k { color: ${accent}; font-weight: 600; white-space: nowrap; }
      .ts-mb-help-v { color: #d4d4d8; text-align: right; }
      .ts-mb-top-tut {
        position: fixed;
        top: max(8px, env(safe-area-inset-top));
        right: max(8px, env(safe-area-inset-right));
        z-index: 45;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 12px;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.16);
        background: rgba(9, 9, 11, 0.72);
        color: #f4f4f5;
        font: 600 12px/1 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        cursor: pointer;
        opacity: 0.86;
        transition: opacity 150ms ease, border-color 150ms ease, background 150ms ease;
      }
      .ts-mb-top-tut:hover,
      .ts-mb-top-tut:focus-visible {
        opacity: 1;
        border-color: ${accent};
        background: rgba(9, 9, 11, 0.92);
        outline: none;
      }
      .ts-mb-btn.is-lock-active {
        background: rgba(245, 158, 11, 0.25);
        border-color: #f59e0b;
        color: #fef3c7;
      }
      .ts-mb-tut-modal {
        position: fixed;
        inset: 0;
        z-index: 10050;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        background: rgba(5, 5, 8, 0.8);
        backdrop-filter: blur(8px);
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      .ts-mb-tut-modal[hidden] { display: none !important; }
      .ts-mb-tut-card {
        width: min(440px, 100%);
        max-height: min(86dvh, 520px);
        overflow-y: auto;
        padding: 20px;
        border-radius: 18px;
        background: #141419;
        border: 1px solid rgba(255, 255, 255, 0.16);
        box-shadow: 0 24px 64px rgba(0, 0, 0, 0.68);
        color: #e4e4e7;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .ts-mb-tut-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 10px;
      }
      .ts-mb-tut-kicker {
        margin: 0 0 2px;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: ${accent};
      }
      .ts-mb-tut-head h2 {
        margin: 0;
        font-size: 17px;
        line-height: 1.25;
        color: #fff;
      }
      .ts-mb-tut-desc {
        margin: 0;
        font-size: 13px;
        line-height: 1.45;
        color: #b4b4bc;
      }
      .ts-mb-tut-step-title {
        margin: 0;
        font-size: 14px;
        font-weight: 700;
        color: #fff;
      }
      .ts-mb-tut-dots {
        display: flex;
        gap: 6px;
        justify-content: center;
      }
      .ts-mb-tut-dot {
        width: 8px;
        height: 8px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.18);
      }
      .ts-mb-tut-dot.is-active {
        width: 22px;
        background: ${accent};
      }
      .ts-mb-tut-nav {
        display: flex;
        gap: 8px;
        margin-top: 2px;
      }
      .ts-mb-tut-nav .ts-mb-btn {
        flex: 1;
        min-height: 38px;
        font-size: 12.5px;
      }
    `;
    document.head.appendChild(style);

    // Virtual cursor element
    const cursorEl = document.createElement('div');
    cursorEl.className = 'ts-mb-cursor';
    cursorEl.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 2.5l15 9.2-6.6 1.5-2.8 6.3L4 2.5z" fill="#fff" stroke="#09090b" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    document.body.appendChild(cursorEl);

    function updateCursorEl() {
      cursorEl.style.left = `${cursorX}px`;
      cursorEl.style.top = `${cursorY}px`;
      cursorEl.classList.toggle('is-visible', mode === 'cursor' && !collapsed);
    }

    function showRipple(x, y, kind = 'left') {
      const r = document.createElement('div');
      r.className = `ts-mb-ripple${kind === 'right' ? ' is-right' : kind === 'pan' ? ' is-pan' : ''}`;
      r.style.left = `${x}px`;
      r.style.top = `${y}px`;
      document.body.appendChild(r);
      setTimeout(() => r.remove(), 400);
    }

    // Build floating dock + collapsed pill + help card
    const dock = document.createElement('div');
    dock.className = 'ts-mb-dock';
    dock.id = 'ts-mobile-mouse-dock';

    const modBar = document.createElement('div');
    modBar.className = 'ts-mb-bar';
    modBar.hidden = true;

    const mainBar = document.createElement('div');
    mainBar.className = 'ts-mb-bar';

    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'ts-mb-pill';
    pill.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 7v4"/></svg><span>${T.mousePill}</span>`;

    // Top-right Tutorial pill (always accessible inside PhotoCraft & EffectCraft)
    const topTutBtn = document.createElement('button');
    topTutBtn.type = 'button';
    topTutBtn.className = 'ts-mb-top-tut';
    topTutBtn.id = 'ts-craft-tutorial-btn';
    topTutBtn.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2.9-1.2 1.8"/><circle cx="12" cy="16.8" r="0.7" fill="currentColor" stroke="none"/></svg><span>${T.tutorialBtn}</span>`;
    document.body.appendChild(topTutBtn);

    // Interactive step-by-step Tutorial modal
    const tutModal = document.createElement('div');
    tutModal.className = 'ts-mb-tut-modal';
    tutModal.setAttribute('role', 'dialog');
    tutModal.setAttribute('aria-modal', 'true');
    tutModal.hidden = true;
    tutModal.innerHTML = `
      <div class="ts-mb-tut-card">
        <div class="ts-mb-tut-head">
          <div>
            <p class="ts-mb-tut-kicker">${T.tutKicker}</p>
            <h2>${T.tutTitle}</h2>
          </div>
          <button type="button" class="ts-mb-btn" id="ts-mb-tut-close">${T.close}</button>
        </div>
        <h3 class="ts-mb-tut-step-title" id="ts-mb-tut-step-title"></h3>
        <p class="ts-mb-tut-desc" id="ts-mb-tut-desc"></p>
        <ul class="ts-mb-help-list" id="ts-mb-tut-list"></ul>
        <div class="ts-mb-tut-dots" id="ts-mb-tut-dots"></div>
        <div class="ts-mb-tut-nav">
          <button type="button" class="ts-mb-btn" id="ts-mb-tut-prev">${T.prev}</button>
          <button type="button" class="ts-mb-btn is-accent" id="ts-mb-tut-next">${T.next}</button>
        </div>
      </div>
    `;

    function renderTutStep() {
      const steps = T.steps || [];
      const cur = steps[tutStep] || steps[0];
      if (!cur) return;
      tutModal.querySelector('#ts-mb-tut-step-title').textContent = cur.title;
      tutModal.querySelector('#ts-mb-tut-desc').textContent = cur.desc;
      tutModal.querySelector('#ts-mb-tut-list').innerHTML = cur.items
        .map(([k, v]) => `<li><span class="ts-mb-help-k">${k}</span><span class="ts-mb-help-v">${v}</span></li>`)
        .join('');
      tutModal.querySelector('#ts-mb-tut-dots').innerHTML = steps
        .map((_, idx) => `<span class="ts-mb-tut-dot${idx === tutStep ? ' is-active' : ''}"></span>`)
        .join('');
      const prevBtn = tutModal.querySelector('#ts-mb-tut-prev');
      const nextBtn = tutModal.querySelector('#ts-mb-tut-next');
      if (prevBtn) prevBtn.disabled = tutStep === 0;
      if (nextBtn) nextBtn.textContent = tutStep >= steps.length - 1 ? T.done : T.next;
    }

    function openTutorial() {
      helpOpen = true;
      tutStep = 0;
      renderTutStep();
      tutModal.hidden = false;
    }

    function closeTutorial() {
      helpOpen = false;
      tutModal.hidden = true;
    }

    function toggleHoldLock(forceState) {
      const next = typeof forceState === 'boolean' ? forceState : !holdLocked;
      if (next === holdLocked) return;
      holdLocked = next;
      if (holdLocked) {
        activeButtons = 1;
        dispatchPointerOrMouse('down', cursorX, cursorY, 0, 1, 1);
        showRipple(cursorX, cursorY, 'left');
      } else {
        activeButtons = 0;
        dispatchPointerOrMouse('up', cursorX, cursorY, 0, 0, 1);
      }
      syncUI();
    }

    function makeBtn(label, { active = false, accentBtn = false, onClick, title = '' } = {}) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `ts-mb-btn${active ? ' is-active' : ''}${accentBtn ? ' is-accent' : ''}`;
      b.textContent = label;
      if (title) b.title = title;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        onClick(b);
      });
      return b;
    }

    function addSep(parent) {
      const s = document.createElement('span');
      s.className = 'ts-mb-sep';
      parent.appendChild(s);
    }

    const modeButtons = {};
    const cursorClickBtn = makeBtn(T.click, {
      accentBtn: true,
      onClick: () => dispatchClick(cursorX, cursorY, 0, 1)
    });
    const lockHoldBtn = makeBtn(T.lockHold, {
      onClick: () => toggleHoldLock()
    });

    function syncUI() {
      Object.entries(modeButtons).forEach(([k, b]) => b.classList.toggle('is-active', mode === k));
      cursorClickBtn.hidden = mode !== 'cursor';
      lockHoldBtn.textContent = holdLocked ? T.releaseHold : T.lockHold;
      lockHoldBtn.classList.toggle('is-lock-active', holdLocked);
      lockHoldBtn.hidden = mode !== 'hold' && !holdLocked;
      modBar.hidden = !expanded;
      dock.hidden = collapsed || !isBarVisible;
      pill.hidden = !collapsed && isBarVisible;
      if (collapsed && helpOpen) closeTutorial();
      updateCursorEl();
    }

    let isBarVisible = isTouchCapable;

    // Main bar controls
    modeButtons.left = makeBtn(T.left, { onClick: () => { if (holdLocked) toggleHoldLock(false); mode = 'left'; syncUI(); } });
    modeButtons.hold = makeBtn(T.hold, { onClick: () => { mode = 'hold'; syncUI(); } });
    modeButtons.right = makeBtn(T.right, { onClick: () => { if (holdLocked) toggleHoldLock(false); mode = 'right'; syncUI(); } });
    modeButtons.pan = makeBtn(T.pan, { onClick: () => { if (holdLocked) toggleHoldLock(false); mode = 'pan'; syncUI(); } });
    modeButtons.cursor = makeBtn(T.cursor, { onClick: () => { if (holdLocked) toggleHoldLock(false); mode = 'cursor'; syncUI(); } });

    mainBar.appendChild(modeButtons.left);
    mainBar.appendChild(modeButtons.hold);
    mainBar.appendChild(lockHoldBtn);
    mainBar.appendChild(modeButtons.right);
    mainBar.appendChild(modeButtons.pan);
    mainBar.appendChild(modeButtons.cursor);
    mainBar.appendChild(cursorClickBtn);
    addSep(mainBar);
    mainBar.appendChild(makeBtn(T.options, {
      onClick: () => dispatchClick(cursorX, cursorY, 2, 1)
    }));
    mainBar.appendChild(makeBtn('−', {
      title: 'Zoom −',
      onClick: () => dispatchWheel(cursorX, cursorY, 0, 180, true)
    }));
    mainBar.appendChild(makeBtn('+', {
      title: 'Zoom +',
      onClick: () => dispatchWheel(cursorX, cursorY, 0, -180, true)
    }));
    mainBar.appendChild(makeBtn('↺', {
      title: T.undo,
      onClick: () => dispatchKeyCombo('z', 'KeyZ', { ctrl: true })
    }));
    const moreBtn = makeBtn(T.more, {
      onClick: () => {
        expanded = !expanded;
        moreBtn.classList.toggle('is-active', expanded);
        syncUI();
      }
    });
    mainBar.appendChild(moreBtn);
    mainBar.appendChild(makeBtn(T.help, {
      title: T.help,
      onClick: () => (helpOpen ? closeTutorial() : openTutorial())
    }));
    mainBar.appendChild(makeBtn('—', {
      title: T.hide,
      onClick: () => {
        collapsed = true;
        closeTutorial();
        syncUI();
      }
    }));

    // Extra modifier / key bar
    ['shift', 'ctrl', 'alt', 'space'].forEach((name) => {
      const label = name === 'space' ? T.space : name[0].toUpperCase() + name.slice(1);
      const b = makeBtn(label, {
        onClick: (btn) => {
          setModifierKey(name, !mods[name]);
          btn.classList.toggle('is-active', mods[name]);
        }
      });
      modBar.appendChild(b);
    });
    addSep(modBar);
    modBar.appendChild(makeBtn(T.dbl, {
      onClick: () => dispatchClick(cursorX, cursorY, 0, 2)
    }));
    modBar.appendChild(makeBtn(T.del, {
      onClick: () => dispatchKeyCombo('Delete', 'Delete')
    }));
    modBar.appendChild(makeBtn(T.esc, {
      onClick: () => dispatchKeyCombo('Escape', 'Escape')
    }));

    dock.appendChild(modBar);
    dock.appendChild(mainBar);
    document.body.appendChild(dock);
    document.body.appendChild(pill);
    document.body.appendChild(tutModal);

    pill.addEventListener('click', (e) => {
      e.stopPropagation();
      isBarVisible = true;
      collapsed = false;
      syncUI();
    });

    topTutBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openTutorial();
    });
    tutModal.addEventListener('click', (e) => {
      if (e.target === tutModal) closeTutorial();
    });
    tutModal.querySelector('#ts-mb-tut-close')?.addEventListener('click', closeTutorial);
    tutModal.querySelector('#ts-mb-tut-prev')?.addEventListener('click', () => {
      if (tutStep > 0) {
        tutStep--;
        renderTutStep();
      }
    });
    tutModal.querySelector('#ts-mb-tut-next')?.addEventListener('click', () => {
      const steps = T.steps || [];
      if (tutStep < steps.length - 1) {
        tutStep++;
        renderTutStep();
      } else {
        closeTutorial();
      }
    });

    syncUI();

    // Prevent browser native context menu / pinch on the canvas
    canvas.addEventListener('contextmenu', (e) => {
      if (e[SYNTH_FLAG]) return;
      e.preventDefault();
    });

    // Capture-phase touch -> mouse/wheel/contextmenu bridge on the editor canvas
    canvas.addEventListener('touchstart', (e) => {
      if (!isBarVisible) {
        isBarVisible = true;
        collapsed = false;
        syncUI();
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      try { canvas.focus({ preventScroll: true }); } catch {}

      const touches = e.touches;
      if (touches.length === 1 && !gestureWasMulti) {
        const t = touches[0];
        primaryId = t.identifier;
        startX = lastX = t.clientX;
        startY = lastY = t.clientY;
        movedMax = 0;
        longPressFired = false;
        downDispatched = false;

        if (holdLocked) {
          cursorX = t.clientX;
          cursorY = t.clientY;
          dispatchMove(t.clientX, t.clientY, 1);
          clearLongPress();
        } else if (mode === 'hold') {
          // Immediately press and hold left button so dragging starts cleanly with zero right-click timer.
          cursorX = t.clientX;
          cursorY = t.clientY;
          dispatchMove(t.clientX, t.clientY, 0);
          downDispatched = true;
          activeButtons = 1;
          dispatchPointerOrMouse('down', startX, startY, 0, 1, 1);
          clearLongPress();
        } else {
          if (mode !== 'cursor') {
            cursorX = t.clientX;
            cursorY = t.clientY;
            dispatchMove(t.clientX, t.clientY, 0);
          }

          clearLongPress();
          longPressTimer = setTimeout(() => {
            if (primaryId === t.identifier && !gestureWasMulti && movedMax < TAP_MOVE_LIMIT && !downDispatched) {
              longPressFired = true;
              dispatchClick(startX, startY, 2, 1);
            }
          }, LONG_PRESS_MS);
        }
      } else {
        // Transition to multi-touch gesture (2 fingers = options / pan / pinch; 3 fingers = undo)
        clearLongPress();
        if (downDispatched) {
          const btn = buttonNumberForMode();
          activeButtons = 0;
          dispatchPointerOrMouse('up', lastX, lastY, btn, 0, 1);
          downDispatched = false;
        }
        gestureWasMulti = true;
        multiCount = Math.max(multiCount, touches.length);
        multiStartTime = Date.now();
        multiMaxMove = 0;
        if (touches.length >= 2) {
          prevMidX = multiStartMidX = (touches[0].clientX + touches[1].clientX) / 2;
          prevMidY = multiStartMidY = (touches[0].clientY + touches[1].clientY) / 2;
          prevPinchDist = pinchDistance(touches[0], touches[1]);
        }
      }
    }, { passive: false, capture: true });

    canvas.addEventListener('touchmove', (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      const touches = e.touches;

      if (touches.length === 1 && !gestureWasMulti) {
        const t = touches[0];
        if (t.identifier !== primaryId) return;
        const dx = t.clientX - lastX;
        const dy = t.clientY - lastY;
        const totalDist = Math.hypot(t.clientX - startX, t.clientY - startY);
        if (totalDist > movedMax) movedMax = totalDist;

        if (movedMax >= TAP_MOVE_LIMIT) {
          clearLongPress();
        }

        if (longPressFired) {
          lastX = t.clientX;
          lastY = t.clientY;
          return;
        }

        if (holdLocked) {
          // While hold-lock is active, keep left mouse button held as finger moves across the canvas.
          dispatchMove(t.clientX, t.clientY, 1);
        } else if (mode === 'cursor') {
          // Trackpad-style virtual mouse movement (no button held)
          dispatchMove(cursorX + dx * 1.25, cursorY + dy * 1.25, 0);
        } else if (mode === 'hold') {
          dispatchMove(t.clientX, t.clientY, 1);
        } else if (movedMax >= 4) {
          const btn = buttonNumberForMode();
          const mask = buttonsBitmask(btn);
          if (!downDispatched) {
            downDispatched = true;
            activeButtons = mask;
            dispatchPointerOrMouse('down', startX, startY, btn, mask, 1);
          }
          dispatchMove(t.clientX, t.clientY, mask);
        }

        lastX = t.clientX;
        lastY = t.clientY;
      } else if (touches.length >= 2) {
        const midX = (touches[0].clientX + touches[1].clientX) / 2;
        const midY = (touches[0].clientY + touches[1].clientY) / 2;
        const dist = pinchDistance(touches[0], touches[1]);
        const dx = midX - prevMidX;
        const dy = midY - prevMidY;
        const dScale = prevPinchDist > 0 ? dist - prevPinchDist : 0;

        multiMaxMove = Math.max(
          multiMaxMove,
          Math.hypot(midX - multiStartMidX, midY - multiStartMidY),
          Math.abs(dScale)
        );

        if (multiMaxMove > 8) {
          if (Math.abs(dScale) > 1.5) {
            dispatchWheel(midX, midY, 0, -dScale * 2.2, true);
          }
          if (Math.hypot(dx, dy) > 0.5) {
            dispatchWheel(midX, midY, -dx * 1.5, -dy * 1.5, false);
          }
        }

        prevMidX = midX;
        prevMidY = midY;
        prevPinchDist = dist;
      }
    }, { passive: false, capture: true });

    function finishTouch(e) {
      e.preventDefault();
      e.stopImmediatePropagation();

      if (e.touches.length > 0) return;
      clearLongPress();

      if (gestureWasMulti) {
        const elapsed = Date.now() - multiStartTime;
        if (elapsed <= TWO_TAP_MS && multiMaxMove <= TWO_TAP_MOVE_LIMIT) {
          if (multiCount === 2) {
            // 2-finger tap = right click / options menu at midpoint
            dispatchClick(multiStartMidX, multiStartMidY, 2, 1);
          } else if (multiCount >= 3) {
            // 3-finger tap = Undo (Ctrl+Z)
            dispatchKeyCombo('z', 'KeyZ', { ctrl: true });
            showRipple(multiStartMidX, multiStartMidY, 'pan');
          }
        }
        gestureWasMulti = false;
        multiCount = 0;
        primaryId = null;
        return;
      }

      if (primaryId !== null && !longPressFired) {
        if (holdLocked) {
          // Keep mouse button pressed even after lifting finger until user taps Release!
          primaryId = null;
          longPressFired = false;
          downDispatched = false;
          return;
        }
        if (downDispatched) {
          const btn = mode === 'hold' ? 0 : buttonNumberForMode();
          activeButtons = 0;
          dispatchPointerOrMouse('up', lastX, lastY, btn, 0, 1);
          downDispatched = false;
        } else if (movedMax < TAP_MOVE_LIMIT) {
          const now = Date.now();
          const btn = mode === 'cursor' ? 0 : buttonNumberForMode();
          const tapX = mode === 'cursor' ? cursorX : startX;
          const tapY = mode === 'cursor' ? cursorY : startY;
          const isDouble = btn === 0 && (now - lastTapTime) <= DOUBLE_TAP_MS &&
            Math.hypot(startX - lastTapX, startY - lastTapY) <= DOUBLE_TAP_DIST;
          if (isDouble) {
            lastTapTime = 0;
            dispatchClick(tapX, tapY, 0, 2);
          } else {
            lastTapTime = now;
            lastTapX = startX;
            lastTapY = startY;
            dispatchClick(tapX, tapY, btn, 1);
          }
        }
      }

      primaryId = null;
      longPressFired = false;
      downDispatched = false;
    }

    canvas.addEventListener('touchend', finishTouch, { passive: false, capture: true });
    canvas.addEventListener('touchcancel', finishTouch, { passive: false, capture: true });
  }

  window.TimeSliceMobileMouse = { mount };
})();
