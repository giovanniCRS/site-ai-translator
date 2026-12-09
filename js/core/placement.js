// Posizione personalizzata del selettore lingue: l'utente la descrive a parole ("a sinistra del menu burger"),
// l'app misura la pagina iniziale del sito (placement-probe.js) e chiede al modello di scegliere dove metterlo.
//
// Il risultato è una "placement": per computer e telefono, o un angolo fisso oppure un elemento del sito
// (selettore CSS) accanto al quale il bottone si inserisce, con un angolo di riserva se l'elemento non c'è.

import { createPreviewSource } from './preview-source.js';
import { openProbe } from './placement-probe.js';
import { getExt } from '../utils/text.js';

export const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
export const PLACEMENT_WHERE = ['before', 'after', 'prepend', 'append'];
export const PLACEMENT_DISPLAY = ['full', 'code', 'icon'];
export const PROBE_WIDTHS = { desktop: 1280, mobile: 390 };
export const MAX_PROMPT_LENGTH = 600;

const DEFAULT_BREAKPOINT = 640;
const DEFAULT_CORNERS = { desktop: 'top-right', mobile: 'bottom-right' };
const MAX_LINES = 70;

const CORNER_TEXT = {
  'top-left': 'in alto a sinistra',
  'top-right': 'in alto a destra',
  'bottom-left': 'in basso a sinistra',
  'bottom-right': 'in basso a destra',
};
const WHERE_TEXT = {
  before: 'subito prima di',
  after: 'subito dopo',
  prepend: 'dentro, all\'inizio di',
  append: 'dentro, in fondo a',
};

// ---------- Forma dei dati ----------

function validSelector(value) {
  if (typeof value !== 'string') return false;
  const s = value.trim();
  if (!s || s.length > 300 || /[<>{};]/.test(s)) return false;
  try {
    document.createDocumentFragment().querySelector(s);
    return true;
  } catch {
    return false;
  }
}

// Una posizione per un dispositivo: { corner } oppure { selector, where, display, corner }
export function normalizeSpec(raw, device) {
  const corner = CORNERS.includes(raw?.corner) ? raw.corner : DEFAULT_CORNERS[device];
  if (!validSelector(raw?.selector)) return { corner };
  return {
    selector: raw.selector.trim(),
    where: PLACEMENT_WHERE.includes(raw.where) ? raw.where : 'before',
    display: PLACEMENT_DISPLAY.includes(raw.display) ? raw.display : 'full',
    corner,
  };
}

// Restituisce { breakpoint, desktop, mobile } oppure null se non c'è nulla di valido
export function normalizePlacement(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const bp = Number(raw.breakpoint);
  return {
    breakpoint: Number.isFinite(bp) && bp >= 400 && bp <= 1100 ? Math.round(bp) : DEFAULT_BREAKPOINT,
    desktop: normalizeSpec(raw.desktop, 'desktop'),
    mobile: normalizeSpec(raw.mobile, 'mobile'),
  };
}

// Descrizione leggibile, una riga per dispositivo
export function describePlacement(placement) {
  const line = (name, spec) => spec.selector
    ? `${name}: ${WHERE_TEXT[spec.where]} ${spec.selector}${spec.display === 'full' ? '' : spec.display === 'code' ? ' (solo sigla della lingua)' : ' (solo icona)'}`
    : `${name}: ${CORNER_TEXT[spec.corner]}`;
  return [line('Computer', placement.desktop), line('Telefono', placement.mobile)];
}

// ---------- Cosa cambia nel sito ----------

const SWITCHER_BLOCK = /<!-- st-switcher -->[\s\S]*?<!-- \/st-switcher -->\n?/g;
const HREFLANG_BLOCK = /<!-- st-hreflang -->[\s\S]*?<!-- \/st-hreflang -->\n?/g;
const plain = (html) => html.replace(SWITCHER_BLOCK, '').replace(HREFLANG_BLOCK, '');

const hash = (text) => {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};

// Impronta del sito (pagine e dimensioni): se cambia, una posizione già calcolata va rifatta
export async function placementSignature(entries) {
  const pages = entries.filter((e) => ['.html', '.htm'].includes(getExt(e.relPath))).sort((a, b) => a.relPath.localeCompare(b.relPath));
  const parts = [];
  for (const entry of pages.slice(0, 40)) parts.push(`${entry.relPath}:${plain(await entry.getText()).length}`);
  return hash(parts.join('|'));
}

