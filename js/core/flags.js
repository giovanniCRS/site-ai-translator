// Bandiere per il selettore lingue: si leggono dai file in js/assets/flags e si incorporano nella configurazione
// come data URL, così il sito esportato non dipende da nessun servizio esterno.

import { flagFileFor } from '../config/languages.js';

const cache = new Map();

async function loadFlag(file) {
  if (!cache.has(file)) {
    const response = await fetch(new URL(`../assets/flags/${file}.svg`, import.meta.url));
    if (!response.ok) throw new Error(`bandiera "${file}" non leggibile (${response.status})`);
    const svg = (await response.text()).trim();
    cache.set(file, `data:image/svg+xml,${encodeURIComponent(svg)}`);
  }
  return cache.get(file);
}

/** @returns {Promise<{ flags: Record<string,string>, missing: string[] }>} codice lingua -> data URL */
export async function loadFlagData(codes) {
  const flags = {};
  const missing = [];
  for (const code of codes) {
    const file = flagFileFor(code);
    if (!file) { missing.push(code); continue; }
    try {
      flags[code] = await loadFlag(file);
    } catch {
      missing.push(code);
    }
  }
  return { flags, missing };
}
