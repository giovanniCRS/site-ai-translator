// Mappa nome lingua -> codice ISO usato per <html lang>.

export const LANG_CODES = {
  english: 'en', french: 'fr', spanish: 'es', german: 'de', portuguese: 'pt', italian: 'it',
  dutch: 'nl', russian: 'ru', polish: 'pl', turkish: 'tr', swedish: 'sv', danish: 'da',
  norwegian: 'no', finnish: 'fi', greek: 'el', czech: 'cs', romanian: 'ro', hungarian: 'hu',
  ukrainian: 'uk', arabic: 'ar', hebrew: 'he', hindi: 'hi', japanese: 'ja', korean: 'ko',
  chinese: 'zh', 'simplified chinese': 'zh-Hans', 'traditional chinese': 'zh-Hant',
  thai: 'th', vietnamese: 'vi', indonesian: 'id', malay: 'ms', catalan: 'ca',
};

// Nome lingua -> codice; se l'utente scrive già un codice lo usa; ultimo fallback = prefisso URL.
export function resolveLangCode(targetLang, normalizedPrefix) {
  const key = (targetLang || '').trim().toLowerCase();
  if (LANG_CODES[key]) return LANG_CODES[key];
  if (/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i.test(key)) return key;
  return normalizedPrefix.replace(/\//g, '') || 'en';
}

// Nome della lingua scritto nella lingua stessa (per il selettore nei siti tradotti)
export const NATIVE_NAMES = {
  en: 'English', fr: 'Français', es: 'Español', de: 'Deutsch', pt: 'Português', it: 'Italiano',
  nl: 'Nederlands', ru: 'Русский', pl: 'Polski', tr: 'Türkçe', sv: 'Svenska', da: 'Dansk',
  no: 'Norsk', fi: 'Suomi', el: 'Ελληνικά', cs: 'Čeština', ro: 'Română', hu: 'Magyar',
  uk: 'Українська', ar: 'العربية', he: 'עברית', hi: 'हिन्दी', ja: '日本語', ko: '한국어',
  zh: '中文', 'zh-Hans': '简体中文', 'zh-Hant': '繁體中文', th: 'ไทย', vi: 'Tiếng Việt',
  id: 'Bahasa Indonesia', ms: 'Bahasa Melayu', ca: 'Català',
};

export const nativeName = (code, fallback) => NATIVE_NAMES[code] || fallback || code;

// Codice lingua -> bandiera (file in js/assets/flags). Una bandiera è un paese, non una lingua: per le lingue parlate in
// più paesi la scelta è una convenzione (inglese: Regno Unito, portoghese: Portogallo, arabo: Emirati, cinese: Cina).
// Le lingue senza bandiera (codici personalizzati) mostrano il globo.
export const FLAG_FILES = {
  en: 'gb', fr: 'fr', es: 'es', de: 'de', pt: 'pt', it: 'it', nl: 'nl', ru: 'ru', pl: 'pl', tr: 'tr', sv: 'se', da: 'dk',
  no: 'no', fi: 'fi', el: 'gr', cs: 'cz', ro: 'ro', hu: 'hu', uk: 'ua', ar: 'ae', he: 'il', hi: 'in', ja: 'jp', ko: 'kr',
  zh: 'cn', 'zh-Hans': 'cn', 'zh-Hant': 'tw', th: 'th', vi: 'vn', id: 'id', ms: 'my', ca: 'es-ct',
};

// Per codici regionali come "pt-BR" si prova la lingua di base ("pt")
export function flagFileFor(code) {
  if (FLAG_FILES[code]) return FLAG_FILES[code];
  const base = String(code || '').split('-')[0].toLowerCase();
  return FLAG_FILES[base] || null;
}
