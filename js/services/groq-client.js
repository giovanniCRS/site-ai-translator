import { DELAY_BETWEEN_CALLS_MS, GROQ_API_BASE, MAX_RETRIES, REQUEST_TIMEOUT_MS } from '../config/constants.js';
import { sleep } from '../utils/text.js';

// "6m50.832s", "1h2m3s", "300ms" -> secondi (null se non è una durata)
export function parseDuration(text) {
  const parts = [...String(text || '').matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g)];
  if (parts.length === 0) return null;
  const unit = { ms: 0.001, s: 1, m: 60, h: 3600 };
  return parts.reduce((sum, m) => sum + parseFloat(m[1]) * unit[m[2]], 0);
}

/**
 * Legge dalla risposta 429 di Groq quello che Groq dice davvero: quale limite è finito, quanto è stato usato,
 * tra quanto si libera. Niente stime: sono i valori scritti da Groq nel messaggio di errore e nell'header retry-after.
 * Esempio di messaggio: "Rate limit reached for model `openai/gpt-oss-120b` ... on tokens per day (TPD):
 * Limit 200000, Used 193487, Requested 7464. Please try again in 6m50.832s."
 * @returns {{ resource: 'tokens'|'requests'|null, window: 'minute'|'day'|'hour'|null, limit: number|null,
 *            used: number|null, requested: number|null, model: string|null, waitSec: number|null }}
 */