// Larghezza sotto cui il sito passa alla versione per telefono: la più usata nelle sue media query
async function detectBreakpoint(entries, pageHtml) {
  const counts = new Map();
  const scan = (css) => {
    for (const m of css.matchAll(/@media[^{]*?\(\s*(max|min)-width\s*:\s*(\d{3,4})(px|em)\s*\)/gi)) {
      let value = Number(m[2]) * (m[3].toLowerCase() === 'em' ? 16 : 1);
      if (m[1].toLowerCase() === 'min') value -= 1;
      if (value >= 480 && value <= 1100) counts.set(value, (counts.get(value) || 0) + 1);
    }
  };
  for (const entry of entries.filter((e) => getExt(e.relPath) === '.css').slice(0, 20)) {
    const text = await entry.getText();
    scan(text.slice(0, 400000));
  }
  for (const m of pageHtml.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) scan(m[1]);
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
  return best ? best[0] : DEFAULT_BREAKPOINT;
}

// ---------- Domanda al modello ----------

const SYSTEM_PROMPT = `You decide where to put a small language-switcher button on a website.
You receive the user's request (in Italian) and a list of elements measured on the home page, at desktop width (${PROBE_WIDTHS.desktop}px) and at mobile width (${PROBE_WIDTHS.mobile}px).
Reply with ONLY a JSON object, no markdown:
{"desktop": SPEC, "mobile": SPEC, "note": "one short sentence in Italian saying what you chose"}
SPEC is either
  {"corner": "top-left|top-right|bottom-left|bottom-right"}   -> a floating button fixed in that corner of the screen, or
  {"selector": "<a selector copied from the list>", "where": "before|after|prepend|append", "display": "full|code|icon", "corner": "<fallback corner>"}
Rules:
- "before"/"after" put the button right before/after the element, as its sibling (the page is left-to-right: "a sinistra di X" = before X, "a destra di X" = after X). "prepend"/"append" put it inside the element, as first/last child.
- Copy selectors EXACTLY from the list. Choose an element that is visible at that width (desktop column for "desktop", mobile column for "mobile"). A burger/hamburger/toggle button usually exists only at mobile width.
- If the user names an element (burger menu, logo, navigation, a link, the header...), find the matching element from its tag, text, class names and position. If the user describes only one device, use a sensible corner for the other: top-right for desktop, bottom-right for mobile. If the user says "sia desktop che mobile" or similar, give the same intent for both widths, using the element visible at each width.
- "display": "code" (language code only, e.g. EN) or "icon" next to small controls such as a burger or icon buttons, or when space is tight; "full" (language name) when there is room, for example in a desktop navigation bar.
- "corner" in an element SPEC is where the button goes if the element is missing on some page.
- Never invent selectors. If nothing fits, use a corner.`;

function lineFor(item, d, m) {
  const fmt = (x) => (x ? (x.v ? `${x.r.x},${x.r.y},${x.r.w}x${x.r.h}` : 'nascosto') : '-');
  return `${item.s} | ${item.t} | ${item.x || ''} | ${fmt(d)} | ${fmt(m)}`;
}

function outlineText(desktopItems, mobileItems) {
  const merged = new Map();
  for (const it of desktopItems) merged.set(it.s, { item: it, d: it, m: null });
  for (const it of mobileItems) {
    const entry = merged.get(it.s);
    if (entry) entry.m = it;
    else merged.set(it.s, { item: it, d: null, m: it });
  }
  // Prima gli elementi visibili da qualche parte, in ordine di posizione
  const rows = [...merged.values()].sort((a, b) => {
    const va = (a.d?.v || a.m?.v) ? 0 : 1;
    const vb = (b.d?.v || b.m?.v) ? 0 : 1;
    return va - vb || (a.d || a.m).r.y - (b.d || b.m).r.y || (a.d || a.m).r.x - (b.d || b.m).r.x;
  }).slice(0, MAX_LINES);
  const head = 'selettore | tag | testo | computer (x,y,larghezzaxaltezza) | telefono';
  return [head, ...rows.map((r) => lineFor(r.item, r.d, r.m))].join('\n');
}

function parseAnswer(text) {
  const match = String(text).match(/\{[\s\S]*\}/);
  if (!match) throw new Error('La risposta del modello non contiene una posizione.');
  const raw = JSON.parse(match[0]);
  if (!raw || typeof raw !== 'object') throw new Error('La risposta del modello non è valida.');
  return raw;
}

// ---------- Procedura completa ----------

/**
 * @param {object} p
 * @param {string} p.prompt        cosa ha scritto l'utente
 * @param {Array}  p.entries       file del sito originale ({ relPath, getText, getBlob })
 * @param {object} p.client        client Groq
 * @param {string} p.apiKey
 * @param {string} p.model
 * @param {object} p.logger
 * @returns {Promise<{ placement: object, lines: string[], note: string, coverage: object, signature: string }>}
 */
export async function resolvePlacement({ prompt, entries, client, apiKey, model, logger }) {
  const text = String(prompt || '').trim().slice(0, MAX_PROMPT_LENGTH);
  if (!text) throw new Error('Scrivi dove vuoi il bottone.');

  const source = createPreviewSource(entries, { root: null });
  const page = source.defaultPage;
  if (!page) throw new Error('Nel progetto non ci sono pagine HTML da misurare.');

  logger.info(`Posizione del selettore: misuro la pagina ${page} a ${PROBE_WIDTHS.desktop}px (computer) e ${PROBE_WIDTHS.mobile}px (telefono).`);
  const html = plain((await source.buildPage(page)).html); // senza un eventuale selettore di una versione precedente

  const probes = {};
  try {
    probes.desktop = await openProbe(html, PROBE_WIDTHS.desktop);
    probes.mobile = await openProbe(html, PROBE_WIDTHS.mobile);

    logger.info(`Trovati ${probes.desktop.items.length} elementi in alto a ${PROBE_WIDTHS.desktop}px e ${probes.mobile.items.length} a ${PROBE_WIDTHS.mobile}px. Chiedo al modello dove mettere il bottone.`);
    if (probes.desktop.items.length + probes.mobile.items.length === 0) throw new Error('Non ho trovato menu o pulsanti nella pagina iniziale.');

    const messages = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: `Richiesta dell'utente:\n"""\n${text}\n"""\n\nElementi misurati nella pagina ${page}:\n${outlineText(probes.desktop.items, probes.mobile.items)}` },
    ];

    let placement = null;
    let note = '';
    let problems = [];

    for (let attempt = 1; attempt <= 2; attempt++) {
      const answer = await client.chat(messages, { apiKey, model });
      const raw = parseAnswer(answer);
      note = typeof raw.note === 'string' ? raw.note.trim().slice(0, 240) : '';
      const candidate = normalizePlacement({ ...raw, breakpoint: await detectBreakpoint(entries, html) });

      // Ogni selettore scelto deve esistere ed essere visibile alla larghezza giusta
      problems = [];
      for (const device of ['desktop', 'mobile']) {
        const spec = candidate[device];
        if (!spec.selector) continue;
        const result = await probes[device].check(spec.selector);
        if (result.count < 1) problems.push(`${device}: il selettore ${spec.selector} non trova nessun elemento`);
        else if (!result.visible) problems.push(`${device}: l'elemento ${spec.selector} non è visibile a ${PROBE_WIDTHS[device]}px`);
      }

      placement = candidate;
      if (problems.length === 0) break;
      if (attempt === 1) {
        messages.push({ role: 'assistant', content: answer });
        messages.push({ role: 'user', content: `These choices do not work:\n- ${problems.join('\n- ')}\nChoose again from the list (elements visible at that width) and reply with ONLY the JSON.` });
      }
    }

    // Scelte che non funzionano: si usa l'angolo di riserva e lo si dice
    for (const device of ['desktop', 'mobile']) {
      const spec = placement[device];
      if (spec.selector && problems.some((p) => p.startsWith(device))) {
        logger.warn(`${device === 'desktop' ? 'Computer' : 'Telefono'}: l'elemento scelto dal modello non è utilizzabile, uso l'angolo ${CORNER_TEXT[spec.corner]}.`);
        placement[device] = { corner: spec.corner };
      }
    }

    // Lo stesso elemento esiste anche nelle altre pagine?
    const coverage = {};
    const pages = entries.filter((e) => ['.html', '.htm'].includes(getExt(e.relPath))).slice(0, 80);
    for (const device of ['desktop', 'mobile']) {
      const spec = placement[device];
      if (!spec.selector) continue;
      let found = 0;
      for (const entry of pages) {
        try {
          const doc = new DOMParser().parseFromString(await entry.getText(), 'text/html');
          if (doc.querySelector(spec.selector)) found++;
        } catch { /* pagina non leggibile: conta come assente */ }
      }
      coverage[device] = { found, total: pages.length };
    }

    return {
      placement,
      lines: describePlacement(placement),
      note,
      coverage,
      signature: await placementSignature(entries),
    };
  } finally {
    probes.desktop?.close();
    probes.mobile?.close();
  }
}

