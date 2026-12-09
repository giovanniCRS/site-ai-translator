import { PREVIEW_MESSAGE_SOURCE } from '../core/preview-bridge.js';
import { createPreviewStorage } from '../core/preview-storage.js';
import { storage as settingsStorage } from '../services/storage.js';
import { createDropdown } from './dropdown.js';

// Dimensioni reali dei dispositivi (px CSS): l'anteprima ne rispetta le proporzioni
const DEVICES = {
  desktop: { w: 1280, h: 800 },
  tablet: { w: 820, h: 1180 },
  mobile: { w: 390, h: 844 },
};
const NARROW_SCREEN = window.matchMedia('(max-width: 640px)');
const STAGE_PADDING = 12;
const SMALL_SCREEN_PX = 700;

/**
 * Card "Anteprima" con due modalità:
 *  - Confronto: il sito originale e quello tradotto uno accanto all'altro, sempre sulla stessa pagina;
 *  - Sito intero: il progetto completo come finisce nello ZIP (originale + cartelle lingua + selettore),
 *    in un solo pannello dove il selettore delle lingue funziona e si naviga tra le lingue.
 * Ogni pannello ha il proprio iframe in sandbox e la propria memoria (cookie, localStorage),
 * quindi le scelte fatte in un sito (cookie, lingua, età) non influenzano gli altri.
 */
