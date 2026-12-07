// Entry point: costruisce i servizi e collega UI e pipeline.

import { createPreviewSource } from './core/preview-source.js';
import { summarizeProject } from './core/project-summary.js';
import { runTranslation } from './core/pipeline.js';
import { createRunControl } from './core/run-control.js';
import { createGroqClient } from './services/groq-client.js';
import { storage } from './services/storage.js';
import { initConsoleDock } from './ui/console-dock.js';
import { initDropzone } from './ui/dropzone.js';
import { els } from './ui/dom.js';
import { createDownloadButton } from './ui/download-button.js';
import { initLanguagePanel } from './ui/language-panel.js';
import { initOutputPanel } from './ui/output-panel.js';
import { createLayoutController } from './ui/layout-controller.js';
import { createLogger } from './ui/logger.js';
import { createProgress } from './ui/progress.js';
import { createPreviewPanel } from './ui/preview-panel.js';
import { createProjectSummary } from './ui/project-summary.js';
import { initSettingsPanel } from './ui/settings-panel.js';
import { initSidebarDrawer } from './ui/sidebar-drawer.js';
import { createTimer, formatDuration } from './ui/timer.js';
import { initThemeToggle } from './ui/theme-toggle.js';
import { normalizePrefix } from './utils/url.js';

const logger = createLogger(els);
const progress = createProgress(els);
const client = createGroqClient({ logger });
const download = createDownloadButton(els.downloadBtn);
const projectSummary = createProjectSummary(els);
const preview = createPreviewPanel(els, { logger });

initThemeToggle(els.themeBtn);
const drawer = initSidebarDrawer(els);
const layout = createLayoutController(els, { drawer });
const timer = createTimer({ valueEl: els.timerValue, labelEl: els.timerLabel });
const language = initLanguagePanel(els);
const output = initOutputPanel(els, { onModeChange: (mode) => language.setForceWrap(mode === 'full') });
const settings = initSettingsPanel(els, { client, logger });
initConsoleDock(els, logger);

let selectedFiles = [];
let manifest = null; // elenco lingue del progetto (se già multilingua o dopo una traduzione)
let projectLabel = '';
let carriedLanguageEntries = []; // cartelle lingua prodotte in questa sessione: nel run successivo restano nello ZIP

initDropzone(els, {
  async onSelect(files, label) {
    if (files.length === 0) return;

    try {
      const summary = await summarizeProject(files);
      selectedFiles = files;
      projectLabel = label;
      carriedLanguageEntries = [];
      els.startBtn.disabled = false;
      download.hide();
      els.addLangBtn.hidden = true;
      progress.reset();
      timer.reset();
      manifest = summary.manifest;
      language.setManifest(manifest);
      output.applyManifest(manifest);
      logger.info(`Caricato "${label}" (${summary.total} file: ${summary.html} HTML, ${summary.js} JS, ${summary.php} PHP, ${summary.assets} asset).`);

      // Sito originale ricaricato dopo averlo già tradotto: l'elenco lingue ripartirebbe da zero
      const known = summary.manifest ? [] : storage.getProjectLanguages(label);
      if (known.length > 0) {
        logger.warn(`"${label}" risulta già tradotto in ${known.map((c) => c.toUpperCase()).join(', ')}, ma qui non ci sono le sue cartelle: il selettore elencherebbe solo la nuova lingua. Per tenerle tutte carica la cartella completa del sito (con _translator/), non l'originale.`);
      }

      // Prima si chiude la sidebar, poi riquadri e anteprima prendono il nuovo posto
      await layout.enterProjectMode(() => {
        projectSummary.show(label, summary);
        preview.setOriginal(createPreviewSource(summary.entries));
      });

      if (summary.html + summary.js + summary.php === 0) {
        logger.warn('Nessun file traducibile (HTML, JS, PHP) trovato: verrà copiato tutto senza modifiche.');
      }
    } catch (err) {
      logger.error(`Impossibile leggere "${label}": ${err.message}`);
    }
  },
});

let control = null;

function setRunning(running) {
  els.startBtn.hidden = running;
  if (running) els.addLangBtn.hidden = true;
  els.runControls.hidden = !running;
  els.pauseBtn.disabled = false;
  els.stopBtn.disabled = false;
  els.pauseBtn.setAttribute('aria-pressed', 'false');
  els.pauseLabel.textContent = 'Pausa';
}

els.pauseBtn.addEventListener('click', () => {
  if (!control) return;
  if (control.isPaused) control.resume();
  else control.pause();
});

