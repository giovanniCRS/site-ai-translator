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
const MAX_PAGE_OVERRIDES = 60;
const MAX_PAGE_GROUPS = 6;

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

// Restituisce { breakpoint, desktop, mobile, pages? } oppure null se non c'è nulla di valido.
// "pages" contiene le pagine che hanno bisogno di una posizione diversa da quella della pagina iniziale:
// { "privacy.html": { desktop, mobile } }, con il percorso relativo alla radice del sito.
export function normalizePlacement(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const bp = Number(raw.breakpoint);
  const result = {
    breakpoint: Number.isFinite(bp) && bp >= 400 && bp <= 1100 ? Math.round(bp) : DEFAULT_BREAKPOINT,
    desktop: normalizeSpec(raw.desktop, 'desktop'),
    mobile: normalizeSpec(raw.mobile, 'mobile'),
  };
  if (raw.pages && typeof raw.pages === 'object') {
    const pages = {};
    for (const [path, spec] of Object.entries(raw.pages).slice(0, MAX_PAGE_OVERRIDES)) {
      if (typeof path !== 'string' || !path || path.length > 200 || !spec || typeof spec !== 'object') continue;
      pages[path] = { desktop: normalizeSpec(spec.desktop, 'desktop'), mobile: normalizeSpec(spec.mobile, 'mobile') };
    }
    if (Object.keys(pages).length > 0) result.pages = pages;
  }
  return result;
}

// Descrizione leggibile, una riga per dispositivo
export function describePlacement(placement) {
  const line = (name, spec) => spec.selector
    ? `${name}: ${WHERE_TEXT[spec.where]} ${spec.selector}${spec.display === 'full' ? '' : spec.display === 'code' ? ' (solo sigla della lingua)' : ' (solo icona)'}`
    : `${name}: ${CORNER_TEXT[spec.corner]}`;
  const lines = [line('Computer', placement.desktop), line('Telefono', placement.mobile)];
  const own = Object.keys(placement.pages || {});
  if (own.length > 0) {
    const names = own.length > 3 ? `${own.slice(0, 3).join(', ')} e altre ${own.length - 3}` : own.join(', ');
    lines.push(`${own.length === 1 ? 'Una pagina ha' : `${own.length} pagine hanno`} una posizione su misura perché lì manca l'elemento scelto: ${names}`);
  }
  return lines;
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
- Never invent selectors. If nothing fits, use a corner.
- NEVER cover anything. The user message lists which screen corners are already occupied by content at each width. A floating corner button must go in a corner that is free; if the corner you would like is occupied, put the button next to the element instead ("before"/"after") or choose a free corner. Never choose a position where the button would sit on top of a link, logo, text or another button.
- The same request applies to every page of the site, but pages can differ. Follow the user's intent, not the exact element: if they say "to the left of the burger menu" and a page has no burger menu, put the button where it would be natural and free on that page (for example at the end of the header, next to the navigation), without covering what is there.`;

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

const CORNER_ORDER = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];

function occupiedLines(probes) {
  const lines = [];
  for (const [device, label] of [['desktop', 'Computer'], ['mobile', 'Telefono']]) {
    const occupied = probes[device]?.occupied;
    if (!occupied) continue;
    const parts = CORNER_ORDER.map((c) => (occupied[c]?.length ? `${CORNER_TEXT[c]}: ${occupied[c].join(', ')}` : null)).filter(Boolean);
    lines.push(`${label}: ${parts.length ? parts.join(' · ') : 'tutti gli angoli sono liberi'}`);
  }
  return lines.join('\n') || 'non misurati';
}

function requestMessage(text, page, probes, extra = '') {
  return `Richiesta dell'utente:\n"""\n${text}\n"""\n\n${extra}Elementi misurati nella pagina ${page}:\n${outlineText(probes.desktop.items, probes.mobile.items)}\n\nAngoli dello schermo già occupati da contenuti:\n${occupiedLines(probes)}`;
}

async function openProbes(html) {
  const probes = {};
  try {
    probes.desktop = await openProbe(html, PROBE_WIDTHS.desktop);
    probes.mobile = await openProbe(html, PROBE_WIDTHS.mobile);
    return probes;
  } catch (err) {
    probes.desktop?.close();
    probes.mobile?.close();
    throw err;
  }
}

const closeProbes = (probes) => { probes.desktop?.close(); probes.mobile?.close(); };

