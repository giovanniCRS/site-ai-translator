/*
 * SiteTranslator - selettore delle lingue.
 * File generato dall'app: viene sovrascritto a ogni esportazione, non modificarlo a mano.
 * Legge l'elenco lingue da config.js (window.__ST_CONFIG__) e porta alla stessa pagina nell'altra lingua.
 * Non usa fetch: funziona anche aprendo le pagine da file:// e in qualsiasi sottocartella dell'hosting.
 * Posizione: un angolo per i computer e uno per i telefoni (config.positions).
 * Stile: legge colori, font e raggi della pagina e si veste come il sito (config.adapt, attivo di default).
 * Posizione di lettura: cambiando lingua si resta allo stesso punto della pagina (stesso elemento, stessa altezza).
 */
(function () {
  'use strict';

  var cfg = window.__ST_CONFIG__;
  if (!cfg || !cfg.sourceLanguage || !cfg.languages || !cfg.languages.length) return;
  if (window.__ST_SWITCHER_LOADED__) return;
  window.__ST_SWITCHER_LOADED__ = true;

  // In anteprima l'app fornisce radice, pagina corrente e navigazione (__ST_HOST__); sul sito vero si ricavano dall'URL
  var host = window.__ST_HOST__ || null;
  var script = document.currentScript;

  function siteRoot() {
    if (host && host.root) return host.root;
    var src = script && script.src;
    if (!src) {
      var all = document.getElementsByTagName('script');
      for (var i = all.length - 1; i >= 0; i--) {
        if (/_translator\/switcher\.js/.test(all[i].src)) { src = all[i].src; break; }
      }
    }
    return src ? new URL('../', src).href : location.origin + '/';
  }

  var root = siteRoot();

  // Elenco: lingua originale (cartella radice) + una cartella per ogni traduzione
  var languages = [{ code: cfg.sourceLanguage.code, name: cfg.sourceLanguage.name, dir: '' }].concat(
    cfg.languages.map(function (l) { return { code: l.code, name: l.name, dir: String(l.prefix).replace(/^\/+/, '') }; })
  );

  // Percorso della pagina rispetto alla radice del sito, es. "en/servizi/index.html"
  function currentRelPath() {
    if (host && typeof host.page === 'string') return host.page;
    var rootPath = new URL(root).pathname;
    var path = location.pathname;
    return path.indexOf(rootPath) === 0 ? path.slice(rootPath.length) : path.replace(/^\/+/, '');
  }

  var rel = currentRelPath();
  var current = languages[0];
  var inner = rel;
  languages.slice(1).forEach(function (l) {
    if (l.dir && rel.indexOf(l.dir) === 0 && l.dir.length > (current.dir || '').length) {
      current = l;
      inner = rel.slice(l.dir.length);
    }
  });

  function targetPath(lang) {
    var path = lang.dir + inner;
    // Da file:// una cartella non apre il suo index.html: lo indichiamo noi
    if (location.protocol === 'file:' && (path === '' || /\/$/.test(path))) path += 'index.html';
    return path;
  }

  function targetUrl(lang) {
    return root + targetPath(lang) + location.search + location.hash;
  }

  // ---------- Interfaccia (Shadow DOM: il CSS del sito non la tocca, e viceversa) ----------
  var holder = document.createElement('div');
  holder.setAttribute('data-st-switcher', '');
  var shadow = holder.attachShadow({ mode: 'open' });

  var css = [
    ':host{all:initial}',
    '.wrap{position:fixed;z-index:2147483000;display:flex;gap:6px;font:14px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--r-trigger:999px;--r-panel:14px;--r-option:9px;--shadow:rgba(0,0,0,.28);',
    '--bg:#fff;--fg:#1d1b2e;--line:rgba(30,20,60,.16);--hover:#f1eefc;--acc:#6f5ed3}',
    '@media (prefers-color-scheme:dark){.wrap{--bg:#25222f;--fg:#ece9fa;--line:rgba(255,255,255,.18);--hover:#332e46;--acc:#a99bef}}',
    '.top-right{top:max(16px,env(safe-area-inset-top));right:max(16px,env(safe-area-inset-right));flex-direction:column;align-items:flex-end}',
    '.top-left{top:max(16px,env(safe-area-inset-top));left:max(16px,env(safe-area-inset-left));flex-direction:column;align-items:flex-start}',
    '.bottom-right{bottom:max(16px,env(safe-area-inset-bottom));right:max(16px,env(safe-area-inset-right));flex-direction:column-reverse;align-items:flex-end}',
    '.bottom-left{bottom:max(16px,env(safe-area-inset-bottom));left:max(16px,env(safe-area-inset-left));flex-direction:column-reverse;align-items:flex-start}',
    '.inline{position:relative;z-index:auto;display:inline-flex;flex-direction:column;align-items:flex-start;vertical-align:middle}',
    '.inline .trigger{box-shadow:none;padding:6px 10px;white-space:nowrap}',
    '.inline.d-icon .trigger{padding:7px}.d-icon .label,.d-icon .chev{display:none}.d-icon.d-codes .label{display:inline}',
    '.inline .list{position:fixed;z-index:2147483000}',
    '.trigger{display:inline-flex;align-items:center;gap:8px;padding:8px 12px;border-radius:var(--r-trigger);border:1px solid var(--line);',
    'background:var(--bg);color:var(--fg);font:inherit;font-weight:600;cursor:pointer;box-shadow:0 4px 18px var(--shadow)}',
    '.trigger:hover{background:var(--hover)}',
    '.trigger:focus-visible,.opt:focus-visible{outline:2px solid var(--acc);outline-offset:2px}',
    '.chev{transition:transform .15s}.open .chev{transform:rotate(180deg)}',
    '.list{margin:0;padding:6px;list-style:none;min-width:190px;max-height:min(60vh,360px);overflow:auto;border-radius:var(--r-panel);',
    'border:1px solid var(--line);background:var(--bg);box-shadow:0 10px 32px var(--shadow)}',
    '.list[hidden]{display:none}',
    '.opt{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:8px 10px;border-radius:var(--r-option);color:var(--fg);text-decoration:none}',
    '.opt:hover{background:var(--hover)}',
    '.opt[aria-selected=true]{color:var(--acc);font-weight:700}',
    '.code{font-size:12px;opacity:.65;text-transform:uppercase}',
    '.flag{width:18px;height:18px;border-radius:50%;flex:none;display:block}',
    '.opt .name{display:inline-flex;align-items:center;gap:10px}.opt .name .flag{width:20px;height:20px}',
    '.d-codes .opt .code{opacity:1;font-weight:700;order:-1;min-width:2.2em;text-transform:uppercase}.d-codes .opt{justify-content:flex-start}'
  ].join('');

  var style = document.createElement('style');
  style.textContent = css;

  var wrap = document.createElement('div');
  wrap.className = 'wrap';

  var trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-label', 'Lingua del sito: ' + current.name);
  // Aspetto: "names" (Italiano), "codes" (IT), "flags" (bandiera + IT). Senza bandiera per una lingua si usa il globo.
  var look = cfg.look === 'codes' || cfg.look === 'flags' ? cfg.look : 'names';
  var flagData = look === 'flags' && cfg.flags ? cfg.flags : {};
  function flagFor(lang) {
    if (!flagData[lang.code]) return null;
    var img = document.createElement('img');
    img.className = 'flag';
    img.alt = '';
    img.src = flagData[lang.code];
    return img;
  }
  function baseText(lang) { return look === 'names' ? lang.name : lang.code.toUpperCase(); }
  var globe = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19"/><path d="M12 2.5a14 14 0 0 1 3.8 9.5A14 14 0 0 1 12 21.5 14 14 0 0 1 8.2 12 14 14 0 0 1 12 2.5Z"/></svg>';
  var lead = flagFor(current);
  if (lead) trigger.appendChild(lead);
  else if (look !== 'codes') trigger.insertAdjacentHTML('beforeend', globe);
  var label = document.createElement('span');
  label.className = 'label';
  label.textContent = baseText(current);
  trigger.appendChild(label);
  trigger.insertAdjacentHTML('beforeend',
    '<svg class="chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>');

  var list = document.createElement('div');
  list.className = 'list';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Scegli la lingua');
  list.hidden = true;

  var options = languages.map(function (lang) {
    var a = document.createElement('a');
    a.className = 'opt';
    a.setAttribute('role', 'option');
    a.setAttribute('aria-selected', String(lang === current));
    a.setAttribute('lang', lang.code);
    a.href = targetUrl(lang);
    var name = document.createElement('span');
    name.className = 'name';
    var flag = flagFor(lang);
    if (flag) name.appendChild(flag);
    else if (look === 'flags') { // lingua senza bandiera: uno spazio uguale tiene allineati i nomi
      var gap = document.createElement('span');
      gap.style.cssText = 'width:20px;height:20px;flex:none';
      name.appendChild(gap);
    }
    name.appendChild(document.createTextNode(lang.name));
    var code = document.createElement('span');
    code.className = 'code';
    code.textContent = lang.code;
    a.appendChild(name);
    a.appendChild(code);

    a.addEventListener('click', function (e) {
      if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) saveScroll(lang);
      if (host && typeof host.navigate === 'function') {
        e.preventDefault();
        host.navigate(targetPath(lang));
      }
    });
    list.appendChild(a);
    return a;
  });

  wrap.appendChild(trigger);
  wrap.appendChild(list);
  shadow.appendChild(style);
  shadow.appendChild(wrap);

  // ---------- Posizione ----------
  // Di base un angolo fisso, uno per i computer e uno per i telefoni. Con una posizione personalizzata (cfg.placement)
  // il bottone si inserisce accanto a un elemento del sito (es. il menu burger); se l'elemento non c'è o non si vede
  // a quella larghezza, si usa l'angolo di riserva.
  var CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
  var placement = cfg.placement || null;
  var breakpoint = placement && placement.breakpoint ? placement.breakpoint : 640;
  var narrow = window.matchMedia ? window.matchMedia('(max-width: ' + breakpoint + 'px)') : { matches: false };
  var inlineNow = false;

  // Una pagina può avere una posizione tutta sua (es. "privacy" non ha il menu burger della pagina iniziale)
  function specFor(device) {
    if (!placement) return null;
    var pages = placement.pages;
    if (pages) {
      var keys = [inner, inner + '.html', inner.replace(/\/$/, '') + '/index.html', inner === '' ? 'index.html' : null];
      for (var i = 0; i < keys.length; i++) {
        var own = keys[i] !== null && Object.prototype.hasOwnProperty.call(pages, keys[i]) ? pages[keys[i]] : null;
        if (own && own[device]) return own[device];
      }
    }
    return placement[device] || null;
  }

  function cornerFor(device) {
    var spec = specFor(device);
    var chosen = spec && spec.corner || cfg.positions && cfg.positions[device];
    if (CORNERS.indexOf(chosen) === -1) chosen = CORNERS.indexOf(cfg.position) !== -1 ? cfg.position : null; // vecchie configurazioni
    return chosen || (device === 'mobile' ? 'bottom-right' : 'top-right');
  }

  function usable(el) {
    var r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.right <= 0 || r.left >= window.innerWidth) return false;
    var cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }

  // L'elemento trovato si ricorda: dopo averlo messo nel contenitore un selettore come "header > button" non lo troverebbe più
  var anchorCache = { selector: null, el: null };

  function anchorFor(spec) {
    if (!spec || !spec.selector) return null;
    if (anchorCache.selector === spec.selector && anchorCache.el && document.documentElement.contains(anchorCache.el) && usable(anchorCache.el)) return anchorCache.el;
    try {
      var el = document.querySelector(spec.selector);
      if (!el || holder.contains(el) || !usable(el)) return null;
      anchorCache = { selector: spec.selector, el: el };
      return el;
    } catch (e) { return null; }
  }

  // In un layout flex o grid (tipico di un'intestazione) un fratello in più cambia la distribuzione dello spazio e il bottone
  // può finire lontano dall'elemento. In quel caso i due si mettono in un contenitore che occupa il posto dell'elemento.
  var group = null;

  function unwrapGroup() {
    if (!group) return;
    var parent = group.parentNode;
    if (parent) {
      while (group.firstChild) {
        var node = group.firstChild;
        if (node === holder) group.removeChild(node);
        else parent.insertBefore(node, group);
      }
      parent.removeChild(group);
    }
    group = null;
  }

  function nextToEachOther(el) {
    var a = holder.getBoundingClientRect(), b = el.getBoundingClientRect();
    var gapX = Math.max(b.left - a.right, a.left - b.right);
    return gapX <= 24 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0;
  }

  function wrapTogether(el, where, before) {
    var parent = el.parentNode;
    var box = document.createElement('span');
    box.setAttribute('data-st-group', '');
    box.style.cssText = 'display:inline-flex;align-items:center;flex:none;';
    parent.insertBefore(box, el);
    if (where === 'after') { box.appendChild(el); box.appendChild(holder); }
    else { box.appendChild(holder); box.appendChild(el); }
    group = box;

    // Se l'elemento si sposta troppo il layout non lo regge: si torna al bottone accanto, senza contenitore
    var now = el.getBoundingClientRect();
    var width = holder.getBoundingClientRect().width;
    if (Math.abs(now.left - before.left) > width + 40 || Math.abs(now.top - before.top) > 20) {
      unwrapGroup();
      if (where === 'after') parent.insertBefore(holder, el.nextSibling);
      else parent.insertBefore(holder, el);
      return false;
    }
    return true;
  }

  function insertNextTo(el, where) {
    if (where === 'prepend') { if (el.firstChild !== holder) el.insertBefore(holder, el.firstChild); return; }
    if (where === 'append') { if (el.lastChild !== holder) el.appendChild(holder); return; }

    var parent = el.parentNode;
    var original = el.getBoundingClientRect(); // dov'è l'elemento prima che il bottone cambi il layout
    if (where === 'after') { if (el.nextSibling !== holder) parent.insertBefore(holder, el.nextSibling); }
    else if (el.previousSibling !== holder) parent.insertBefore(holder, el);

    var display = getComputedStyle(parent).display;
    if (/flex|grid/.test(display) && !nextToEachOther(el)) wrapTogether(el, where, original);
  }

  function showAs(display) {
    label.textContent = display === 'code' ? current.code.toUpperCase() : baseText(current);
    return (display === 'icon' ? ' d-icon' : '') + (look === 'codes' ? ' d-codes' : '');
  }

  function applyPosition() {
    var device = narrow.matches ? 'mobile' : 'desktop';
    var spec = specFor(device);
    var anchor = anchorFor(spec);
    var open = list.hidden ? '' : ' open';

    // Già al suo posto (anche dentro il contenitore): non si tocca niente
    var settled = anchor && group && holder.parentNode === group && group.contains(anchor);
    if (!settled) unwrapGroup();

    if (anchor) {
      inlineNow = true;
      holder.style.cssText = 'display:inline-block;vertical-align:middle;margin:' + (spec.where === 'after' || spec.where === 'append' ? '0 0 0 8px' : '0 8px 0 0') + ';';
      wrap.className = 'wrap inline' + showAs(spec.display) + open;
      if (!settled) insertNextTo(anchor, spec.where); // dopo lo stile: la misura dello spazio dipende dalle dimensioni del bottone
    } else {
      inlineNow = false;
      if (holder.parentNode !== document.body || document.body.lastChild !== holder) document.body.appendChild(holder);
      holder.style.cssText = '';
      var shown = showAs('full');
      wrap.className = 'wrap ' + avoidOverlap(cornerFor(device), shown + open) + shown + open;
    }
    placeList();
  }

  // Un bottone fisso non deve mai coprire qualcosa della pagina (logo, link, testo, un altro bottone).
  // Si prova l'angolo scelto; se sotto c'è un contenuto si passa agli altri angoli, prima quelli dello stesso lato.
  var CONTENT = /^(a|button|input|select|textarea|img|svg|video|canvas|label|summary|h[1-6]|p|li|td|th|dt|dd|blockquote|figcaption)$/;

  function hasOwnText(el) {
    for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.textContent.trim()) return true;
    return false;
  }

  function coversContent(rect) {
    if (!document.elementsFromPoint) return 0;
    var seen = [];
    var cols = 4, rows = 3;
    for (var cx = 0; cx < cols; cx++) {
      for (var cy = 0; cy < rows; cy++) {
        var x = rect.left + rect.width * (cx + 0.5) / cols;
        var y = rect.top + rect.height * (cy + 0.5) / rows;
        if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) continue;
        var stack = document.elementsFromPoint(x, y);
        for (var i = 0; i < stack.length; i++) {
          var el = stack[i];
          if (el === holder || holder.contains(el) || el === document.documentElement || el === document.body) continue;
          if (seen.indexOf(el) !== -1) continue;
          var tag = el.tagName.toLowerCase();
          var r = el.getBoundingClientRect();
          if (r.width * r.height > window.innerWidth * window.innerHeight * 0.6) continue; // sfondo o contenitore
          if (CONTENT.test(tag) || el.getAttribute('role') === 'button' || hasOwnText(el)) seen.push(el);
        }
      }
    }
    return seen.length;
  }

  function avoidOverlap(preferred, extra) {
    extra = extra || '';
    wrap.className = 'wrap ' + preferred + extra;
    var rect = trigger.getBoundingClientRect();
    if (rect.width < 1) return preferred;
    var best = preferred, bestHits = coversContent(rect);
    if (bestHits === 0) return preferred;

    var vertical = preferred.indexOf('top') === 0 ? 'top' : 'bottom';
    var horizontal = preferred.slice(preferred.indexOf('-') + 1);
    var otherV = vertical === 'top' ? 'bottom' : 'top';
    var otherH = horizontal === 'left' ? 'right' : 'left';
    var order = [vertical + '-' + otherH, otherV + '-' + horizontal, otherV + '-' + otherH];
    for (var i = 0; i < order.length; i++) {
      wrap.className = 'wrap ' + order[i] + extra;
      var hits = coversContent(trigger.getBoundingClientRect());
      if (hits < bestHits) { best = order[i]; bestHits = hits; }
      if (hits === 0) break;
    }
    return best;
  }

  // Con il bottone dentro la pagina il menu delle lingue è "fixed": non viene tagliato dai contenitori del sito
  function placeList() {
    if (!inlineNow || list.hidden) { list.style.cssText = ''; return; }
    var r = trigger.getBoundingClientRect();
    var h = list.offsetHeight || 200;
    var below = r.bottom + 6 + h <= window.innerHeight || r.top < h + 6;
    var top = below ? r.bottom + 6 : r.top - h - 6;
    var side = r.left + r.width / 2 > window.innerWidth / 2 ? 'right:' + Math.max(8, window.innerWidth - r.right) + 'px' : 'left:' + Math.max(8, r.left) + 'px';
    list.style.cssText = 'top:' + Math.max(8, Math.round(top)) + 'px;' + side + ';';
  }

  if (narrow.addEventListener) narrow.addEventListener('change', applyPosition);

  // Il sito può costruire il suo menu dopo di noi o cambiare con la larghezza: si riprova a caricamento finito,
  // quando la finestra cambia misura e, per qualche secondo, quando la pagina si modifica
  function watchPlacement() {
    if (!placement) return;
    var timer = null;
    var retry = function () { clearTimeout(timer); timer = setTimeout(applyPosition, 120); };
    window.addEventListener('load', applyPosition);
    window.addEventListener('resize', retry, { passive: true });
    window.addEventListener('scroll', function () { if (inlineNow && !list.hidden) placeList(); }, { passive: true });
    if (window.MutationObserver && document.body) {
      var observer = new MutationObserver(function (records) {
        // I movimenti del bottone stesso non contano
        for (var i = 0; i < records.length; i++) {
          var changed = Array.prototype.slice.call(records[i].addedNodes).concat(Array.prototype.slice.call(records[i].removedNodes));
          if (changed.some(function (n) { return n !== holder; })) { retry(); return; }
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      setTimeout(function () { observer.disconnect(); }, 6000);
    }
  }

  // ---------- Stile: si veste come il sito ----------
  // Legge dalla pagina (stili calcolati e variabili CSS) colori, font e angoli, e li applica al bottone.
  // Si ripete quando il sito cambia tema (classe o attributi su <html>/<body>) o finisce di caricare.
  var canvas = null;
  try {
    var cv = document.createElement('canvas');
    cv.width = cv.height = 1;
    canvas = cv.getContext('2d', { willReadFrequently: true });
  } catch (e) { canvas = null; }

  // Qualsiasi colore CSS (rgb, hex, oklch, color-mix...) -> { r, g, b, a } in sRGB, oppure null
  function parseColor(value) {
    if (!value || !canvas) return null;
    value = String(value).trim();
    if (!value || /^(inherit|initial|unset|currentcolor|transparent)$/i.test(value)) return value.toLowerCase() === 'transparent' ? { r: 0, g: 0, b: 0, a: 0 } : null;
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = '#010203';
    canvas.fillStyle = value;
    var probe = canvas.fillStyle;
    canvas.fillStyle = '#040506';
    canvas.fillStyle = value;
    if (probe !== canvas.fillStyle) return null; // valore non riconosciuto
    canvas.fillRect(0, 0, 1, 1);
    var d = canvas.getImageData(0, 0, 1, 1).data;
    return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
  }

  function lin(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  function luminance(c) { return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b); }
  function contrast(a, b) {
    var la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  function mix(a, b, t) { return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: 1 }; }
  function over(c, bg) { return c.a >= 1 ? c : mix(bg, c, c.a); }
  function rgba(c, alpha) { return 'rgba(' + Math.round(c.r) + ',' + Math.round(c.g) + ',' + Math.round(c.b) + ',' + (alpha === undefined ? 1 : alpha) + ')'; }
  function saturation(c) {
    var mx = Math.max(c.r, c.g, c.b), mn = Math.min(c.r, c.g, c.b);
    return mx === 0 ? 0 : (mx - mn) / mx;
  }

  var WHITE = { r: 255, g: 255, b: 255, a: 1 };
  var BLACK = { r: 0, g: 0, b: 0, a: 1 };

  function ownElement(el) { return holder.contains(el) || (el.closest && el.closest('[data-st-switcher]')); }
  function visible(el) { return el.offsetWidth > 0 && el.offsetHeight > 0; }

  // Sfondo reale della pagina: body, poi html; se non c'è, lo si deduce dal colore del testo
  function pageBackground(textColor) {
    var els = [document.body, document.documentElement];
    for (var i = 0; i < els.length; i++) {
      var c = els[i] && parseColor(getComputedStyle(els[i]).backgroundColor);
      if (c && c.a > 0.6) return over(c, WHITE);
    }
    return luminance(textColor) > 0.5 ? { r: 18, g: 18, b: 22, a: 1 } : WHITE;
  }

  // Colore di marca: prima le variabili CSS tipiche (--primary, --accent...), poi i pulsanti veri della pagina, poi i link
  var BRAND_VARS = ['--primary', '--primary-color', '--color-primary', '--brand', '--brand-color', '--color-brand', '--accent', '--accent-color',
    '--color-accent', '--main-color', '--theme-color', '--bs-primary', '--wp--preset--color--primary', '--wp--preset--color--accent', '--link-color'];
  var BUTTON_SELECTORS = ['.btn-primary', '.button-primary', '.btn', '.button', 'a.cta', '.cta', '[class*="btn"]', '[class*="button"]',
    'button[type="submit"]', 'input[type="submit"]', 'button'];

  function readBrand(bg) {
    var roots = [document.documentElement, document.body];
    for (var r = 0; r < roots.length; r++) {
      var cs = getComputedStyle(roots[r]);
      for (var i = 0; i < BRAND_VARS.length; i++) {
        var c = parseColor(cs.getPropertyValue(BRAND_VARS[i]));
        if (c && c.a > 0.6 && saturation(c) > 0.2 && contrast(c, bg) > 1.5) return c;
      }
    }
    return null;
  }

  // Primo pulsante "vero" della pagina: ne prende colore di fondo e angoli
  function readButton(bg) {
    var fallback = null;
    for (var s = 0; s < BUTTON_SELECTORS.length; s++) {
      var found = document.querySelectorAll(BUTTON_SELECTORS[s]);
      for (var i = 0; i < found.length && i < 25; i++) {
        var el = found[i];
        if (ownElement(el) || !visible(el)) continue;
        var cs = getComputedStyle(el);
        var fill = parseColor(cs.backgroundColor);
        var radius = parseFloat(cs.borderTopLeftRadius);
        var pill = /%/.test(cs.borderTopLeftRadius) || radius >= el.offsetHeight / 2 - 1 && radius > 8;
        var info = { radius: isNaN(radius) ? null : (pill ? 999 : radius), fill: null };
        if (fill && fill.a > 0.6 && contrast(over(fill, bg), bg) > 1.3) info.fill = over(fill, bg);
        if (info.fill && saturation(info.fill) > 0.2) return info;
        if (!fallback && (info.fill || info.radius !== null)) fallback = info;
      }
    }
    return fallback;
  }

  function readLink(bg) {
    var links = document.querySelectorAll('main a, article a, p a, a');
    for (var i = 0; i < links.length && i < 40; i++) {
      if (ownElement(links[i]) || !visible(links[i])) continue;
      var c = parseColor(getComputedStyle(links[i]).color);
      if (c && c.a > 0.6 && saturation(c) > 0.2 && contrast(c, bg) > 2) return c;
    }
    return null;
  }

  function sampleStyle() {
    var body = document.body;
    var bodyStyle = getComputedStyle(body);
    var fg = parseColor(bodyStyle.color) || BLACK;
    var bg = pageBackground(fg);
    if (contrast(fg, bg) < 4.5) fg = luminance(bg) > 0.4 ? BLACK : WHITE;
    var dark = luminance(bg) < 0.25;

    var button = readButton(bg);
    var brand = readBrand(bg) || (button && button.fill && saturation(button.fill) > 0.2 ? button.fill : null) || readLink(bg);
    var accent = brand || fg;

    var surface = dark ? mix(bg, WHITE, 0.08) : (luminance(bg) > 0.9 ? WHITE : mix(bg, WHITE, 0.55));
    if (contrast(accent, surface) < 3) accent = fg; // illeggibile sullo sfondo del menu: si usa il colore del testo

    var radius = button && button.radius !== null ? button.radius : null;
    var trigger = radius === null ? 999 : radius;
    var panel = radius === null ? 14 : (radius <= 3 ? radius : Math.min(radius, 18));
    var option = panel <= 3 ? panel : Math.max(4, panel - 6);

    var size = parseFloat(bodyStyle.fontSize);
    if (isNaN(size)) size = 14;

    return {
      '--bg': rgba(surface),
      '--fg': rgba(fg),
      '--line': rgba(mix(surface, fg, dark ? 0.3 : 0.22)),
      '--hover': rgba(mix(surface, fg, 0.08)),
      '--acc': rgba(accent),
      '--shadow': dark ? 'rgba(0,0,0,.55)' : 'rgba(20,20,40,.18)',
      '--r-trigger': trigger + 'px',
      '--r-panel': panel + 'px',
      '--r-option': option + 'px',
      'font-family': bodyStyle.fontFamily,
      'font-size': Math.min(16, Math.max(13, size)) + 'px'
    };
  }

  var adaptTimer = null;
  function adaptStyle() {
    if (cfg.adapt === false || !document.body) return;
    try {
      var values = sampleStyle();
      for (var key in values) {
        if (Object.prototype.hasOwnProperty.call(values, key)) wrap.style.setProperty(key, values[key]);
      }
    } catch (e) { if (window.console) console.warn('SiteTranslator: stile del sito non letto, uso quello neutro.', e); }
  }

  function scheduleAdapt() {
    clearTimeout(adaptTimer);
    adaptTimer = setTimeout(adaptStyle, 120);
  }

  function watchSiteStyle() {
    if (cfg.adapt === false) return;
    adaptStyle();
    window.addEventListener('load', scheduleAdapt);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleAdapt);
    if (window.MutationObserver) {
      var observer = new MutationObserver(scheduleAdapt);
      var watch = { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-bs-theme', 'data-mode', 'data-color-scheme'] };
      observer.observe(document.documentElement, watch);
      observer.observe(document.body, watch);
    }
    if (window.matchMedia) {
      var scheme = window.matchMedia('(prefers-color-scheme: dark)');
      if (scheme.addEventListener) scheme.addEventListener('change', scheduleAdapt);
    }
  }

  // ---------- Posizione di lettura e stato della pagina: cambiando lingua si resta dov'eri, con menu e finestre come li avevi ----------
  // Le pagine tradotte hanno la stessa struttura dell'originale: prima di partire si segna quale elemento stava
  // a circa un terzo dello schermo (con il suo percorso nella pagina) e nella nuova lingua lo si riporta alla stessa altezza.
  // Se la struttura non coincide, si usa la proporzione di scorrimento. Con un #ancora nell'indirizzo vince l'ancora.
  // Insieme alla posizione si ricorda lo stato di ciò che si riconosce con certezza: <details> e <dialog> aperti, elementi con
  // aria-expanded (menu, accordion), tab, caselle, campi compilati, riquadri con scorrimento proprio. Ogni gruppo si ripristina
  // solo se nella nuova pagina ce ne sono tanti quanti nell'originale. Quello che il sito apre con classi CSS proprie non si può sapere.
  var SCROLL_KEY = 'st_switcher_scroll';
  var SCROLL_MAX_AGE = 20000;

  function sessionStore() {
    try { return window.sessionStorage; } catch (e) { return null; }
  }

  function viewHeight() { return window.innerHeight || document.documentElement.clientHeight; }
  function anchorY() { return Math.round(viewHeight() * 0.3); }

  function inFixedLayer(el) {
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
      var position = getComputedStyle(n).position;
      if (position === 'fixed' || position === 'sticky') return true;
    }
    return false;
  }

  function captureScroll(lang) {
    var scrollable = (document.scrollingElement || document.documentElement);
    var max = scrollable.scrollHeight - viewHeight();
    var data = { lang: lang.code, t: Date.now(), ratio: max > 0 ? Math.min(1, Math.max(0, window.pageYOffset / max)) : 0, path: [], frac: 0 };

    var x = Math.round((window.innerWidth || document.documentElement.clientWidth) / 2);
    var y = anchorY();
    var hit = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [];
    for (var i = 0; i < hit.length; i++) {
      var el = hit[i];
      if (el === document.documentElement || el === document.body || ownElement(el) || inFixedLayer(el)) continue;

      var path = pathOf(el);
      if (!path) break; // fuori dal body: si usa la proporzione

      var rect = el.getBoundingClientRect();
      data.path = path;
      data.frac = rect.height > 0 ? Math.min(1, Math.max(0, (y - rect.top) / rect.height)) : 0;
      break;
    }
    return data;
  }

  function pathOf(el) {
    var path = [];
    for (var n = el; n && n !== document.body; n = n.parentElement) {
      path.unshift({ i: Array.prototype.indexOf.call(n.parentElement.children, n), t: n.tagName });
    }
    return n ? path : null; // null = fuori dal body
  }

  function elementAt(path) {
    var el = document.body;
    for (var i = 0; el && i < path.length; i++) {
      el = el.children[path[i].i];
      if (!el || el.tagName !== path[i].t) return null;
    }
    return el;
  }

  var FIELD_SELECTOR = 'input:not([type=password]):not([type=file]):not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]):not([type=checkbox]):not([type=radio]), textarea, select';
  var CHECK_SELECTOR = 'input[type=checkbox], input[type=radio]';
  var MAX_FIELD_LENGTH = 5000;
  var MAX_SCAN = 4000;

  function pageList(selector) {
    return Array.prototype.filter.call(document.querySelectorAll(selector), function (el) { return !ownElement(el); });
  }

  function fieldSignature(el) {
    return el.tagName + ':' + (el.type || '') + ':' + (el.name || el.id || '');
  }

  // Voce di un <select> mostrata di default: quella marcata nel codice, altrimenti la prima
  function defaultOption(select) {
    for (var i = 0; i < select.options.length; i++) if (select.options[i].defaultSelected) return i;
    return 0;
  }

  function isModal(dialog) {
    try { return dialog.matches(':modal'); } catch (e) { return false; }
  }

  function captureState() {
    var state = {};
    var group = function (key, selector, read) {
      var items = pageList(selector);
      state[key] = { n: items.length, v: items.map(read) };
    };
    group('details', 'details', function (el) { return el.open ? 1 : 0; });
    group('dialog', 'dialog', function (el) { return el.open ? (isModal(el) ? 2 : 1) : 0; });
    group('expanded', '[aria-expanded]', function (el) { return el.getAttribute('aria-expanded'); });
    group('tabs', '[role="tab"]', function (el) { return el.getAttribute('aria-selected') === 'true' ? 1 : 0; });
    group('checks', CHECK_SELECTOR, function (el) { return el.checked ? 1 : 0; });

    var fields = pageList(FIELD_SELECTOR);
    state.fields = { n: fields.length, v: [] };
    fields.forEach(function (el, i) {
      var changed = el.tagName === 'SELECT' ? el.selectedIndex !== defaultOption(el) : el.value !== el.defaultValue;
      if (changed && String(el.value).length <= MAX_FIELD_LENGTH) state.fields.v.push([i, fieldSignature(el), el.value]);
    });

    // Riquadri con scorrimento proprio (elenchi, tabelle, finestre): si guardano solo quelli già scorsi
    state.scrolls = [];
    var all = document.body.querySelectorAll('*');
    for (var i = 0; i < all.length && i < MAX_SCAN; i++) {
      var el = all[i];
      if ((el.scrollTop > 0 || el.scrollLeft > 0) && !ownElement(el)) {
        var path = pathOf(el);
        if (path) state.scrolls.push({ path: path, top: el.scrollTop, left: el.scrollLeft });
      }
    }
    return state;
  }

  // Un clic su questi elementi è sicuro: non invia moduli e non porta in un'altra pagina
  function safeToClick(el) {
    if (el.disabled) return false;
    if (el.tagName === 'A') { var href = el.getAttribute('href'); return !href || href.charAt(0) === '#'; }
    if (el.tagName === 'BUTTON') return !(el.type === 'submit' && el.form);
    return el.tagName !== 'INPUT';
  }

  // Idempotente: si può rilanciare a caricamento finito. Un elemento si clicca al massimo una volta.
  function applyState(state, clicked) {
    var match = function (key, selector) {
      var items = pageList(selector);
      return state[key] && state[key].n === items.length ? items : null;
    };
    var each = function (key, selector, fn) {
      var items = match(key, selector);
      if (items) items.forEach(function (el, i) { try { fn(el, state[key].v[i]); } catch (e) { /* un elemento strano non ferma il resto */ } });
    };
    var press = function (el) {
      if (clicked.indexOf(el) !== -1 || !safeToClick(el)) return;
      clicked.push(el);
      el.click();
    };

    each('details', 'details', function (el, v) { el.open = v === 1; });
    each('dialog', 'dialog', function (el, v) {
      if (v && !el.open) { if (v === 2 && el.showModal) el.showModal(); else if (el.show) el.show(); }
      else if (!v && el.open) el.close();
    });
    each('expanded', '[aria-expanded]', function (el, v) { if (el.getAttribute('aria-expanded') !== v) press(el); });
    each('tabs', '[role="tab"]', function (el, v) { if (v && el.getAttribute('aria-selected') !== 'true') press(el); });
    each('checks', CHECK_SELECTOR, function (el, v) {
      if (el.type === 'radio' && !v) return;
      if (el.checked === !!v) return;
      el.checked = !!v;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });

    var fields = match('fields', FIELD_SELECTOR);
    if (fields) {
      state.fields.v.forEach(function (f) {
        var el = fields[f[0]];
        if (!el || fieldSignature(el) !== f[1]) return;
        if (el.tagName === 'SELECT' ? el.selectedIndex === defaultOption(el) : el.value === el.defaultValue) el.value = f[2];
      });
    }

    (state.scrolls || []).forEach(function (sc) {
      var el = elementAt(sc.path);
      if (el && el.scrollTop === 0 && el.scrollLeft === 0) { el.scrollTop = sc.top; el.scrollLeft = sc.left; }
    });
  }

  function saveScroll(lang) {
    var store = sessionStore();
    if (!store) return;
    var data = captureScroll(lang);
    try { data.state = captureState(); } catch (e) { /* senza lo stato si salva comunque la posizione */ }
    try { store.setItem(SCROLL_KEY, JSON.stringify(data)); } catch (e) { /* senza memoria di sessione si riparte dall'alto */ }
  }

  // Posizione salvata per questa pagina (e subito cancellata), solo se è fresca e per la lingua giusta
  function takeSavedScroll() {
    var store = sessionStore();
    if (!store) return null;
    var data = null;
    try {
      var raw = store.getItem(SCROLL_KEY);
      store.removeItem(SCROLL_KEY);
      data = raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
    if (!data || data.lang !== current.code || Date.now() - data.t > SCROLL_MAX_AGE) return null;
    return data;
  }

  function scrollInstant(top) {
    try { window.scrollTo({ top: top, left: 0, behavior: 'instant' }); } catch (e) { window.scrollTo(0, top); }
  }

  function applyScroll(data) {
    var el = data.path && data.path.length > 0 ? elementAt(data.path) : null;

    if (el) {
      var rect = el.getBoundingClientRect();
      scrollInstant(window.pageYOffset + rect.top + data.frac * rect.height - anchorY());
    } else {
      var scrollable = (document.scrollingElement || document.documentElement);
      scrollInstant(data.ratio * Math.max(0, scrollable.scrollHeight - viewHeight()));
    }
  }

  // Si applica subito e si ripete a caricamento finito (immagini e font cambiano le altezze), se il visitatore non ha già scorso
  function restoreScroll(data) {
    var moved = false;
    ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (name) {
      window.addEventListener(name, function () { moved = true; }, { passive: true, once: true });
    });
    var clicked = [];
    var apply = function () {
      if (data.state) applyState(data.state, clicked);
      if (!location.hash) applyScroll(data);
    };
    var again = function () { if (!moved) apply(); };

    apply();
    window.addEventListener('load', again);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(again);
  }

  // ---------- Apertura, chiusura e tastiera ----------
  function setOpen(open, focusSelected) {
    var before = window.pageYOffset;
    list.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    applyPosition();
    placeList();
    // In alcuni contesti (per esempio la pagina dentro un iframe scalato) mostrare il menu riporta la pagina in cima: si rimette dov'era
    if (window.pageYOffset !== before) scrollInstant(before);
    if (open && focusSelected) {
      var sel = options.filter(function (o) { return o.getAttribute('aria-selected') === 'true'; })[0] || options[0];
      sel.focus();
    }
  }

  trigger.addEventListener('click', function () { setOpen(list.hidden, false); });
  trigger.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true, true); }
  });

  list.addEventListener('keydown', function (e) {
    var i = options.indexOf(shadow.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); options[Math.min(i + 1, options.length - 1)].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); options[Math.max(i - 1, 0)].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); options[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); options[options.length - 1].focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); trigger.focus(); }
    else if (e.key === 'Tab') { setOpen(false); }
  });

  document.addEventListener('click', function (e) {
    if (!list.hidden && e.composedPath().indexOf(holder) === -1) setOpen(false);
  });

  function mount() {
    document.body.appendChild(holder);
    applyPosition();
    watchPlacement();
    watchSiteStyle();

    var saved = takeSavedScroll();
    if (saved) restoreScroll(saved);
  }

  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount);
})();
