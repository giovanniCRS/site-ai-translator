// Misura una pagina del sito in finestre nascoste (una larga come un computer, una come un telefono) per sapere
// dove stanno menu e pulsanti e quali sono visibili a quella larghezza. Serve a scegliere dove mettere il selettore lingue.
//
// La pagina gira in un iframe in sandbox (solo script, origine opaca) come nell'anteprima; lo script di misura
// risponde alle richieste della finestra principale con postMessage.

const SOURCE = 'st-probe';
const REQUEST = 'st-probe-req';
const LOAD_TIMEOUT_MS = 10000;
const REPLY_TIMEOUT_MS = 6000;
const SETTLE_MS = 700;

// Gira DENTRO la pagina: niente variabili esterne, viene copiata come testo (toString).
function probeMain() {
  var SRC = 'st-probe';
  var REQ = 'st-probe-req';
  var HINT = /burger|hamburger|toggle|menu|nav|mobile|drawer|offcanvas|header|lang/i;
  var SKIP = /^(script|style|link|meta|noscript|svg|path|g|circle|rect|line|polyline|polygon|use|defs|br|hr|img|picture|source|p|h[1-6]|b|strong|em|small|label|input|textarea|select|option|iframe|video|audio|canvas|table|thead|tbody|tfoot|tr|td|th|dl|dt|dd|figure|figcaption|blockquote|pre|code)$/;
  var CONTAINERS = /^(div|ul|ol|section|aside|span|i|li)$/;

  function box(el) {
    var r = el.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  }

  function isVisible(el) {
    var r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    if (r.right <= 0 || r.left >= window.innerWidth) return false; // fuori schermo (menu a scomparsa)
    var cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) !== 0;
  }

  function isFloating(el) {
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
      var p = getComputedStyle(n).position;
      if (p === 'fixed' || p === 'sticky') return true;
    }
    return false;
  }

  var STATE_CLASS = /^(is-|has-|js-|active|open|opened|show|shown|visible|hidden|collapsed|expanded|current|selected|scrolled|sticky|fixed)/i;

  function esc(value) {
    return window.CSS && CSS.escape ? CSS.escape(value) : String(value).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
  }

  function count(selector) {
    try { return document.querySelectorAll(selector).length; } catch (e) { return -1; }
  }

  // Selettore corto e stabile: #id, oppure tag.classe fino ad arrivare a uno unico
  function selectorOf(el) {
    var parts = [];
    for (var n = el, depth = 0; n && n !== document.body && n.nodeType === 1 && depth < 6; n = n.parentElement, depth++) {
      var part = n.tagName.toLowerCase();
      if (n.id && count('#' + esc(n.id)) === 1) {
        parts.unshift('#' + esc(n.id));
        break;
      }
      var classes = Array.prototype.filter.call(n.classList, function (c) { return !STATE_CLASS.test(c) && c.length < 40; }).slice(0, 2);
      if (classes.length) part += '.' + classes.map(esc).join('.');
      var same = Array.prototype.filter.call(n.parentElement ? n.parentElement.children : [], function (s) {
        return s.tagName === n.tagName && (!classes.length || classes.every(function (c) { return s.classList.contains(c); }));
      });
      if (same.length > 1) part += ':nth-of-type(' + (Array.prototype.filter.call(n.parentElement.children, function (s) { return s.tagName === n.tagName; }).indexOf(n) + 1) + ')';
      parts.unshift(part);
      if (count(parts.join(' > ')) === 1) break;
    }
    var selector = parts.join(' > ');
    return count(selector) === 1 && document.querySelector(selector) === el ? selector : null;
  }

  function labelOf(el) {
    var text = el.getAttribute('aria-label') || el.getAttribute('title') || (el.innerText || el.textContent || '');
    return String(text).replace(/\s+/g, ' ').trim().slice(0, 24);
  }

  function collect() {
    var items = [];
    var all = document.body ? document.body.querySelectorAll('*') : [];
    for (var i = 0; i < all.length && i < 5000; i++) {
      var el = all[i];
      var tag = el.tagName.toLowerCase();
      if (SKIP.test(tag)) continue;

      var idClass = (el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : '');
      var hinted = HINT.test(idClass) || /^(header|nav|button)$/.test(tag) || el.getAttribute('role') === 'button' || el.hasAttribute('aria-expanded');
      var interesting = /^(header|nav|button|a|form|summary)$/.test(tag) || (CONTAINERS.test(tag) && hinted);
      if (!interesting) continue;

      var rect = el.getBoundingClientRect();
      var visible = isVisible(el);
      var floating = visible && isFloating(el);
      var inTop = rect.top < 240 && rect.bottom > -20;
      if (visible && !floating && !inTop) continue;          // visibile ma lontano dall'alto: non serve
      if (!visible && !hinted) continue;                     // nascosto e senza indizi: rumore
      if (tag === 'a' && !visible) continue;

      var selector = selectorOf(el);
      if (!selector) continue;
      items.push({ s: selector, t: tag, x: labelOf(el), v: visible ? 1 : 0, f: floating ? 1 : 0, r: box(el) });
      if (items.length >= 90) break;
    }
    return items;
  }

  function check(selector) {
    var found = count(selector);
    var el = found > 0 ? document.querySelector(selector) : null;
    return { count: found, visible: el ? isVisible(el) : false };
  }

  window.addEventListener('message', function (e) {
    var m = e.data;
    if (e.source !== parent || !m || m.source !== REQ) return;
    var reply = { source: SRC, id: m.id };
    try {
      if (m.type === 'collect') {
        reply.width = window.innerWidth;
        reply.items = collect();
      } else if (m.type === 'check') {
        reply.result = check(String(m.selector));
      }
    } catch (err) {
      reply.error = String(err && err.message || err);
    }
    parent.postMessage(reply, '*');
  });
}