els.stopBtn.addEventListener('click', () => {
  if (!control) return;
  logger.warn('Terminazione richiesta: interrompo le richieste in corso.');
  els.pauseBtn.disabled = true;
  els.stopBtn.disabled = true;
  control.cancel();
});

els.addLangBtn.addEventListener('click', () => {
  if (!manifest) return;
  language.setManifest(manifest);
  language.suggestNext(manifest.languages.map((l) => l.code));

  els.addLangBtn.hidden = true;
  download.hide();
  progress.reset('Pronto per un\'altra lingua');
  timer.reset();
  els.startBtn.disabled = false;

  drawer.expand();
  els.langPreset.focus();
});

els.startBtn.addEventListener('click', async () => {
  const apiKey = settings.getApiKey();

  if (!apiKey) {
    logger.error('Inserisci prima la tua Groq API Key nelle impostazioni (icona ingranaggio).');
    settings.openAdvanced();
    return;
  }
  if (selectedFiles.length === 0) return;

  const outputConfig = output.getConfig();
  if (outputConfig.siteUrlInvalid) {
    logger.error('L\'indirizzo del sito non è valido: scrivilo per intero (es. https://www.miosito.it) oppure lascia il campo vuoto.');
    drawer.expand();
    output.focusSiteUrl();
    return;
  }

  if (manifest?.switcher && outputConfig.outputMode === 'folders') {
    logger.warn('Il progetto ha già il selettore lingue: con "Solo la cartella tradotta" la nuova lingua non lo avrà. Scegli "Progetto completo" se serve.');
  }

  const options = { apiKey, model: settings.getModel(), ...language.getConfig(), ...outputConfig, manifest };

  control = createRunControl({
    onPauseChange(paused) {
      if (control?.isCancelled) return; // la pausa è stata sciolta dalla terminazione
      els.pauseBtn.setAttribute('aria-pressed', String(paused));
      els.pauseLabel.textContent = paused ? 'Riprendi' : 'Pausa';
      progress.setPaused(paused);
      if (paused) {
        timer.pause();
        logger.info('Pausa: concludo la richiesta in corso, poi mi fermo. Il timer è fermo.');
      } else {
        timer.resume();
        logger.info('Ripresa della traduzione.');
      }
    },
  });

  download.hide();
  setRunning(true);
  progress.start();
  timer.start();

  try {
    const { blob, files, stats, cancelled, manifest: updated, site } = await runTranslation({
      selectedFiles, options, client, logger, progress, control, carriedLanguageEntries,
    });

    if (cancelled) {
      const elapsed = timer.stop('Annullata dopo');
      progress.halt('Traduzione annullata', 'Nessun file prodotto');
      logger.warn(`Traduzione annullata dopo ${formatDuration(elapsed)}.`);
      return;
    }

    download.show(blob, options.targetLang);
    progress.complete(
      'Traduzione completata!',
      `${stats.translated} tradotti · ${stats.copied} copiati · ${stats.failed} errori`
    );
    const elapsed = timer.stop('Tempo totale');
    logger.success(`Archivio ZIP pronto per il download! Tempo totale: ${formatDuration(elapsed)}.`);

    preview.setTranslated(createPreviewSource(files, { prefix: normalizePrefix(options.langPrefix) }), {
      site: site && { source: createPreviewSource(site.files, { root: '', host: true }), dirs: site.dirs },
    });
    if (site) logger.info('Anteprima: con "Sito intero" provi il progetto completo e il selettore delle lingue, come sarà online.');

    // Con una cartella per lingua si può aggiungere un'altra lingua partendo da qui
    if (updated) {
      manifest = updated;
      if (site) {
        carriedLanguageEntries = site.files.filter((e) => site.dirs.some((dir) => e.relPath.startsWith(dir)));
        storage.rememberProjectLanguages(projectLabel, updated.languages.map((l) => l.code));
      }
      els.addLangBtn.hidden = false;
      logger.info(options.outputMode === 'full'
        ? 'Lo ZIP contiene il progetto completo: estrailo nella cartella del sito (anche sopra la versione precedente).'
        : 'Lo ZIP contiene la nuova cartella e _translator/config.json aggiornato: estrailo nella cartella del sito.');
    }
  } catch (err) {
    const elapsed = timer.stop('Interrotto dopo');
    logger.error(`Errore fatale dopo ${formatDuration(elapsed)}: ${err.message}`);
  } finally {
    control = null;
    setRunning(false);
    els.startBtn.disabled = false;
  }
});
