import { storage } from '../services/storage.js';

// Terminale: pannello a destra. Resta chiuso finché non lo si apre (pulsante in alto o "Dettagli" nella riga di stato).
// Su schermi larghi la pagina gli lascia posto, su quelli stretti si sovrappone. L'ultima scelta viene ricordata.
export function initConsoleDock({ app, consoleDrawer, consoleBtn, closeConsoleBtn, openConsoleBtn, clearTermBtn }, logger) {
  function setOpen(open, { remember = true, focus = false } = {}) {
    consoleDrawer.classList.toggle('open', open);
    consoleDrawer.setAttribute('aria-hidden', String(!open));
    consoleDrawer.inert = !open;
    app.classList.toggle('console-open', open);
    consoleBtn.setAttribute('aria-expanded', String(open));
    consoleBtn.setAttribute('aria-label', open ? 'Chiudi il terminale' : 'Apri il terminale');
    if (open) logger.markSeen();
    if (remember) storage.setConsoleOpen(open);
    if (open && focus) closeConsoleBtn.focus();
    if (!open && focus) consoleBtn.focus();
  }

  const isOpen = () => consoleDrawer.classList.contains('open');

  consoleBtn.addEventListener('click', () => setOpen(!isOpen()));
  closeConsoleBtn.addEventListener('click', () => setOpen(false, { focus: true }));
  openConsoleBtn.addEventListener('click', () => setOpen(true, { focus: true }));
  clearTermBtn.addEventListener('click', () => logger.clear());

  // Esc chiude il terminale solo se si sta usando lui
  consoleDrawer.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); setOpen(false, { focus: true }); }
  });

  setOpen(storage.getConsoleOpen(), { remember: false });
  return { open: () => setOpen(true), close: () => setOpen(false), isOpen };
}
