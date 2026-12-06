/*
 * SiteTranslator - selettore delle lingue.
 * File generato dall'app: viene sovrascritto a ogni esportazione, non modificarlo a mano.
 * Legge l'elenco lingue da config.js (window.__ST_CONFIG__) e porta alla stessa pagina nell'altra lingua.
 * Non usa fetch: funziona anche aprendo le pagine da file:// e in qualsiasi sottocartella dell'hosting.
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
    '.wrap{position:fixed;z-index:2147483000;display:flex;gap:6px;font:14px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;',
    '--bg:#fff;--fg:#1d1b2e;--line:rgba(30,20,60,.16);--hover:#f1eefc;--acc:#6f5ed3}',
    '@media (prefers-color-scheme:dark){.wrap{--bg:#25222f;--fg:#ece9fa;--line:rgba(255,255,255,.18);--hover:#332e46;--acc:#a99bef}}',
    '.top-right{top:max(16px,env(safe-area-inset-top));right:max(16px,env(safe-area-inset-right));flex-direction:column;align-items:flex-end}',
    '.top-left{top:max(16px,env(safe-area-inset-top));left:max(16px,env(safe-area-inset-left));flex-direction:column;align-items:flex-start}',
    '.bottom-right{bottom:max(16px,env(safe-area-inset-bottom));right:max(16px,env(safe-area-inset-right));flex-direction:column-reverse;align-items:flex-end}',
    '.bottom-left{bottom:max(16px,env(safe-area-inset-bottom));left:max(16px,env(safe-area-inset-left));flex-direction:column-reverse;align-items:flex-start}',
    '.trigger{display:inline-flex;align-items:center;gap:8px;padding:8px 12px;border-radius:999px;border:1px solid var(--line);',
    'background:var(--bg);color:var(--fg);font:inherit;font-weight:600;cursor:pointer;box-shadow:0 4px 18px rgba(0,0,0,.2)}',
    '.trigger:hover{background:var(--hover)}',
    '.trigger:focus-visible,.opt:focus-visible{outline:2px solid var(--acc);outline-offset:2px}',
    '.chev{transition:transform .15s}.open .chev{transform:rotate(180deg)}',
    '.list{margin:0;padding:6px;list-style:none;min-width:190px;max-height:min(60vh,360px);overflow:auto;border-radius:14px;',
    'border:1px solid var(--line);background:var(--bg);box-shadow:0 10px 32px rgba(0,0,0,.28)}',
    '.list[hidden]{display:none}',
    '.opt{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:8px 10px;border-radius:9px;color:var(--fg);text-decoration:none}',
    '.opt:hover{background:var(--hover)}',
    '.opt[aria-selected=true]{color:var(--acc);font-weight:700}',
    '.code{font-size:12px;opacity:.65;text-transform:uppercase}'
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
  trigger.innerHTML =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19"/><path d="M12 2.5a14 14 0 0 1 3.8 9.5A14 14 0 0 1 12 21.5 14 14 0 0 1 8.2 12 14 14 0 0 1 12 2.5Z"/></svg>';
  var label = document.createElement('span');
  label.textContent = current.name;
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
    name.textContent = lang.name;
    var code = document.createElement('span');
    code.className = 'code';
    code.textContent = lang.code;
    a.appendChild(name);
    a.appendChild(code);

    a.addEventListener('click', function (e) {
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

  // ---------- Posizione: fissa, oppure "auto" (alto a destra su schermi larghi, basso a destra su telefono) ----------
  var narrow = window.matchMedia ? window.matchMedia('(max-width: 640px)') : { matches: false };

  function applyPosition() {
    var pos = cfg.position || 'auto';
    if (pos === 'auto') pos = narrow.matches ? 'bottom-right' : 'top-right';
    wrap.className = 'wrap ' + pos + (list.hidden ? '' : ' open');
  }

  if (narrow.addEventListener) narrow.addEventListener('change', applyPosition);

  // ---------- Apertura, chiusura e tastiera ----------
  function setOpen(open, focusSelected) {
    list.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    applyPosition();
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
  }

  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount);
})();
