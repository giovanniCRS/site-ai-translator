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
