import { DEFAULT_SAVED_MODEL, STORAGE_KEYS } from '../config/constants.js';

// Wrapper sicuro su localStorage (può lanciare eccezioni in navigazione privata o con storage bloccato).
function read(key, fallback = '') {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage non disponibile: la sessione continua senza persistenza */
  }
}

export const storage = {
  getApiKey: () => read(STORAGE_KEYS.apiKey),
  setApiKey: (value) => write(STORAGE_KEYS.apiKey, value),
  getModel: () => read(STORAGE_KEYS.model) || DEFAULT_SAVED_MODEL,
  setModel: (value) => write(STORAGE_KEYS.model, value),
  getRawModel: () => read(STORAGE_KEYS.model, null),
  getTheme: () => read(STORAGE_KEYS.theme, null),
  setTheme: (value) => write(STORAGE_KEYS.theme, value),
  getOutputMode: () => read(STORAGE_KEYS.outputMode, null),
  setOutputMode: (value) => write(STORAGE_KEYS.outputMode, value),
  getSwitcherPosition: (device) => read(device === 'mobile' ? STORAGE_KEYS.switcherPosMobile : STORAGE_KEYS.switcherPosDesktop, null),
  setSwitcherPosition: (device, value) => write(device === 'mobile' ? STORAGE_KEYS.switcherPosMobile : STORAGE_KEYS.switcherPosDesktop, value),
  getSwitcherAdapt: () => read(STORAGE_KEYS.switcherAdapt, null) !== 'off',
  setSwitcherAdapt: (on) => write(STORAGE_KEYS.switcherAdapt, on ? 'on' : 'off'),
  // Lingue già prodotte per un progetto (per nome): serve ad avvisare se si ricarica il sito originale senza le cartelle tradotte
  getProjectLanguages(name) {
    try { return JSON.parse(read(STORAGE_KEYS.knownProjects, '{}'))[name] ?? []; } catch { return []; }
  },
  rememberProjectLanguages(name, codes) {
    let all = {};
    try { all = JSON.parse(read(STORAGE_KEYS.knownProjects, '{}')) ?? {}; } catch { all = {}; }
    delete all[name];
    all[name] = codes;
    const names = Object.keys(all);
    for (const old of names.slice(0, Math.max(0, names.length - 30))) delete all[old]; // al massimo 30 progetti
    write(STORAGE_KEYS.knownProjects, JSON.stringify(all));
  },
  getPreviewMode: () => read(STORAGE_KEYS.previewMode, null),
  setPreviewMode: (value) => write(STORAGE_KEYS.previewMode, value),
  getPreviewSync: () => read(STORAGE_KEYS.previewSync, null) !== 'off',
  setPreviewSync: (on) => write(STORAGE_KEYS.previewSync, on ? 'on' : 'off'),
};