// Chiede al modello una posizione e la controlla sulla pagina misurata: l'elemento scelto deve esistere ed essere visibile,
// un angolo scelto non deve essere occupato. Se qualcosa non va riprova una volta; poi ripiega su un angolo libero.
async function askForPlacement({ messages, probes, breakpoint, client, apiKey, model, logger, where }) {
  let placement = null;
  let note = '';
  let problems = [];

  for (let attempt = 1; attempt <= 2; attempt++) {
    const answer = await client.chat(messages, { apiKey, model });
    const raw = parseAnswer(answer);
    note = typeof raw.note === 'string' ? raw.note.trim().slice(0, 240) : '';
    const candidate = normalizePlacement({ ...raw, breakpoint });

    problems = [];
    for (const device of ['desktop', 'mobile']) {
      const spec = candidate[device];
      if (spec.selector) {
        const result = await probes[device].check(spec.selector);
        if (result.count < 1) problems.push(`${device}: il selettore ${spec.selector} non trova nessun elemento`);
        else if (!result.visible) problems.push(`${device}: l'elemento ${spec.selector} non è visibile a ${PROBE_WIDTHS[device]}px`);
      } else {
        const busy = probes[device].occupied?.[spec.corner];
        if (busy?.length) problems.push(`${device}: l'angolo ${spec.corner} è occupato (${busy.join(', ')}), il bottone si sovrapporrebbe`);
      }
    }

    placement = candidate;
    if (problems.length === 0) break;
    if (attempt === 1) {
      messages.push({ role: 'assistant', content: answer });
      messages.push({ role: 'user', content: `These choices do not work:\n- ${problems.join('\n- ')}\nChoose again (elements visible at that width, or a corner that is free) and reply with ONLY the JSON.` });
    }
  }

  for (const device of ['desktop', 'mobile']) {
    const spec = placement[device];
    const bad = problems.filter((p) => p.startsWith(device));
    if (bad.length === 0) continue;
    const occupied = probes[device].occupied;
    if (spec.selector) {
      // L'elemento non è utilizzabile: un angolo libero, se c'è
      const free = [spec.corner, ...CORNER_ORDER].find((c) => !occupied?.[c]?.length) || spec.corner;
      logger.warn(`${where}${device === 'desktop' ? 'Computer' : 'Telefono'}: l'elemento scelto dal modello non è utilizzabile, uso l'angolo ${CORNER_TEXT[free]}.`);
      placement[device] = { corner: free };
    } else {
      const free = CORNER_ORDER.find((c) => !occupied?.[c]?.length);
      if (free) placement[device] = { corner: free };
      else logger.warn(`${where}${device === 'desktop' ? 'Computer' : 'Telefono'}: tutti gli angoli hanno qualcosa sotto; il bottone si sposterà da solo per non coprirlo.`);
    }
  }
  return { placement, note };
}

// Impronta della struttura di una pagina (i primi elementi): pagine con la stessa intestazione si misurano una volta sola
function chromeSignature(doc) {
  const nodes = [...(doc.body?.querySelectorAll('*') || [])].slice(0, 60);
  return hash(nodes.map((n) => `${n.tagName}.${[...n.classList].join('.')}`).join('|'));
}

