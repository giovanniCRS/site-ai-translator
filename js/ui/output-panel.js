import { storage } from '../services/storage.js';
import { normalizeSiteUrl } from '../utils/url.js';

const POSITIONS = ['auto', 'top-left', 'top-right', 'bottom-left', 'bottom-right'];

/**
 * Pannello "Cosa scaricare": progetto completo (con selettore lingue) oppure solo la cartella tradotta,
 * più la posizione del bottone. Le scelte vengono ricordate tra una visita e l'altra.
 */
export function initOutputPanel({ outputPanel }, { onModeChange }) {
  const modeInputs = [...outputPanel.querySelectorAll('input[name="outputMode"]')];
  const posInputs = [...outputPanel.querySelectorAll('input[name="switcherPos"]')];
  const picker = outputPanel.querySelector('#positionPicker');
  const siteUrlField = outputPanel.querySelector('#siteUrlField');
  const siteUrlInput = outputPanel.querySelector('#siteUrl');
  const siteUrlNote = outputPanel.querySelector('#siteUrlNote');
  const siteUrlHint = siteUrlNote.innerHTML;

  const getMode = () => modeInputs.find((i) => i.checked)?.value ?? 'full';
  const getPosition = () => posInputs.find((i) => i.checked)?.value ?? 'auto';

  function setMode(mode) {
    modeInputs.forEach((i) => { i.checked = i.value === mode; });
    picker.hidden = mode !== 'full';
    siteUrlField.hidden = mode !== 'full';
    onModeChange(mode);
  }

  function setPosition(position) {
    const value = POSITIONS.includes(position) ? position : 'auto';
    posInputs.forEach((i) => { i.checked = i.value === value; });
    picker.dataset.value = value;
  }

  modeInputs.forEach((input) => input.addEventListener('change', () => {
    setMode(getMode());
    storage.setOutputMode(getMode());
  }));

  posInputs.forEach((input) => input.addEventListener('change', () => {
    setPosition(getPosition());
    storage.setSwitcherPosition(getPosition());
  }));

  // Indirizzo non valido: lo si dice subito sotto il campo
  function checkSiteUrl() {
    const invalid = normalizeSiteUrl(siteUrlInput.value) === null;
    siteUrlInput.toggleAttribute('aria-invalid', invalid);
    if (invalid) siteUrlNote.textContent = 'Indirizzo non valido. Scrivilo per intero, per esempio https://www.miosito.it';
    else siteUrlNote.innerHTML = siteUrlHint;
    siteUrlNote.dataset.kind = invalid ? 'error' : '';
    return !invalid;
  }

  siteUrlInput.addEventListener('input', checkSiteUrl);
  siteUrlInput.addEventListener('blur', () => {
    const url = normalizeSiteUrl(siteUrlInput.value);
    if (url) siteUrlInput.value = url; // "miosito.it/" -> "https://miosito.it"
  });

  setPosition(storage.getSwitcherPosition());
  setMode(storage.getOutputMode() === 'folders' ? 'folders' : 'full');

  return {
    getConfig: () => ({
      outputMode: getMode(),
      switcherPosition: getPosition(),
      siteUrl: normalizeSiteUrl(siteUrlInput.value) || '',
      siteUrlInvalid: getMode() === 'full' && !checkSiteUrl(),
    }),

    focusSiteUrl: () => siteUrlInput.focus(),

    // Progetto già fatto con il selettore: riprende la sua posizione e l'indirizzo del sito.
    // La scelta "Progetto completo / Solo la cartella" resta quella dell'utente.
    applyManifest(manifest) {
      if (manifest?.siteUrl) {
        siteUrlInput.value = manifest.siteUrl;
        checkSiteUrl();
      }
      if (manifest?.switcher) setPosition(manifest.switcher.position);
    },
  };
}
