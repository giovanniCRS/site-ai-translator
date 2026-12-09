// Logger che scrive nel terminale della UI e tiene aggiornata la riga di stato (cosa sta facendo ora, con rotellina).
// Il core dipende solo dall'interfaccia { info, dim, warn, error, success, node } più, facoltativi, status e wait:
// chi non li ha (per esempio i test) funziona lo stesso.

const formatClock = (seconds) => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function createLogger({ terminalBody, errBadge, consoleDot, consoleDrawer, liveStatus, liveStatusText, quotaNotice, quotaTitle, quotaText, quotaClock }) {
  let errorCount = 0;
  let unseen = 0; // errori e avvisi arrivati mentre il terminale era chiuso

  const isOpen = () => consoleDrawer?.classList.contains('open');

  function setDot() {
    if (!consoleDot) return;
    consoleDot.hidden = unseen === 0;
    consoleDot.textContent = unseen > 9 ? '9+' : String(unseen);
  }

  function write(level, message) {
    const line = document.createElement('div');
    line.className = `log-line log-${level}`;

    const time = document.createElement('span');
    time.className = 'log-time';
    time.textContent = new Date().toLocaleTimeString('it-IT');

    line.append(time, document.createTextNode(message));
    terminalBody.appendChild(line);
    terminalBody.scrollTop = terminalBody.scrollHeight;

    if (level === 'error') {
      errorCount++;
      errBadge.textContent = `${errorCount} ${errorCount === 1 ? 'errore' : 'errori'}`;
      errBadge.style.display = 'inline-block';
    }
    if ((level === 'error' || level === 'warn') && !isOpen()) { unseen++; setDot(); }
    return line;
  }

  function clear() {
    terminalBody.innerHTML = '';
    errorCount = 0;
    errBadge.style.display = 'none';
    unseen = 0;
    setDot();
  }

  // ---------- Riga di stato: cosa sta facendo ora ----------
  let activity = ''; // l'ultima attività (non di attesa), a cui si torna quando un'attesa finisce

  function status(text, { waiting = false } = {}) {
    if (!liveStatus) return;
    if (!waiting) activity = text || '';
    if (!text) { liveStatus.hidden = true; return; }
    liveStatus.hidden = false;
    liveStatus.classList.toggle('waiting', waiting);
    liveStatusText.textContent = text;
  }

  // ---------- Attesa: conto alla rovescia nel terminale e nella riga di stato ----------
  // Restituisce una funzione da chiamare quando l'attesa finisce (anche se interrotta).
  function wait({ seconds, title, short = title, detail = '', notice = null }) {
    const started = Date.now();
    const line = write('wait', '');
    const spinner = document.createElement('span');
    spinner.className = 'spinner small';
    spinner.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    line.append(spinner, text);

    const showNotice = Boolean(notice && quotaNotice);
    const render = () => {
      const left = Math.max(0, seconds - (Date.now() - started) / 1000);
      text.textContent = ` ${title}. Riprendo da solo tra ${formatClock(left)}.${detail ? ` ${detail}` : ''}`;
      // Con il riquadro grande la riga di stato sarebbe una ripetizione
      if (!showNotice) status(`${short} · riprendo tra ${formatClock(left)}`, { waiting: true });
    };
    // Attese lunghe (limite giornaliero): un riquadro ben visibile con il motivo e l'orario in cui si riprende
    if (showNotice) {
      status('', { waiting: true });
      quotaTitle.textContent = notice.title;
      quotaText.textContent = notice.text;
      quotaNotice.hidden = false;
    }
    const renderNotice = () => {
      if (!showNotice) return;
      const left = Math.max(0, (notice.resumeAt - Date.now()) / 1000);
      const h = Math.floor(left / 3600);
      const rest = formatClock(left % 3600);
      quotaClock.textContent = h > 0 ? `Riprende tra ${h}:${rest.padStart(5, '0')}` : `Riprende tra ${rest}`;
    };
    render();
    renderNotice();
    const timer = setInterval(() => { render(); renderNotice(); }, 500);

    return (outcome = 'Ripreso') => {
      clearInterval(timer);
      if (showNotice) quotaNotice.hidden = true;
      const total = (Date.now() - started) / 1000;
      const when = document.createElement('span');
      when.className = 'log-time';
      when.textContent = new Date().toLocaleTimeString('it-IT');
      line.className = 'log-line log-dim';
      line.replaceChildren(when, document.createTextNode(outcome === 'Ripreso' ? `Pausa per il limite di Groq finita dopo ${formatClock(total)}: la traduzione riprende.` : `${outcome} dopo ${formatClock(total)}.`));
      status(activity);
    };
  }

  return {
    info: (msg) => write('info', msg),
    dim: (msg) => write('dim', msg),
    warn: (msg) => write('warn', msg),
    error: (msg) => write('error', msg),
    success: (msg) => write('success', msg),
    node: (msg) => write('node', msg),
    status,
    wait,
    markSeen() { unseen = 0; setDot(); },
    clear,
  };
}