export function createPreviewPanel(els, { logger }) {
  const {
    previewCard, previewPanes, previewPageTrigger, previewPageText, previewPageList,
    previewExpandBtn, previewResetBtn, previewSyncBtn, deviceButtons, previewModeGroup, previewModeButtons,
  } = els;

  function createPane(key) {
    const root = previewPanes.querySelector(`[data-pane="${key}"]`);
    const q = (selector) => root.querySelector(selector);
    return {
      key,
      stage: q('.preview-stage'),
      scaler: q('.preview-scaler'),
      viewport: q('.preview-viewport'),
      frame: q('.preview-frame'),
      status: q('.preview-status'),
      source: null,
      storage: createPreviewStorage(), // memoria separata per ogni sito
      token: 0,
    };
  }

  const panes = { original: createPane('original'), translated: createPane('translated'), full: createPane('full') };
  const allPanes = Object.values(panes);

  // Progetto completo ({ source, dirs }), disponibile dopo una traduzione in modalità "Progetto completo"
  let site = null;

  const state = {
    mode: 'compare', // 'compare' | 'site'
    path: null,
    device: window.innerWidth < SMALL_SCREEN_PX ? 'mobile' : 'tablet',
    expanded: false,
    sync: settingsStorage.getPreviewSync(), // scorrimento sincronizzato nel Confronto
  };

  const pageDropdown = createDropdown({
    trigger: previewPageTrigger,
    triggerText: previewPageText,
    list: previewPageList,
    placeholder: 'Nessuna pagina',
    onChange: (path) => navigate(path),
  });

  // ---------- Stato visivo ----------
  function setStatus(pane, kind, text = '') {
    pane.status.hidden = kind === null;
    pane.status.textContent = text;
    pane.status.dataset.kind = kind || '';
  }

  function syncDevices() {
    deviceButtons.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.device === state.device)));
    allPanes.forEach((pane) => { pane.scaler.dataset.device = state.device; });
  }

  const activePanes = () => (state.mode === 'site' ? [panes.full] : [panes.original, panes.translated]);

  function syncModeButtons() {
    previewModeGroup.hidden = !site;
    previewSyncBtn.hidden = state.mode === 'site';
    previewSyncBtn.setAttribute('aria-pressed', String(state.sync));
    previewPanes.dataset.mode = state.mode;
    previewModeButtons.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.previewMode === state.mode)));
  }

  function syncPages() {
    const source = state.mode === 'site' ? panes.full.source : panes.original.source;
    const pages = source ? source.pages : [];
    pageDropdown.setOptions(
      pages.map((p) => ({ value: p, label: `/${p}`, dot: false })),
      state.path
    );
  }

  // ---------- Scala dell'iframe: simula la larghezza dello schermo scelto ----------
  // Misure esplicite in pixel anche sull'iframe: con "100%" alcuni browser, dopo un cambio di modalità o di scala,
  // lasciano l'iframe più basso del dispositivo (la pagina si vede solo in parte e sotto resta bianco).
  function sizeFrame(pane, w, h) {
    pane.frame.style.width = `${Math.round(w)}px`;
    pane.frame.style.height = `${Math.round(h)}px`;
    const key = `${Math.round(w)}x${Math.round(h)}`;
    if (pane.frameKey !== key) {
      pane.frameKey = key;
      scheduleKick(pane);
    }
  }

  function layoutPane(pane) {
    // L'altezza massima è quella decisa dal CSS: si toglie l'eventuale altezza impostata prima, si misura, poi si risistema
    pane.stage.style.height = '';
    const availW = pane.stage.clientWidth - STAGE_PADDING * 2;
    const availH = pane.stage.clientHeight - STAGE_PADDING * 2;
    if (availW <= 0 || availH <= 0) return;

    const { w: deviceW, h: deviceH } = DEVICES[state.device];
    // Su telefono l'anteprima occupa tutta la larghezza disponibile; altrimenti il dispositivo
    // viene ridotto per stare nel riquadro mantenendo le sue proporzioni.
    if (NARROW_SCREEN.matches) {
      const scale = Math.min(1, availW / deviceW);
      pane.scaler.style.width = `${Math.round(deviceW * scale)}px`;
      pane.scaler.style.height = `${availH}px`;
      pane.viewport.style.width = `${deviceW}px`;
      pane.viewport.style.height = `${availH / scale}px`;
      pane.viewport.style.transform = `scale(${scale})`;
      sizeFrame(pane, deviceW, availH / scale);
      return;
    }
    const scale = Math.min(1, availW / deviceW, availH / deviceH);
    pane.scaler.style.width = `${Math.round(deviceW * scale)}px`;
    pane.scaler.style.height = `${Math.round(deviceH * scale)}px`;
    pane.viewport.style.width = `${deviceW}px`;
    pane.viewport.style.height = `${deviceH}px`;
    pane.viewport.style.transform = `scale(${scale})`;
    sizeFrame(pane, deviceW, deviceH);
    // Il riquadro prende l'altezza del dispositivo (niente vuoto sotto), tranne a schermo intero
    if (!state.expanded) pane.stage.style.height = `${Math.round(deviceH * scale) + STAGE_PADDING * 2}px`;
  }

  const layout = () => allPanes.forEach(layoutPane);

  // Chrome a volte non ridisegna un iframe che torna visibile (resta bianco finché qualcosa non forza il ridisegno,
  // per esempio il cambio tema). Un ciclo display:none -> normale sull'iframe lo sblocca, senza ricaricare la pagina.
  function kickPaint(pane) {
    if (pane.stage.clientWidth === 0) return; // pannello nascosto: non serve
    const frame = pane.frame;
    frame.style.display = 'none';
    void frame.offsetHeight;
    frame.style.display = '';
  }

  // Il ridisegno si chiede due volte: subito e un po' dopo, quando font e immagini della pagina sono arrivati
  function scheduleKick(pane, delay = 150) {
    clearTimeout(pane.kickTimer);
    pane.kickTimer = setTimeout(() => requestAnimationFrame(() => kickPaint(pane)), delay);
  }

  allPanes.forEach((pane) => {
    pane.frame.addEventListener('load', () => {
      requestAnimationFrame(() => kickPaint(pane));
      scheduleKick(pane, 400);
    });
  });
  const observer = new ResizeObserver(layout);
  allPanes.forEach((pane) => observer.observe(pane.stage));

  // ---------- Rendering ----------
  async function renderPane(pane, { hash = '' } = {}) {
    const token = ++pane.token;

    if (!pane.source) {
      pane.frame.removeAttribute('srcdoc');
      setStatus(pane, 'empty', pane.key === 'translated' ? 'La versione tradotta comparirà qui al termine della traduzione.' : '');
      return;
    }

    if (!state.path) {
      pane.frame.removeAttribute('srcdoc');
      setStatus(pane, 'empty', 'Nessuna pagina HTML da mostrare in questo progetto.');
      return;
    }

    setStatus(pane, 'loading', 'Preparo l\'anteprima…');

    try {
      const { html } = await pane.source.buildPage(state.path, { hash, storage: pane.storage.snapshot() });
      if (token !== pane.token) return; // è partito un rendering più recente
      pane.frame.srcdoc = html;
      setStatus(pane, null);
    } catch (err) {
      if (token !== pane.token) return;
      logger.error(`Anteprima (${pane.key}) di ${state.path} non riuscita: ${err.message}`);
      setStatus(pane, 'error', 'Impossibile mostrare questa pagina. Dettagli nel terminale.');
    }
  }

  const renderActive = (opts) => Promise.all(activePanes().map((pane) => renderPane(pane, opts)));

  function navigate(path, hash = '') {
    state.path = path;
    syncPages();
    renderActive({ hash });
  }

  // ---------- Modalità: Confronto / Sito intero ----------

  // "en/servizi/index.html" -> "servizi/index.html": il pannello Tradotto lavora senza cartella lingua
  function toOriginalPath(path) {
    if (!path || !site) return path;
    const dir = site.dirs.filter((d) => path.startsWith(d)).sort((a, b) => b.length - a.length)[0];
    const bare = dir ? path.slice(dir.length) : path;
    return panes.original.source && !panes.original.source.hasFile(bare) ? panes.original.source.defaultPage : bare;
  }

  function setMode(mode, { remember = true } = {}) {
    if (mode === 'site' && !site) mode = 'compare';
    if (mode === state.mode) return;

    if (mode === 'compare') state.path = toOriginalPath(state.path);
    state.mode = mode;
    if (remember) settingsStorage.setPreviewMode(mode);

    syncModeButtons();
    syncPages();
    requestAnimationFrame(() => {
      layout();
      requestAnimationFrame(() => activePanes().forEach(kickPaint));
      activePanes().forEach((pane) => scheduleKick(pane, 400));
    });
    renderActive();
  }

  // ---------- Espansione a tutto schermo ----------
  function setExpanded(expanded) {
    state.expanded = expanded;
    previewCard.classList.toggle('expanded', expanded);
    document.body.classList.toggle('no-scroll', expanded);
    previewExpandBtn.setAttribute('aria-label', expanded ? 'Chiudi anteprima a tutto schermo' : 'Espandi anteprima');
    previewExpandBtn.title = expanded ? 'Chiudi (Esc)' : 'Espandi anteprima';
  }

  // ---------- Eventi ----------
  deviceButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.device = btn.dataset.device;
      syncDevices();
      layout();
    });
  });

  previewModeButtons.forEach((btn) => {
    btn.addEventListener('click', () => setMode(btn.dataset.previewMode));
  });

  previewSyncBtn.addEventListener('click', () => {
    state.sync = !state.sync;
    settingsStorage.setPreviewSync(state.sync);
    previewSyncBtn.setAttribute('aria-pressed', String(state.sync));
  });

  previewExpandBtn.addEventListener('click', () => setExpanded(!state.expanded));

  // Dimentica cookie e dati salvati dai due siti (per rivedere banner cookie, verifica età, ecc.)
  previewResetBtn.addEventListener('click', () => {
    allPanes.forEach((pane) => pane.storage.reset());
    logger.info('Anteprima: cookie e dati dei siti azzerati.');
    renderActive();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.expanded && !pageDropdown.isOpen()) setExpanded(false);
  });

  // Messaggi dallo script iniettato nelle pagine: scritture di memoria e click sui link interni
  window.addEventListener('message', (e) => {
    const pane = allPanes.find((p) => e.source === p.frame.contentWindow);
    if (!pane) return;
    const msg = e.data;
    if (!msg || msg.source !== PREVIEW_MESSAGE_SOURCE) return;

    if (msg.type === 'storage') {
      pane.storage.apply(msg);
    } else if (msg.type === 'navigate') {
      // Nel confronto vale per entrambi i pannelli, così restano confrontabili (anche per pagine PHP o non elencate)
      if (state.mode === 'site' && !pane.source.hasFile(msg.path)) {
        logger.warn(`Anteprima: la pagina "${msg.path}" non esiste in questa lingua.`);
        return;
      }
      state.path = msg.path;
      syncPages();
      renderActive({ hash: msg.hash });
    } else if (msg.type === 'scroll') {
      // I due pannelli del Confronto scorrono insieme, sullo stesso punto del testo (le pagine hanno altezze diverse)
      if (!state.sync || state.mode !== 'compare' || typeof msg.ratio !== 'number') return;
      const other = pane.key === 'original' ? panes.translated : pane.key === 'translated' ? panes.original : null;
      other?.frame.contentWindow?.postMessage({ source: PREVIEW_MESSAGE_SOURCE, type: 'scrollTo', ratio: msg.ratio, path: Array.isArray(msg.path) ? msg.path : null }, '*');
    } else if (msg.type === 'missing') {
      logger.warn(`Anteprima: il link "${msg.ref}" non punta a nessun file del progetto.`);
    }
  });

  syncDevices();
  syncModeButtons();
  setStatus(panes.translated, 'empty', 'La versione tradotta comparirà qui al termine della traduzione.');

  // ---------- API pubblica ----------
  return {
    // Nuovo progetto caricato: mostra l'originale e svuota il tradotto
    setOriginal(source) {
      allPanes.forEach((pane) => pane.storage.reset());
      panes.original.source = source;
      panes.translated.source = null;
      panes.full.source = null;
      site = null;
      state.mode = 'compare';
      state.path = source.defaultPage;

      previewCard.hidden = false;

      syncModeButtons();
      syncPages();
      layout();
      Promise.all([renderPane(panes.original), renderPane(panes.translated)]);
    },

    // Traduzione completata: il pannello di destra mostra il sito tradotto (l'originale non si ricarica).
    // Con "Progetto completo" arriva anche il sito intero: compare il selettore di modalità.
    setTranslated(source, { site: fullSite = null } = {}) {
      panes.translated.source = source;
      site = fullSite;
      panes.full.source = site ? site.source : null;
      if (state.mode === 'site' && site && !site.source.hasFile(state.path)) {
        state.path = site.source.defaultPage; // la nuova versione del sito non ha più la pagina che stavi guardando
        syncPages();
      }

      const wanted = site && settingsStorage.getPreviewMode() === 'site' ? 'site' : 'compare';
      if (wanted !== state.mode) {
        setMode(wanted, { remember: false });
      } else {
        syncModeButtons();
        renderPane(state.mode === 'site' ? panes.full : panes.translated);
      }

      if (!state.expanded && !previewCard.parentElement.classList.contains('side-by-side')) {
        previewCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
  };
}
