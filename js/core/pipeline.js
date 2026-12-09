import { TRANSLATABLE_EXTS } from '../config/constants.js';
import { OutputArchive } from '../io/zip-io.js';
import { getExt } from '../utils/text.js';
import { normalizePrefix } from '../utils/url.js';
import { nativeName, resolveLangCode } from '../config/languages.js';
import { MANIFEST_PATH, createManifest, languageDirs, serializeManifest, withLanguage } from './manifest.js';
import { loadProject } from './project-layout.js';
import { ensurePlacement } from './placement.js';
import { SWITCHER_CONFIG_PATH, SWITCHER_JS_PATH, buildConfigJs, injectSwitcher, isPageFile, loadSwitcherSource, normalizeSwitcherSettings, stripSwitcher } from './switcher.js';
import { injectHreflang, stripHreflang } from './hreflang.js';
import { formatResumeTime, parseRateLimit } from '../services/groq-client.js';
import { loadFlagData } from './flags.js';
import { translateCode } from './code-translator.js';
import { translateHtml } from './html-translator.js';

// Entry in memoria per un file di testo già tradotto (usata dall'anteprima)
const textEntry = (relPath, text) => ({
  relPath,
  getText: async () => text,
  getBlob: async () => new Blob([text]),
});

// Stessa entry con un altro percorso (usata per l'anteprima del progetto completo)
const reroot = (entry, relPath) => ({ ...entry, relPath });

// Errore leggibile al posto della risposta grezza di Groq
function friendlyError(err) {
  const msg = String(err?.message || err);
  if (/HTTP 429/.test(msg)) {
    const info = parseRateLimit(null, msg);
    const what = info.window === 'day' ? `${info.resource === 'requests' ? 'le richieste' : 'i token'} di oggi` : 'il limite di utilizzo';
    const model = info.model ? ` per "${info.model}"` : '';
    const when = info.waitSec ? ` Groq dice che si libera ${formatResumeTime(Date.now() + info.waitSec * 1000)}.` : '';
    return `Hai finito ${what}${model}: Groq continua a rifiutare le richieste, anche dopo le attese.${when} Riprova più tardi o cambia modello nelle impostazioni.`;
  }
  if (/HTTP 401|HTTP 403/.test(msg)) return 'Groq non accetta la chiave API: controlla che sia giusta e attiva.';
  if (/HTTP 413/.test(msg)) return 'Il blocco di testo era troppo grande per il modello.';
  if (/HTTP 5\d\d/.test(msg)) return 'Groq ha avuto un problema temporaneo.';
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'Non riesco a raggiungere Groq: controlla la connessione.';
  return msg;
}

const TRANSLATION_SPAN = 70; // % della barra globale riservata alla fase di traduzione
const TRANSLATION_START = 15;

/**
 * Pipeline completa: analisi -> traduzione -> esportazione.
 *
 * @param {object} params
 * @param {Array}  params.selectedFiles   file selezionati ({ file, relPath })
 * @param {object} params.options         { apiKey, model, targetLang, langPrefix, wrapInPrefix, sourceLang?, manifest?, outputMode?: 'folders'|'full', switcher? ({ desktop, mobile, adapt, mode?: 'corners'|'custom', prompt?, placement? }: angolo del bottone per computer e telefono, adattamento allo stile, oppure posizione descritta a parole), siteUrl? (indirizzo online del sito: abilita i tag hreflang) }
 * @param {object} params.client          client Groq
 * @param {object} params.logger          logger (info/dim/warn/error/success/node)
 * @param {object} params.progress        progresso ({ update })
 * @param {object} [params.control]       controllo pausa/termina (run-control); se assente non si può interrompere
 * @param {Array}  [params.carriedLanguageEntries]  cartelle lingua prodotte da una traduzione precedente nella stessa sessione:
 *          si aggiungono a quelle lette dal progetto, così aggiungendo una lingua le precedenti non spariscono dallo ZIP
 * @returns {Promise<{ blob: Blob|null, files: Array, cancelled: boolean, manifest: object|null, stats: { translated: number, copied: number, failed: number } }>}
 *          se l'utente termina, cancelled è true e blob/files sono vuoti
 *          files: entry del sito tradotto ({ relPath, getText, getBlob }) senza cartella prefisso, per l'anteprima
 *          site: solo in modalità completa, { files, dirs } = il progetto esattamente come finisce nello ZIP (con selettore),
 *                per provarlo nell'anteprima "Sito intero"; altrimenti null
 */