// Le altre pagine: dove l'elemento scelto per la pagina iniziale manca (es. il menu burger non c'è in "Privacy") il bottone
// non deve finire in un angolo a caso. Si misura la pagina e si chiede al modello una posizione adatta.
async function adaptOtherPages({ placement, prompt, source, homePage, client, apiKey, model, logger, breakpoint }) {
  const others = source.pages.filter((p) => p !== homePage && ['.html', '.htm', '.php'].includes(getExt(p))).slice(0, 80);
  const groups = new Map();
  for (const path of others) {
    let doc;
    try { doc = new DOMParser().parseFromString(await source.getPageText(path), 'text/html'); } catch { continue; }
    const missing = {};
    for (const device of ['desktop', 'mobile']) {
      const spec = placement[device];
      missing[device] = Boolean(spec.selector) && !doc.querySelector(spec.selector);
    }
    if (!missing.desktop && !missing.mobile) continue;
    const key = `${chromeSignature(doc)}|${missing.desktop ? 1 : 0}${missing.mobile ? 1 : 0}`;
    if (!groups.has(key)) groups.set(key, { pages: [], missing });
    groups.get(key).pages.push(path);
  }
  const result = { pages: {}, adapted: 0, skipped: 0 };
  if (groups.size === 0) return result;

  const sorted = [...groups.values()].sort((a, b) => b.pages.length - a.pages.length);
  const total = sorted.reduce((n, g) => n + g.pages.length, 0);
  logger.info(`In ${total} pagine manca l'elemento scelto per la pagina iniziale (per esempio ${sorted[0].pages[0]}). Le misuro, così il bottone non finisce sopra a qualcosa.`);

  for (const group of sorted.slice(0, MAX_PAGE_GROUPS)) {
    const rep = group.pages[0];
    let probes = null;
    try {
      const html = plain((await source.buildPage(rep)).html);
      probes = await openProbes(html);
      const home = describePlacement(placement).join('; ');
      const extra = `This is ANOTHER page of the same site (${rep}). On the home page the choice was: ${home}. `
        + `On this page the element(s) used there are missing${group.missing.desktop && group.missing.mobile ? '' : group.missing.desktop ? ' at desktop width' : ' at mobile width'}. `
        + 'Keep the user\'s intent and choose a free, sensible position for this page, without covering anything.\n\n';
      const messages = [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: requestMessage(prompt, rep, probes, extra) },
      ];
      const { placement: chosen } = await askForPlacement({ messages, probes, breakpoint, client, apiKey, model, logger, where: `Pagina ${rep} · ` });
      const merged = {
        desktop: group.missing.desktop ? chosen.desktop : placement.desktop,
        mobile: group.missing.mobile ? chosen.mobile : placement.mobile,
      };
      for (const path of group.pages) result.pages[path] = merged;
      result.adapted += group.pages.length;
      const names = group.pages.length > 2 ? `${group.pages.slice(0, 2).join(', ')} e altre ${group.pages.length - 2}` : group.pages.join(', ');
      logger.success(`Posizione per ${names}: ${describePlacement(merged).join(' · ')}`);
    } catch (err) {
      result.skipped += group.pages.length;
      logger.warn(`Pagina ${rep}: non sono riuscito a misurarla (${err.message}). Il bottone controllerà da solo di non coprire niente.`);
    } finally {
      if (probes) closeProbes(probes);
    }
  }
  result.skipped += sorted.slice(MAX_PAGE_GROUPS).reduce((n, g) => n + g.pages.length, 0);
  return result;
}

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

  const probes = await openProbes(html);
  try {
    logger.info(`Trovati ${probes.desktop.items.length} elementi in alto a ${PROBE_WIDTHS.desktop}px e ${probes.mobile.items.length} a ${PROBE_WIDTHS.mobile}px. Chiedo al modello dove mettere il bottone.`);
    if (probes.desktop.items.length + probes.mobile.items.length === 0) throw new Error('Non ho trovato menu o pulsanti nella pagina iniziale.');

    const breakpoint = await detectBreakpoint(entries, html);
    const messages = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: requestMessage(text, page, probes) },
    ];
    const { placement, note } = await askForPlacement({ messages, probes, breakpoint, client, apiKey, model, logger, where: '' });

    // Le altre pagine possono non avere l'elemento scelto: ognuna avrà la sua posizione
    const adapt = await adaptOtherPages({ placement, prompt: text, source, homePage: page, client, apiKey, model, logger, breakpoint });
    if (Object.keys(adapt.pages).length > 0) placement.pages = adapt.pages;

    // Quanto è coperto il sito: pagine con l'elemento + pagine con una posizione su misura
    const coverage = {};
    const pages = source.pages.filter((p) => ['.html', '.htm', '.php'].includes(getExt(p))).slice(0, 80);
    for (const device of ['desktop', 'mobile']) {
      const spec = placement[device];
      if (!spec.selector) continue;
      let found = 0;
      for (const path of pages) {
        try {
          const doc = new DOMParser().parseFromString(await source.getPageText(path), 'text/html');
          if (doc.querySelector(spec.selector)) found++;
        } catch { /* pagina non leggibile: conta come assente */ }
      }
      coverage[device] = { found, total: pages.length, adapted: adapt.adapted, skipped: adapt.skipped };
    }

    const lines = describePlacement(placement);

    return { placement, lines, note, coverage, signature: await placementSignature(entries) };
  } finally {
    closeProbes(probes);
  }
}

// Avviso sulle pagine che non hanno l'elemento scelto: quelle misurate hanno una posizione su misura, per le altre il bottone si sposta da solo
export function logCoverage(logger, device, c) {
  const name = device === 'desktop' ? 'Computer' : 'Telefono';
  const left = c.total - c.found - c.adapted;
  if (c.found >= c.total) return;
  if (left <= 0) logger.info(`${name}: l'elemento scelto c'è in ${c.found} pagine su ${c.total}; per le altre ho scelto una posizione adatta.`);
  else logger.warn(`${name}: l'elemento scelto c'è in ${c.found} pagine su ${c.total}. Per ${left} pagine non ho una posizione su misura: lì il bottone sta in un angolo e si sposta da solo se coprirebbe qualcosa.`);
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
    for (const [device, c] of Object.entries(result.coverage)) logCoverage(logger, device, c);
    return { ...settings, placement: result.placement, resolvedFor: settings.prompt, signature: result.signature };
  } catch (err) {
    logger.warn(`Non sono riuscito a trovare la posizione che hai descritto (${err.message}). Metto il bottone negli angoli scelti; puoi riprovare con "Prova la posizione".`);
    const { placement, resolvedFor, signature: _s, ...rest } = settings;
    return rest;
  }
}