// Per la traduzione: se la posizione è già stata calcolata (pulsante "Prova") per questo testo e questo sito la si riusa,
// altrimenti si calcola ora. Se non riesce si torna agli angoli e si avvisa, senza fermare la traduzione.
export async function ensurePlacement(settings, entries, { client, apiKey, model, logger }) {
  const signature = await placementSignature(entries);
  if (settings.placement && settings.resolvedFor === settings.prompt && settings.signature === signature) {
    logger.info(`Posizione del selettore: riuso quella già scelta per la tua descrizione. ${describePlacement(settings.placement).join(' · ')}`);
    return settings;
  }

  try {
    const result = await resolvePlacement({ prompt: settings.prompt, entries, client, apiKey, model, logger });
    logger.success(`Posizione del selettore scelta. ${result.lines.join(' · ')}${result.note ? ` — ${result.note}` : ''}`);
    for (const [device, c] of Object.entries(result.coverage)) {
      if (c.found < c.total) logger.warn(`${device === 'desktop' ? 'Computer' : 'Telefono'}: l'elemento scelto c'è in ${c.found} pagine su ${c.total}. Nelle altre il bottone sta nell'angolo di riserva.`);
    }
    return { ...settings, placement: result.placement, resolvedFor: settings.prompt, signature: result.signature };
  } catch (err) {
    logger.warn(`Non sono riuscito a trovare la posizione che hai descritto (${err.message}). Metto il bottone negli angoli scelti; puoi riprovare con "Prova la posizione".`);
    const { placement, resolvedFor, signature: _s, ...rest } = settings;
    return rest;
  }
}
