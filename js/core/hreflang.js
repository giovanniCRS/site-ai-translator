// Tag hreflang: dicono ai motori di ricerca quale pagina è la versione di quale lingua.
// Ogni pagina elenca tutte le sue versioni (se stessa compresa) e un "x-default" che punta alla lingua originale.
// Il blocco ha dei commenti-marcatori: si rigenera a ogni esportazione senza duplicarsi.

const MARKER = 'st-hreflang';
const escapeAttr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// Toglie il blocco da una pagina (prima di tradurla o di riscriverlo con l'elenco lingue aggiornato)
export function stripHreflang(source) {
  return source.replace(new RegExp(`<!-- ${MARKER} -->[\\s\\S]*?<!-- /${MARKER} -->\\n?`, 'g'), '');
}

// "en/servizi/index.html" -> "https://miosito.it/en/servizi/": le index si indirizzano con la cartella
export function pageUrl(siteUrl, path) {
  const clean = path.replace(/(^|\/)index\.(html?|php)$/i, '$1');
  return `${siteUrl}/${clean.split('/').map(encodeURIComponent).join('/')}`;
}

/**
 * Scrive il blocco hreflang prima di </head>.
 *
 * @param {string} source
 * @param {Array<{ code: string, path: string }>} alternates  versioni della pagina (se stessa inclusa)
 * @param {string} siteUrl  es. "https://miosito.it"
 * @param {string|null} defaultPath  pagina da usare come x-default (di solito la lingua originale)
 * @returns {{ text: string, status: 'injected'|'single'|'no-head'|'partial' }}
 */
export function injectHreflang(source, alternates, siteUrl, defaultPath) {
  if (alternates.length < 2) return { text: source, status: 'single' };
  if (!/<html[\s>]|<!doctype/i.test(source)) return { text: source, status: 'partial' };

  const close = source.search(/<\/head\s*>/i);
  if (close === -1) return { text: source, status: 'no-head' };

  const lines = alternates.map((a) => `<link rel="alternate" hreflang="${escapeAttr(a.code)}" href="${escapeAttr(pageUrl(siteUrl, a.path))}">`);
  if (defaultPath) lines.push(`<link rel="alternate" hreflang="x-default" href="${escapeAttr(pageUrl(siteUrl, defaultPath))}">`);

  const block = [`<!-- ${MARKER} -->`, ...lines, `<!-- /${MARKER} -->`, ''].join('\n');
  return { text: source.slice(0, close) + block + source.slice(close), status: 'injected' };
}
