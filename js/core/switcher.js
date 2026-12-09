// Selettore lingue dentro le pagine del sito: file da esportare, inserimento nelle pagine e configurazione.

import { MAX_PROMPT_LENGTH, normalizePlacement } from './placement.js';

export const SWITCHER_DIR = '_translator/';
export const SWITCHER_JS_PATH = `${SWITCHER_DIR}switcher.js`;
export const SWITCHER_CONFIG_PATH = `${SWITCHER_DIR}config.js`;

const MARKER = 'st-switcher';
const PAGE_EXTS = new Set(['.html', '.htm', '.php']);

let cachedSource = null;

// Il selettore è un normale file del progetto (js/assets/lang-switcher.js): lo si legge una volta sola
export async function loadSwitcherSource() {
  if (!cachedSource) {
    const response = await fetch(new URL('../assets/lang-switcher.js', import.meta.url));
    if (!response.ok) throw new Error(`Impossibile leggere il selettore lingue (${response.status})`);
    cachedSource = await response.text();
  }
  return cachedSource;
}

export const isPageFile = (ext) => PAGE_EXTS.has(ext);

// Aspetto del bottone: nome intero (Italiano), codice (IT) o bandiera + codice
export const SWITCHER_LOOKS = ['names', 'codes', 'flags'];

export const SWITCHER_POSITIONS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const DEFAULT_POSITIONS = { desktop: 'top-right', mobile: 'bottom-right' };

// Impostazioni del bottone: un angolo per i computer, uno per i telefoni, e se adattarsi allo stile del sito.
// In modalità "custom" la posizione l'ha descritta l'utente a parole (prompt) e il modello l'ha tradotta in una placement
// (elemento del sito accanto a cui mettere il bottone). resolvedFor e signature dicono per quale testo e per quale sito
// la placement è stata calcolata: se uno dei due cambia, va rifatta.
// Accetta anche il vecchio formato { position: 'auto' | angolo } dei progetti già esportati.
export function normalizeSwitcherSettings(raw) {
  const valid = (v) => SWITCHER_POSITIONS.includes(v);
  const legacy = valid(raw?.position) ? raw.position : null;
  const settings = {
    desktop: valid(raw?.desktop) ? raw.desktop : legacy ?? DEFAULT_POSITIONS.desktop,
    mobile: valid(raw?.mobile) ? raw.mobile : legacy ?? DEFAULT_POSITIONS.mobile,
    adapt: raw?.adapt !== false,
    look: SWITCHER_LOOKS.includes(raw?.look) ? raw.look : 'names',
    mode: raw?.mode === 'custom' ? 'custom' : 'corners',
  };
  if (settings.mode === 'custom') {
    settings.prompt = String(raw.prompt ?? '').trim().slice(0, MAX_PROMPT_LENGTH);
    const placement = normalizePlacement(raw.placement);
    if (placement) {
      settings.placement = placement;
      settings.resolvedFor = String(raw.resolvedFor ?? '');
      settings.signature = String(raw.signature ?? '');
    }
  }
  return settings;
}

// Configurazione letta dal selettore. Un file .js (non .json) si carica anche da file://
export function buildConfigJs(manifest, settings, flags = {}) {
  const { desktop, mobile, adapt, look, mode, placement } = normalizeSwitcherSettings(settings);
  const config = {
    sourceLanguage: manifest.sourceLanguage,
    languages: manifest.languages,
    positions: { desktop, mobile },
    adapt,
    look,
  };
  if (look === 'flags' && Object.keys(flags).length > 0) config.flags = flags;
  if (mode === 'custom' && placement) config.placement = placement;
  const json = JSON.stringify(config, null, 2).replace(/</g, '\\u003c');
  return `/* Generato da SiteTranslator: elenco lingue per il selettore. */\nwindow.__ST_CONFIG__ = ${json};\n`;
}

// Toglie il blocco del selettore da una pagina. Serve prima di tradurre un sito che l'ha già ricevuto:
// il blocco ha il percorso relativo della pagina originale e, copiato in una cartella lingua, punterebbe nel posto sbagliato.
export function stripSwitcher(source) {
  return source.replace(new RegExp(`<!-- ${MARKER} -->[\\s\\S]*?<!-- /${MARKER} -->\\n?`, 'g'), '');
}

/**
 * Inserisce i due script del selettore prima dell'ultimo </body>, senza toccare il resto del file.
 * relPath è il percorso dalla radice del sito (comprese le cartelle lingua): serve a calcolare il percorso relativo.
 * Una pagina completa usa percorsi relativi; un frammento incluso da altre pagine (es. footer.php) non può
 * saperlo, quindi usa la radice del dominio.
 *
 * @returns {{ text: string, status: 'injected'|'present'|'no-body', partial: boolean }}
 */
export function injectSwitcher(source, relPath) {
  if (source.includes(MARKER)) return { text: source, status: 'present', partial: false };

  const matches = [...source.matchAll(/<\/body\s*>/gi)];
  if (matches.length === 0) return { text: source, status: 'no-body', partial: false };

  const partial = !/<html[\s>]|<!doctype/i.test(source);
  const depth = relPath.split('/').length - 1;
  const base = partial ? '/' : '../'.repeat(depth);

  const snippet = [
    `<!-- ${MARKER} -->`,
    `<script src="${base}${SWITCHER_CONFIG_PATH}"></script>`,
    `<script src="${base}${SWITCHER_JS_PATH}"></script>`,
    `<!-- /${MARKER} -->`,
    '',
  ].join('\n');

  const at = matches[matches.length - 1].index;
  return { text: source.slice(0, at) + snippet + source.slice(at), status: 'injected', partial };
}
