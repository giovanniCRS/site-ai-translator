// Elenco delle lingue di un progetto multilingua, salvato in _translator/config.json.
// Lo scrive l'app a ogni traduzione e lo rilegge quando si ricarica un progetto già sistemato:
// così sa quali cartelle sono traduzioni (da non ritradurre) e quali lingue esistono già.

export const MANIFEST_DIR = '_translator/';
export const MANIFEST_PATH = `${MANIFEST_DIR}config.json`;

import { normalizeSiteUrl } from '../utils/url.js';

const MANIFEST_VERSION = 1;
const SAFE_PREFIX = /^\/[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\/$/; // es. /en/ oppure /lang/en/
const isText = (v) => typeof v === 'string' && v.trim() !== '';

export function createManifest(sourceLanguage) {
  return { version: MANIFEST_VERSION, sourceLanguage, languages: [] };
}

// Restituisce il manifest validato oppure null se il file non è un manifest valido
export function parseManifest(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }

  if (!raw || typeof raw !== 'object' || !isText(raw.sourceLanguage?.code) || !Array.isArray(raw.languages)) return null;

  const languages = raw.languages
    .filter((l) => l && isText(l.code) && isText(l.name) && SAFE_PREFIX.test(l.prefix ?? ''))
    .map(({ code, name, prefix }) => ({ code, name, prefix }));

  const manifest = {
    ...raw,
    version: MANIFEST_VERSION,
    sourceLanguage: { code: raw.sourceLanguage.code, name: raw.sourceLanguage.name || raw.sourceLanguage.code },
    languages,
  };

  // Indirizzo del sito online (per hreflang): si tiene solo se valido
  const siteUrl = normalizeSiteUrl(raw.siteUrl);
  if (siteUrl) manifest.siteUrl = siteUrl;
  else delete manifest.siteUrl;

  return manifest;
}

// Aggiunge una lingua (o sostituisce quella con lo stesso codice) senza modificare l'originale
export function withLanguage(manifest, language) {
  const others = manifest.languages.filter((l) => l.code !== language.code);
  return { ...manifest, languages: [...others, language] };
}

export const serializeManifest = (manifest) => `${JSON.stringify(manifest, null, 2)}\n`;

// "/en/" -> "en/"  (prefisso come cartella dentro lo ZIP)
export const prefixToDir = (prefix) => prefix.replace(/^\/+/, '');

export const languageDirs = (manifest) => manifest.languages.map((l) => prefixToDir(l.prefix)).filter(Boolean);
