import { storage } from '../services/storage.js';
import { normalizeSwitcherSettings } from '../core/switcher.js';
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
  const picker = outputPanel.querySelector('#positionPicker');
  const siteUrlField = outputPanel.querySelector('#siteUrlField');
  const siteUrlInput = outputPanel.querySelector('#siteUrl');
  const siteUrlNote = outputPanel.querySelector('#siteUrlNote');
  const siteUrlHint = siteUrlNote.innerHTML;

  const getMode = () => modeInputs.find((i) => i.checked)?.value ?? 'full';
  const getPosition = (device) => posInputs[device].find((i) => i.checked)?.value;

  function setMode(mode) {
    modeInputs.forEach((i) => { i.checked = i.value === mode; });
    picker.hidden = mode !== 'full';
    siteUrlField.hidden = mode !== 'full';
    onModeChange(mode);
  }

  function setPosition(device, position) {
    posInputs[device].forEach((i) => { i.checked = i.value === position; });
  }

  // Applica i valori scelti (per i progetti vecchi li ricava dal formato precedente)
  function applySettings(raw) {
    const { desktop, mobile, adapt } = normalizeSwitcherSettings(raw);
    setPosition('desktop', desktop);
    setPosition('mobile', mobile);
    adaptInput.checked = adapt;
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

  siteUrlInput.addEventListener('input', checkSiteUrl);
  siteUrlInput.addEventListener('blur', () => {
    const url = normalizeSiteUrl(siteUrlInput.value);
    if (url) siteUrlInput.value = url; // "miosito.it/" -> "https://miosito.it"
  });

  applySettings({
    desktop: storage.getSwitcherPosition('desktop'),
    mobile: storage.getSwitcherPosition('mobile'),
    adapt: storage.getSwitcherAdapt(),
  });
  setMode(storage.getOutputMode() === 'folders' ? 'folders' : 'full');

  return {
    getConfig: () => ({
      outputMode: getMode(),
      switcher: { desktop: getPosition('desktop'), mobile: getPosition('mobile'), adapt: adaptInput.checked },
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