export function parseRateLimit(res, errText = '') {
  const text = String(errText || '');
  const num = (re) => { const m = text.match(re); return m ? Number(m[1]) : null; };
  const kind = text.match(/on\s+(tokens|requests)\s+per\s+(minute|day|hour)/i);
  const model = text.match(/for model\s+[`'"]?([\w./:-]+)[`'"]?/i);

  let waitSec = null;
  const header = res?.headers?.get?.('retry-after');
  if (header && Number.isFinite(parseFloat(header)) && parseFloat(header) > 0) waitSec = parseFloat(header);
  if (waitSec === null) {
    const m = text.match(/try again in\s+([0-9hms.]+)/i);
    if (m) waitSec = parseDuration(m[1].replace(/\.$/, ''));
  }

  return {
    resource: kind ? kind[1].toLowerCase() : null,
    window: kind ? kind[2].toLowerCase() : null,
    limit: num(/Limit\s+(\d+)/i),
    used: num(/Used\s+(\d+)/i),
    requested: num(/Requested\s+(\d+)/i),
    model: model ? model[1] : null,
    waitSec,
  };
}

// Attesa prima di riprovare: quella detta da Groq, più un secondo e mezzo di margine
export function extractRetrySeconds(res, errText, attempt) {
  const { waitSec } = parseRateLimit(res, errText);
  if (waitSec !== null && waitSec >= 0) return Math.ceil(waitSec + 1.5);
  return attempt * 15; // Groq non ha detto quanto: pausa progressiva
}

const nf = new Intl.NumberFormat('it-IT');

// "tra 6 min 51 s", "tra 2 h 5 min"
export function formatSpan(seconds) {
  const s = Math.max(1, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return m > 0 ? `${h} h ${m} min` : `${h} h`;
  if (m > 0) return s % 60 && m < 10 ? `${m} min ${s % 60} s` : `${m} min`;
  return `${s} s`;
}

// "alle 16:07", oppure "domani alle 02:15" / "giovedì alle 02:15" se non è oggi
export function formatResumeTime(at, now = Date.now()) {
  const when = new Date(at);
  const today = new Date(now);
  const time = when.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((dayStart(when) - dayStart(today)) / 86400000);
  if (diffDays === 0) return `alle ${time}`;
  if (diffDays === 1) return `domani alle ${time}`;
  return `${when.toLocaleDateString('it-IT', { weekday: 'long' })} alle ${time}`;
}

/**
 * Il messaggio per l'utente: cosa è finito, quanto, e a che ora si riprende (l'orario è "adesso + attesa detta da Groq").
 * @returns {{ title: string, text: string, resumeAt: number, long: boolean }}
 */
export function describeRateLimit(info, waitSec, now = Date.now()) {
  const model = info.model ? `"${info.model}"` : 'questo modello';
  const resumeAt = now + waitSec * 1000;
  const when = `${formatResumeTime(resumeAt, now)} (tra ${formatSpan(waitSec)})`;
  const used = info.limit && info.used !== null ? `Ne hai usati ${nf.format(info.used)} su ${nf.format(info.limit)}. ` : '';
  const what = info.resource === 'requests' ? 'richieste' : 'token';

  let title;
  let text;
  if (info.window === 'day') {
    title = `Hai finito ${info.resource === 'requests' ? 'le richieste' : 'i token'} di oggi per ${model}`;
    text = `${used}Groq dice che puoi riprovare ${when}. Riprende da sola, se lasci aperta questa pagina. `
      + 'Per non aspettare, fermala e scegli un altro modello: ogni modello ha il suo limite.';
  } else if (info.window === 'minute' || info.window === 'hour') {
    title = `Limite di ${what} al ${info.window === 'minute' ? 'minuto' : 'ora'} raggiunto per ${model}`;
    text = `${used}Groq dice che puoi riprovare ${when}. La traduzione riprende da sola.`;
  } else {
    title = 'Groq ha raggiunto il limite di utilizzo del tuo account';
    text = `Groq dice che puoi riprovare ${when}. La traduzione riprende da sola.`;
  }
  return { title, text, resumeAt, long: info.window === 'day' || waitSec >= 90 };
}

function isReasoningModel(model) {
  return model.includes('qwen') || model.includes('deepseek');
}

/**
 * Client per le API OpenAI-compatibili di Groq.
 * @param {{ logger: { warn: (msg: string) => void } }} deps
 */
export function createGroqClient({ logger }) {
  async function chat(messages, { apiKey, model, retries = MAX_RETRIES, signal }) {
    const body = { model, messages, temperature: 0.1 };

    if (isReasoningModel(model)) {
      body.reasoning_format = 'hidden';
      body.reasoning_effort = 'none';
    }

    for (let attempt = 1; attempt <= retries; attempt++) {
      // Una richiesta può restare appesa (rete che cade, server che non risponde): senza un tempo massimo la
      // traduzione si fermerebbe per sempre senza dire niente. Dopo REQUEST_TIMEOUT_MS si riprova.
      let res = null;
      let errText = '';
      let data = null;
      let trouble = null;
      const guard = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; guard.abort(); }, REQUEST_TIMEOUT_MS);
      const onUserAbort = () => guard.abort();
      if (signal?.aborted) { clearTimeout(timer); throw new DOMException('Interrotto', 'AbortError'); }
      signal?.addEventListener('abort', onUserAbort, { once: true });

      try {
        res = await fetch(`${GROQ_API_BASE}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(body),
          signal: guard.signal,
        });
        if (res.status === 429 || !res.ok) errText = await res.text();
        else data = await res.json();
      } catch (err) {
        if (signal?.aborted) throw err; // l'ha fermata l'utente
        trouble = timedOut
          ? `Groq non ha risposto entro ${Math.round(REQUEST_TIMEOUT_MS / 1000)} secondi`
          : 'la connessione con Groq è caduta';
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onUserAbort);
      }

      // Server in difficoltà (5xx) o rete: pausa breve e nuovo tentativo
      if (!trouble && res && res.status >= 500 && attempt < retries) trouble = `Groq ha risposto con un errore del server (${res.status})`;
      if (trouble) {
        if (attempt >= retries) throw new Error(`${trouble}, anche dopo ${retries} tentativi. Controlla la connessione e riprova.`);
        const pause = attempt * 5;
        logger.warn(`${trouble}. Riprovo tra ${pause}s (tentativo ${attempt + 1} di ${retries}).`);
        await sleep(pause * 1000, signal);
        continue;
      }

      if (res.status === 429 && attempt < retries) {
        const info = parseRateLimit(res, errText);
        const waitSec = extractRetrySeconds(res, errText, attempt);
        const notice = describeRateLimit(info, waitSec);
        const detail = attempt > 1 ? `(tentativo ${attempt} di ${retries})` : '';
        let end = null;
        if (typeof logger.wait === 'function') {
          end = logger.wait({ seconds: waitSec, title: notice.title, short: 'In pausa per il limite di Groq', detail, notice: notice.long ? notice : null });
        } else {
          logger.warn(`${notice.title}. Riprendo tra ${waitSec}s ${detail}`.trim());
        }
        if (notice.long) logger.info(`${notice.title}. ${notice.text}`);

        let outcome = 'Ripreso';
        try {
          await sleep(waitSec * 1000, signal);
        } catch (err) {
          outcome = 'Attesa interrotta';
          throw err;
        } finally {
          end?.(outcome);
        }
        continue;
      }

      if (!res.ok) throw new Error(`HTTP ${res.status}: ${errText}`);

      const content = data.choices?.[0]?.message?.content || '';
      await sleep(DELAY_BETWEEN_CALLS_MS, signal);
      return content;
    }
  }

  // Restituisce gli id dei modelli attivi sull'account.
  async function listModelIds(apiKey) {
    const res = await fetch(`${GROQ_API_BASE}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    return (json.data || []).map((m) => m.id).filter(Boolean);
  }

  return { chat, listModelIds };
}
