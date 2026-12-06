// Pannello "Lingua del sito": lingua originale, lingua di destinazione, prefisso URL, cartella per lingua.
// Se il progetto caricato è già multilingua (ha _translator/config.json) la lingua originale e la cartella
// per lingua sono fissate dal progetto, e si può solo scegliere una lingua da aggiungere.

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
    }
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
