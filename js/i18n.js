/* TimeSlice Studio multi-language engine (PT, EN, RU, ES)
 * Auto-detects browser/OS language on first visit:
 *   pt* -> pt, en* -> en, ru* -> ru, es* -> es, anything else -> en (default).
 * Manual selection via the topbar country-flag switcher persists in localStorage.
 */
(() => {
  const LANG_STORAGE_KEY = 'timeslice.lang.v1';
  const SUPPORTED_LANGS = ['pt', 'en', 'ru', 'es'];

  const HTML_LANG_MAP = {
    pt: 'pt-BR',
    en: 'en',
    ru: 'ru',
    es: 'es'
  };

  const LANG_META = {
    pt: { code: 'PT', label: 'Português' },
    en: { code: 'EN', label: 'English' },
    ru: { code: 'RU', label: 'Русский' },
    es: { code: 'ES', label: 'Español' }
  };

  // Inline SVG flags render consistently across Windows, macOS, Linux, iOS, and Android.
  const FLAG_SVGS = {
    pt: `<svg viewBox="0 0 24 16" aria-hidden="true"><rect width="24" height="16" fill="#009c3b"/><polygon points="12,1.8 21.8,8 12,14.2 2.2,8" fill="#ffdf00"/><circle cx="12" cy="8" r="3.6" fill="#002776"/><path d="M8.7,7.5 Q12,6.4 15.3,8.5" stroke="#fff" stroke-width="0.9" fill="none"/></svg>`,
    en: `<svg viewBox="0 0 24 16" aria-hidden="true"><rect width="24" height="16" fill="#fff"/><g fill="#b22234"><rect y="0" width="24" height="1.3"/><rect y="2.6" width="24" height="1.3"/><rect y="5.2" width="24" height="1.3"/><rect y="7.8" width="24" height="1.3"/><rect y="10.4" width="24" height="1.3"/><rect y="13" width="24" height="1.3"/><rect y="14.7" width="24" height="1.3"/></g><rect width="10.4" height="8.6" fill="#3c3b6e"/></svg>`,
    ru: `<svg viewBox="0 0 24 16" aria-hidden="true"><rect width="24" height="5.34" y="0" fill="#fff"/><rect width="24" height="5.34" y="5.33" fill="#0039a6"/><rect width="24" height="5.34" y="10.66" fill="#d52b1e"/></svg>`,
    es: `<svg viewBox="0 0 24 16" aria-hidden="true"><rect width="24" height="16" fill="#aa151b"/><rect width="24" height="8" y="4" fill="#f1bf00"/></svg>`
  };

  // Dictionary keyed by normalized Portuguese text -> [EN, RU, ES]
  const DICT = {
    // --- Document metadata & Navigation ---
    'TimeSlice Studio — Vídeo, Imagem, Upscale IA e Áudio': [
      'TimeSlice Studio — Video, Image, AI Upscale & Audio',
      'TimeSlice Studio — Видео, фото, ИИ-апскейл и аудио',
      'TimeSlice Studio — Video, Imagen, Upscale IA y Audio'
    ],
    'Suíte unificada TimeSlice com fatiamento temporal, AST Engine Quality, Conversor Universal, Upscale Pro com IA local para imagens e Conversor de Áudio com visualizador de onda sonora.': [
      'Unified TimeSlice suite with time-slicing, AST Engine Quality, Universal Converter, local AI Upscale Pro for images, and Audio Converter with waveform visualizer.',
      'Единый пакет TimeSlice: временная нарезка, AST Engine Quality, универсальный конвертер, локальный ИИ-апскейл изображений и аудиоконвертер с визуализацией волны.',
      'Suite unificada TimeSlice con corte temporal, AST Engine Quality, Conversor Universal, Upscale Pro con IA local para imágenes y Conversor de Audio con onda sonora.'
    ],
    'Todas as ferramentas TimeSlice reunidas em um único site: TimeSlice Pro, Quality, Conversor, Upscale IA e Áudio com onda sonora.': [
      'All TimeSlice tools in one place: TimeSlice Pro, Quality, Converter, AI Upscale, and Audio with waveform.',
      'Все инструменты TimeSlice в одном месте: TimeSlice Pro, Quality, Конвертер, ИИ-апскейл и Аудио с волной.',
      'Todas las herramientas TimeSlice en un solo lugar: TimeSlice Pro, Quality, Conversor, Upscale IA y Audio con onda sonora.'
    ],
    'Ferramentas TimeSlice': ['TimeSlice tools', 'Инструменты TimeSlice', 'Herramientas TimeSlice'],
    'Visão geral das ferramentas': ['Tools overview', 'Обзор инструментов', 'Resumen de herramientas'],
    'Início': ['Home', 'Главная', 'Inicio'],
    'Conversor': ['Converter', 'Конвертер', 'Conversor'],
    'Upscale IA': ['AI Upscale', 'ИИ-апскейл', 'Upscale IA'],
    'Áudio': ['Audio', 'Аудио', 'Audio'],
    'Vocal / Karaokê': ['Vocal / Karaoke', 'Вокал / Караоке', 'Vocal / Karaoke'],
    'Abrir Upscale IA': ['Open AI Upscale', 'Открыть ИИ-апскейл', 'Abrir Upscale IA'],
    'TimeSlice Studio por @Darfdits': ['TimeSlice Studio by @Darfdits', 'TimeSlice Studio от @Darfdits', 'TimeSlice Studio por @Darfdits'],
    'Idioma': ['Language', 'Язык', 'Idioma'],
    'Selecionar idioma': ['Select language', 'Выбрать язык', 'Seleccionar idioma'],

    // --- PWA / Add to Home Screen ---
    'Instalar': ['Install', 'Установить', 'Instalar'],
    'Recomendação: adicionar à Tela de Início': [
      'Tip: add to Home Screen',
      'Совет: добавьте на экран «Домой»',
      'Consejo: añadir a la pantalla de inicio'
    ],
    'Recomendado: adicione à Tela de Início (iOS e Android)': [
      'Recommended: add to Home Screen (iOS & Android)',
      'Рекомендуем: добавьте на экран «Домой» (iOS и Android)',
      'Recomendado: añadir a la pantalla de inicio (iOS y Android)'
    ],
    'Toque no ícone': ['Tap the', 'Нажмите значок', 'Toca el icono'],
    'do navegador e escolha': ['icon in your browser and choose', 'в браузере и выберите', 'del navegador y elige'],
    'para abrir em tela cheia, como aplicativo, com mais estabilidade.': [
      'to open fullscreen like an app with better stability.',
      'чтобы открывать на весь экран как приложение и стабильнее.',
      'para abrir en pantalla completa como app con más estabilidad.'
    ],
    'Compartilhar': ['Share', 'Поделиться', 'Compartir'],
    'Como adicionar': ['How to add', 'Как добавить', 'Cómo añadir'],
    'Fechar aviso': ['Dismiss notice', 'Закрыть уведомление', 'Cerrar aviso'],
    'App na Tela de Início': ['Home Screen App', 'На экран «Домой»', 'App en pantalla de inicio'],
    'Adicionar TimeSlice ao celular': [
      'Add TimeSlice to your phone',
      'Добавить TimeSlice на телефон',
      'Añadir TimeSlice al móvil'
    ],
    'Recomendamos colocar o TimeSlice na Tela de Início para abrir em tela cheia, sem barra do navegador e com mais memória para os editores.': [
      'We recommend adding TimeSlice to your Home Screen to open fullscreen without browser bars and with more memory for the editors.',
      'Рекомендуем добавить TimeSlice на экран «Домой» для запуска на весь экран без панели браузера и с большим объёмом памяти.',
      'Recomendamos añadir TimeSlice a la pantalla de inicio para abrirlo en pantalla completa, sin barras y con más memoria.'
    ],
    'Sistema operacional': ['Operating system', 'Операционная система', 'Sistema operativo'],
    'iOS / iPhone': ['iOS / iPhone', 'iOS / iPhone', 'iOS / iPhone'],
    'Android / Chrome': ['Android / Chrome', 'Android / Chrome', 'Android / Chrome'],
    'Abra este site no': ['Open this site in', 'Откройте этот сайт в', 'Abre este sitio en'],
    'Toque no botão': ['Tap the', 'Нажмите кнопку', 'Toca el botón'],
    'na barra do navegador.': ['in your browser toolbar.', 'на панели браузера.', 'en la barra del navegador.'],
    'Role a lista e toque em': ['Scroll down and tap', 'Прокрутите список и нажмите', 'Desliza la lista y toca'],
    'Confirme em': ['Confirm by tapping', 'Подтвердите, нажав', 'Confirma tocando'],
    '— o ícone aparecerá como um app.': ['— the icon will appear like an app.', '— иконка появится как приложение.', '— el icono aparecerá como una app.'],
    'ou navegador do Android.': ['or your Android browser.', 'или браузере Android.', 'o tu navegador de Android.'],
    'Toque no menu': ['Tap the menu', 'Нажмите меню', 'Toca el menú'],
    'ou no botão': ['or the', 'или кнопку', 'o el botón'],
    'do navegador.': ['button in your browser.', 'в браузере.', 'del navegador.'],
    'Escolha': ['Choose', 'Выберите', 'Elige'],
    'Adicionar à tela inicial': ['Add to Home screen', 'На главный экран', 'Añadir a pantalla de inicio'],
    'ou': ['or', 'или', 'o'],
    'Instalar app': ['Install app', 'Установить приложение', 'Instalar app'],
    'Confirme para abrir o TimeSlice em tela cheia como aplicativo.': [
      'Confirm to open TimeSlice fullscreen like an app.',
      'Подтвердите, чтобы открывать TimeSlice как приложение.',
      'Confirma para abrir TimeSlice en pantalla completa como app.'
    ],
    'Instalar agora': ['Install now', 'Установить сейчас', 'Instalar ahora'],
    'Entendi': ['Got it', 'Понятно', 'Entendido'],
    'Sem internet — modo offline ativo.': [
      'No internet — offline mode active.',
      'Нет сети — активен офлайн-режим.',
      'Sin internet — modo sin conexión activo.'
    ],
    'Inclui barra de mouse para toque:': [
      'Includes touch mouse bar:',
      'Есть сенсорная панель мыши:',
      'Incluye barra de mouse táctil:'
    ],
    '1 toque = clique': ['1 tap = click', '1 касание = клик', '1 toque = clic'],
    '2 dedos = opções': ['2 fingers = options', '2 пальца = опции', '2 dedos = opciones'],
    'segurar = botão direito': ['hold = right click', 'удержание = ПКМ', 'mantener = clic derecho'],
    'pinça = zoom': ['pinch = zoom', 'щипок = масштаб', 'pellizco = zoom'],
    'Arrastar / Travar': ['Hold / Lock drag', 'Тянуть / Зажать', 'Arrastrar / Fijar'],
    'e botão': ['and', 'и кнопка', 'y botón'],
    'Tutorial': ['Tutorial', 'Обучение', 'Tutorial'],

    // --- Home ---
    'Estúdio unificado · Vídeo, imagem, upscale IA e áudio': [
      'Unified studio · Video, image, AI upscale & audio',
      'Единая студия · Видео, фото, ИИ-апскейл и аудио',
      'Estudio unificado · Video, imagen, upscale IA y audio'
    ],
    'Todas as ferramentas TimeSlice em um único lugar': [
      'All TimeSlice tools in one place',
      'Все инструменты TimeSlice в одном месте',
      'Todas las herramientas TimeSlice en un solo lugar'
    ],
    'Alterne entre TimeSlice Pro, AST Engine Quality, Conversor Universal, Upscale Pro (com IA neural local para imagens) e o novo Conversor de Áudio com visualizador de onda sonora — sem sair da mesma interface.': [
      'Switch between TimeSlice Pro, AST Engine Quality, Universal Converter, Upscale Pro (with local neural AI for images), and the Audio Converter with waveform visualizer — all inside the same interface.',
      'Переключайтесь между TimeSlice Pro, AST Engine Quality, универсальным конвертером, Upscale Pro (с локальным ИИ для изображений) и аудиоконвертером с визуализацией волны — в одном интерфейсе.',
      'Alterna entre TimeSlice Pro, AST Engine Quality, Conversor Universal, Upscale Pro (con IA neuronal local para imágenes) y el Conversor de Audio con onda sonora — sin salir de la misma interfaz.'
    ],
    '01. Fatiamento': ['01. Slicing', '01. Нарезка', '01. Corte'],
    'Divide o vídeo em 2 a 30 fatias verticais ou horizontais com atraso progressivo e fluxo normal ou invertido, direto no navegador.': [
      'Splits video into 2 to 30 vertical or horizontal slices with progressive delay and normal or reversed flow, right in your browser.',
      'Делит видео на 2–30 вертикальных или горизонтальных полос с прогрессивной задержкой и прямым или обратным потоком прямо в браузере.',
      'Divide el video en 2 a 30 franjas verticales u horizontales con retraso progresivo y flujo normal o invertido, directo en el navegador.'
    ],
    'Execução local': ['Local execution', 'Локальный запуск', 'Ejecución local'],
    'Abrir aba →': ['Open tab →', 'Открыть →', 'Abrir pestaña →'],
    '02. Otimização': ['02. Optimization', '02. Оптимизация', '02. Optimización'],
    'Remux rápido (V1), re-encode CRF 14 (V2) com normalização hdlr e Upscale 2× (V3) para vídeos e imagens.': [
      'Fast remux (V1), CRF 14 re-encode (V2) with hdlr normalization, and 2× Upscale (V3) for videos and images.',
      'Быстрый ремукс (V1), перекодирование CRF 14 (V2) с нормализацией hdlr и апскейл 2× (V3) для видео и фото.',
      'Remux rápido (V1), recodificación CRF 14 (V2) con normalización hdlr y Upscale 2× (V3) para videos e imágenes.'
    ],
    'Vídeos e imagens': ['Videos & images', 'Видео и изображения', 'Videos e imágenes'],
    '03. Conversão': ['03. Conversion', '03. Конвертация', '03. Conversión'],
    '29 formatos': ['29 formats', '29 форматов', '29 formatos'],
    'Conversor Universal': ['Universal Converter', 'Универсальный конвертер', 'Conversor Universal'],
    '17 formatos de vídeo/animação/áudio extraído e 12 formatos de imagem com envio em blocos de 1 MB e auto-limpeza.': [
      '17 video/animation/extracted-audio formats and 12 image formats with 1 MB chunked uploads and auto-cleanup.',
      '17 форматов видео/анимации/аудио и 12 форматов изображений с загрузкой блоками по 1 МБ и автоочисткой.',
      '17 formatos de video/animación/audio extraído y 12 de imagen con subida en bloques de 1 MB y limpieza automática.'
    ],
    'Auto-detecção': ['Auto-detection', 'Автоопределение', 'Autodetección'],
    '04. Upscale': ['04. Upscale', '04. Апскейл', '04. Upscale'],
    'IA Local + 4K': ['Local AI + 4K', 'Локальный ИИ + 4K', 'IA Local + 4K'],
    'Rede neural ESRGAN-Slim (2× e 4×) rodando direto no navegador para imagens, além de restauração clássica até 4K para vídeos com fila 1 por vez.': [
      'ESRGAN-Slim neural network (2× and 4×) running right in your browser for images, plus classic restoration up to 4K for videos with a 1-at-a-time queue.',
      'Нейросеть ESRGAN-Slim (2× и 4×) прямо в браузере для фото, а также классическое восстановление видео до 4K с очередью по 1 файлу.',
      'Red neuronal ESRGAN-Slim (2× y 4×) directo en tu navegador para imágenes, además de restauración clásica hasta 4K para videos con cola de 1 a la vez.'
    ],
    'Antes / Depois real': ['Real Before / After', 'Реальное До / После', 'Antes / Después real'],
    '05. Áudio': ['05. Audio', '05. Аудио', '05. Audio'],
    'Onda sonora': ['Waveform', 'Волна', 'Onda sonora'],
    'Estúdio de Áudio': ['Audio Studio', 'Аудиостудия', 'Estudio de Audio'],
    'Converta MP3, WAV, FLAC, M4A, OGG, OPUS e AIFF com corte preciso, normalização, espectro ao vivo e comparação A/B na onda sonora.': [
      'Convert MP3, WAV, FLAC, M4A, OGG, OPUS, and AIFF with precise trimming, normalization, live spectrum, and A/B waveform comparison.',
      'Конвертируйте MP3, WAV, FLAC, M4A, OGG, OPUS и AIFF с точной обрезкой, нормализацией, живым спектром и A/B-сравнением.',
      'Convierte MP3, WAV, FLAC, M4A, OGG, OPUS y AIFF con recorte preciso, normalización, espectro en vivo y comparación A/B en la onda sonora.'
    ],
    'Wave + FFT + Corte': ['Wave + FFT + Trim', 'Волна + FFT + Обрезка', 'Onda + FFT + Corte'],
    '06. Download': ['06. Download', '06. Загрузка', '06. Descarga'],
    'Baixe vídeos ou extraia apenas o áudio de links do YouTube, Instagram e Twitter / X escolhendo resolução e formato.': [
      'Download videos or extract audio-only from YouTube, Instagram, and Twitter / X links with resolution and format selection.',
      'Скачивайте видео или извлекайте аудио по ссылкам YouTube, Instagram и Twitter / X с выбором качества и формата.',
      'Descarga videos o extrae solo audio de enlaces de YouTube, Instagram y Twitter / X eligiendo resolución y formato.'
    ],
    'Editor completo de motion graphics e efeitos visuais em página dedicada, com modo paisagem obrigatório no celular.': [
      'Full motion graphics and VFX editor on a dedicated page, with required landscape mode on mobile.',
      'Полноценный редактор моушн-графики и VFX на отдельной странице с обязательным альбомным режимом на телефоне.',
      'Editor completo de motion graphics y efectos visuales en página dedicada, con modo horizontal obligatorio en móvil.'
    ],
    'Página separada': ['Dedicated page', 'Отдельная страница', 'Página dedicada'],
    '08. Editor de imagem': ['08. Image editor', '08. Фоторедактор', '08. Editor de imagen'],
    'Editor completo de imagens com camadas em página dedicada, cache local no navegador e modo paisagem obrigatório no celular.': [
      'Full layered image editor on a dedicated page, with local browser cache and required landscape mode on mobile.',
      'Полноценный редактор изображений со слоями на отдельной странице, локальным кэшем и альбомным режимом на телефоне.',
      'Editor completo de imágenes con capas en página dedicada, caché local en el navegador y modo horizontal obligatorio en móvil.'
    ],
    '09. Separação': ['09. Separation', '09. Разделение', '09. Separación'],
    'STFT + IA Neural': ['STFT + Neural AI', 'STFT + Нейросеть', 'STFT + IA Neuronal'],
    'Removedor de Vocal': ['Vocal Remover', 'Удаление вокала', 'Eliminador de Voz'],
    'Separe qualquer música ou vídeo em Vocal isolado (acapella) e Instrumental (karaokê) com mixer em tempo real direto no navegador.': [
      'Split any song or video into isolated Vocals (acapella) and Instrumental (karaoke) with a real-time mixer right in your browser.',
      'Разделите любую песню или видео на чистый вокал (акапелла) и инструментал (караоке) с микшером прямо в браузере.',
      'Separa cualquier canción o video en Voz aislada (acapella) e Instrumental (karaoke) con mezclador en tiempo real directo en el navegador.'
    ],
    '100% local': ['100% local', '100% локально', '100% local'],
    'Comparativo rápido': ['Quick comparison', 'Быстрое сравнение', 'Comparativa rápida'],
    'Visão geral dos recursos de cada aba dentro deste mesmo estúdio.': [
      'Overview of every tab’s capabilities inside this studio.',
      'Обзор возможностей каждой вкладки внутри этой студии.',
      'Resumen de las funciones de cada pestaña dentro de este estudio.'
    ],
    'Aba': ['Tab', 'Вкладка', 'Pestaña'],
    'Entrada': ['Input', 'Вход', 'Entrada'],
    'Motor': ['Engine', 'Движок', 'Motor'],
    'Saída principal': ['Main output', 'Основной выход', 'Salida principal'],
    'Vídeos': ['Videos', 'Видео', 'Videos'],
    'FFmpeg WASM local': ['Local FFmpeg WASM', 'Локальный FFmpeg WASM', 'FFmpeg WASM local'],
    'MP4 fatiado (2–30 fatias)': ['Sliced MP4 (2–30 slices)', 'Нарезанный MP4 (2–30 полос)', 'MP4 dividido (2–30 franjas)'],
    'Remux, CRF 14 e Upscale 2×': ['Remux, CRF 14 & 2× Upscale', 'Ремукс, CRF 14 и апскейл 2×', 'Remux, CRF 14 y Upscale 2×'],
    'MP4 normalizado ou PNG 2×': ['Normalized MP4 or 2× PNG', 'Нормализованный MP4 или PNG 2×', 'MP4 normalizado o PNG 2×'],
    'Vídeos (5 GB) e imagens (400 MB)': ['Videos (5 GB) & images (400 MB)', 'Видео (5 ГБ) и фото (400 МБ)', 'Videos (5 GB) e imágenes (400 MB)'],
    'FFmpeg / ImageMagick (blocos 1 MB)': ['FFmpeg / ImageMagick (1 MB chunks)', 'FFmpeg / ImageMagick (блоки 1 МБ)', 'FFmpeg / ImageMagick (bloques 1 MB)'],
    '17 vídeo/áudio + 12 imagem': ['17 video/audio + 12 image', '17 видео/аудио + 12 фото', '17 video/audio + 12 imagen'],
    'Imagens (IA local) e vídeos (4K)': ['Images (local AI) & videos (4K)', 'Фото (локальный ИИ) и видео (4K)', 'Imágenes (IA local) y videos (4K)'],
    'Áudios (500 MB) e vídeos': ['Audio (500 MB) & videos', 'Аудио (500 МБ) и видео', 'Audios (500 MB) y videos'],
    'Links (YT, IG, X)': ['Links (YT, IG, X)', 'Ссылки (YT, IG, X)', 'Enlaces (YT, IG, X)'],
    'yt-dlp + FFmpeg no servidor': ['yt-dlp + FFmpeg on server', 'yt-dlp + FFmpeg на сервере', 'yt-dlp + FFmpeg en el servidor'],
    'MP4, MKV, WEBM ou áudio (MP3/M4A/WAV/OPUS)': [
      'MP4, MKV, WEBM or audio (MP3/M4A/WAV/OPUS)',
      'MP4, MKV, WEBM или аудио (MP3/M4A/WAV/OPUS)',
      'MP4, MKV, WEBM o audio (MP3/M4A/WAV/OPUS)'
    ],
    'Projetos e mídias VFX': ['VFX projects & media', 'VFX-проекты и медиа', 'Proyectos y medios VFX'],
    'Motion graphics e efeitos no navegador': ['Motion graphics & effects in browser', 'Моушн-графика и эффекты в браузере', 'Motion graphics y efectos en navegador'],
    'Imagens e camadas': ['Images & layers', 'Изображения и слои', 'Imágenes y capas'],
    'Edição de imagens em página dedicada': ['Image editing on dedicated page', 'Редактирование фото на отдельной странице', 'Edición de imágenes en página dedicada'],
    'Músicas, áudios e vídeos': ['Songs, audio & videos', 'Песни, аудио и видео', 'Canciones, audios y videos'],
    'STFT Espectral + MDX-Net v3 local': ['Spectral STFT + local MDX-Net v3', 'Спектральный STFT + локальный MDX-Net v3', 'STFT Espectral + MDX-Net v3 local'],
    'Vocal isolado + Instrumental (WAV/MP3)': ['Isolated vocal + Instrumental (WAV/MP3)', 'Чистый вокал + Инструментал (WAV/MP3)', 'Voz aislada + Instrumental (WAV/MP3)'],
    'VÍDEO 5 GB': ['VIDEO 5 GB', 'ВИДЕО 5 ГБ', 'VIDEO 5 GB'],
    'IMAGEM 4K': ['IMAGE 4K', 'ФОТО 4K', 'IMAGEN 4K'],
    'VOCAL': ['VOCAL', 'ВОКАЛ', 'VOZ'],
    'BASE': ['INST', 'БАЗА', 'BASE'],
    'LINK': ['LINK', 'ССЫЛКА', 'ENLACE'],
    '2× / 4× IA': ['2× / 4× AI', '2× / 4× ИИ', '2× / 4× IA'],

    // --- Common controls ---
    'Remover': ['Remove', 'Удалить', 'Quitar'],
    'Cancelar': ['Cancel', 'Отмена', 'Cancelar'],
    'Limpar': ['Clear', 'Очистить', 'Limpiar'],
    'Mostrar': ['Show', 'Показать', 'Mostrar'],
    'Ocultar': ['Hide', 'Скрыть', 'Ocultar'],
    'Pronto': ['Ready', 'Готово', 'Listo'],
    'Preparando...': ['Preparing...', 'Подготовка...', 'Preparando...'],
    'Baixar arquivo': ['Download file', 'Скачать файл', 'Descargar archivo'],
    'Baixar resultado': ['Download result', 'Скачать результат', 'Descargar resultado'],
    'Baixar MP4': ['Download MP4', 'Скачать MP4', 'Descargar MP4'],
    'Baixar áudio': ['Download audio', 'Скачать аудио', 'Descargar audio'],
    'Baixar vídeo': ['Download video', 'Скачать видео', 'Descargar video'],
    'Escolher vídeo': ['Choose video', 'Выбрать видео', 'Elegir video'],
    'Escolher imagem': ['Choose image', 'Выбрать фото', 'Elegir imagen'],
    'Escolher áudio': ['Choose audio', 'Выбрать аудио', 'Elegir audio'],
    'Extrair de vídeo': ['Extract from video', 'Извлечь из видео', 'Extraer de video'],
    'Detectado': ['Detected', 'Обнаружено', 'Detectado'],
    'Vídeo selecionado': ['Selected video', 'Выбранное видео', 'Video seleccionado'],
    'Áudio detectado': ['Audio detected', 'Аудио обнаружено', 'Audio detectado'],
    'Clique ou arraste um vídeo': ['Click or drag a video', 'Нажмите или перетащите видео', 'Haz clic o arrastra un video'],
    'Clique ou arraste um vídeo ou imagem': ['Click or drag a video or image', 'Нажмите или перетащите видео или фото', 'Haz clic o arrastra un video o imagen'],
    'Clique ou arraste um áudio ou vídeo': ['Click or drag an audio or video file', 'Нажмите или перетащите аудио или видео', 'Haz clic o arrastra un audio o video'],
    'Clique ou arraste uma música, áudio ou vídeo': ['Click or drag a song, audio, or video file', 'Нажмите или перетащите песню, аудио или видео', 'Haz clic o arrastra una canción, audio o video'],
    'Original': ['Original', 'Оригинал', 'Original'],
    'Convertido': ['Converted', 'Конвертировано', 'Convertido'],
    'Formato de saída': ['Output format', 'Формат вывода', 'Formato de salida'],
    'Qualidade': ['Quality', 'Качество', 'Calidad'],
    'Resolução': ['Resolution', 'Разрешение', 'Resolución'],
    'Duração': ['Duration', 'Длительность', 'Duración'],
    'Saída': ['Output', 'Выход', 'Salida'],
    'Limite': ['Limit', 'Лимит', 'Límite'],
    'Canais': ['Channels', 'Каналы', 'Canales'],
    'Amostragem': ['Sample rate', 'Частота', 'Muestreo'],
    'Formato': ['Format', 'Формат', 'Formato'],
    'Perfil': ['Preset', 'Профиль', 'Perfil'],
    'Alta qualidade': ['High quality', 'Высокое качество', 'Alta calidad'],
    'Qualidade (CRF)': ['Quality (CRF)', 'Качество (CRF)', 'Calidad (CRF)'],
    'Codec MKV': ['MKV codec', 'Кодек MKV', 'Códec MKV'],
    '07. Motion & VFX': ['07. Motion & VFX', '07. Моушн и VFX', '07. Motion y VFX'],
    'Máx. 3840×2160 (4K)': ['Max 3840×2160 (4K)', 'Макс. 3840×2160 (4K)', 'Máx. 3840×2160 (4K)'],
    'Anime / 2D': ['Anime / 2D', 'Аниме / 2D', 'Anime / 2D'],
    'Upscale': ['Upscale', 'Апскейл', 'Upscale'],
    '0 ativa(s)': ['0 active', '0 активных', '0 activa(s)'],
    'Saída prevista': ['Expected output', 'Ожидаемый выход', 'Salida prevista'],
    'Equilibrado': ['Balanced', 'Сбалансированный', 'Equilibrado'],
    'Rápido': ['Fast', 'Быстро', 'Rápido'],
    'Máxima qualidade': ['Maximum quality', 'Макс. качество', 'Máxima calidad'],
    'Máxima': ['Max', 'Макс.', 'Máxima'],
    'Automático': ['Auto', 'Авто', 'Automático'],
    'Mudo': ['Mute', 'Без звука', 'Silenciar'],
    'Som': ['Sound', 'Звук', 'Sonido'],
    'Reproduzir': ['Play', 'Играть', 'Reproducir'],
    'Pausar': ['Pause', 'Пауза', 'Pausar'],
    'Marcar início': ['Mark start', 'Начало', 'Marcar inicio'],
    'Marcar fim': ['Mark end', 'Конец', 'Marcar fin'],
    'Cancelado': ['Cancelled', 'Отменено', 'Cancelado'],
    'Baixando...': ['Downloading...', 'Скачивание...', 'Descargando...'],
    'Convertendo...': ['Converting...', 'Конвертация...', 'Convirtiendo...'],
    'Analisando...': ['Analyzing...', 'Анализ...', 'Analizando...'],
    'Verificando': ['Checking', 'Проверка', 'Verificando'],
    'Verificando…': ['Checking…', 'Проверка…', 'Verificando…'],
    'Limpar cache': ['Clear cache', 'Очистить кэш', 'Limpiar caché'],
    'Baixar e salvar no navegador': ['Download and save in browser', 'Скачать и сохранить в браузере', 'Descargar y guardar en el navegador'],
    'Baixar e salvar modelo': ['Download and save model', 'Скачать и сохранить модель', 'Descargar y guardar modelo'],
    'Limpar modelo': ['Clear model', 'Удалить модель', 'Limpiar modelo'],
    'Opcional': ['Optional', 'Необязательно', 'Opcional'],
    'Baixado ✓': ['Downloaded ✓', 'Скачано ✓', 'Descargado ✓'],
    'Não baixado': ['Not downloaded', 'Не скачано', 'No descargado'],

    // --- Tab 1: TimeSlice ---
    '01. Fatiamento temporal · Processamento local no navegador': [
      '01. Time slicing · Local browser processing',
      '01. Временная нарезка · Локальная обработка в браузере',
      '01. Corte temporal · Procesamiento local en el navegador'
    ],
    'Divide o vídeo em faixas verticais ou horizontais com atraso progressivo entre cada fatia. Para melhor estabilidade com SharedArrayBuffer, prefira navegadores baseados em Chromium (Chrome, Edge ou Opera).': [
      'Splits video into vertical or horizontal strips with progressive delay between slices. For best SharedArrayBuffer stability, prefer Chromium-based browsers (Chrome, Edge, or Opera).',
      'Делит видео на вертикальные или горизонтальные полосы с нарастающей задержкой. Для стабильности SharedArrayBuffer лучше использовать браузеры на Chromium (Chrome, Edge или Opera).',
      'Divide el video en franjas verticales u horizontales con retraso progresivo entre cada una. Para mayor estabilidad con SharedArrayBuffer, usa navegadores Chromium (Chrome, Edge u Opera).'
    ],
    'Processamento 100% local via FFmpeg WebAssembly': [
      '100% local processing via FFmpeg WebAssembly',
      '100% локальная обработка через FFmpeg WebAssembly',
      'Procesamiento 100% local con FFmpeg WebAssembly'
    ],
    'Configuração das fatias': ['Slice settings', 'Настройки полос', 'Configuración de franjas'],
    'Quantidade de fatias (2 a 30)': ['Number of slices (2 to 30)', 'Количество полос (2–30)', 'Cantidad de franjas (2 a 30)'],
    'Atenção: usar mais de 15 fatias em celulares pode esgotar a memória disponível ou gerar artefatos na imagem.': [
      'Warning: using more than 15 slices on mobile devices may exhaust memory or cause visual artifacts.',
      'Внимание: более 15 полос на смартфоне могут исчерпать память или вызвать артефакты изображения.',
      'Atención: usar más de 15 franjas en móviles puede agotar la memoria o generar artefactos visuales.'
    ],
    'Atraso por fatia (s)': ['Delay per slice (s)', 'Задержка на полосу (с)', 'Retraso por franja (s)'],
    'Direção': ['Direction', 'Направление', 'Dirección'],
    'Vertical': ['Vertical', 'Вертикально', 'Vertical'],
    'Horizontal': ['Horizontal', 'Горизонтально', 'Horizontal'],
    'Fluxo do tempo': ['Time flow', 'Поток времени', 'Flujo del tiempo'],
    'Normal': ['Normal', 'Обычный', 'Normal'],
    'Invertido': ['Reversed', 'Обратный', 'Invertido'],
    'Renderizar TimeSlice': ['Render TimeSlice', 'Рендер TimeSlice', 'Renderizar TimeSlice'],
    'Resumo': ['Summary', 'Сводка', 'Resumen'],
    'Fatias': ['Slices', 'Полосы', 'Franjas'],
    'Atraso': ['Delay', 'Задержка', 'Retraso'],
    'Fluxo': ['Flow', 'Поток', 'Flujo'],
    'Execução': ['Execution', 'Запуск', 'Ejecución'],
    'Nenhum arquivo sai do seu dispositivo nessa aba. A renderização utiliza FFmpeg WebAssembly diretamente na memória do navegador.': [
      'No file leaves your device on this tab. Rendering uses FFmpeg WebAssembly directly in browser memory.',
      'Файлы не покидают ваше устройство на этой вкладке. Рендер идёт через FFmpeg WebAssembly прямо в памяти браузера.',
      'Ningún archivo sale de tu dispositivo en esta pestaña. El renderizado usa FFmpeg WebAssembly directo en la memoria del navegador.'
    ],

    // --- Tab 2: Quality ---
    '02. Otimização de vídeo · Remux, CRF 14 e Upscale 2×': [
      '02. Video optimization · Remux, CRF 14 & 2× Upscale',
      '02. Оптимизация видео · Ремукс, CRF 14 и апскейл 2×',
      '02. Optimización de video · Remux, CRF 14 y Upscale 2×'
    ],
    'Otimize MP4/MOV com limpeza de metadados, faststart e patch binário hdlr (V1/V2) ou aplique Upscale 2× rápido com nitidez Lanczos em vídeos e imagens (V3).': [
      'Optimize MP4/MOV with metadata cleanup, faststart, and binary hdlr patch (V1/V2), or apply fast 2× Upscale with Lanczos sharpening on videos and images (V3).',
      'Оптимизируйте MP4/MOV с очисткой метаданных, faststart и бинарным патчем hdlr (V1/V2) или примените быстрый апскейл 2× Lanczos для видео и фото (V3).',
      'Optimiza MP4/MOV con limpieza de metadatos, faststart y parche binario hdlr (V1/V2) o aplica Upscale 2× rápido con nitidez Lanczos en videos e imágenes (V3).'
    ],
    'MP4/MOV para otimização V1/V2 ou vídeos e imagens para Upscale 2× (V3)': [
      'MP4/MOV for V1/V2 optimization, or videos and images for 2× Upscale (V3)',
      'MP4/MOV для V1/V2 или видео и фото для апскейла 2× (V3)',
      'MP4/MOV para optimización V1/V2 o videos e imágenes para Upscale 2× (V3)'
    ],
    'Método de processamento': ['Processing method', 'Метод обработки', 'Método de procesamiento'],
    'Quer Upscale IA 4K? Abrir aba →': ['Want 4K AI Upscale? Open tab →', 'Нужен ИИ-апскейл 4K? Открыть →', '¿Quieres Upscale IA 4K? Abrir pestaña →'],
    'V1 · Remux': ['V1 · Remux', 'V1 · Ремукс', 'V1 · Remux'],
    'Sem re-encode, faststart e metadados limpos': ['No re-encode, faststart & clean metadata', 'Без перекодирования, faststart и чистые метаданные', 'Sin recodificar, faststart y metadatos limpios'],
    'V2 · CRF 14': ['V2 · CRF 14', 'V2 · CRF 14', 'V2 · CRF 14'],
    'Re-encode H.264 de alta fidelidade': ['High-fidelity H.264 re-encode', 'Высококачественное перекодирование H.264', 'Recodificación H.264 de alta fidelidad'],
    'V3 · Upscale 2×': ['V3 · 2× Upscale', 'V3 · Апскейл 2×', 'V3 · Upscale 2×'],
    'Amplia 2× com nitidez em vídeo e imagem': ['2× sharp upscale for video & image', 'Чёткое увеличение 2× для видео и фото', 'Amplía 2× con nitidez en video e imagen'],
    'Iniciar otimização': ['Start optimization', 'Начать оптимизацию', 'Iniciar optimización'],
    '> Sistema inicializado. Aceita vídeos e imagens.': [
      '> System initialized. Accepts videos and images.',
      '> Система готова. Поддерживаются видео и изображения.',
      '> Sistema inicializado. Acepta videos e imágenes.'
    ],
    'Resumo do Quality': ['Quality Summary', 'Сводка Quality', 'Resumen de Quality'],
    'Modo ativo': ['Active mode', 'Активный режим', 'Modo activo'],
    'V1 · Remux rápido': ['V1 · Fast remux', 'V1 · Быстрый ремукс', 'V1 · Remux rápido'],
    'MP4 normalizado': ['Normalized MP4', 'Нормализованный MP4', 'MP4 normalizado'],
    'Normalização': ['Normalization', 'Нормализация', 'Normalización'],
    'Patch binário hdlr': ['Binary hdlr patch', 'Бинарный патч hdlr', 'Parche binario hdlr'],
    'Os modos V1 e V2 rodam localmente via FFmpeg WASM. O modo V3 (Upscale 2×) usa o servidor quando disponível, com fallback automático local no navegador.': [
      'V1 and V2 run locally via FFmpeg WASM. V3 (2× Upscale) uses the server when available, with automatic local browser fallback.',
      'Режимы V1 и V2 работают локально через FFmpeg WASM. V3 (Апскейл 2×) использует сервер, когда он доступен, с автопереключением на браузер.',
      'Los modos V1 y V2 se ejecutan localmente vía FFmpeg WASM. El modo V3 (Upscale 2×) usa el servidor cuando está disponible, con respaldo local automático.'
    ],

    // --- Tab 3: Converter ---
    '03. Conversão universal · Envio em blocos de 1 MB': [
      '03. Universal conversion · 1 MB chunked upload',
      '03. Универсальная конвертация · Загрузка по 1 МБ',
      '03. Conversión universal · Envío en bloques de 1 MB'
    ],
    'Envie vídeos (até 5 GB e 3 h) ou imagens (até 400 MB e 4K). O conversor detecta o formato automaticamente e libera 17 saídas de vídeo/animação/áudio e 12 de imagem.': [
      'Upload videos (up to 5 GB & 3 h) or images (up to 400 MB & 4K). Format is auto-detected with 17 video/animation/audio outputs and 12 image outputs.',
      'Загружайте видео (до 5 ГБ и 3 ч) или фото (до 400 МБ и 4K). Формат определяется автоматически: 17 выходов видео/анимации/аудио и 12 для фото.',
      'Sube videos (hasta 5 GB y 3 h) o imágenes (hasta 400 MB y 4K). Detecta el formato automáticamente con 17 salidas de video/animación/audio y 12 de imagen.'
    ],
    'Vídeo até 5 GB (3 h) · imagem até 400 MB (4K) · detecção automática': [
      'Video up to 5 GB (3 h) · image up to 400 MB (4K) · auto-detection',
      'Видео до 5 ГБ (3 ч) · фото до 400 МБ (4K) · автоопределение',
      'Video hasta 5 GB (3 h) · imagen hasta 400 MB (4K) · detección automática'
    ],
    'Tipo de saída': ['Output type', 'Тип вывода', 'Tipo de salida'],
    'Vídeo': ['Video', 'Видео', 'Video'],
    'Imagem': ['Image', 'Изображение', 'Imagen'],
    'Ajustes de vídeo': ['Video settings', 'Настройки видео', 'Ajustes de video'],
    'Ajustes de imagem': ['Image settings', 'Настройки фото', 'Ajustes de imagen'],
    'Prioridade': ['Priority', 'Приоритет', 'Prioridad'],
    'Rápida (menor CPU)': ['Fast (less CPU)', 'Быстрая (меньше CPU)', 'Rápida (menos CPU)'],
    'Equilibrada': ['Balanced', 'Сбалансированная', 'Equilibrada'],
    'Bitrate do áudio': ['Audio bitrate', 'Битрейт аудио', 'Bitrate de audio'],
    'Remover faixa de áudio do vídeo': ['Remove audio track from video', 'Удалить аудиодорожку из видео', 'Quitar pista de audio del video'],
    'Resolução máxima': ['Max resolution', 'Макс. разрешение', 'Resolución máxima'],
    'Original (até 4K)': ['Original (up to 4K)', 'Оригинал (до 4K)', 'Original (hasta 4K)'],
    'Ajustar proporcionalmente se passar de 4K': ['Scale proportionally if larger than 4K', 'Уменьшить пропорционально, если больше 4K', 'Ajustar proporcionalmente si supera 4K'],
    'Remover metadados EXIF': ['Strip EXIF metadata', 'Удалить метаданные EXIF', 'Eliminar metadatos EXIF'],
    'Motor de conversão': ['Conversion engine', 'Движок конвертации', 'Motor de conversión'],
    'Automático (minha GPU/CPU → servidor)': ['Auto (my GPU/CPU → server)', 'Авто (мой GPU/CPU → сервер)', 'Automático (mi GPU/CPU → servidor)'],
    'Meu PC / Celular (GPU/CPU local)': ['My PC / Phone (local GPU/CPU)', 'Мой ПК / Телефон (локальный GPU/CPU)', 'Mi PC / Móvil (GPU/CPU local)'],
    'Servidor (FFmpeg / ImageMagick)': ['Server (FFmpeg / ImageMagick)', 'Сервер (FFmpeg / ImageMagick)', 'Servidor (FFmpeg / ImageMagick)'],
    'Usa a GPU/CPU do seu aparelho (WebCodecs / Canvas / FFmpeg WASM multi-thread) quando compatível, com alternativa automática no servidor.': [
      'Uses your device GPU/CPU (WebCodecs / Canvas / multi-threaded FFmpeg WASM) when supported, with automatic server fallback.',
      'Использует GPU/CPU вашего устройства (WebCodecs / Canvas / FFmpeg WASM), когда поддерживается, с автопереходом на сервер.',
      'Usa la GPU/CPU de tu dispositivo (WebCodecs / Canvas / FFmpeg WASM) cuando es compatible, con respaldo automático en el servidor.'
    ],
    'Selecione um arquivo': ['Select a file', 'Выберите файл', 'Selecciona un archivo'],
    'Limites e proteção': ['Limits & protection', 'Лимиты и защита', 'Límites y protección'],
    'Vídeo máximo': ['Max video', 'Макс. видео', 'Video máximo'],
    'Imagem máxima': ['Max image', 'Макс. фото', 'Imagen máxima'],
    'Bloco de envio': ['Upload chunk', 'Размер блока', 'Bloque de subida'],
    '1 MB / parte': ['1 MB / part', '1 МБ / часть', '1 MB / parte'],
    'Motor ativo': ['Active engine', 'Активный движок', 'Motor activo'],
    'Fila ativa': ['Active queue', 'Активная очередь', 'Cola activa'],
    'Disco livre': ['Free disk', 'Свободно', 'Disco libre'],
    'Arquivos temporários são gravados em disco seguro sem estourar a RAM e apagados automaticamente após o download ou expiração.': [
      'Temporary files are written safely to disk without overflowing RAM and deleted automatically after download or expiration.',
      'Временные файлы безопасно пишутся на диск без перегрузки ОЗУ и автоматически удаляются после скачивания или истечения срока.',
      'Los archivos temporales se guardan en disco seguro sin saturar la RAM y se borran automáticamente tras la descarga o expiración.'
    ],

    // --- Tab 4: Upscale Pro + AI ---
    'Upscale Pro e IA Local para Imagens': ['Upscale Pro & Local AI for Images', 'Upscale Pro и локальный ИИ для фото', 'Upscale Pro e IA Local para Imágenes'],
    '04. Super-resolução IA local (imagens) e restauração 4K (vídeos)': [
      '04. Local AI super-resolution (images) & 4K restoration (videos)',
      '04. Локальный ИИ-апскейл (фото) и восстановление 4K (видео)',
      '04. Superresolución IA local (imágenes) y restauración 4K (videos)'
    ],
    'Para imagens, ative a rede neural real': ['For images, enable the real neural network', 'Для изображений включите реальную нейросеть', 'Para imágenes, activa la red neuronal real'],
    'ESRGAN-Slim (2× ou 4×)': ['ESRGAN-Slim (2× or 4×)', 'ESRGAN-Slim (2× или 4×)', 'ESRGAN-Slim (2× o 4×)'],
    'rodando direto no seu navegador sem pesar no servidor. Para vídeos e imagens pesadas, use a restauração clássica no servidor (Lanczos/Spline36, CAS, Denoise 3D e Deblock) com fila 1 por vez.': [
      'running directly in your browser with zero server load. For videos and heavy images, use classic server restoration (Lanczos/Spline36, CAS, 3D Denoise, Deblock) with a 1-at-a-time queue.',
      'прямо в браузере без нагрузки на сервер. Для видео и тяжёлых фото используйте классическое восстановление на сервере (Lanczos/Spline36, CAS, 3D Denoise, Deblock) с очередью по 1 файлу.',
      'funcionando directo en tu navegador sin cargar el servidor. Para videos e imágenes pesadas, usa la restauración clásica del servidor (Lanczos/Spline36, CAS, Denoise 3D y Deblock) con cola de 1 a la vez.'
    ],
    'Imagens ganham IA Local (ESRGAN-Slim) · vídeos usam restauração até 4K': [
      'Images use Local AI (ESRGAN-Slim) · videos use restoration up to 4K',
      'Фото используют локальный ИИ (ESRGAN-Slim) · видео восстанавливаются до 4K',
      'Las imágenes usan IA Local (ESRGAN-Slim) · los videos usan restauración hasta 4K'
    ],
    'Motor de Upscale para Imagem': ['Image Upscale Engine', 'Движок апскейла фото', 'Motor de Upscale para Imagen'],
    'IA Local · Rede Neural': ['Local AI · Neural Net', 'Локальный ИИ · Нейросеть', 'IA Local · Red Neuronal'],
    'ESRGAN-Slim 2× / 4× no navegador · zero carga no servidor': [
      'ESRGAN-Slim 2× / 4× in browser · zero server load',
      'ESRGAN-Slim 2× / 4× в браузере · 0 нагрузки на сервер',
      'ESRGAN-Slim 2× / 4× en navegador · cero carga al servidor'
    ],
    'Clássico · Servidor': ['Classic · Server', 'Классический · Сервер', 'Clásico · Servidor'],
    'ImageMagick Lanczos/Spline36 + nitidez até 4K': [
      'ImageMagick Lanczos/Spline36 + sharpening up to 4K',
      'ImageMagick Lanczos/Spline36 + резкость до 4K',
      'ImageMagick Lanczos/Spline36 + nitidez hasta 4K'
    ],
    'A IA neural roda 100% no seu navegador com TensorFlow.js (modelo local de ~900 KB, carregado só na primeira vez). O comparador abaixo mostra o resultado real gerado pela rede neural.': [
      'Neural AI runs 100% in your browser via TensorFlow.js (~900 KB local model, downloaded only once). The slider below shows the actual neural output.',
      'Нейросеть работает на 100% в браузере через TensorFlow.js (локальная модель ~900 КБ, грузится один раз). Слайдер ниже показывает реальный результат.',
      'La IA neuronal corre 100% en tu navegador con TensorFlow.js (modelo local de ~900 KB, cargado solo la primera vez). El comparador muestra el resultado real.'
    ],
    'Limitar entrada em até 1024 px antes da IA (evita travamentos no celular)': [
      'Limit input to 1024 px before AI (prevents crashes on mobile)',
      'Ограничить вход до 1024 px перед ИИ (защита от зависаний на телефоне)',
      'Limitar entrada a 1024 px antes de la IA (evita bloqueos en móviles)'
    ],
    'Comparação Antes / Depois': ['Before / After Comparison', 'Сравнение До / После', 'Comparación Antes / Después'],
    'Arraste a barra para comparar nitidez e cor': [
      'Drag the handle to compare sharpness and color',
      'Перетащите ползунок для сравнения резкости и цвета',
      'Arrastra la barra para comparar nitidez y color'
    ],
    'Prévia indisponível neste navegador.': ['Preview unavailable in this browser.', 'Предпросмотр недоступен в этом браузере.', 'Vista previa no disponible en este navegador.'],
    'Perfil de restauração': ['Restoration preset', 'Профиль восстановления', 'Perfil de restauración'],
    'Uso geral limpo': ['Clean general use', 'Чистый универсальный', 'Uso general limpio'],
    'Máxima Nitidez': ['Max Sharpness', 'Макс. резкость', 'Máxima Nitidez'],
    'Filmes e detalhes': ['Movies & fine detail', 'Фильмы и детали', 'Películas y detalles'],
    'Traços e cores lisas': ['Lines & flat colors', 'Линии и плоские цвета', 'Trazos y colores lisos'],
    'Recuperar': ['Recover', 'Восстановить', 'Recuperar'],
    'WhatsApp / escuro': ['WhatsApp / dark', 'WhatsApp / тёмное', 'WhatsApp / oscuro'],
    'Manual': ['Manual', 'Вручную', 'Manual'],
    'Ajuste fino livre': ['Full manual tuning', 'Тонкая ручная настройка', 'Ajuste fino libre'],
    'Escala de destino': ['Target scale', 'Целевой масштаб', 'Escala de destino'],
    'Ajustes': ['Settings', 'Настройки', 'Ajustes'],
    'Nitidez (CAS)': ['Sharpness (CAS)', 'Резкость (CAS)', 'Nitidez (CAS)'],
    'Redução de ruído': ['Denoise', 'Шумоподавление', 'Reducción de ruido'],
    'Algoritmo de escala': ['Scaling algorithm', 'Алгоритм масштабирования', 'Algoritmo de escala'],
    'Spline36 (mais suave)': ['Spline36 (smoother)', 'Spline36 (мягче)', 'Spline36 (más suave)'],
    'Lanczos (máxima definição)': ['Lanczos (sharpest)', 'Lanczos (макс. чёткость)', 'Lanczos (máxima definición)'],
    'Fidelidade (CRF)': ['Fidelity (CRF)', 'Точность (CRF)', 'Fidelidad (CRF)'],
    'Qualidade da saída': ['Output quality', 'Качество вывода', 'Calidad de salida'],
    'Esforço': ['Effort', 'Качество кодирования', 'Esfuerzo'],
    'Remover blocos (deblock)': ['Remove blocks (deblock)', 'Убрать блоки (deblock)', 'Quitar bloques (deblock)'],
    'Suavizar faixas de cor (deband)': ['Smooth color banding (deband)', 'Сгладить бандинг (deband)', 'Suavizar bandas de color (deband)'],
    'Desentrelaçar (vídeo antigo)': ['Deinterlace (old video)', 'Деинтерлейс (старое видео)', 'Desentrelazar (video antiguo)'],
    'Realce leve de cor e contraste': ['Subtle color & contrast boost', 'Лёгкое усиление цвета и контраста', 'Realce leve de color y contraste'],
    'Palavra secreta (pular para a vez)': ['Secret key (jump queue)', 'Секретный ключ (без очереди)', 'Clave secreta (saltar cola)'],
    'Fila normal · 1 por vez': ['Normal queue · 1 at a time', 'Обычная очередь · 1 за раз', 'Cola normal · 1 a la vez'],
    'Opcional — só para prioridade na fila do servidor': [
      'Optional — server queue priority only',
      'Необязательно — только для приоритета на сервере',
      'Opcional — solo para prioridad en el servidor'
    ],
    'Pular para a vez': ['Jump queue', 'Без очереди', 'Saltar cola'],
    'O servidor processa apenas 1 upscale por vez para evitar sobrecarga. Quem informar a palavra secreta assume a vez imediatamente (o trabalho normal fica salvo e retoma automaticamente depois).': [
      'The server runs 1 upscale at a time to prevent overload. Users with the secret key jump to the front immediately (normal jobs stay saved and resume automatically afterwards).',
      'Сервер обрабатывает 1 апскейл за раз. Ключ даёт немедленный приоритет (обычная задача сохраняется и автоматически возобновится позже).',
      'El servidor procesa 1 upscale a la vez para evitar sobrecarga. Quien ingrese la clave secreta pasa primero (el trabajo normal se guarda y se reanuda solo).'
    ],
    'Aplicar Upscale': ['Apply Upscale', 'Применить апскейл', 'Aplicar Upscale'],
    'Aplicar Upscale IA': ['Apply AI Upscale', 'Применить ИИ-апскейл', 'Aplicar Upscale IA'],
    'Aplicar Upscale 2×': ['Apply 2× Upscale', 'Применить апскейл 2×', 'Aplicar Upscale 2×'],
    'Testar amostra (5s)': ['Test sample (5s)', 'Тестовый фрагмент (5с)', 'Probar muestra (5s)'],
    'Resumo do Upscale': ['Upscale Summary', 'Сводка апскейла', 'Resumen de Upscale'],
    'FFmpeg (Servidor)': ['FFmpeg (Server)', 'FFmpeg (Сервер)', 'FFmpeg (Servidor)'],
    'Upscale ativo': ['Active upscale', 'Активный апскейл', 'Upscale activo'],
    'Na fila': ['Queued', 'В очереди', 'En cola'],
    'A IA neural (ESRGAN-Slim 2× e 4×) está disponível apenas para imagens e roda direto no navegador, sem consumir o servidor.': [
      'Neural AI (ESRGAN-Slim 2× & 4×) is available for images only and runs right in your browser with zero server load.',
      'Нейросеть (ESRGAN-Slim 2× и 4×) доступна только для фото и работает прямо в браузере без нагрузки на сервер.',
      'La IA neuronal (ESRGAN-Slim 2× y 4×) está disponible solo para imágenes y funciona directo en el navegador sin usar el servidor.'
    ],
    'Vídeos continuam usando restauração clássica no servidor (máx. 1 por vez) com opção de amostra rápida de 5 segundos.': [
      'Videos continue using classic server restoration (max 1 at a time) with a quick 5-second sample option.',
      'Видео используют классическое восстановление на сервере (макс. 1 за раз) с быстрой пробой 5 секунд.',
      'Los videos siguen usando restauración clásica en el servidor (máx. 1 a la vez) con opción de muestra rápida de 5 segundos.'
    ],

    // --- Tab 5: Audio Studio ---
    'Conversor de Áudio e Visualizador de Onda Sonora': [
      'Audio Converter & Waveform Visualizer',
      'Аудиоконвертер и визуализатор волны',
      'Conversor de Audio y Visualizador de Onda Sonora'
    ],
    '05. Áudio · Visualizador interativo de onda, espectro e conversão': [
      '05. Audio · Interactive waveform, spectrum & conversion',
      '05. Аудио · Интерактивная волна, спектр и конвертация',
      '05. Audio · Visualizador interactivo de onda, espectro y conversión'
    ],
    'Visualize a onda sonora em tempo real, acompanhe espectro FFT ou osciloscópio, corte trechos diretamente pela reprodução e converta áudios ou extraia trilhas de vídeo em MP3, WAV, FLAC, M4A, OGG, OPUS ou AIFF.': [
      'View the waveform in real time, monitor FFT spectrum or oscilloscope, trim directly during playback, and convert audio or extract video soundtracks to MP3, WAV, FLAC, M4A, OGG, OPUS, or AIFF.',
      'Смотрите волну в реальном времени, спектр FFT или осциллограф, обрезайте при воспроизведении и конвертируйте аудио или дорожки из видео в MP3, WAV, FLAC, M4A, OGG, OPUS или AIFF.',
      'Visualiza la onda en tiempo real, observa el espectro FFT u osciloscopio, recorta durante la reproducción y convierte audios o extrae pistas de video a MP3, WAV, FLAC, M4A, OGG, OPUS o AIFF.'
    ],
    'MP3, WAV, FLAC, OGG, M4A, OPUS, AIFF ou vídeo para extrair áudio (até 500 MB / 3 h)': [
      'MP3, WAV, FLAC, OGG, M4A, OPUS, AIFF or video to extract audio (up to 500 MB / 3 h)',
      'MP3, WAV, FLAC, OGG, M4A, OPUS, AIFF или видео для извлечения аудио (до 500 МБ / 3 ч)',
      'MP3, WAV, FLAC, OGG, M4A, OPUS, AIFF o video para extraer audio (hasta 500 MB / 3 h)'
    ],
    'Modo de visualização': ['Visualization mode', 'Режим визуализации', 'Modo de visualización'],
    'Onda': ['Wave', 'Волна', 'Onda'],
    'Espectro': ['Spectrum', 'Спектр', 'Espectro'],
    'Osciloscópio': ['Oscilloscope', 'Осциллограф', 'Osciloscopio'],
    'Comparar áudio': ['Compare audio', 'Сравнить аудио', 'Comparar audio'],
    'Carregue um áudio ou vídeo para ver a onda sonora interativa': [
      'Load an audio or video file to see the interactive waveform',
      'Загрузите аудио или видео для интерактивной волны',
      'Carga un audio o video para ver la onda sonora interactiva'
    ],
    'Velocidade de reprodução': ['Playback speed', 'Скорость воспроизведения', 'Velocidad de reproducción'],
    'Corte início (s)': ['Trim start (s)', 'Начало обрезки (с)', 'Inicio de corte (s)'],
    'Corte fim (s)': ['Trim end (s)', 'Конец обрезки (с)', 'Fin de corte (s)'],
    'Aplicar corte (início e fim) ao converter': [
      'Apply trim (start & end) when converting',
      'Применить обрезку (начало и конец) при конвертации',
      'Aplicar recorte (inicio y fin) al convertir'
    ],
    'Ajustes de conversão de áudio': ['Audio conversion settings', 'Настройки конвертации аудио', 'Ajustes de conversión de audio'],
    '96 kbps (leve)': ['96 kbps (light)', '96 кбит/с (лёгкий)', '96 kbps (ligero)'],
    '192 kbps (recomendado)': ['192 kbps (recommended)', '192 кбит/с (рекомендуется)', '192 kbps (recomendado)'],
    '192 kbps (recomendada)': ['192 kbps (recommended)', '192 кбит/с (рекомендуется)', '192 kbps (recomendado)'],
    '320 kbps (máximo)': ['320 kbps (max)', '320 кбит/с (макс.)', '320 kbps (máximo)'],
    '320 kbps (alta)': ['320 kbps (high)', '320 кбит/с (высокий)', '320 kbps (alta)'],
    'Taxa de amostragem': ['Sample rate', 'Частота дискретизации', 'Frecuencia de muestreo'],
    'Manter original': ['Keep original', 'Оставить исходную', 'Mantener original'],
    '48.000 Hz (vídeo)': ['48,000 Hz (video)', '48 000 Гц (видео)', '48.000 Hz (video)'],
    '44.100 Hz (CD)': ['44,100 Hz (CD)', '44 100 Гц (CD)', '44.100 Hz (CD)'],
    '22.050 Hz (leve)': ['22,050 Hz (light)', '22 050 Гц (лёгкий)', '22.050 Hz (ligero)'],
    '16.000 Hz (voz)': ['16,000 Hz (voice)', '16 000 Гц (голос)', '16.000 Hz (voz)'],
    'Estéreo (2 canais)': ['Stereo (2 channels)', 'Стерео (2 канала)', 'Estéreo (2 canales)'],
    'Mono (1 canal)': ['Mono (1 channel)', 'Моно (1 канал)', 'Mono (1 canal)'],
    'Normalizar volume automaticamente (padrão −16 LUFS)': [
      'Normalize loudness automatically (−16 LUFS standard)',
      'Автоматически нормализовать громкость (−16 LUFS)',
      'Normalizar volumen automáticamente (estándar −16 LUFS)'
    ],
    'Selecione um áudio ou vídeo': ['Select an audio or video file', 'Выберите аудио или видео', 'Selecciona un audio o video'],
    'Ouvir convertido na onda': ['Play converted on waveform', 'Слушать результат на волне', 'Escuchar convertido en la onda'],
    'Detalhes da faixa': ['Track details', 'Детали трека', 'Detalles de la pista'],
    'Clique ou arraste sobre a onda sonora para pular para qualquer ponto. Durante a reprodução, alterne entre': [
      'Click or drag on the waveform to seek anywhere. During playback, switch between',
      'Нажмите или перетащите по волне для перемотки. Во время воспроизведения переключайте',
      'Haz clic o arrastra sobre la onda para saltar a cualquier punto. Durante la reproducción, alterna entre'
    ],
    'Após converter, use': ['After converting, use', 'После конвертации нажмите', 'Después de convertir, usa'],
    'ou os botões Original / Convertido para comparar os resultados.': [
      'or the Original / Converted buttons to compare results.',
      'или кнопки Оригинал / Конвертировано для сравнения.',
      'o los botones Original / Convertido para comparar resultados.'
    ],

    // --- Tab 6: Downloader & Lock Screen ---
    '06. Download de vídeos · YouTube, Instagram e Twitter / X': [
      '06. Video download · YouTube, Instagram & Twitter / X',
      '06. Скачивание видео · YouTube, Instagram и Twitter / X',
      '06. Descarga de videos · YouTube, Instagram y Twitter / X'
    ],
    'Cole um link público do YouTube, Instagram ou Twitter / X para analisar as qualidades disponíveis e baixar em vídeo ou somente áudio.': [
      'Paste a public YouTube, Instagram, or Twitter / X link to inspect available qualities and download as video or audio-only.',
      'Вставьте публичную ссылку YouTube, Instagram или Twitter / X, чтобы проверить доступное качество и скачать видео или аудио.',
      'Pega un enlace público de YouTube, Instagram o Twitter / X para analizar las calidades disponibles y descargar en video o solo audio.'
    ],
    'Link do vídeo ou publicação': ['Video or post link', 'Ссылка на видео или пост', 'Enlace del video o publicación'],
    'Aguardando URL': ['Waiting for URL', 'Ожидание URL', 'Esperando URL'],
    'Colar': ['Paste', 'Вставить', 'Pegar'],
    'Analisar link': ['Analyze link', 'Анализировать', 'Analizar enlace'],
    'Plataformas suportadas': ['Supported platforms', 'Поддерживаемые платформы', 'Plataformas compatibles'],
    'SEM CAPA': ['NO COVER', 'НЕТ ОБЛОЖКИ', 'SIN PORTADA'],
    'Miniatura do vídeo': ['Video thumbnail', 'Миниатюра видео', 'Miniatura del video'],
    'Trocar link': ['Change link', 'Сменить ссылку', 'Cambiar enlace'],
    'Modo de saída': ['Output mode', 'Режим вывода', 'Modo de salida'],
    'Vídeo com áudio': ['Video with audio', 'Видео со звуком', 'Video con audio'],
    'Modo de download': ['Download mode', 'Режим загрузки', 'Modo de descarga'],
    'Somente áudio': ['Audio only', 'Только аудио', 'Solo audio'],
    'Qualidade do vídeo': ['Video quality', 'Качество видео', 'Calidad del video'],
    'Melhor disponível': ['Best available', 'Лучшее доступное', 'Mejor disponible'],
    'MP4 (mais compatível)': ['MP4 (most compatible)', 'MP4 (совместимый)', 'MP4 (más compatible)'],
    'MKV (preserva streams)': ['MKV (keeps streams)', 'MKV (все дорожки)', 'MKV (conserva streams)'],
    'WEBM (web)': ['WEBM (web)', 'WEBM (веб)', 'WEBM (web)'],
    'Formato do áudio': ['Audio format', 'Формат аудио', 'Formato de audio'],
    'Extração automática': ['Automatic extraction', 'Автоизвлечение', 'Extracción automática'],
    'Taxa de bits (kbps)': ['Bitrate (kbps)', 'Битрейт (кбит/с)', 'Tasa de bits (kbps)'],
    'Esta publicação contém mais de uma mídia; o primeiro vídeo disponível será baixado.': [
      'This post contains multiple media items; the first available video will be downloaded.',
      'В этом посте несколько медиафайлов; будет скачано первое доступное видео.',
      'Esta publicación contiene varios archivos; se descargará el primer video disponible.'
    ],
    'Transmissões ao vivo não são suportadas neste modo. Aguarde o término da live para baixar.': [
      'Live streams are not supported in this mode. Wait for the stream to end to download.',
      'Прямые трансляции не поддерживаются в этом режиме. Дождитесь окончания эфира.',
      'Las transmisiones en vivo no son compatibles en este modo. Espera a que termine para descargar.'
    ],
    'Cole um link para baixar': ['Paste a link to download', 'Вставьте ссылку для загрузки', 'Pega un enlace para descargar'],
    'Salvar / Compartilhar': ['Save / Share', 'Сохранить / Поделиться', 'Guardar / Compartir'],
    'Quer baixar sem fila? Use sua própria API': [
      'Want zero queue? Use your own API',
      'Хотите без очереди? Используйте свой API',
      '¿Quieres descargar sin cola? Usa tu propia API'
    ],
    'Usando API padrão': ['Using default API', 'API по умолчанию', 'Usando API predeterminada'],
    'Por padrão, este app já usa minha': ['By default, this app already uses my', 'По умолчанию приложение использует мой', 'Por defecto, esta app ya usa mi'],
    'API remota oficial': ['official remote API', 'официальный удалённый API', 'API remota oficial'],
    'automaticamente — você não precisa configurar nada. Para não sobrecarregar o servidor, existe uma': [
      'automatically — no setup required. To prevent overload, there is a',
      'автоматически — ничего настраивать не нужно. Чтобы не перегружать сервер, действует',
      'automáticamente — no necesitas configurar nada. Para no sobrecargar el servidor, hay una'
    ],
    'fila compartilhada de até 5 pessoas por vez': ['shared queue of up to 5 users at a time', 'общая очередь до 5 человек одновременно', 'cola compartida de hasta 5 personas a la vez'],
    '. Se você quiser baixar': ['. If you want to download', '. Если хотите качать', '. Si quieres descargar'],
    'sem pegar fila': ['without waiting in line', 'без очереди', 'sin hacer cola'],
    ', hospede sua própria API (recomendamos o': [', host your own API (we recommend', ', разместите свой API (рекомендуем', ', aloja tu propia API (recomendamos'],
    ') e cole o link abaixo.': [') and paste the link below.', ') и вставьте ссылку ниже.', ') y pega el enlace abajo.'],
    'Usar minha API': ['Use my API', 'Использовать мой API', 'Usar mi API'],
    'Voltar para API padrão': ['Back to default API', 'Вернуться к API по умолчанию', 'Volver a la API predeterminada'],
    'Tipo de API': ['API type', 'Тип API', 'Tipo de API'],
    'Auto-detectar': ['Auto-detect', 'Автоопределение', 'Autodetectar'],
    'Cobalt compatível': ['Cobalt-compatible', 'Совместимый с Cobalt', 'Compatible con Cobalt'],
    'Chave API (opcional)': ['API key (optional)', 'Ключ API (необязательно)', 'Clave API (opcional)'],
    'Somente se a sua API exigir chave': ['Only if your API requires a key', 'Только если ваш API требует ключ', 'Solo si tu API requiere clave'],
    'https://sua-api.onrender.com': ['https://your-api.onrender.com', 'https://vash-api.onrender.com', 'https://tu-api.onrender.com'],
    'Salvo apenas neste navegador (aceita também': ['Saved in this browser only (also accepts', 'Сохраняется только в браузере (также работает', 'Guardado solo en este navegador (también acepta'],
    'na URL). Indicação de hospedagem gratuita para subir sua própria API e fugir da fila:': [
      'in the URL). Recommended free host to deploy your own API and skip the queue:',
      'в URL). Рекомендуемый бесплатный хостинг для вашего API без очереди:',
      'en la URL). Alojamiento gratuito recomendado para subir tu propia API y evitar la cola:'
    ],
    '(use a pasta': ['(use the', '(используйте папку', '(usa la carpeta'],
    'deste projeto como Web Service Docker).': ['folder from this project as a Docker Web Service).', 'этого проекта как Docker Web Service).', 'de este proyecto como Web Service Docker).'],
    'Resumo do download': ['Download Summary', 'Сводка загрузки', 'Resumen de descarga'],
    'Plataforma': ['Platform', 'Платформа', 'Plataforma'],
    'API ativa': ['Active API', 'Активный API', 'API activa'],
    'Padrão (Render)': ['Default (Render)', 'По умолчанию (Render)', 'Predeterminada (Render)'],
    'Fila': ['Queue', 'Очередь', 'Cola'],
    'A API padrão atende até 5 pessoas por vez em fila automática. Para downloads sem fila, conecte sua própria API no final da aba.': [
      'The default API serves up to 5 users at a time in an automatic queue. For queue-free downloads, connect your own API at the bottom of this tab.',
      'API по умолчанию обслуживает до 5 человек в автоматической очереди. Чтобы качать без очереди, подключите свой API внизу вкладки.',
      'La API predeterminada atiende hasta 5 personas a la vez en cola automática. Para descargas sin cola, conecta tu propia API al final de la pestaña.'
    ],
    'Links privados, restritos ou bloqueados por verificação anti-robô na nuvem podem exigir cookies configurados no servidor.': [
      'Private, restricted, or bot-checked links may require cookies configured on the server.',
      'Приватные, ограниченные или защищённые от ботов ссылки могут требовать cookies на сервере.',
      'Los enlaces privados, restringidos o bloqueados por verificación anti-bot pueden exigir cookies configuradas en el servidor.'
    ],
    'Área restrita · Downloader': ['Restricted area · Downloader', 'Ограниченный доступ · Загрузка', 'Área restringida · Downloader'],
    'Acesso bloqueado temporariamente': ['Temporarily locked', 'Временно заблокировано', 'Bloqueado temporalmente'],
    'A aba de download está temporariamente bloqueada. Digite login e senha para continuar.': [
      'The Downloader tab is temporarily locked. Enter your username and password to continue.',
      'Вкладка загрузки временно заблокирована. Введите логин и пароль для входа.',
      'La pestaña de descarga está bloqueada temporalmente. Ingresa usuario y contraseña para continuar.'
    ],
    'Login': ['Username', 'Логин', 'Usuario'],
    'Senha': ['Password', 'Пароль', 'Contraseña'],
    'Digite o login': ['Enter username', 'Введите логин', 'Ingresa el usuario'],
    'Digite a senha': ['Enter password', 'Введите пароль', 'Ingresa la contraseña'],
    'Desbloquear Downloader': ['Unlock Downloader', 'Открыть загрузчик', 'Desbloquear Downloader'],
    'Bloquear aba': ['Lock tab', 'Заблокировать', 'Bloquear pestaña'],
    'Login ou senha incorretos.': ['Invalid username or password.', 'Неверный логин или пароль.', 'Usuario o contraseña incorrectos.'],
    'Preencha login e senha.': ['Enter both username and password.', 'Введите логин и пароль.', 'Ingresa usuario y contraseña.'],

    // --- Tab 7 & 8: EffectCraft & PhotoCraft ---
    '07. Motion graphics & efeitos visuais · Página dedicada': [
      '07. Motion graphics & visual effects · Dedicated page',
      '07. Моушн-графика и визуальные эффекты · Отдельная страница',
      '07. Motion graphics y efectos visuales · Página dedicada'
    ],
    'Salve o editor direto na memória do navegador para abrir rápido sem descompactar toda vez e deixar mais espaço de memória para projetos pesados.': [
      'Save the editor right in browser storage to open quickly without decompressing every time and leave more memory for heavy projects.',
      'Сохраните редактор в браузере, чтобы он открывался быстро без повторной распаковки и оставлял больше памяти для тяжёлых проектов.',
      'Guarda el editor en el navegador para abrir rápido sin descomprimir cada vez y dejar más memoria para proyectos pesados.'
    ],
    '08. Editor de imagens · Página dedicada': [
      '08. Image editor · Dedicated page',
      '08. Редактор изображений · Отдельная страница',
      '08. Editor de imágenes · Página dedicada'
    ],
    'Salve o editor direto na memória do navegador para abrir rápido sem baixar toda vez e editar imagens com camadas em tela cheia.': [
      'Save the editor right in browser storage to launch quickly without re-downloading and edit layered images full screen.',
      'Сохраните редактор в браузере, чтобы открывать его без повторной загрузки и редактировать слои во весь экран.',
      'Guarda el editor en el navegador para abrir rápido sin descargar cada vez y editar imágenes con capas en pantalla completa.'
    ],
    'Abrir editor em tela cheia': ['Open editor full screen', 'Открыть редактор во весь экран', 'Abrir editor en pantalla completa'],
    'O editor abre sozinho em uma página separada ocupando 100% da tela. Para voltar depois, toque no botão discreto': [
      'The editor opens on its own dedicated full-screen page. To return later, tap the subtle',
      'Редактор открывается на отдельной странице во весь экран. Чтобы вернуться, нажмите кнопку',
      'El editor se abre en una página dedicada al 100% de pantalla. Para volver, toca el botón'
    ],
    'no canto superior esquerdo.': ['button in the top-left corner.', 'в левом верхнем углу.', 'en la esquina superior izquierda.'],
    'Motor gráfico': ['Graphics engine', 'Графический движок', 'Motor gráfico'],
    'Verificando se o EffectCraft já está salvo neste navegador…': [
      'Checking if EffectCraft is already saved in this browser…',
      'Проверяем, сохранён ли EffectCraft в этом браузере…',
      'Comprobando si EffectCraft ya está guardado en este navegador…'
    ],
    'Verificando se o PhotoCraft já está salvo neste navegador…': [
      'Checking if PhotoCraft is already saved in this browser…',
      'Проверяем, сохранён ли PhotoCraft в этом браузере…',
      'Comprobando si PhotoCraft ya está guardado en este navegador…'
    ],
    'Celular e tablet: tela deitada obrigatória': [
      'Phone & tablet: landscape orientation required',
      'Телефон и планшет: требуется альбомный режим',
      'Móvil y tableta: pantalla horizontal obligatoria'
    ],
    'Se o aparelho estiver em pé (modo retrato), uma tela de bloqueio aparece pedindo para girar o celular. O EffectCraft só inicia depois que você deitar a tela.': [
      'If your device is upright (portrait mode), a prompt asks you to rotate it. EffectCraft starts once you switch to landscape.',
      'Если устройство вертикально, появится экран с просьбой повернуть его. EffectCraft запустится в альбомном режиме.',
      'Si el dispositivo está en vertical, aparecerá un aviso para girarlo. EffectCraft solo inicia al ponerlo en horizontal.'
    ],
    'Se o aparelho estiver em pé (modo retrato), uma tela de bloqueio aparece pedindo para girar o celular. O PhotoCraft só inicia depois que você deitar a tela.': [
      'If your device is upright (portrait mode), a prompt asks you to rotate it. PhotoCraft starts once you switch to landscape.',
      'Если устройство вертикально, появится экран с просьбой повернуть его. PhotoCraft запустится в альбомном режиме.',
      'Si el dispositivo está en vertical, aparecerá un aviso para girarlo. PhotoCraft solo inicia al ponerlo en horizontal.'
    ],
    'Abrir EffectCraft em página separada →': ['Open EffectCraft on separate page →', 'Открыть EffectCraft на отдельной странице →', 'Abrir EffectCraft en página separada →'],
    'Abrir PhotoCraft em página separada →': ['Open PhotoCraft on separate page →', 'Открыть PhotoCraft на отдельной странице →', 'Abrir PhotoCraft en página separada →'],
    'Resumo do editor': ['Editor Summary', 'Сводка редактора', 'Resumen del editor'],
    'Versão': ['Version', 'Версия', 'Versión'],
    'Automático (WebGPU / WebGL2)': ['Auto (WebGPU / WebGL2)', 'Авто (WebGPU / WebGL2)', 'Automático (WebGPU / WebGL2)'],
    'Cache local': ['Local cache', 'Локальный кэш', 'Caché local'],
    'Persistência': ['Persistence', 'Хранение', 'Persistencia'],
    'Celular': ['Mobile', 'Телефон', 'Móvil'],
    'Paisagem obrigatória': ['Landscape required', 'Только альбомный', 'Horizontal obligatorio'],
    'Uma vez salvo, o motor já descompactado abre direto do armazenamento local sem ocupar memória extra descompactando a cada visita.': [
      'Once saved, the unpacked engine launches straight from local storage without using extra RAM to decompress every visit.',
      'После сохранения распакованный движок запускается напрямую из локального хранилища без лишней нагрузки на память.',
      'Una vez guardado, el motor descomprimido abre directo del almacenamiento local sin gastar RAM extra en cada visita.'
    ],
    'Uma vez salvo, o editor abre direto do armazenamento local sem precisar baixar novamente (~33 MB).': [
      'Once saved, the editor launches straight from local storage without downloading again (~33 MB).',
      'После сохранения редактор запускается из локального хранилища без повторной загрузки (~33 МБ).',
      'Una vez guardado, el editor abre directo del almacenamiento local sin volver a descargarse (~33 MB).'
    ],
    'No iOS (Safari), toque em Compartilhar →': ['On iOS (Safari), tap Share →', 'На iOS (Safari) нажмите Поделиться →', 'En iOS (Safari), toca Compartir →'],
    'Adicionar à Tela de Início': ['Add to Home Screen', 'На экран «Домой»', 'Agregar a pantalla de inicio'],
    'na página do EffectCraft para proteger melhor o cache e ganhar mais tela.': [
      'on the EffectCraft page to protect the cache and gain more screen space.',
      'на странице EffectCraft, чтобы защитить кэш и увеличить экран.',
      'en la página de EffectCraft para proteger la caché y ganar más pantalla.'
    ],
    'na página do PhotoCraft para ganhar mais tela e proteger melhor o cache.': [
      'on the PhotoCraft page to gain more screen space and protect the cache.',
      'на странице PhotoCraft, чтобы увеличить экран и защитить кэш.',
      'en la página de PhotoCraft para ganar más pantalla y proteger la caché.'
    ],

    // --- Tab 9: Vocal Remover ---
    'Removedor de Vocal e Isolador Instrumental': ['Vocal Remover & Instrumental Isolator', 'Удаление вокала и изоляция минуса', 'Eliminador de Voz y Aislador Instrumental'],
    '09. Separação de faixas · Vocal isolado e Instrumental (Karaokê)': [
      '09. Stem separation · Isolated Vocal & Instrumental (Karaoke)',
      '09. Разделение дорожек · Вокал и инструментал (Караоке)',
      '09. Separación de pistas · Voz aislada e Instrumental (Karaoke)'
    ],
    'Separe músicas ou vídeos em': ['Split songs or videos into', 'Разделите песни или видео на', 'Separa canciones o videos en'],
    'Vocal (Acapella)': ['Vocals (Acapella)', 'Вокал (Акапелла)', 'Voz (Acapella)'],
    'Instrumental (Karaokê)': ['Instrumental (Karaoke)', 'Инструментал (Караоке)', 'Instrumental (Karaoke)'],
    'direto no navegador — sem enviar nada para servidor. Escolha entre separação instantânea por espectro ou IA Neural MDX-Net v3 salva localmente.': [
      'right in your browser — nothing is sent to a server. Choose instant spectral separation or locally saved MDX-Net v3 Neural AI.',
      'прямо в браузере — без отправки на сервер. Выберите мгновенное спектральное разделение или локальную нейросеть MDX-Net v3.',
      'directo en el navegador — sin enviar nada al servidor. Elige separación instantánea por espectro o IA Neuronal MDX-Net v3 local.'
    ],
    'MP3, WAV, FLAC, M4A, OGG, OPUS ou vídeo (MP4, MOV, WEBM) — processamento 100% local': [
      'MP3, WAV, FLAC, M4A, OGG, OPUS or video (MP4, MOV, WEBM) — 100% local processing',
      'MP3, WAV, FLAC, M4A, OGG, OPUS или видео (MP4, MOV, WEBM) — 100% локально',
      'MP3, WAV, FLAC, M4A, OGG, OPUS o video (MP4, MOV, WEBM) — procesamiento 100% local'
    ],
    'Escolher música / áudio': ['Choose song / audio', 'Выбрать песню / аудио', 'Elegir canción / audio'],
    'Motor de separação': ['Separation engine', 'Движок разделения', 'Motor de separación'],
    'Rápido · STFT Espectral': ['Fast · Spectral STFT', 'Быстро · Спектральный STFT', 'Rápido · STFT Espectral'],
    'Instantâneo · 0 MB · funciona offline com ajuste fino de grave e voz': [
      'Instant · 0 MB · works offline with fine bass and vocal tuning',
      'Мгновенно · 0 МБ · работает офлайн с точной настройкой баса и голоса',
      'Instantáneo · 0 MB · funciona sin conexión con ajuste fino de graves y voz'
    ],
    'IA Neural · MDX-Net v3': ['Neural AI · MDX-Net v3', 'Нейросеть · MDX-Net v3', 'IA Neuronal · MDX-Net v3'],
    'Qualidade de estúdio · ~28,3 MB salvos no navegador · WebGPU/WASM': [
      'Studio quality · ~28.3 MB saved in browser · WebGPU/WASM',
      'Студийное качество · ~28,3 МБ в браузере · WebGPU/WASM',
      'Calidad de estudio · ~28,3 MB guardados en navegador · WebGPU/WASM'
    ],
    'Baixar modelo IA neural (~28,3 MB)': ['Download neural AI model (~28.3 MB)', 'Скачать ИИ-модель (~28,3 МБ)', 'Descargar modelo IA neuronal (~28,3 MB)'],
    'Baixado uma única vez e salvo no navegador. Você também pode iniciar a separação direto.': [
      'Downloaded once and saved in your browser. You can also start separating right away.',
      'Скачивается один раз и сохраняется в браузере. Можно сразу начать разделение.',
      'Se descarga una sola vez y queda guardado en el navegador. También puedes empezar directo.'
    ],
    'Força da separação': ['Separation strength', 'Сила разделения', 'Fuerza de separación'],
    'Proteger grave / bumbo': ['Protect bass / kick', 'Защита баса / бочки', 'Proteger graves / bombo'],
    'Teto vocal (agudos)': ['Vocal ceiling (highs)', 'Верх вокала (высокие)', 'Techo vocal (agudos)'],
    'Suavização espectral': ['Spectral smoothing', 'Спектральное сглаживание', 'Suavizado espectral'],
    'O que isolar': ['What to isolate', 'Что выделить', 'Qué aislar'],
    'Exportar em': ['Export as', 'Экспорт в', 'Exportar en'],
    'WAV (sem perdas)': ['WAV (lossless)', 'WAV (без потерь)', 'WAV (sin pérdidas)'],
    'Modo de separação': ['Separation mode', 'Режим разделения', 'Modo de separación'],
    'Vocal + Instrumental': ['Vocal + Instrumental', 'Вокал + Инструментал', 'Voz + Instrumental'],
    'Só Instrumental (Karaokê)': ['Instrumental only (Karaoke)', 'Только инструментал (Караоке)', 'Solo Instrumental (Karaoke)'],
    'Só Vocal (Acapella)': ['Vocals only (Acapella)', 'Только вокал (Акапелла)', 'Solo Voz (Acapella)'],
    'Ouvir faixa': ['Listen track', 'Слушать дорожку', 'Escuchar pista'],
    'Instrumental': ['Instrumental', 'Инструментал', 'Instrumental'],
    'Vocal': ['Vocals', 'Вокал', 'Voz'],
    'Carregue uma faixa para ouvir e separar vocal do instrumental': [
      'Load a track to preview and split vocals from instrumental',
      'Загрузите трек, чтобы прослушать и разделить вокал и инструментал',
      'Carga una pista para escuchar y separar la voz del instrumental'
    ],
    'Volume instrumental': ['Instrumental volume', 'Громкость инструментала', 'Volumen instrumental'],
    'Volume vocal': ['Vocal volume', 'Громкость вокала', 'Volumen de voz'],
    'Trecho início (s)': ['Range start (s)', 'Начало отрезка (с)', 'Inicio del tramo (s)'],
    'Trecho fim (s)': ['Range end (s)', 'Конец отрезка (с)', 'Fin del tramo (s)'],
    'Processar somente o trecho marcado (mais rápido para testar)': [
      'Process selected range only (faster for testing)',
      'Обработать только выбранный отрезок (быстрее для теста)',
      'Procesar solo el tramo marcado (más rápido para probar)'
    ],
    'Selecione uma música ou vídeo': ['Select a song or video', 'Выберите песню или видео', 'Selecciona una canción o video'],
    'Baixar Instrumental': ['Download Instrumental', 'Скачать инструментал', 'Descargar Instrumental'],
    'Baixar Vocal': ['Download Vocals', 'Скачать вокал', 'Descargar Voz'],
    'Baixar Mix atual': ['Download current Mix', 'Скачать текущий микс', 'Descargar mezcla actual'],
    'Resumo da separação': ['Separation Summary', 'Сводка разделения', 'Resumen de separación'],
    'Rápido (STFT Espectral)': ['Fast (Spectral STFT)', 'Быстро (Спектральный STFT)', 'Rápido (STFT Espectral)'],
    'Modelo IA': ['AI Model', 'ИИ-модель', 'Modelo IA'],
    'O modo': ['The', 'Режим', 'El modo'],
    'Rápido (STFT)': ['Fast (STFT)', 'Быстрый (STFT)', 'Rápido (STFT)'],
    'funciona instantaneamente em qualquer celular ou PC, mantendo o grave do bumbo e a abertura estéreo da música.': [
      'mode works instantly on any phone or PC while keeping kick bass and stereo width.',
      'работает мгновенно на любом телефоне или ПК, сохраняя бас и стереоширину.',
      'funciona al instante en cualquier móvil o PC, conservando los graves y la amplitud estéreo.'
    ],
    'IA Neural (MDX-Net v3)': ['Neural AI (MDX-Net v3)', 'Нейросеть (MDX-Net v3)', 'IA Neuronal (MDX-Net v3)'],
    'oferece separação de estúdio real mesmo em vozes com reverberação pesada ou áudios mono. O modelo é baixado uma só vez e fica salvo no navegador.': [
      'mode delivers true studio-grade separation even on reverberant vocals or mono audio. The model is downloaded once and cached locally.',
      'даёт студийное разделение даже на вокале с реверберацией или моно. Модель скачивается один раз и сохраняется в браузере.',
      'ofrece separación real de estudio incluso con reverberación o audio mono. El modelo se descarga una vez y queda guardado.'
    ],
    'Processamento 100% local — funciona inclusive em hospedagem estática como o GitHub Pages.': [
      '100% local processing — even works on static hosting like GitHub Pages.',
      '100% локальная обработка — работает даже на статическом хостинге вроде GitHub Pages.',
      'Procesamiento 100% local — funciona incluso en alojamiento estático como GitHub Pages.'
    ],

    // --- Initial Requirements / Social Modal ---
    'Aviso inicial · 1/2': ['Initial notice · 1/2', 'Важное уведомление · 1/2', 'Aviso inicial · 1/2'],
    'Requisitos mínimos de uso': ['Minimum requirements', 'Минимальные требования', 'Requisitos mínimos de uso'],
    'Para utilizar todas as ferramentas do TimeSlice Studio, seu aparelho precisa ter:': [
      'To use all TimeSlice Studio tools, your device should have:',
      'Для работы всех инструментов TimeSlice Studio вашему устройству требуется:',
      'Para usar todas las herramientas de TimeSlice Studio, tu dispositivo necesita:'
    ],
    'Mais de 2 GB de RAM': ['More than 2 GB of RAM', 'Более 2 ГБ ОЗУ', 'Más de 2 GB de RAM'],
    'PC / Notebook': ['PC / Laptop', 'ПК / Ноутбук', 'PC / Portátil'],
    'Mais de 3 GB de RAM': ['More than 3 GB of RAM', 'Более 3 ГБ ОЗУ', 'Más de 3 GB de RAM'],
    'Com menos memória do que isso, o funcionamento das ferramentas não é garantido (pode ocorrer lentidão, falhas ou fechamento da aba).': [
      'With less memory than this, proper operation is not guaranteed (slowdowns, errors, or tab crashes may occur).',
      'При меньшем объёме памяти стабильная работа не гарантируется (возможны тормоза, сбои или закрытие вкладки).',
      'Con menos memoria no se garantiza el funcionamiento (puede haber lentitud, fallos o cierre de la pestaña).'
    ],
    'Entendi, continuar': ['Got it, continue', 'Понятно, продолжить', 'Entendido, continuar'],
    'Redes sociais · 2/2': ['Socials · 2/2', 'Соцсети · 2/2', 'Redes sociales · 2/2'],
    'Acompanhe meu trabalho': ['Follow my work', 'Следите за обновлениями', 'Sigue mi trabajo'],
    'Siga minhas redes sociais para novidades, dicas e atualizações do TimeSlice Studio:': [
      'Follow my socials for news, tips, and TimeSlice Studio updates:',
      'Подписывайтесь на соцсети за новостями, советами и обновлениями TimeSlice Studio:',
      'Sigue mis redes sociales para novedades, consejos y actualizaciones de TimeSlice Studio:'
    ],
    'Ir para o TimeSlice': ['Go to TimeSlice', 'Перейти в TimeSlice', 'Ir a TimeSlice'],

    // --- Dynamic tab messages ---
    'Cole um link válido do YouTube, Instagram ou Twitter / X.': [
      'Paste a valid YouTube, Instagram, or Twitter / X link.',
      'Вставьте корректную ссылку YouTube, Instagram или Twitter / X.',
      'Pega un enlace válido de YouTube, Instagram o Twitter / X.'
    ],
    'Link analisado! Escolha a qualidade e clique para baixar.': [
      'Link analyzed! Choose quality and click to download.',
      'Ссылка проанализирована! Выберите качество и нажмите скачать.',
      '¡Enlace analizado! Elige la calidad y haz clic para descargar.'
    ],
    'Download concluído': ['Download complete', 'Загрузка завершена', 'Descarga completada'],
    'Arquivos temporários removidos.': ['Temporary files removed.', 'Временные файлы удалены.', 'Archivos temporales eliminados.'],
    'Erro ao analisar o link.': ['Error analyzing the link.', 'Ошибка анализа ссылки.', 'Error al analizar el enlace.'],
    'Erro ao iniciar o download.': ['Error starting download.', 'Ошибка запуска загрузки.', 'Error al iniciar la descarga.'],
    'Erro de comunicação.': ['Communication error.', 'Ошибка связи.', 'Error de comunicación.'],
    'Falha ao baixar o vídeo.': ['Failed to download video.', 'Не удалось скачать видео.', 'Error al descargar el video.'],
    'Abrir vídeo direto': ['Open video directly', 'Открыть видео напрямую', 'Abrir video directo'],
    'Abrir vídeo para salvar': ['Open video to save', 'Открыть видео для сохранения', 'Abrir video para guardar'],
    'Compartilhar / Salvar': ['Share / Save', 'Поделиться / Сохранить', 'Compartir / Guardar'],
    'Salvar no iPhone / iPad': ['Save on iPhone / iPad', 'Сохранить на iPhone / iPad', 'Guardar en iPhone / iPad'],
    'Direta (até 5/vez)': ['Direct (up to 5/time)', 'Прямое (до 5 чел.)', 'Directa (hasta 5/vez)'],
    'Sem fila': ['No queue', 'Без очереди', 'Sin cola'],
    'Própria (sem fila)': ['Custom (no queue)', 'Свой API (без очереди)', 'Propia (sin cola)'],
    'Própria (Cobalt)': ['Custom (Cobalt)', 'Свой API (Cobalt)', 'Propia (Cobalt)'],
    'API própria (sem fila)': ['Custom API (no queue)', 'Свой API (без очереди)', 'API propia (sin cola)'],
    'API própria (Cobalt · sem fila)': ['Custom API (Cobalt · no queue)', 'Свой API (Cobalt · без очереди)', 'API propia (Cobalt · sin cola)'],
    'Conectando API própria...': ['Connecting custom API...', 'Подключение своего API...', 'Conectando API propia...'],
    'API própria falhou — usando padrão': ['Custom API failed — using default', 'Свой API недоступен — используется стандартный', 'API propia falló — usando predeterminada'],
    'Falha na conexão': ['Connection failed', 'Ошибка подключения', 'Error de conexión'],
    'Usando a API remota padrão com fila compartilhada de até 5 pessoas por vez.': [
      'Using the default remote API with a shared queue of up to 5 users at a time.',
      'Используется удалённый API по умолчанию с общей очередью до 5 человек одновременно.',
      'Usando la API remota predeterminada con cola compartida de hasta 5 personas a la vez.'
    ],
    'Usando a API remota padrão (Render) com fila compartilhada de até 5 pessoas por vez. Quer baixar sem fila? Conecte sua própria API abaixo.': [
      'Using the default remote API (Render) with a shared queue of up to 5 users at a time. Want zero queue? Connect your own API below.',
      'Используется API по умолчанию (Render) с общей очередью до 5 человек. Хотите без очереди? Подключите свой API ниже.',
      'Usando la API remota predeterminada (Render) con cola compartida de hasta 5 personas a la vez. ¿Sin cola? Conecta tu propia API abajo.'
    ],
    'Conectado diretamente à API padrão no Render. Quer baixar sem fila? Conecte sua própria API abaixo.': [
      'Connected directly to the default Render API. Want zero queue? Connect your own API below.',
      'Прямое подключение к API по умолчанию на Render. Хотите без очереди? Подключите свой API ниже.',
      'Conectado directamente a la API predeterminada en Render. ¿Sin cola? Conecta tu propia API abajo.'
    ],
    'A API padrão no Render está acordando (pode levar ~30s na primeira requisição). Se preferir sem fila e dedicada, conecte sua própria API abaixo.': [
      'The default Render API is waking up (first request may take ~30s). For dedicated queue-free downloads, connect your own API below.',
      'API по умолчанию на Render просыпается (первый запрос ~30 с). Для работы без очереди подключите свой API ниже.',
      'La API predeterminada en Render se está despertando (~30s en la primera solicitud). Si prefieres sin cola, conecta tu propia API abajo.'
    ],
    'API padrão online com cookies configurados e fila de até 5 pessoas por vez.': [
      'Default API online with cookies configured and a queue of up to 5 users at a time.',
      'API по умолчанию онлайн с cookies и очередью до 5 человек одновременно.',
      'API predeterminada en línea con cookies configuradas y cola de hasta 5 personas a la vez.'
    ],
    'O YouTube bloqueou o servidor da API remota no Render pedindo verificação/cookies. Configure YTDLP_COOKIES_BASE64 nas variáveis do Render ou conecte sua própria API abaixo.': [
      'YouTube blocked the default Render API server asking for verification/cookies. Set YTDLP_COOKIES_BASE64 in Render environment variables or connect your own API below.',
      'YouTube заблокировал сервер API на Render, запросив проверку/cookies. Укажите YTDLP_COOKIES_BASE64 в настройках Render или подключите свой API ниже.',
      'YouTube bloqueó el servidor de la API remota en Render pidiendo verificación/cookies. Configura YTDLP_COOKIES_BASE64 en Render o conecta tu propia API abajo.'
    ],
    'O Instagram exigiu login/cookies na API remota do Render (ou o post é privado/indisponível). Configure YTDLP_COOKIES_BASE64 no Render ou tente outro link público.': [
      'Instagram required login/cookies on the default Render API (or the post is private/unavailable). Set YTDLP_COOKIES_BASE64 in Render or try another public link.',
      'Instagram запросил вход/cookies на сервере Render (или пост приватный/недоступен). Укажите YTDLP_COOKIES_BASE64 в Render или попробуйте другую публичную ссылку.',
      'Instagram exigió inicio de sesión/cookies en la API remota de Render (o la publicación es privada/no disponible). Configura YTDLP_COOKIES_BASE64 en Render o prueba otro enlace público.'
    ],
    'A plataforma limitou temporariamente as requisições do IP compartilhado do Render (HTTP 429). Aguarde alguns minutos, configure cookies (YTDLP_COOKIES_BASE64) no Render ou conecte sua própria API abaixo.': [
      'The platform temporarily rate-limited Render’s shared IP (HTTP 429). Wait a few minutes, configure cookies (YTDLP_COOKIES_BASE64) on Render, or connect your own API below.',
      'Платформа временно ограничила запросы с общего IP Render (HTTP 429). Подождите несколько минут, добавьте cookies (YTDLP_COOKIES_BASE64) в Render или подключите свой API ниже.',
      'La plataforma limitó temporalmente las solicitudes desde la IP compartida de Render (HTTP 429). Espera unos minutos, configura cookies (YTDLP_COOKIES_BASE64) en Render o conecta tu propia API abajo.'
    ],
    'Nenhum vídeo foi encontrado neste post do X / Twitter.': [
      'No video was found in this X / Twitter post.',
      'В этом посте X / Twitter не найдено видео.',
      'No se encontró ningún video en esta publicación de X / Twitter.'
    ],
    'Este vídeo está indisponível ou foi removido.': [
      'This video is unavailable or has been removed.',
      'Это видео недоступно или было удалено.',
      'Este video no está disponible o fue eliminado.'
    ],
    'Este vídeo é privado e não pode ser baixado.': [
      'This video is private and cannot be downloaded.',
      'Это видео приватное и не может быть скачано.',
      'Este video es privado y no se puede descargar.'
    ],
    'Este vídeo tem restrição de idade e exige cookies configurados na API remota.': [
      'This video is age-restricted and requires cookies configured on the remote API.',
      'Это видео имеет возрастное ограничение и требует cookies на сервере API.',
      'Este video tiene restricción de edad y requiere cookies configuradas en la API remota.'
    ],
    'Plataforma não reconhecida': ['Unrecognized platform', 'Платформа не распознана', 'Plataforma no reconocida'],
    'Extração de áudio': ['Audio extraction', 'Извлечение аудио', 'Extracción de audio'],
    'Live não suportada': ['Live not supported', 'Прямой эфир не поддерживается', 'En vivo no compatible'],
    'Ao vivo': ['Live', 'Эфир', 'En vivo'],
    'AO VIVO': ['LIVE', 'ЭФИР', 'EN VIVO'],
    'Concluído com sucesso!': ['Completed successfully!', 'Успешно завершено!', '¡Completado con éxito!'],
    'Concluído com sucesso': ['Completed successfully', 'Успешно завершено', 'Completado con éxito'],
    'Conversão concluída': ['Conversion complete', 'Конвертация завершена', 'Conversión completada'],
    'Conversão concluída (local)': ['Conversion complete (local)', 'Конвертация завершена (локально)', 'Conversión completada (local)'],
    'Conversão concluída no seu aparelho': ['Conversion complete on your device', 'Конвертация завершена на устройстве', 'Conversión completada en tu dispositivo'],
    'Conversão de áudio concluída': ['Audio conversion complete', 'Конвертация аудио завершена', 'Conversión de audio completada'],
    'Arquivo pronto para download.': ['File ready to download.', 'Файл готов к скачиванию.', 'Archivo listo para descargar.'],
    'Erro inesperado.': ['Unexpected error.', 'Непредвиденная ошибка.', 'Error inesperado.'],
    'Erro no processamento': ['Processing error', 'Ошибка обработки', 'Error de procesamiento'],
    'Erro no processamento.': ['Processing error.', 'Ошибка обработки.', 'Error de procesamiento.'],
    'Sem perdas': ['Lossless', 'Без потерь', 'Sin pérdidas']
  };

  // Dynamic regex rules: [regex, replacement functions for en/ru/es]
  const PATTERNS = [
    [
      /^Detectado:\s*(.+)$/,
      (m) => `Detected: ${m[1]}`,
      (m) => `Обнаружено: ${m[1]}`,
      (m) => `Detectado: ${m[1]}`
    ],
    [
      /^Pronto:\s*(.+)$/,
      (m) => `Ready: ${m[1]}`,
      (m) => `Готово: ${m[1]}`,
      (m) => `Listo: ${m[1]}`
    ],
    [
      /^(\d+)\s+fatias$/,
      (m) => `${m[1]} slices`,
      (m) => `${m[1]} полос`,
      (m) => `${m[1]} franjas`
    ],
    [
      /^(\d+)\s*\/\s*(\d+)\s+ativos$/,
      (m) => `${m[1]}/${m[2]} active`,
      (m) => `${m[1]}/${m[2]} актив.`,
      (m) => `${m[1]}/${m[2]} activos`
    ],
    [
      /^(\d+)\s*\/\s*(\d+)\s*·\s*(\d+)\s+na espera$/,
      (m) => `${m[1]}/${m[2]} · ${m[3]} waiting`,
      (m) => `${m[1]}/${m[2]} · ${m[3]} в очереди`,
      (m) => `${m[1]}/${m[2]} · ${m[3]} en espera`
    ],
    [
      /^(\d+)\s+ativa\(s\)$/,
      (m) => `${m[1]} active`,
      (m) => `${m[1]} актив.`,
      (m) => `${m[1]} activa(s)`
    ],
    [
      /^Direta\s*·\s*(\d+)\s+na fila$/,
      (m) => `Direct · ${m[1]} queued`,
      (m) => `Прямое · ${m[1]} в очереди`,
      (m) => `Directa · ${m[1]} en cola`
    ],
    [
      /^Até\s+(.+)$/,
      (m) => `Up to ${m[1]}`,
      (m) => `До ${m[1]}`,
      (m) => `Hasta ${m[1]}`
    ],
    [
      /^Máx\.\s+(.+)$/,
      (m) => `Max ${m[1]}`,
      (m) => `Макс. ${m[1]}`,
      (m) => `Máx. ${m[1]}`
    ],
    [
      /^Fila:\s*#(\d+)$/,
      (m) => `Queue: #${m[1]}`,
      (m) => `Очередь: #${m[1]}`,
      (m) => `Cola: #${m[1]}`
    ],
    [
      /^Restante:\s*(.+)$/,
      (m) => `ETA: ${m[1]}`,
      (m) => `Осталось: ${m[1]}`,
      (m) => `Restante: ${m[1]}`
    ],
    [
      /^Preparando download \((.+)\)\.\.\.$/,
      (m) => `Preparing download (${m[1]})...`,
      (m) => `Подготовка загрузки (${m[1]})...`,
      (m) => `Preparando descarga (${m[1]})...`
    ],
    [
      /^Arquivo pronto! Clique em "Baixar arquivo" para salvar\s*(.*)\.$/,
      (m) => `File ready! Click "Download file" to save ${m[1]}.`,
      (m) => `Файл готов! Нажмите «Скачать файл», чтобы сохранить ${m[1]}.`,
      (m) => `¡Archivo listo! Haz clic en "Descargar archivo" para guardar ${m[1]}.`
    ],
    [
      /^Na fila compartilhada \(#(\d+)\s*—\s*até (\d+) pessoas por vez\)$/,
      (m) => `In shared queue (#${m[1]} — up to ${m[2]} users at a time)`,
      (m) => `В общей очереди (#${m[1]} — до ${m[2]} чел. одновременно)`,
      (m) => `En cola compartida (#${m[1]} — hasta ${m[2]} personas a la vez)`
    ],
    [
      /^MP4\s*·\s*Máxima$/,
      () => 'MP4 · Max',
      () => 'MP4 · Макс.',
      () => 'MP4 · Máxima'
    ],
    [
      /^([A-Z0-9]+)\s*·\s*Máxima$/,
      (m) => `${m[1]} · Max`,
      (m) => `${m[1]} · Макс.`,
      (m) => `${m[1]} · Máxima`
    ],
    [
      /^([A-Z0-9]+)\s*·\s*Sem perdas$/,
      (m) => `${m[1]} · Lossless`,
      (m) => `${m[1]} · Без потерь`,
      (m) => `${m[1]} · Sin pérdidas`
    ],
    [
      /^(\d+)\s+de\s+(\d+)\s*—\s*(.+)$/,
      (m) => `${m[1]} of ${m[2]} — ${m[3]}`,
      (m) => `${m[1]} из ${m[2]} — ${m[3]}`,
      (m) => `${m[1]} de ${m[2]} — ${m[3]}`
    ],
    [
      /^([0-9.,]+\s*(?:B|KB|MB|GB|TB))\s+de\s+([0-9.,]+\s*(?:B|KB|MB|GB|TB))$/,
      (m) => `${m[1]} of ${m[2]}`,
      (m) => `${m[1]} из ${m[2]}`,
      (m) => `${m[1]} de ${m[2]}`
    ]
  ];

  const LANG_INDEX = { en: 0, ru: 1, es: 2 };
  const origText = new WeakMap();
  const origAttrs = new WeakMap();
  const lastAppliedText = new WeakMap();
  const lastAppliedAttrs = new WeakMap();
  const origHead = {
    title: null,
    metaDesc: null,
    ogTitle: null,
    ogDesc: null
  };

  let currentLang = detectInitialLang();
  let applying = false;
  let observer = null;

  function detectInitialLang() {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      if (saved && SUPPORTED_LANGS.includes(saved)) return saved;
    } catch {
      // ignore storage failure
    }
    const candidates = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language || ''];
    for (const raw of candidates) {
      const code = String(raw || '').toLowerCase();
      if (!code) continue;
      if (code.startsWith('pt')) return 'pt';
      if (code.startsWith('en')) return 'en';
      if (code.startsWith('ru')) return 'ru';
      if (code.startsWith('es')) return 'es';
    }
    return 'en';
  }

  function translateString(raw, lang = currentLang) {
    if (!raw || lang === 'pt') return raw;
    const idx = LANG_INDEX[lang];
    if (idx === undefined) return raw;

    const lead = raw.match(/^\s*/)[0];
    const trail = raw.match(/\s*$/)[0];
    const core = raw.slice(lead.length, raw.length - trail.length);
    if (!core) return raw;

    const norm = core.replace(/\s+/g, ' ');
    if (Object.prototype.hasOwnProperty.call(DICT, norm)) {
      return `${lead}${DICT[norm][idx]}${trail}`;
    }

    for (const rule of PATTERNS) {
      const m = norm.match(rule[0]);
      if (m) {
        return `${lead}${rule[idx + 1](m)}${trail}`;
      }
    }

    return raw;
  }

  function shouldSkipNode(node) {
    const parent = node.parentElement;
    if (!parent) return true;
    const tag = parent.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'CODE' || tag === 'TEXTAREA') {
      return true;
    }
    if (parent.closest && parent.closest('#ts-lang-switcher, .ts-lang-ignore')) {
      return true;
    }
    return false;
  }

  function translateTextNode(node) {
    if (!node || node.nodeType !== Node.TEXT_NODE || shouldSkipNode(node)) return;
    const cur = node.nodeValue || '';
    if (!cur.trim()) return;

    let base = origText.get(node);
    if (base === undefined) {
      origText.set(node, cur);
      base = cur;
    }
    const next = translateString(base, currentLang);
    if (next !== cur) {
      lastAppliedText.set(node, next);
      node.nodeValue = next;
    } else if (currentLang === 'pt') {
      lastAppliedText.delete(node);
    } else {
      lastAppliedText.set(node, next);
    }
  }

  const TRANSLATED_ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];

  function translateElementAttrs(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return;
    if (el.closest && el.closest('#ts-lang-switcher, .ts-lang-ignore')) return;

    let stored = origAttrs.get(el);
    let applied = lastAppliedAttrs.get(el);
    for (const attr of TRANSLATED_ATTRS) {
      if (!el.hasAttribute(attr)) continue;
      const cur = el.getAttribute(attr) || '';
      if (!cur.trim()) continue;
      if (!stored) {
        stored = {};
        origAttrs.set(el, stored);
      }
      if (stored[attr] === undefined) {
        stored[attr] = cur;
      }
      const next = translateString(stored[attr], currentLang);
      if (next !== cur) {
        if (!applied) {
          applied = {};
          lastAppliedAttrs.set(el, applied);
        }
        applied[attr] = next;
        el.setAttribute(attr, next);
      } else if (currentLang === 'pt') {
        if (applied) delete applied[attr];
      } else {
        if (!applied) {
          applied = {};
          lastAppliedAttrs.set(el, applied);
        }
        applied[attr] = next;
      }
    }
  }

  function walkAndTranslate(root) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) {
      translateTextNode(root);
      return;
    }
    if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;

    if (root.nodeType === Node.ELEMENT_NODE) {
      if (root.closest && root.closest('#ts-lang-switcher, .ts-lang-ignore')) return;
      translateElementAttrs(root);
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeType === Node.TEXT_NODE) translateTextNode(node);
      else translateElementAttrs(node);
    }
  }

  function applyHeadTranslations() {
    if (origHead.title === null) origHead.title = document.title;
    const metaDesc = document.querySelector('meta[name="description"]');
    const ogTitle = document.querySelector('meta[property="og:title"]');
    const ogDesc = document.querySelector('meta[property="og:description"]');

    if (metaDesc && origHead.metaDesc === null) origHead.metaDesc = metaDesc.getAttribute('content') || '';
    if (ogTitle && origHead.ogTitle === null) origHead.ogTitle = ogTitle.getAttribute('content') || '';
    if (ogDesc && origHead.ogDesc === null) origHead.ogDesc = ogDesc.getAttribute('content') || '';

    document.documentElement.lang = HTML_LANG_MAP[currentLang] || 'en';
    document.title = translateString(origHead.title, currentLang);
    if (metaDesc) metaDesc.setAttribute('content', translateString(origHead.metaDesc, currentLang));
    if (ogTitle) ogTitle.setAttribute('content', translateString(origHead.ogTitle, currentLang));
    if (ogDesc) ogDesc.setAttribute('content', translateString(origHead.ogDesc, currentLang));
  }

  function updateSwitcherUI() {
    const btn = document.getElementById('ts-lang-btn');
    if (btn) {
      const meta = LANG_META[currentLang] || LANG_META.en;
      btn.querySelector('.ts-lang-flag').innerHTML = FLAG_SVGS[currentLang] || FLAG_SVGS.en;
      btn.querySelector('.ts-lang-code').textContent = meta.code;
      btn.setAttribute('aria-label', `${translateString('Selecionar idioma', currentLang)}: ${meta.label}`);
    }
    for (const item of document.querySelectorAll('#ts-lang-menu .ts-lang-option')) {
      const active = item.dataset.lang === currentLang;
      item.classList.toggle('active', active);
      item.setAttribute('aria-selected', String(active));
    }
  }

  function processMutations(mutations) {
    for (const m of mutations) {
      if (m.type === 'characterData') {
        const node = m.target;
        if (!shouldSkipNode(node)) {
          const cur = node.nodeValue || '';
          if (lastAppliedText.get(node) === cur) continue;
          // Dynamic JS updated a text node; store the new Portuguese string as its source.
          origText.set(node, cur);
          if (currentLang === 'pt') {
            lastAppliedText.delete(node);
          } else {
            const translated = translateString(cur, currentLang);
            lastAppliedText.set(node, translated);
            if (translated !== cur) node.nodeValue = translated;
          }
        }
      } else if (m.type === 'attributes') {
        const el = m.target;
        const attr = m.attributeName;
        if (!el || el.nodeType !== Node.ELEMENT_NODE || !TRANSLATED_ATTRS.includes(attr)) continue;
        if (el.closest && el.closest('#ts-lang-switcher, .ts-lang-ignore')) continue;
        const cur = el.getAttribute(attr) || '';
        const applied = lastAppliedAttrs.get(el);
        if (applied && applied[attr] === cur) continue;
        let stored = origAttrs.get(el);
        if (!stored) {
          stored = {};
          origAttrs.set(el, stored);
        }
        stored[attr] = cur;
        if (currentLang === 'pt') {
          if (applied) delete applied[attr];
        } else {
          const translated = translateString(cur, currentLang);
          let nextApplied = applied;
          if (!nextApplied) {
            nextApplied = {};
            lastAppliedAttrs.set(el, nextApplied);
          }
          nextApplied[attr] = translated;
          if (translated !== cur) el.setAttribute(attr, translated);
        }
      } else if (m.type === 'childList') {
        for (const added of m.addedNodes) {
          if (added.nodeType === Node.TEXT_NODE) {
            if (!shouldSkipNode(added)) {
              const cur = added.nodeValue || '';
              if (lastAppliedText.get(added) === cur) continue;
              origText.set(added, cur);
              if (currentLang === 'pt') {
                lastAppliedText.delete(added);
              } else {
                const translated = translateString(cur, currentLang);
                lastAppliedText.set(added, translated);
                if (translated !== cur) added.nodeValue = translated;
              }
            }
          } else if (added.nodeType === Node.ELEMENT_NODE && currentLang !== 'pt') {
            walkAndTranslate(added);
          }
        }
      }
    }
  }

  function applyTranslations(root = document.body) {
    if (applying) return;
    applying = true;
    try {
      // Flush any genuine dynamic JS mutations queued before this manual language switch.
      if (observer) {
        const queued = observer.takeRecords();
        if (queued.length) processMutations(queued);
      }
      applyHeadTranslations();
      if (root) walkAndTranslate(root);
      updateSwitcherUI();
      // Discard mutations produced by our own translation pass so origText is never overwritten.
      if (observer) observer.takeRecords();
    } finally {
      applying = false;
    }
  }

  function setLang(lang, { persist = true } = {}) {
    const next = SUPPORTED_LANGS.includes(lang) ? lang : 'en';
    currentLang = next;
    if (persist) {
      try { localStorage.setItem(LANG_STORAGE_KEY, next); } catch {}
    }
    applyTranslations(document.body);
    window.dispatchEvent(new CustomEvent('timeslice:langchange', { detail: { lang: currentLang } }));
  }

  function initSwitcher() {
    const switcher = document.getElementById('ts-lang-switcher');
    if (!switcher || switcher.dataset.ready === '1') return;
    switcher.dataset.ready = '1';

    const btn = document.getElementById('ts-lang-btn');
    const menu = document.getElementById('ts-lang-menu');
    if (!btn || !menu) return;

    const closeMenu = () => {
      menu.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    };

    // Populate flag icons & native names safely once
    menu.replaceChildren();
    for (const code of SUPPORTED_LANGS) {
      const meta = LANG_META[code];
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'ts-lang-option';
      item.setAttribute('role', 'option');
      item.dataset.lang = code;
      item.setAttribute('aria-selected', String(code === currentLang));
      item.innerHTML = `<span class="ts-lang-flag">${FLAG_SVGS[code]}</span><span class="ts-lang-name">${meta.label}</span><span class="ts-lang-tag">${meta.code}</span>`;
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        setLang(code);
        closeMenu();
      });
      menu.appendChild(item);
    }

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = menu.hidden;
      menu.hidden = !willOpen;
      btn.setAttribute('aria-expanded', String(willOpen));
    });

    document.addEventListener('click', (e) => {
      if (!menu.hidden && !switcher.contains(e.target)) closeMenu();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !menu.hidden) closeMenu();
    });

    updateSwitcherUI();
  }

  function startObserver() {
    if (observer || !document.body) return;
    observer = new MutationObserver((mutations) => {
      if (applying) return;
      applying = true;
      try {
        processMutations(mutations);
        observer.takeRecords();
      } finally {
        applying = false;
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: TRANSLATED_ATTRS
    });
  }

  window.TimeSliceI18n = {
    getLang: () => currentLang,
    setLang,
    t: (str) => translateString(str, currentLang),
    apply: () => applyTranslations(document.body)
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initSwitcher();
      applyTranslations(document.body);
      startObserver();
    });
  } else {
    initSwitcher();
    applyTranslations(document.body);
    startObserver();
  }
})();