export async function runTranslation({ selectedFiles, options, client: rawClient, logger, progress, control = null, carriedLanguageEntries = [] }) {
  const { apiKey, model, targetLang, langPrefix, wrapInPrefix, sourceLang, manifest: existingManifest, outputMode = 'folders', siteUrl = '' } = options;
  let switcherSettings = normalizeSwitcherSettings(options.switcher);

  // Ogni chiamata API passa dal checkpoint (pausa) e porta il segnale di annullamento
  const client = control
    ? {
        ...rawClient,
        chat: async (messages, opts) => {
          await control.checkpoint();
          return rawClient.chat(messages, { ...opts, signal: control.signal });
        },
      }
    : rawClient;

  // ---------- Fase 1: Scanner ----------
  const status = (text) => logger.status?.(text);
  const t0 = Date.now();
  logger.node('Fase 1 di 3 · Analisi del progetto');
  logger.info(`Leggo tutti i file e separo quelli da tradurre (HTML, JS, PHP) da quelli che si copiano così come sono. Modello scelto: ${model}.`);
  status('Analizzo il progetto…');
  progress.update({ percent: 5, stage: 'scanner', label: 'Analisi file in corso...', subPercent: 0, subLabel: 'Preparazione' });

  const loaded = await loadProject(selectedFiles, logger);
  const { entries, ignored } = loaded;

  // Cartelle lingua già presenti: quelle lette dal progetto + quelle prodotte prima, in questa sessione
  const loadedPaths = new Set(loaded.languageEntries.map((e) => e.relPath));
  const languageEntries = [...loaded.languageEntries, ...carriedLanguageEntries.filter((e) => !loadedPaths.has(e.relPath))];
  if (existingManifest) {
    const present = existingManifest.languages.map((l) => l.code.toUpperCase()).join(', ') || 'nessuna';
    logger.info(`Progetto multilingua (lingue presenti: ${present}): traduco dal sito originale, ${ignored} file di traduzioni e configurazione ignorati.`);
  }

  const toTranslate = [];
  const toCopy = [];
  for (const entry of entries) {
    const ext = getExt(entry.relPath);
    if (TRANSLATABLE_EXTS.has(ext)) toTranslate.push({ ...entry, ext });
    else toCopy.push(entry);
  }

  const countOf = (...exts) => toTranslate.filter((f) => exts.includes(f.ext)).length;
  const kinds = [
    [countOf('.html', '.htm'), 'pagine HTML'],
    [countOf('.js'), 'file JS'],
    [countOf('.php'), 'file PHP'],
  ].filter(([n]) => n > 0).map(([n, name]) => `${n} ${name}`).join(', ');
  logger.success(`Analisi conclusa: ${toTranslate.length} file da tradurre${kinds ? ` (${kinds})` : ''} e ${toCopy.length} da copiare senza modifiche (immagini, CSS, font, ecc.).`);
  progress.update({
    percent: 15,
    stage: 'scanner',
    label: `Trovati ${toTranslate.length} file da tradurre`,
    subPercent: 100,
    subLabel: 'Scansione completata',
  });

  // ---------- Fase 2: Translator ----------
  logger.node(`Fase 2 di 3 · Traduzione in ${targetLang}`);
  logger.info('Ogni pagina viene divisa in piccoli gruppi di testi, che mando a Groq uno alla volta. Tag, link e codice restano uguali: cambio solo i testi che vede il visitatore.');

  const normalizedPrefix = normalizePrefix(langPrefix);
  const outRoot = wrapInPrefix && normalizedPrefix !== '/' ? normalizedPrefix.slice(1) : '';
  const archive = new OutputArchive(outRoot);
  if (outRoot) logger.info(`I file verranno inseriti nella cartella "${outRoot}" dello ZIP.`);

  // Progetto completo: sito originale + cartelle lingua + selettore. Richiede una cartella per lingua.
  const full = outputMode === 'full' && Boolean(outRoot);
  if (outputMode === 'full' && !outRoot) logger.warn('Il progetto completo richiede una cartella per lingua: esporto solo la cartella tradotta.');
  const switcherSource = full ? await loadSwitcherSource() : null;
  if (full && switcherSettings.mode === 'custom' && switcherSettings.prompt) {
    status('Cerco il punto giusto per il bottone delle lingue…');
    switcherSettings = await ensurePlacement(switcherSettings, entries, { client, apiKey, model, logger });
  }
  const injection = { injected: 0, missing: [], partials: [], hreflang: 0, noHead: [] };

  // Elenco lingue del progetto (con la nuova lingua): serve solo se ogni lingua ha la sua cartella
  let manifest = null;
  if (outRoot) {
    const code = resolveLangCode(targetLang, normalizedPrefix);
    const base = existingManifest ?? createManifest(sourceLang ?? { code: 'it', name: 'Italiano' });
    if (base.languages.some((l) => l.code === code)) {
      logger.warn(`La lingua ${code.toUpperCase()} è già presente: la sua cartella viene rigenerata.`);
    }
    manifest = withLanguage(base, { code, name: nativeName(code, targetLang), prefix: normalizedPrefix });

    // Lingue dell'elenco (non quella nuova) senza la loro cartella: nello ZIP non ci saranno e il selettore le mostrerebbe lo stesso
    if (full) {
      const missing = base.languages.filter((l) => l.code !== code && !languageEntries.some((e) => e.relPath.startsWith(l.prefix.replace(/^\/+/, ''))));
      if (missing.length) {
        const names = missing.map((l) => `${l.code.toUpperCase()} (${l.prefix})`).join(', ');
        logger.warn(`Le cartelle ${names} non sono in questo progetto: non saranno nello ZIP. Estrailo sopra il sito che le contiene già, oppure carica la cartella completa del sito.`);
      }
    }
    if (full) {
      manifest = { ...manifest, switcher: switcherSettings };
      if (siteUrl) manifest = { ...manifest, siteUrl };
      else delete manifest.siteUrl; // senza indirizzo non si scrivono hreflang e non si ricorda quello vecchio
    }
  }

  // Percorsi di tutte le pagine del progetto finale: gli hreflang puntano solo a versioni che esistono davvero
  const pagePaths = new Set();
  if (full && siteUrl) {
    for (const entry of entries) {
      if (!isPageFile(getExt(entry.relPath))) continue;
      pagePaths.add(entry.relPath);
      pagePaths.add(outRoot + entry.relPath);
    }
    for (const entry of languageEntries) {
      if (!entry.relPath.startsWith(outRoot) && isPageFile(getExt(entry.relPath))) pagePaths.add(entry.relPath);
    }
  }
  const langDirs = manifest ? manifest.languages.map((l) => ({ code: l.code, dir: l.prefix.replace(/^\/+/, '') })) : [];
  const allLangs = manifest ? [{ code: manifest.sourceLanguage.code, dir: '' }, ...langDirs] : [];

  // Tag hreflang per una pagina: tutte le sue versioni nelle altre lingue (se esistono) + x-default
  const withHreflang = (pathFromRoot, ext, text) => {
    if (!full || !isPageFile(ext)) return text;
    const clean = stripHreflang(text);
    if (!siteUrl) return clean;

    const own = langDirs.filter((l) => pathFromRoot.startsWith(l.dir)).sort((a, b) => b.dir.length - a.dir.length)[0];
    const inner = own ? pathFromRoot.slice(own.dir.length) : pathFromRoot;
    const alternates = allLangs
      .map((l) => ({ code: l.code, path: l.dir + inner }))
      .filter((a) => pagePaths.has(a.path));
    const result = injectHreflang(clean, alternates, siteUrl, pagePaths.has(inner) ? inner : null);

    if (result.status === 'injected') injection.hreflang++;
    if (result.status === 'no-head') injection.noHead.push(pathFromRoot);
    return result.text;
  };

  // Inserisce il selettore in una pagina (solo HTML/PHP, solo in modalità completa)
  const withSwitcher = (pathFromRoot, ext, text) => {
    if (!full || !isPageFile(ext)) return text;
    const result = injectSwitcher(text, pathFromRoot);
    if (result.status === 'injected') injection.injected++;
    if (result.status === 'no-body') injection.missing.push(pathFromRoot);
    if (result.partial) injection.partials.push(pathFromRoot);
    return result.text;
  };

  // Copia in memoria dello ZIP completo, per l'anteprima "Sito intero"
  const siteFiles = full ? [] : null;
  const siteAdd = (relPath, textOrEntry) => {
    if (!siteFiles) return;
    siteFiles.push(typeof textOrEntry === 'string' ? textEntry(relPath, textOrEntry) : reroot(textOrEntry, relPath));
  };

  const total = Math.max(toTranslate.length, 1);
  const stats = { translated: 0, copied: toCopy.length, failed: 0 };
  const outputFiles = [];

  let cancelled = false;

  for (let idx = 0; idx < toTranslate.length; idx++) {
    const file = toTranslate[idx];

    try {
      await control?.checkpoint();
    } catch {
      cancelled = true;
      break;
    }

    const label = `Traduzione (${idx + 1}/${toTranslate.length}): ${file.relPath}`;

    const kind = file.ext === '.js' ? 'Script' : file.ext === '.php' ? 'File PHP' : 'Pagina';
    const startedAt = Date.now();
    logger.info(`${kind} ${idx + 1} di ${toTranslate.length}: ${file.relPath}`);
    status(`Traduco ${file.relPath} (${idx + 1} di ${toTranslate.length})`);
    progress.update({
      percent: TRANSLATION_START + Math.round((idx / total) * TRANSLATION_SPAN),
      stage: 'translator',
      label,
      subPercent: 0,
      subLabel: 'Lettura file...',
    });

    const onSubProgress = (step, steps) => {
      const fraction = step / Math.max(steps, 1);
      progress.update({
        percent: TRANSLATION_START + Math.round(((idx + fraction) / total) * TRANSLATION_SPAN),
        stage: 'translator',
        label,
        subPercent: Math.round(fraction * 100),
        subLabel: `Parte ${step} di ${steps}`,
      });
    };

    try {
      const content = isPageFile(file.ext) ? stripHreflang(stripSwitcher(await file.getText())) : await file.getText();
      const ctx = { client, apiKey, model, targetLang, langPrefix, logger, onSubProgress };

      const translated = file.ext === '.html' || file.ext === '.htm'
        ? await translateHtml(content, file.relPath, ctx)
        : await translateCode(content, file.ext, file.relPath, ctx);

      const finalText = withSwitcher(outRoot + file.relPath, file.ext, withHreflang(outRoot + file.relPath, file.ext, translated));
      archive.add(file.relPath, finalText);
      siteAdd(outRoot + file.relPath, finalText);
      outputFiles.push(textEntry(file.relPath, translated)); // l'anteprima mostra la pagina senza selettore
      stats.translated++;
      logger.success(`Tradotto: ${file.relPath} (${Math.max(1, Math.round((Date.now() - startedAt) / 1000))} s).`);
    } catch (err) {
      if (control?.isCancelled) {
        cancelled = true;
        break;
      }
      stats.failed++;
      logger.error(`${file.relPath}: non sono riuscito a tradurlo. ${friendlyError(err)} Nello ZIP metto il file originale.`);
      archive.add(file.relPath, await file.getBlob()); // fallback: copia l'originale
      siteAdd(outRoot + file.relPath, file);
      outputFiles.push(file);
    }
  }

  // Terminata dall'utente: si scarta tutto, nessun archivio
  if (cancelled) {
    status('');
    logger.warn('Traduzione annullata: nessun file viene prodotto.');
    return { blob: null, files: [], stats, cancelled: true, manifest: null, site: null };
  }

  // ---------- Fase 3: Saver ----------
  logger.node('Fase 3 di 3 · Esportazione');
  const steps = [];
  if (toCopy.length) steps.push(`copio i ${toCopy.length} file che non si traducono`);
  if (full) steps.push('ricostruisco il sito originale con il selettore delle lingue');
  steps.push('preparo lo ZIP');
  logger.info(`Ora ${steps.join(', ')}.`);
  status('Preparo lo ZIP…');
  progress.update({ percent: 90, stage: 'saver', label: 'Compressione archivio ZIP...', subPercent: 50, subLabel: 'Aggiunta asset...' });

  for (const asset of toCopy) {
    archive.add(asset.relPath, await asset.getBlob());
    siteAdd(outRoot + asset.relPath, asset);
    outputFiles.push(asset);
  }

  // Elenco lingue del progetto: salvato nello ZIP
  if (manifest) {
    archive.addAtRoot(MANIFEST_PATH, serializeManifest(manifest));
    siteAdd(MANIFEST_PATH, serializeManifest(manifest));
  }

  // Progetto completo: originale con selettore, cartelle delle altre lingue e file del selettore
  if (full) {
    progress.update({ percent: 94, stage: 'saver', label: 'Ricostruzione del progetto completo...', subPercent: 70, subLabel: 'Sito originale e selettore lingue' });

    for (const entry of entries) {
      const ext = getExt(entry.relPath);
      if (isPageFile(ext)) {
        const text = withSwitcher(entry.relPath, ext, withHreflang(entry.relPath, ext, await entry.getText()));
        archive.addAtRoot(entry.relPath, text);
        siteAdd(entry.relPath, text);
      } else {
        archive.addAtRoot(entry.relPath, await entry.getBlob());
        siteAdd(entry.relPath, entry);
      }
    }

    // Cartelle di lingue già presenti (tranne quella appena rigenerata): restano come sono, con il selettore se mancava
    for (const entry of languageEntries) {
      if (entry.relPath.startsWith(outRoot)) continue;
      const ext = getExt(entry.relPath);
      if (isPageFile(ext)) {
        const text = withSwitcher(entry.relPath, ext, withHreflang(entry.relPath, ext, await entry.getText()));
        archive.addAtRoot(entry.relPath, text);
        siteAdd(entry.relPath, text);
      } else {
        archive.addAtRoot(entry.relPath, await entry.getBlob());
        siteAdd(entry.relPath, entry);
      }
    }

    let flags = {};
    if (switcherSettings.look === 'flags') {
      const codes = [manifest.sourceLanguage.code, ...manifest.languages.map((l) => l.code)];
      const loaded = await loadFlagData(codes);
      flags = loaded.flags;
      if (loaded.missing.length > 0) logger.warn(`Nessuna bandiera per ${loaded.missing.map((c) => c.toUpperCase()).join(', ')}: nel selettore queste lingue mostrano il globo.`);
    }
    const configJs = buildConfigJs(manifest, switcherSettings, flags);
    archive.addAtRoot(SWITCHER_JS_PATH, switcherSource);
    archive.addAtRoot(SWITCHER_CONFIG_PATH, configJs);
    siteAdd(SWITCHER_JS_PATH, switcherSource);
    siteAdd(SWITCHER_CONFIG_PATH, configJs);

    logger.info(`Selettore lingue inserito in ${injection.injected} pagine.`);
    if (siteUrl) {
      logger.info(`Tag hreflang scritti in ${injection.hreflang} pagine (indirizzo del sito: ${siteUrl}).`);
      if (injection.noHead.length) {
        const shown = injection.noHead.slice(0, 5).join(', ');
        logger.warn(`Senza </head>, quindi senza hreflang (${injection.noHead.length}): ${shown}${injection.noHead.length > 5 ? '…' : ''}`);
      }
    }
    if (injection.missing.length) {
      const shown = injection.missing.slice(0, 5).join(', ');
      logger.warn(`Senza </body>, quindi senza selettore (${injection.missing.length}): ${shown}${injection.missing.length > 5 ? '…' : ''}`);
    }
    if (injection.partials.length) {
      logger.warn(`Frammenti inclusi da altre pagine (${injection.partials.join(', ')}): il selettore punta a /${SWITCHER_JS_PATH}, quindi richiede il sito alla radice del dominio.`);
    }
  }

  const blob = await archive.generate();
  status('');
  logger.success(`ZIP pronto (${(blob.size / 1024 / 1024 >= 1 ? `${(blob.size / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(blob.size / 1024))} KB`)}) in ${Math.max(1, Math.round((Date.now() - t0) / 1000))} s: ${stats.translated} tradotti, ${stats.failed} con errori.`);
  const site = siteFiles && manifest ? { files: siteFiles, dirs: languageDirs(manifest) } : null;
  return { blob, files: outputFiles, stats, cancelled, manifest, site };
}
