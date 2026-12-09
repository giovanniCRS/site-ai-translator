import { toWorkingEntries } from '../io/file-source.js';
import { MANIFEST_DIR, MANIFEST_PATH, languageDirs, parseManifest } from './manifest.js';

/**
 * Legge il progetto e separa il sito originale da ciò che l'app ha già prodotto.
 * Se trova _translator/config.json (progetto già multilingua), le cartelle delle lingue e la cartella
 * _translator non fanno parte del sito da tradurre: restano fuori da riepilogo, anteprima e traduzione.
 *
 * @returns {Promise<{ entries: Array, languageEntries: Array, manifest: object|null, ignored: number }>}
 *          languageEntries: file delle cartelle lingua già presenti (servono per rigenerare il progetto completo)
 */
export async function loadProject(selectedFiles, logger) {
  const all = await toWorkingEntries(selectedFiles, logger);

  const manifestEntry = all.find((e) => e.relPath === MANIFEST_PATH);
  const manifest = manifestEntry ? parseManifest(await manifestEntry.getText()) : null;

  if (manifestEntry && !manifest) {
    logger.warn(`${MANIFEST_PATH} non è valido: lo ignoro e tratto il progetto come non tradotto.`);
  }

  const dirs = manifest ? languageDirs(manifest) : [];
  const inLanguageDir = (e) => dirs.some((dir) => e.relPath.startsWith(dir));
  const entries = all.filter((e) => !e.relPath.startsWith(MANIFEST_DIR) && !inLanguageDir(e));
  const languageEntries = all.filter(inLanguageDir);

  return { entries, languageEntries, manifest, ignored: all.length - entries.length, all };
}
