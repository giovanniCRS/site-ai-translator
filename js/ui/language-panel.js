// Pannello "Lingua del sito": lingua originale, lingua di destinazione, prefisso URL, cartella per lingua.
// Se il progetto caricato è già multilingua (ha _translator/config.json) la lingua originale e la cartella
// per lingua sono fissate dal progetto, e si può solo scegliere una lingua da aggiungere.

import { LANG_CODES } from '../config/languages.js';

export function initLanguagePanel({ sourceLang, langPreset, customLangWrap, targetLang, langPrefix, wrapInPrefix, langNote }) {
  const codeOfPreset = (value) => (value.split('|')[1] || '').replace(/\//g, '');

  langPreset.addEventListener('change', () => {
    if (langPreset.value === 'custom') {
      customLangWrap.style.display = 'flex';
      targetLang.focus();
    } else {
      customLangWrap.style.display = 'none';
      const [lang, prefix] = langPreset.value.split('|');
      targetLang.value = lang;
      langPrefix.value = prefix;
      prefixEdited = false;
    }
  });

  // Entrando in un campo di testo se ne seleziona il contenuto: scrivendo si sovrascrive
  [targetLang, langPrefix].forEach((input) => input.addEventListener('focus', () => input.select()));

  // Scrivendo una lingua conosciuta (anche "Spagnolo" o "es") il prefisso si adegua, finché non lo si è modificato a mano
  let prefixEdited = false;
  langPrefix.addEventListener('input', () => { prefixEdited = true; });

  const ITALIAN_NAMES = { inglese: 'en', francese: 'fr', spagnolo: 'es', tedesco: 'de', portoghese: 'pt', italiano: 'it', olandese: 'nl', russo: 'ru', polacco: 'pl', turco: 'tr', svedese: 'sv', danese: 'da', norvegese: 'no', finlandese: 'fi', greco: 'el', ceco: 'cs', rumeno: 'ro', ungherese: 'hu', ucraino: 'uk', arabo: 'ar', ebraico: 'he', hindi: 'hi', giapponese: 'ja', coreano: 'ko', cinese: 'zh', thailandese: 'th', vietnamita: 'vi', indonesiano: 'id', catalano: 'ca' };
  const codeOfName = (name) => {
    const key = name.trim().toLowerCase();
    return LANG_CODES[key] || ITALIAN_NAMES[key] || (/^[a-z]{2}$/.test(key) ? key : '');
  };
  targetLang.addEventListener('input', () => {
    if (langPreset.value !== 'custom' || prefixEdited) return;
    const code = codeOfName(targetLang.value);
    // Lingua non riconosciuta: il prefisso proposto per quella di prima non è più valido, si lascia da scrivere
    langPrefix.value = code ? `/${code}/` : '';
  });

  // La casella "una cartella per lingua" è bloccata (e attiva) se lo chiede il progetto o la modalità completa
  let manifestLocked = false;
  let forcedByMode = false;

  function syncWrap() {
    const locked = manifestLocked || forcedByMode;
    if (locked) wrapInPrefix.checked = true;
    wrapInPrefix.disabled = locked;
  }

  function parseSource() {
    const [code, name] = sourceLang.value.split('|');
    return { code, name: name || code };
  }

  return {
    getConfig: () => ({
      targetLang: targetLang.value.trim() || 'English',
      langPrefix: langPrefix.value.trim() || '/en/',
      wrapInPrefix: wrapInPrefix.checked,
      sourceLang: parseSource(),
    }),

    // Con un manifest blocca ciò che il progetto ha già deciso; senza lo sblocca
    setManifest(manifest) {
      const locked = Boolean(manifest);
      manifestLocked = locked;
      sourceLang.disabled = locked;
      syncWrap();

      if (!locked) {
        langNote.hidden = true;
        return;
      }

      const { code, name } = manifest.sourceLanguage;
      if (![...sourceLang.options].some((o) => o.value.split('|')[0] === code)) {
        sourceLang.add(new Option(`${name} (${code.toUpperCase()})`, `${code}|${name}`));
      }
      sourceLang.value = [...sourceLang.options].find((o) => o.value.split('|')[0] === code).value;

      const present = manifest.languages.map((l) => l.code.toUpperCase()).join(', ') || 'nessuna';
      langNote.textContent = `Progetto multilingua. Lingue già presenti: ${present}. La nuova lingua si aggiunge in una cartella a parte, senza toccare le altre.`;
      langNote.hidden = false;
    },

    // Il progetto completo richiede una cartella per lingua
    setForceWrap(on) {
      forcedByMode = on;
      syncWrap();
    },

    // "Aggiungi un'altra lingua": campo della lingua pronto da riscrivere (testo selezionato), con in testa la prossima lingua pronta
    startAnother(presentCodes) {
      const next = [...langPreset.options].find((o) => o.value !== 'custom' && !presentCodes.includes(codeOfPreset(o.value)));
      langPreset.value = 'custom';
      customLangWrap.style.display = 'flex';
      prefixEdited = false;
      if (next) {
        const [lang, prefix] = next.value.split('|');
        targetLang.value = lang;
        langPrefix.value = prefix;
      } else {
        targetLang.value = '';
        langPrefix.value = '';
      }
      targetLang.focus(); // il focus seleziona il testo
    },

    // Seleziona la prima lingua pronta (preset) che il progetto non ha ancora
    suggestNext(presentCodes) {
      const next = [...langPreset.options].find(
        (o) => o.value !== 'custom' && !presentCodes.includes(codeOfPreset(o.value))
      );
      if (!next) return;
      langPreset.value = next.value;
      langPreset.dispatchEvent(new Event('change'));
    },
  };
}
