import { storage } from '../services/storage.js';
import { normalizeSwitcherSettings, SWITCHER_LOOKS } from '../core/switcher.js';
import { describePlacement } from '../core/placement.js';
import { normalizeSiteUrl } from '../utils/url.js';

/**
 * Pannello "Cosa scaricare": progetto completo (con selettore lingue) oppure solo la cartella tradotta,
 * più la posizione del bottone (una per computer, una per telefono), l'adattamento allo stile del sito
 * e l'indirizzo online del sito (per gli hreflang). Le scelte vengono ricordate tra una visita e l'altra.
 */
export function initOutputPanel({ outputPanel }, { onModeChange }) {
  const modeInputs = [...outputPanel.querySelectorAll('input[name="outputMode"]')];
  const posInputs = {
    desktop: [...outputPanel.querySelectorAll('input[name="switcherPosDesktop"]')],
    mobile: [...outputPanel.querySelectorAll('input[name="switcherPosMobile"]')],
  };
  const adaptInput = outputPanel.querySelector('#switcherAdapt');
  const lookButtons = [...outputPanel.querySelectorAll('[data-look]')];
  const lookNote = outputPanel.querySelector('#lookNote');
  const lookPreview = outputPanel.querySelector('#lookPreview');
  const posModeButtons = [...outputPanel.querySelectorAll('[data-pos-mode]')];
  const cornersBox = outputPanel.querySelector('#posCorners');
  const customBox = outputPanel.querySelector('#posCustom');
  const promptInput = outputPanel.querySelector('#placementPrompt');
  const tryBtn = outputPanel.querySelector('#placementTry');
  const spin = outputPanel.querySelector('#placementSpin');
  const placementNote = outputPanel.querySelector('#placementNote');
  const placementHint = placementNote.textContent;

  // Posizione già calcolata dal modello per un certo testo e un certo sito: si riusa finché nessuno dei due cambia
  let resolved = null; // { placement, resolvedFor, signature }
  let posMode = 'corners';
  let look = 'names';

  const LOOK_NOTES = {
    names: 'Il nome intero, scritto nella sua lingua: Italiano, English.',
    codes: 'Solo il codice, pulito e compatto: IT, EN. Il menu mostra anche il nome.',
    flags: 'Bandiera e codice. Una bandiera indica un paese, non una lingua: per inglese, portoghese, arabo e cinese è una convenzione. Le lingue senza bandiera mostrano il globo.',
  };
  const LOOK_SAMPLES = {
    names: ['Italiano', 'English', 'Français'],
    codes: ['IT', 'EN', 'FR'],
    flags: ['IT', 'EN', 'FR'],
  };
  const FLAG_SAMPLE = { IT: 'it', EN: 'gb', FR: 'fr' };
  const flagUrl = (file) => new URL(`../assets/flags/${file}.svg`, import.meta.url).href;

  function setLook(next) {
    look = SWITCHER_LOOKS.includes(next) ? next : 'names';
    lookButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.look === look)));
    lookNote.textContent = LOOK_NOTES[look];
    // Piccola anteprima: tre bottoni di esempio nello stile scelto
    lookPreview.replaceChildren(...LOOK_SAMPLES[look].map((text) => {
      const pill = document.createElement('span');
      pill.className = 'look-pill';
      if (look === 'flags') {
        const img = document.createElement('img');
        img.src = flagUrl(FLAG_SAMPLE[text]);
        img.alt = '';
        pill.appendChild(img);
      }
      pill.appendChild(document.createTextNode(text));
      return pill;
    }));
  }
  const picker = outputPanel.querySelector('#positionPicker');
  const lookPicker = outputPanel.querySelector('#lookPicker');
  const siteUrlField = outputPanel.querySelector('#siteUrlField');
  const siteUrlInput = outputPanel.querySelector('#siteUrl');
  const siteUrlNote = outputPanel.querySelector('#siteUrlNote');
  const siteUrlHint = siteUrlNote.innerHTML;

  const getMode = () => modeInputs.find((i) => i.checked)?.value ?? 'full';
  const getPosition = (device) => posInputs[device].find((i) => i.checked)?.value;

  function setMode(mode) {
    modeInputs.forEach((i) => { i.checked = i.value === mode; });
    picker.hidden = mode !== 'full';
    lookPicker.hidden = mode !== 'full';
    siteUrlField.hidden = mode !== 'full';
    onModeChange(mode);
  }

  function setPosMode(mode) {
    posMode = mode === 'custom' ? 'custom' : 'corners';
    posModeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.posMode === posMode)));
    cornersBox.hidden = posMode !== 'corners';
    customBox.hidden = posMode !== 'custom';
  }

  function showPlacementResult(result) {
    placementNote.replaceChildren();
    placementNote.dataset.kind = 'ok';
    for (const line of describePlacement(result.placement)) {
      const el = document.createElement('span');
      el.className = 'placement-line';
      el.textContent = line;
      placementNote.append(el);
    }
    if (result.note) {
      const el = document.createElement('span');
      el.className = 'placement-line';
      el.textContent = result.note;
      placementNote.append(el);
    }
  }

  function resetPlacementNote() {
    placementNote.textContent = placementHint;
    placementNote.dataset.kind = '';
  }

  function setPosition(device, position) {
    posInputs[device].forEach((i) => { i.checked = i.value === position; });
  }

  // Applica i valori scelti (per i progetti vecchi li ricava dal formato precedente)
  function applySettings(raw) {
    const { desktop, mobile, adapt, look: savedLook, mode, prompt, placement, resolvedFor, signature } = normalizeSwitcherSettings(raw);
    setLook(savedLook);
    setPosition('desktop', desktop);
    setPosition('mobile', mobile);
    adaptInput.checked = adapt;
    if (mode === 'custom') {
      setPosMode('custom');
      promptInput.value = prompt;
      resolved = placement ? { placement, resolvedFor, signature } : null;
      if (resolved) showPlacementResult({ placement });
      else resetPlacementNote();
    }
  }

  // Indirizzo non valido: lo si dice subito sotto il campo
  function checkSiteUrl() {
    const invalid = normalizeSiteUrl(siteUrlInput.value) === null;
    siteUrlInput.toggleAttribute('aria-invalid', invalid);
    if (invalid) siteUrlNote.textContent = 'Indirizzo non valido. Scrivilo per intero, per esempio https://www.miosito.it';
    else siteUrlNote.innerHTML = siteUrlHint;
    siteUrlNote.dataset.kind = invalid ? 'error' : '';
    return !invalid;
  }

  modeInputs.forEach((input) => input.addEventListener('change', () => {
    setMode(getMode());
    storage.setOutputMode(getMode());
  }));

  ['desktop', 'mobile'].forEach((device) => {
    posInputs[device].forEach((input) => input.addEventListener('change', () => {
      storage.setSwitcherPosition(device, getPosition(device));
    }));
  });

  adaptInput.addEventListener('change', () => storage.setSwitcherAdapt(adaptInput.checked));

  lookButtons.forEach((b) => b.addEventListener('click', () => {
    setLook(b.dataset.look);
    storage.setSwitcherLook(look);
  }));

  posModeButtons.forEach((b) => b.addEventListener('click', () => {
    setPosMode(b.dataset.posMode);
    storage.setSwitcherPosMode(posMode);
  }));

  promptInput.addEventListener('input', () => {
    storage.setSwitcherPrompt(promptInput.value);
    // Un testo diverso da quello per cui il modello ha scelto: la scelta non vale più
    if (resolved && resolved.resolvedFor !== promptInput.value.trim()) {
      resolved = null;
      resetPlacementNote();
    }
  });

  siteUrlInput.addEventListener('input', checkSiteUrl);
  siteUrlInput.addEventListener('blur', () => {
    const url = normalizeSiteUrl(siteUrlInput.value);
    if (url) siteUrlInput.value = url; // "miosito.it/" -> "https://miosito.it"
  });

  applySettings({
    desktop: storage.getSwitcherPosition('desktop'),
    mobile: storage.getSwitcherPosition('mobile'),
    adapt: storage.getSwitcherAdapt(),
    look: storage.getSwitcherLook(),
  });
  setPosMode(storage.getSwitcherPosMode());
  promptInput.value = storage.getSwitcherPrompt();
  setMode(storage.getOutputMode() === 'folders' ? 'folders' : 'full');

  const switcherConfig = () => {
    const base = { desktop: getPosition('desktop'), mobile: getPosition('mobile'), adapt: adaptInput.checked, look };
    const prompt = promptInput.value.trim();
    if (posMode !== 'custom' || !prompt) return base;
    return {
      ...base,
      mode: 'custom',
      prompt,
      ...(resolved && resolved.resolvedFor === prompt ? { placement: resolved.placement, resolvedFor: resolved.resolvedFor, signature: resolved.signature } : {}),
    };
  };

  return {
    // Per il pulsante "Prova la posizione": testo scritto e un modo per mostrare l'attesa e il risultato
    getPlacementPrompt: () => promptInput.value.trim(),
    onTryPlacement(handler) { tryBtn.addEventListener('click', handler); },
    setPlacementBusy(busy) {
      tryBtn.disabled = busy;
      spin.hidden = !busy;
      if (busy) { placementNote.textContent = 'Sto guardando la pagina e chiedendo a Groq…'; placementNote.dataset.kind = ''; }
    },
    setPlacementResult(result) {
      resolved = { placement: result.placement, resolvedFor: promptInput.value.trim(), signature: result.signature };
      showPlacementResult(result);
    },
    setPlacementError(message) {
      placementNote.textContent = message;
      placementNote.dataset.kind = 'error';
    },
    focusPlacementPrompt: () => promptInput.focus(),

    getConfig: () => ({
      outputMode: getMode(),
      switcher: switcherConfig(),
      siteUrl: normalizeSiteUrl(siteUrlInput.value) || '',
      siteUrlInvalid: getMode() === 'full' && !checkSiteUrl(),
    }),

    focusSiteUrl: () => siteUrlInput.focus(),

    // Progetto già fatto con il selettore: riprende posizioni, stile e indirizzo del sito.
    // La scelta "Progetto completo / Solo la cartella" resta quella dell'utente.
    applyManifest(manifest) {
      if (manifest?.siteUrl) {
        siteUrlInput.value = manifest.siteUrl;
        checkSiteUrl();
      }
      if (manifest?.switcher) applySettings(manifest.switcher);
    },
  };
}
