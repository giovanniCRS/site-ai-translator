// Script iniettato nelle pagine dell'anteprima (iframe in sandbox, origine opaca).
// Intercetta i click sui link interni e li comunica alla finestra principale con postMessage,
// e blocca l'invio dei form (l'anteprima è statica).

export const PREVIEW_MESSAGE_SOURCE = 'st-preview';

export const BRIDGE_SCRIPT = `(function () {
  var selector = 'a[data-st-path],a[data-st-miss],a[data-st-skip]';
  document.addEventListener('click', function (e) {
    var el = e.target;
    var a = el && el.closest ? el.closest(selector) : null;
    if (!a) return;
    e.preventDefault();
    var msg = { source: '${PREVIEW_MESSAGE_SOURCE}' };
    if (a.hasAttribute('data-st-path')) {
      msg.type = 'navigate';
      msg.path = a.getAttribute('data-st-path');
      msg.hash = a.getAttribute('data-st-hash') || '';
    } else if (a.hasAttribute('data-st-miss')) {
      msg.type = 'missing';
      msg.ref = a.getAttribute('data-st-miss');
    } else {
      return;
    }
    parent.postMessage(msg, '*');
  }, true);
  document.addEventListener('submit', function (e) { e.preventDefault(); }, true);

  // Scorrimento sincronizzato. Le lingue hanno testi di lunghezza diversa, quindi le pagine non sono alte uguali e una proporzione
  // (per esempio a metà pagina) sfaserebbe. Si comunica invece quale elemento sta a circa un terzo dello schermo (il suo percorso nella pagina,
  // uguale nelle due lingue) e l'altro pannello lo porta alla stessa altezza. Se il percorso non combacia si usa la proporzione.
  var applied = 0, queued = false;
  function ratio() {
    var el = document.scrollingElement || document.documentElement;
    var max = el.scrollHeight - el.clientHeight;
    return max > 0 ? el.scrollTop / max : 0;
  }
  function anchorY() { return Math.round(window.innerHeight * 0.3); }
  function fixedLayer(el) {
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
      var position = getComputedStyle(n).position;
      if (position === 'fixed' || position === 'sticky') return true;
    }
    return false;
  }
  // Percorso dal body all'elemento sotto il punto di ancoraggio; per ogni livello anche a che altezza dell'elemento cade il punto
  function anchor() {
    var y = anchorY();
    var hit = document.elementsFromPoint ? document.elementsFromPoint(Math.round(window.innerWidth / 2), y) : [];
    for (var i = 0; i < hit.length; i++) {
      var el = hit[i];
      if (el === document.documentElement || el === document.body || fixedLayer(el)) continue;
      var path = [];
      for (var n = el; n && n !== document.body; n = n.parentElement) {
        var r = n.getBoundingClientRect();
        path.unshift({ i: Array.prototype.indexOf.call(n.parentElement.children, n), t: n.tagName, f: r.height > 0 ? Math.min(1, Math.max(0, (y - r.top) / r.height)) : 0 });
      }
      return n ? path : null;
    }
    return null;
  }
  // Porta alla stessa altezza l'elemento più profondo del percorso che esiste anche in questa pagina
  function place(path) {
    var el = document.body, found = null, f = 0;
    for (var k = 0; k < path.length; k++) {
      var next = el.children[path[k].i];
      if (!next || next.tagName !== path[k].t) break;
      el = next; found = next; f = path[k].f;
    }
    if (!found) return false;
    var rect = found.getBoundingClientRect();
    window.scrollTo({ top: window.pageYOffset + rect.top + f * rect.height - anchorY(), behavior: 'instant' });
    return true;
  }
  window.addEventListener('scroll', function () {
    if (queued || Date.now() - applied < 150) return;
    queued = true;
    requestAnimationFrame(function () {
      queued = false;
      parent.postMessage({ source: '${PREVIEW_MESSAGE_SOURCE}', type: 'scroll', ratio: ratio(), path: anchor() }, '*');
    });
  }, { passive: true });
  window.addEventListener('message', function (e) {
    var m = e.data;
    if (e.source !== parent || !m || m.source !== '${PREVIEW_MESSAGE_SOURCE}' || m.type !== 'scrollTo') return;
    var el = document.scrollingElement || document.documentElement;
    applied = Date.now();
    if (m.path && m.path.length && place(m.path)) return;
    window.scrollTo({ top: m.ratio * Math.max(el.scrollHeight - el.clientHeight, 0), behavior: 'instant' });
  });
})();`;

// Serializza un valore per inserirlo in uno <script> senza poter chiudere il tag.
const toScriptLiteral = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

// Collega il selettore lingue (lang-switcher.js) all'anteprima: radice del sito, pagina corrente e navigazione.
// Sul sito vero questi dati si ricavano dall'URL; nell'anteprima le pagine sono data/srcdoc, quindi li fornisce l'app.
export function buildHostScript(page) {
  return `window.__ST_HOST__ = {
  root: 'https://site.local/',
  page: ${toScriptLiteral(page)},
  navigate: function (path) {
    parent.postMessage({ source: '${PREVIEW_MESSAGE_SOURCE}', type: 'navigate', path: path, hash: '' }, '*');
  }
};`;
}

// Dopo il caricamento porta in vista l'ancora (#sezione) di un link ad un'altra pagina.
export function buildScrollToHashScript(hash) {
  if (!hash || hash.length < 2) return null;

  let id = hash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {
    /* lascia l'ancora com'è */
  }

  return `window.addEventListener('load', function () {
  var h = ${toScriptLiteral(id)};
  var el = document.getElementById(h) || document.getElementsByName(h)[0];
  if (el) el.scrollIntoView();
});`;
}
