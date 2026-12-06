export function normalizePrefix(prefix) {
  const clean = (prefix || '').replace(/^\/+|\/+$/g, '');
  return clean ? `/${clean}/` : '/';
}

// Restituisce il nuovo href con prefisso lingua, oppure null se il link non va toccato.
// I link relativi vengono risolti rispetto alla posizione del file (gestisce ../ e ./).
export function prefixInternalHref(href, relPath, normalizedPrefix) {
  if (!href || normalizedPrefix === '/') return null;

  const h = href.trim();
  if (
    !h ||
    h.startsWith('#') ||
    h.startsWith('?') ||
    h.startsWith('//') ||
    /^[a-z][a-z0-9+.-]*:/i.test(h)
  ) {
    return null;
  }

  let url;
  try {
    url = new URL(h, 'https://site.local/' + relPath.replace(/^\/+/, ''));
  } catch {
    return null;
  }

  const path = url.pathname;
  if (path.startsWith(normalizedPrefix)) return null;

  const last = path.split('/').pop();
  const isPage = /\.(html?|php)$/i.test(last);
  const isFolder = path.endsWith('/') || (last !== '' && !last.includes('.'));
  if (!isPage && !isFolder) return null;

  return normalizedPrefix.slice(0, -1) + path + url.search + url.hash;
}

/**
 * Indirizzo del sito online ("miosito.it" -> "https://miosito.it"), senza slash finale, query e ancora.
 * Restituisce '' se vuoto e null se non è un indirizzo http(s) valido.
 */
export function normalizeSiteUrl(value) {
  const raw = (value || '').trim();
  if (!raw) return '';

  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes('.') && url.hostname !== 'localhost') return null;
    return (url.origin + url.pathname).replace(/\/+$/, '');
  } catch {
    return null;
  }
}