const PROBE_SCRIPT = `(${probeMain.toString()})();`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function withProbeScript(html) {
  const tag = `<script>${PROBE_SCRIPT.replace(/<\/script/gi, '<\\/script')}</script>`;
  const at = html.toLowerCase().lastIndexOf('</body>');
  return at === -1 ? html + tag : html.slice(0, at) + tag + html.slice(at);
}

/**
 * Apre la pagina (HTML già pronto, con asset incorporati) alla larghezza indicata.
 * @returns {Promise<{ items: Array, check: (selector: string) => Promise<{count: number, visible: boolean}>, close: () => void }>}
 */
export async function openProbe(html, width) {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  Object.assign(frame.style, {
    position: 'fixed', left: '-12000px', top: '0', width: `${width}px`, height: '900px',
    border: '0', opacity: '0', pointerEvents: 'none',
  });

  let nextId = 1;
  const waiting = new Map();
  const onMessage = (e) => {
    const m = e.data;
    if (e.source !== frame.contentWindow || !m || m.source !== SOURCE) return;
    waiting.get(m.id)?.(m);
  };
  window.addEventListener('message', onMessage);

  const close = () => {
    window.removeEventListener('message', onMessage);
    frame.remove();
  };

  try {
    const loaded = new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
    frame.srcdoc = withProbeScript(html);
    document.body.appendChild(frame);
    await Promise.race([loaded, sleep(LOAD_TIMEOUT_MS)]);
    await sleep(SETTLE_MS); // font, immagini e menu costruiti dagli script

    const ask = (type, extra = {}) => new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => { waiting.delete(id); reject(new Error('La pagina non ha risposto alla misura.')); }, REPLY_TIMEOUT_MS);
      waiting.set(id, (reply) => {
        clearTimeout(timer);
        waiting.delete(id);
        if (reply.error) reject(new Error(reply.error));
        else resolve(reply);
      });
      frame.contentWindow.postMessage({ source: REQUEST, type, id, ...extra }, '*');
    });

    const { items } = await ask('collect');
    return {
      items,
      check: async (selector) => (await ask('check', { selector })).result,
      close,
    };
  } catch (err) {
    close();
    throw err;
  }
}
