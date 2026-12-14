// Each entry contains the English and Spanish text, in that order.
const LabI18n = (() => {
  'use strict';
  const messages = {
    language: ['Language', 'Idioma'],
    systemLanguage: ['Device language', 'Idioma del dispositivo'],
    guide: ['Guide', 'Guía'],
    privacyPolicy: ['Privacy policy', 'Política de privacidad'],
    privacyError: ['Could not open the privacy policy. Close and reopen this section to try again.', 'No se ha podido abrir la política de privacidad. Cierra y vuelve a abrir esta sección para intentarlo de nuevo.'],
    theme: ['Change theme', 'Cambiar tema'],
    audioSource: ['Audio to analyze', 'Audio para analizar'],
    demoTitle: ['Vowel demo', 'Demo de vocales'],
    preparing: ['Preparing audio…', 'Preparando audio…'],
    record: ['Record', 'Grabar'],
    startingMic: ['Starting…', 'Iniciando…'],
    savingTake: ['Saving…', 'Guardando…'],
    appSettings: ['App settings', 'Ajustes de la app'],
    inApp: ['Private · in the app', 'Privada · en la app'],
    stopTimer: ['Stop {time} s', 'Parar {time} s'],
    openAudio: ['Open audio', 'Abrir audio'],
    demo: ['Demo', 'Demo'],
    takes: ['Recordings', 'Grabaciones'],
    closeTakes: ['Close recordings', 'Cerrar grabaciones'],
    sharedLocation: ['New recordings · {folder}', 'Nuevas grabaciones · {folder}'],
    privateLocation: ['Stored in TractoLab. Use Save a copy to choose a folder in Files.', 'Guardadas en TractoLab. Usa Guardar copia para elegir una carpeta en Archivos.'],
    noTakes: ['Your recorded takes will appear here.', 'Aquí aparecerán tus grabaciones.'],
    listFailed: ['Could not read the recordings folder.', 'No se ha podido leer la carpeta de grabaciones.'],
    openTake: ['Open', 'Abrir'],
    shareTake: ['Share', 'Compartir'],
    saveCopy: ['Save a copy', 'Guardar copia'],
    playback: ['Playback', 'Reproducción'],
    play: ['Play', 'Reproducir'],
    pause: ['Pause', 'Pausar'],
    speed: ['Playback speed', 'Velocidad de reproducción'],
    loop: ['Loop audio', 'Repetir audio'],
    tract: ['Vocal tract', 'Tracto vocal'],
    labels: ['Labels', 'Etiquetas'],
    model3d: ['3D vocal tract model', 'Modelo 3D del tracto vocal'],
    silence: ['Silence', 'Silencio'],
    webgl: ['The 3D view needs WebGL. You can still explore the audio in the charts below.', 'La vista 3D necesita WebGL. Puedes seguir explorando el audio en las gráficas de abajo.'],
    analyzing: ['Analyzing…', 'Analizando…'],
    view: ['View', 'Vista'],
    modelView: ['Model view', 'Vista del modelo'],
    xray: ['X-ray', 'Rayos X'],
    sagittal: ['Sagittal', 'Sagital'],
    tractOnly: ['Tract only', 'Solo tracto'],
    camera: ['Camera', 'Cámara'],
    head: ['Head', 'Cabeza'],
    profile: ['Profile', 'Perfil'],
    larynx: ['Larynx', 'Laringe'],
    pitch: ['Pitch · F0', 'Tono · F0'],
    level: ['Level', 'Nivel'],
    nasal: ['Nasal', 'Nasal'],
    constriction: ['Constriction', 'Estrechamiento'],
    timeline: ['Waveform and spectrogram', 'Onda y espectrograma'],
    position: ['Audio position', 'Posición en el audio'],
    fineStep: ['Fine stepping', 'Avance preciso'],
    stepBack: ['Back 10 milliseconds', 'Retroceder 10 milisegundos'],
    stepForward: ['Forward 10 milliseconds', 'Avanzar 10 milisegundos'],
    timeScale: ['Timeline zoom', 'Escala temporal'],
    zoomOut: ['Zoom out on the timeline', 'Alejar la línea de tiempo'],
    zoomIn: ['Zoom in on the timeline', 'Acercar la línea de tiempo'],
    fit: ['Fit all', 'Todo'],
    charts: ['Analysis charts', 'Gráficas de análisis'],
    vocalFolds: ['Vocal folds', 'Pliegues vocales'],
    topView: ['Top view', 'Vista superior'],
    foldModel: ['Model of the vocal fold opening', 'Modelo de apertura de los pliegues vocales'],
    slowMotion: ['Slow motion', 'Cámara lenta'],
    spectrum: ['Spectrum', 'Espectro'],
    signal: ['Signal', 'Señal'],
    tractFilter: ['Tract filter', 'Filtro del tracto'],
    harmonics: ['Harmonics', 'Armónicos'],
    spectrumChart: ['Spectrum, filter and harmonics', 'Espectro, filtro y armónicos'],
    tubeAndVowels: ['Tube model and vowels', 'Modelo de tubo y vocales'],
    areaChart: ['Cross-sectional area along the vocal tract', 'Área transversal a lo largo del tracto vocal'],
    vowelChart: ['F1–F2 vowel chart', 'Mapa vocálico F1–F2'],
    guideTitle: ['TractoLab guide', 'Guía de TractoLab'],
    closeGuide: ['Close guide', 'Cerrar guía'],
    explore: ['Explore a recording', 'Explora una grabación'],
    guideAudio: ['Tap Record and speak, or open an audio file. TractoLab analyzes the first 20 seconds on your device. Open Recordings to reopen or share your saved WAV files. The demo plays five vowels followed by a sequence of nasal sounds.', 'Pulsa Grabar y habla, o abre un archivo de audio. TractoLab analiza los primeros 20 segundos en tu dispositivo. En Grabaciones puedes volver a abrir o compartir tus archivos WAV. La demo reproduce cinco vocales y una secuencia con sonidos nasales.'],
    guideTouch: ['Drag with one finger to rotate the head. Use two fingers to zoom or pan. Touch the waveform to hear a moment in the recording. Pinch the timeline to zoom in, or use the 10 ms buttons to compare nearby moments.', 'Arrastra con un dedo para girar la cabeza. Con dos dedos puedes ampliar o desplazar la vista. Toca la onda para escuchar un instante. Pellizca la línea de tiempo para ampliar una región o usa los botones de 10 ms para comparar dos instantes cercanos.'],
    pitchResonance: ['Pitch, resonance and shape', 'Tono, resonancia y forma'],
    guideFormants: ['F0 is the number of times the vocal folds vibrate per second during voiced speech. F1, F2 and F3 are resonances estimated from the spectrum. Try holding the same pitch as you switch from /a/ to /i/ and watch the dot move on the vowel chart.', 'F0 indica cuántas veces por segundo vibran los pliegues vocales durante un sonido sonoro. F1, F2 y F3 son resonancias estimadas a partir del espectro. Prueba a mantener el mismo tono al pasar de /a/ a /i/ y observa cómo se mueve el punto del mapa vocálico.'],
    guideAnalysis: ['The analysis tracks periodicity every 10 ms and estimates a 16-pole linear prediction filter in 25 ms windows. Its coefficients give a model of the tract with 16 tube sections. Shading on the waveform marks voiced sound. A colored band marks nasal sounds.', 'El análisis sigue la periodicidad cada 10 ms y estima un filtro de predicción lineal de 16 polos en ventanas de 25 ms. Sus coeficientes permiten modelar el tracto como un tubo de 16 secciones. En la onda, las zonas sombreadas indican sonoridad y la franja de color marca los sonidos nasales.'],
    interpret: ['Reading the model', 'Cómo interpretar el modelo'],
    guideModel: ['Different tract shapes can produce similar sounds. Tongue position and constriction are estimates. They are most reliable for clear vowels. The folds are animated in slow motion using the pitch and level of the audio.', 'Varias formas del tracto pueden producir sonidos parecidos. La posición de la lengua y el estrechamiento son estimaciones, más fiables en vocales claras. La animación de los pliegues sigue el tono y el nivel del audio, a cámara lenta.'],
    guideNasal: ['The nasal detector uses 14 energy bands and the sounds around each instant. It estimates closure at the lips for /m/, the tongue tip for /n/ and the back of the tongue for /ŋ/. It was trained on synthetic speech. Its accuracy on human voices has not been measured. The vowel chart uses English reference vowels in both interface languages.', 'El detector nasal usa 14 bandas de energía y los sonidos que rodean cada instante. Estima cierres en los labios para /m/, en la punta de la lengua para /n/ y en el dorso para /ŋ/. Se entrenó con voz sintética. Su precisión en voces humanas está pendiente de evaluación. El mapa usa vocales de referencia del inglés en ambos idiomas de la interfaz.'],
    keyboard: ['Keyboard', 'Teclado'],
    guideKeys: ['Space plays or pauses. R starts or stops recording. The left and right arrows step 10 ms. Home returns to the start.', 'Espacio reproduce o pausa. R inicia o detiene la grabación. Las flechas izquierda y derecha retroceden o avanzan 10 ms. Inicio vuelve al principio.'],
    credits: ['Credits', 'Créditos'],
    licences: ['Open-source licences', 'Licencias de código abierto'],
    noticeError: ['Could not load the licence notices.', 'No se han podido cargar los avisos de licencia.'],
    guideCredits: ['Analysis engine, 3D model and demo from Vocal Tract Lab by Chiranjeevi Sagi. MIT license.', 'Motor de análisis, modelo 3D y demo de Vocal Tract Lab, de Chiranjeevi Sagi. Licencia MIT.'],
    dropAudio: ['Drop an audio file to analyze it', 'Suelta el archivo de audio para analizarlo'],

    analyzingAudio: ['Analyzing pitch, spectrum and vocal tract…', 'Analizando tono, espectro y tracto…'],
    opening: ['Opening {name}', 'Abriendo {name}'],
    channels: ['{count} channels', '{count} canales'],
    clipped: ['first 20 s of {duration} s', 'primeros 20 s de {duration} s'],
    demoNote: ['a · i · u · e · o and nasal sounds', 'a · i · u · e · o y sonidos nasales'],
    recordingName: ['Recording {time}', 'Grabación {time}'],
    boosted: ['volume boosted', 'volumen realzado'],
    unreadable: ['Could not read the audio. Try a WAV, MP3, M4A, OGG or FLAC file.', 'No se ha podido leer el audio. Prueba con un WAV, MP3, M4A, OGG o FLAC.'],
    micUnsupported: ['Open TractoLab on Android to record from the microphone.', 'Abre TractoLab en Android para grabar con el micrófono.'],
    micDenied: ['Allow microphone access to record. You can enable it in Settings → Apps → TractoLab → Permissions.', 'Permite el acceso al micrófono para grabar. Puedes activarlo en Ajustes → Aplicaciones → TractoLab → Permisos.'],
    micMuted: ['Android has muted the microphone. Check Mic access in Quick Settings and close other recording apps.', 'Android ha silenciado el micrófono. Revisa el acceso al micrófono en los ajustes rápidos y cierra otras apps de grabación.'],
    micUnavailable: ['Android could not start the microphone. Check microphone access in Quick Settings and close other recording apps.', 'Android no ha podido iniciar el micrófono. Comprueba el acceso al micrófono en los ajustes rápidos y cierra otras apps de grabación.'],
    micEmpty: ['The microphone returned no audio. Check microphone access and try again.', 'El micrófono no ha devuelto audio. Comprueba el acceso al micrófono y vuelve a intentarlo.'],
    inputInterrupted: ['Microphone input stopped. The captured audio was saved.', 'Se ha interrumpido el micrófono. El audio capturado se ha guardado.'],
    saveFailed: ['Could not save the recording. Check the free space on this device.', 'No se ha podido guardar la grabación. Comprueba el espacio disponible en el dispositivo.'],
    savedSilent: ['Saved to Recordings. The take is silent. Check microphone access in Quick Settings.', 'Guardada en Grabaciones. La toma está en silencio. Comprueba el acceso al micrófono en los ajustes rápidos.'],
    savedShort: ['Saved to Recordings. A longer take will give a clearer analysis.', 'Guardada en Grabaciones. Una toma más larga permitirá un análisis más claro.'],
    savedInApp: ['Saved in TractoLab. Open Recordings to share or save a copy.', 'Guardada en TractoLab. Abre Grabaciones para compartirla o guardar una copia.'],
    savedPublic: ['Saved to {folder}.', 'Guardada en {folder}.'],
    savedAnalysisFailed: ['The WAV was saved. You can reopen or share it from Recordings.', 'El WAV se ha guardado. Puedes abrirlo o compartirlo desde Grabaciones.'],
    unreadableTake: ['Could not open this recording. It may have been moved or deleted.', 'No se ha podido abrir esta grabación. Puede que se haya movido o eliminado.'],
    demoError: ['Could not load the demo.', 'No se ha podido cargar la demo.'],

    lips: ['Lips', 'Labios'],
    tongue: ['Tongue', 'Lengua'],
    palate: ['Palate', 'Paladar'],
    velum: ['Velum', 'Velo'],
    nasalCavity: ['Nasal cavity', 'Cavidad nasal'],
    pharynx: ['Pharynx', 'Faringe'],
    trachea: ['Trachea', 'Tráquea'],
    alveolarRidge: ['Alveolar ridge', 'Alvéolos'],
    hardPalate: ['Hard palate', 'Paladar duro'],
    labial: ['m · lips closed', 'm · labios cerrados'],
    alveolar: ['n · tongue tip at the alveolar ridge', 'n · punta en los alvéolos'],
    velar: ['ŋ · tongue back at the velum', 'ŋ · dorso en el velo'],
    formants: ['formants', 'formantes'],
    waveformKey: ['wave · shading = voiced · band = nasal', 'onda · sombreado = sonoro · franja = nasal'],
    anterior: ['anterior', 'anterior'],
    posterior: ['posterior', 'posterior'],
    vibrating: ['vibrating', 'vibración'],
    breathing: ['breathing', 'respiración'],
    noise: ['noise', 'ruido'],
    cycles: ['{count} cycles/s', '{count} ciclos/s'],
    noVibration: ['no vibration', 'sin vibración'],
    glottalCycle: ['glottal opening over one cycle', 'apertura glótica en un ciclo'],
    glottis: ['glottis', 'glotis'],
    nasalClosure: ['estimated nasal closure', 'cierre nasal estimado'],
    voicedNasal: ['Voiced · nasal', 'Sonoro · nasal'],
    voiced: ['Voiced', 'Sonoro'],
    unvoiced: ['Unvoiced noise', 'Ruido sordo'],
    relativeDb: ['dB rel. to peak', 'dB rel. al pico'],
    yes: ['yes', 'sí'],
    no: ['no', 'no'],
    index: ['index {value}', 'índice {value}'],
    closed: ['closed', 'cerrado'],
    estimated: ['estimated', 'estimado'],
    confidence: ['{value}% confidence', '{value} % de confianza'],
    nearestVowel: ['nearest vowel', 'vocal próxima']
  };

  const native = window.LabLanguages;
  const supported = ['en', 'es'];
  let preference = 'system';
  let language = 'en';
  let formats = [];

  function currentPreference() {
    try {
      const saved = native ? native.getPreference() : localStorage.getItem('language');
      return supported.includes(saved) ? saved : 'system';
    } catch (_) { return 'system'; }
  }

  function systemLanguage() {
    let locales;
    try {
      if (native) locales = native.getSystemLanguages().split(',').filter(Boolean);
    } catch (_) { /* A WebView can resume before the system locale service is ready. */ }
    if (!locales || !locales.length) {
      locales = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en'];
    }
    for (const locale of locales) {
      const base = locale.trim().toLowerCase().split(/[-_]/)[0];
      if (supported.includes(base)) return base;
    }
    return 'en';
  }

  function refresh() {
    preference = currentPreference();
    const next = preference === 'system' ? systemLanguage() : preference;
    if (next !== language) formats = [];
    language = next;
  }

  function choose(value) {
    if (value !== 'system' && !supported.includes(value)) return;
    if (native) native.setPreference(value);
    else try { localStorage.setItem('language', value); } catch (_) {}
    preference = value;
    const next = value === 'system' ? systemLanguage() : value;
    if (next !== language) formats = [];
    language = next;
  }

  function text(key, params) {
    const template = messages[key][language === 'es' ? 1 : 0];
    return params ? template.replace(/\{(\w+)\}/g, (_, slot) => params[slot]) : template;
  }

  function number(value, digits) {
    if (!formats[digits]) {
      formats[digits] = new Intl.NumberFormat(language, {
        useGrouping: false, minimumFractionDigits: digits, maximumFractionDigits: digits
      });
    }
    return formats[digits].format(value);
  }

  function applyDocument() {
    document.documentElement.lang = language;
    for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = text(el.dataset.i18n);
    for (const el of document.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', text(el.dataset.i18nAria));
    for (const el of document.querySelectorAll('[data-i18n-title]')) el.title = text(el.dataset.i18nTitle);
    document.querySelector('#language').value = preference;
    document.querySelector('#languageCode').textContent = language.toUpperCase();
  }

  refresh();
  return {text, number, refresh, choose, applyDocument, get language() { return language; }};
})();
