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

  // Scorrimento sincronizzato: comunica la posizione (in proporzione, le pagine hanno altezze diverse) e applica quella dell'altro pannello
  var applied = 0, queued = false;
  function ratio() {
    var el = document.scrollingElement || document.documentElement;
    var max = el.scrollHeight - el.clientHeight;
    return max > 0 ? el.scrollTop / max : 0;
  }
  window.addEventListener('scroll', function () {
    if (queued || Date.now() - applied < 150) return;
    queued = true;
    requestAnimationFrame(function () {
      queued = false;
      parent.postMessage({ source: '${PREVIEW_MESSAGE_SOURCE}', type: 'scroll', ratio: ratio() }, '*');
    });
  }, { passive: true });
  window.addEventListener('message', function (e) {
    var m = e.data;
    if (e.source !== parent || !m || m.source !== '${PREVIEW_MESSAGE_SOURCE}' || m.type !== 'scrollTo') return;
    var el = document.scrollingElement || document.documentElement;
    applied = Date.now();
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
