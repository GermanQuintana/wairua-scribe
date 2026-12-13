// Wairua Scribe — transcripción mediante APIs externas («trae tu propia clave»).
//
// La web actúa solo como interfaz: el navegador del usuario llama DIRECTAMENTE
// al proveedor con la clave del propio usuario. Ni el audio ni la clave pasan
// por servidores de Wairua. A diferencia del modo local, aquí el audio SÍ sale
// del equipo: la interfaz lo avisa e indica dónde lo procesa cada proveedor.
//
// Datos de la tabla comparativa: revisados el 13-12-2026 (ver README).
// Los identificadores de modelo y los endpoints son editables desde la interfaz
// porque los proveedores los renuevan cada pocos meses.

const SR = 16000;
const MB = 1048576;
const LANG = { spanish: 'es', galician: 'gl', catalan: 'ca', portuguese: 'pt', english: 'en', auto: null };
const BCP47 = { es: 'es-ES', gl: 'gl-ES', ca: 'ca-ES', pt: 'pt-PT', en: 'en-US' };

export class CloudError extends Error {
  constructor(code, detail = '', status = 0) { super(code); this.code = code; this.detail = detail; this.status = status; }
}

/* ============================================================
   Catálogo de proveedores
   eu: 'yes' (se procesa en la UE) · 'opt' (posible, con condiciones) · 'no'
   wer: índice AA-WER de Artificial Analysis (inglés; menor es mejor) salvo nota
   ============================================================ */
export const PROVIDERS = [
  {
    id: 'azure', status: 'test', name: 'Microsoft MAI-Transcribe', model: 'MAI-Transcribe-2.5',
    keyUrl: 'https://portal.azure.com', keyHint: 'Clave del recurso Azure Speech / Foundry',
    regions: [
      { v: 'westeurope', es: 'West Europe · Países Bajos (UE)', en: 'West Europe · Netherlands (EU)', eu: true },
      { v: 'northeurope', es: 'North Europe · Irlanda (UE)', en: 'North Europe · Ireland (EU)', eu: true },
      { v: 'swedencentral', es: 'Sweden Central · Suecia (UE)', en: 'Sweden Central · Sweden (EU)', eu: true },
      { v: 'eastus', es: 'East US · EE. UU.', en: 'East US · USA', eu: false },
      { v: 'westus', es: 'West US · EE. UU.', en: 'West US · USA', eu: false },
    ],
    regionNote: { es: 'Debe coincidir con la región en la que creaste el recurso.', en: 'Must match the region where you created the resource.' },
    eu: 'yes', diar: true, accept: /\.(wav|mp3|flac|ogg|opus)$/i, maxBytes: 200 * MB, chunkMin: 20,
    t: { wer: '1,95 %', speed: '≈340×', langs: '65', gl: true, price: '≈0,10 $/h',
      diar: { es: 'Sí', en: 'Yes' },
      where: { es: 'La región de tu recurso Azure: puedes elegir Países Bajos, Irlanda o Suecia. Azure declara que no procesa fuera de esa región.', en: 'Your Azure resource region: Netherlands, Ireland or Sweden available. Azure states data is not processed outside it.' },
      pro: { es: 'El más preciso de los verificados; UE real; vocabulario propio (hasta 10 000 términos); gallego y catalán.', en: 'Most accurate we verified; true EU processing; custom vocabulary (up to 10,000 terms); Galician and Catalan.' },
      con: { es: 'Exige cuenta Azure y crear un recurso; versión preliminar (dic. 2026).', en: 'Needs an Azure account and resource; public preview (Dec 2026).' } },
  },
  {
    id: 'mistral', status: 'test', name: 'Mistral Voxtral Transcribe', model: 'voxtral-mini-latest',
    keyUrl: 'https://console.mistral.ai', keyHint: 'Clave de La Plateforme',
    eu: 'opt', diar: true, accept: /\.(wav|mp3|m4a|flac|ogg)$/i, maxBytes: 500 * MB, chunkMin: 30,
    t: { wer: '2,1–2,2 %', speed: '≈70–80×', langs: '53', gl: null, price: '≈0,21 $/h',
      diar: { es: 'Sí', en: 'Yes' },
      where: { es: 'Empresa francesa; ofrece endpoints europeo, estadounidense y global. Confirma en tu consola que usas el europeo.', en: 'French company; European, US and global endpoints. Confirm in your console that you use the European one.' },
      pro: { es: 'Proveedor europeo; diarización; hasta 3 h por petición.', en: 'European vendor; diarization; up to 3 h per request.' },
      con: { es: 'Las marcas de tiempo no admiten fijar el idioma (se detecta solo). Gallego sin confirmar.', en: 'Timestamps cannot be combined with a fixed language (auto-detected). Galician unconfirmed.' } },
  },
  {
    id: 'gemini', status: 'test', name: 'Google Gemini Transcribe', model: 'gemini-transcribe-1',
    keyUrl: 'https://aistudio.google.com/apikey', keyHint: 'Clave de Google AI Studio',
    eu: 'no', diar: true, accept: /\.(wav|mp3|flac|ogg|aac)$/i, maxBytes: 12 * MB, chunkMin: 5,
    t: { wer: '2,18 %', speed: '—', langs: '93', gl: null, price: '≈0,19 $/h',
      diar: { es: 'Sí, hasta 8 voces (mejor en clips de menos de 15 min)', en: 'Yes, up to 8 voices (best under 15 min)' },
      where: { es: 'Infraestructura global de Google; la API con clave no permite elegir región.', en: 'Google global infrastructure; the key-based API offers no region choice.' },
      pro: { es: 'Más idiomas; audios de hasta 8 h; vocabulario propio (1 000 términos). Lanzado el 10-12-2026.', en: 'Most languages; audio up to 8 h; custom vocabulary (1,000 terms). Launched 10 Dec 2026.' },
      con: { es: 'Sin residencia en la UE con clave simple; aquí se envía en bloques de 5 min.', en: 'No EU residency with a plain key; sent here in 5-min blocks.' } },
  },
  {
    id: 'xai', status: 'test', name: 'xAI Grok Speech to Text', model: 'grok-voice-transcribe-2.0',
    keyUrl: 'https://console.x.ai', keyHint: 'Clave de la consola de xAI',
    eu: 'no', diar: true, accept: /\.(wav|mp3|m4a|flac|ogg|opus|webm|mp4)$/i, maxBytes: 450 * MB, chunkMin: 30,
    t: { wer: '2,29 %', speed: '≈175×', langs: '38', gl: null, price: '≈0,10 $/h',
      diar: { es: 'Sí', en: 'Yes' },
      where: { es: 'EE. UU. No hay endpoint europeo documentado para voz, y xAI advierte de que un endpoint regional no garantiza residencia de datos.', en: 'USA. No documented EU endpoint for speech; xAI warns a regional endpoint is no residency guarantee.' },
      pro: { es: 'Barato y rápido; términos clave (100); archivos de hasta 500 MB.', en: 'Cheap and fast; key terms (100); files up to 500 MB.' },
      con: { es: 'Fuera de la UE. xAI desaconseja usar la clave desde el navegador: puede bloquearlo (CORS).', en: 'Outside the EU. xAI advises against browser-side keys: it may be blocked (CORS).' } },
  },
  {
    id: 'elevenlabs', status: 'test', name: 'ElevenLabs Scribe', model: 'scribe_v2',
    keyUrl: 'https://elevenlabs.io/app/settings/api-keys', keyHint: 'Clave de ElevenLabs',
    eu: 'opt', diar: true, accept: /\.(wav|mp3|m4a|flac|ogg|opus|webm|mp4|aac)$/i, maxBytes: 1000 * MB, chunkMin: 30,
    t: { wer: '2,18 % (v3: 1,95 %)', speed: '≈85×', langs: '90+', gl: null, price: '≈0,20–0,22 $/h',
      diar: { es: 'Sí, hasta 32 voces', en: 'Yes, up to 32 voices' },
      where: { es: 'EE. UU. por defecto. Residencia en la UE solo en el plan Enterprise.', en: 'USA by default. EU residency on the Enterprise plan only.' },
      pro: { es: 'La mejor diarización publicada; marca eventos (risas, ruidos); términos clave.', en: 'Best published diarization; tags audio events; key terms.' },
      con: { es: 'Fuera de la UE salvo Enterprise.', en: 'Outside the EU unless Enterprise.' } },
  },
  {
    id: 'openai', status: 'test', name: 'OpenAI GPT-Transcribe', model: 'gpt-transcribe',
    keyUrl: 'https://platform.openai.com/api-keys', keyHint: 'Clave de la plataforma de OpenAI',
    regions: [
      { v: 'api.openai.com', es: 'Global (EE. UU.)', en: 'Global (USA)', eu: false },
      { v: 'eu.api.openai.com', es: 'Europa · requiere un proyecto con residencia UE', en: 'Europe · requires an EU-residency project', eu: true },
    ],
    regionNote: { es: 'La residencia europea solo está abierta a organizaciones admitidas por OpenAI (+10 % de precio) y no hemos verificado que este modelo esté incluido.', en: 'EU residency is only open to eligible organisations (+10% price) and we have not verified this model is covered.' },
    eu: 'opt', diar: false, noTs: true, accept: /\.(wav|mp3|m4a|flac|ogg|webm|mp4)$/i, maxBytes: 24 * MB, chunkMin: 5,
    t: { wer: '≈3,3 %', speed: '—', langs: '50+', gl: true, price: '≈0,27 $/h',
      diar: { es: 'Solo con gpt-4o-transcribe-diarize (retirada: 26-02-2027)', en: 'Only with gpt-4o-transcribe-diarize (retires 26 Feb 2027)' },
      where: { es: 'EE. UU. / global. Europa solo para organizaciones con residencia de datos contratada.', en: 'USA / global. Europe only for organisations with data residency.' },
      pro: { es: 'Fácil de contratar; acepta instrucciones y palabras clave.', en: 'Easy to sign up; accepts prompts and keywords.' },
      con: { es: 'Sin marcas de tiempo (aquí: una por bloque de 5 min); 25 MB por archivo; menos preciso que los anteriores. whisper-1 y gpt-4o-transcribe se retiran en febrero de 2027.', en: 'No timestamps (here: one per 5-min block); 25 MB per file; less accurate than the above. whisper-1 and gpt-4o-transcribe retire in Feb 2027.' } },
  },
  {
    id: 'cohere', status: 'test', name: 'Cohere Transcribe 2', model: 'cohere-transcribe-2.0',
    keyUrl: 'https://dashboard.cohere.com/api-keys', keyHint: 'Clave de Cohere (la de prueba es gratuita, con límites)',
    eu: 'no', diar: false, noTs: true, only: ['es', 'pt', 'en'], accept: /\.(wav|mp3|flac|ogg)$/i, maxBytes: 24 * MB, chunkMin: 5,
    t: { wer: '4,39 %*', speed: '—', langs: '14', gl: false, price: { es: 'Gratis con límites', en: 'Free, rate-limited' },
      diar: { es: 'No', en: 'No' },
      where: { es: 'Empresa canadiense; no publica región para esta API. Sus pesos son abiertos (Apache 2.0): se puede alojar en servidor propio.', en: 'Canadian company; no region published for this API. Open weights (Apache 2.0): can be self-hosted.' },
      pro: { es: 'El mejor modelo abierto (dic. 2026); versión Nano de 450 M para equipos modestos.', en: 'Best open model (Dec 2026); 450M Nano version for modest hardware.' },
      con: { es: 'Sin diarización; 14 idiomas (ni gallego ni catalán); 25 MB por archivo. *Cifra de otra prueba (Open ASR Leaderboard), no comparable con las demás.', en: 'No diarization; 14 languages (no Galician or Catalan); 25 MB per file. *Different benchmark (Open ASR Leaderboard), not comparable.' } },
  },
  {
    id: 'groq', status: 'test', name: 'Whisper large-v3 (Groq)', model: 'whisper-large-v3-turbo',
    keyUrl: 'https://console.groq.com/keys', keyHint: 'Clave de Groq',
    eu: 'no', diar: false, accept: /\.(wav|mp3|m4a|flac|ogg|webm|mp4)$/i, maxBytes: 24 * MB, chunkMin: 8,
    t: { wer: '—', speed: { es: 'Muy alta', en: 'Very high' }, langs: '99', gl: true, price: { es: 'Bajo (ver tarifa)', en: 'Low (see pricing)' },
      diar: { es: 'No', en: 'No' },
      where: { es: 'EE. UU.', en: 'USA' },
      pro: { es: 'El mismo Whisper que usamos en local, en su versión grande; gallego y catalán; marcas de tiempo.', en: 'The same Whisper we run locally, in its large version; Galician and Catalan; timestamps.' },
      con: { es: 'Sin diarización; puede inventar texto en silencios, como todo Whisper.', en: 'No diarization; can invent text in silences, like any Whisper.' } },
  },
];
export const provider = id => PROVIDERS.find(p => p.id === id);

// Estado de verificación de cada proveedor. Se cambia a mano en el campo
// `status` de arriba según se vaya probando con claves reales:
//   'ok'   → comprobado: funciona desde el navegador
//   'test' → integrado pero sin comprobar (se puede elegir, con aviso)
//   'off'  → no disponible (aparece en la lista, desactivado); motivo en `statusNote`
export const STATUS = {
  ok: { es: 'Disponible', en: 'Available' },
  test: { es: 'En pruebas', en: 'In testing' },
  off: { es: 'No disponible', en: 'Not available' },
};

/* ============================================================
   Utilidades de audio
   ============================================================ */
function wavBlob(pcm) {
  const buf = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0, o = 44; i < pcm.length; i++, o += 2) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

// Corta en bloques de como máximo `minutes`, buscando el punto más silencioso
// en los 20 s anteriores al límite para no partir palabras.
export function splitPoints(pcm, minutes) {
  const max = Math.floor(minutes * 60 * SR), win = SR * 20, hop = Math.floor(SR * 0.05);
  const cuts = [0];
  let pos = 0;
  while (pcm.length - pos > max) {
    const hi = pos + max, lo = hi - win;
    let best = hi, bestE = Infinity;
    for (let i = lo; i + hop <= hi; i += hop) {
      let e = 0;
      for (let j = i; j < i + hop; j += 8) e += pcm[j] * pcm[j];
      if (e < bestE) { bestE = e; best = i + (hop >> 1); }
    }
    cuts.push(best); pos = best;
  }
  cuts.push(pcm.length);
  return cuts;
}

const b64 = blob => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});
const secs = v => typeof v === 'number' ? v : parseFloat(String(v ?? '0')) || 0;

// Agrupa palabras con tiempo en frases: cambia de frase al cambiar de hablante,
// tras una pausa larga o al acumular demasiado texto después de un punto.
function groupWords(words, joiner = ' ') {
  const out = [];
  let cur = null;
  for (const w of words) {
    const txt = w.text ?? '';
    if (!txt) continue;
    const blank = !txt.trim();
    const brk = cur && !blank && (
      (w.speaker ?? null) !== (cur.speaker ?? null) ||
      w.start - cur.end > 1.2 ||
      (cur.n >= 14 && /[.!?…]$/.test(cur.text.trim())) || cur.n >= 60);
    if (!cur || brk) {
      if (blank) continue;
      cur = { start: w.start, end: w.end, text: '', speaker: w.speaker ?? null, n: 0 };
      out.push(cur);
    }
    cur.text += (cur.text && joiner ? joiner : '') + txt;
    if (!blank) { cur.end = w.end ?? cur.end; cur.n++; }
  }
  return out.map(({ n, ...s }) => ({ ...s, text: s.text.replace(/\s+/g, ' ').trim() })).filter(s => s.text);
}

/* ============================================================
   Llamadas HTTP
   ============================================================ */
async function call(url, init, signal) {
  let r;
  try { r = await fetch(url, { ...init, signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); }
  catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new CloudError('NETWORK', e.message);   // red caída o CORS (el navegador no los distingue)
  }
  const raw = await r.text();
  let data = null;
  try { data = JSON.parse(raw); } catch {}
  if (!r.ok) {
    const msg = data?.error?.message || data?.message || data?.detail?.message || (typeof data?.detail === 'string' ? data.detail : '') || (typeof data?.error === 'string' ? data.error : '') || raw.slice(0, 300);
    const code = r.status === 401 || r.status === 403 ? 'AUTH' : r.status === 429 ? 'RATE' : r.status === 413 ? 'TOO_BIG' : 'HTTP';
    throw new CloudError(code, msg, r.status);
  }
  return data ?? { text: raw };
}
const form = pairs => { const f = new FormData(); for (const [k, v, n] of pairs) if (v != null && v !== '') n ? f.append(k, v, n) : f.append(k, v); return f; };
const bearer = key => ({ Authorization: 'Bearer ' + key });

/* ============================================================
   Adaptadores: (blob, nombre, opciones) → [{start,end,text,speaker?}]
   Tiempos relativos al inicio del blob. Sin marcas de tiempo → un solo
   segmento sin `end` (lo completa quien llama).
   ============================================================ */
async function openaiLike(base, blob, name, o) {
  const m = o.model;
  const pairs = [['model', m]];
  if (/diarize/.test(m)) pairs.push(['response_format', 'diarized_json'], ['chunking_strategy', 'auto']);
  else if (/whisper/.test(m)) pairs.push(['response_format', 'verbose_json'], ['language', o.lang], ['temperature', '0']);
  else pairs.push(['response_format', 'json']);   // gpt-transcribe: idioma autodetectado
  pairs.push(['file', blob, name]);
  const d = await call(`${base}/audio/transcriptions`, { method: 'POST', headers: bearer(o.key), body: form(pairs) }, o.signal);
  if (Array.isArray(d.segments) && d.segments.length)
    return d.segments.map(s => ({ start: secs(s.start), end: secs(s.end), text: String(s.text || '').trim(), speaker: s.speaker ?? null })).filter(s => s.text);
  return d.text ? [{ start: 0, text: d.text.trim() }] : [];
}

const ADAPTERS = {
  openai: (blob, name, o) => openaiLike(`https://${o.region || 'api.openai.com'}/v1`, blob, name, o),
  groq: (blob, name, o) => openaiLike('https://api.groq.com/openai/v1', blob, name, o),

  async xai(blob, name, o) {
    // `file` debe ser el último campo del formulario (requisito de la API).
    const body = form([['model', o.model], ['language', o.lang], ['format', o.lang ? 'true' : null], ['diarize', o.diarize ? 'true' : null], ['file', blob, name]]);
    const d = await call('https://api.x.ai/v1/stt', { method: 'POST', headers: bearer(o.key), body }, o.signal);
    if (d.words?.length) return groupWords(d.words.map(w => ({ text: w.text, start: secs(w.start), end: secs(w.end), speaker: w.speaker })));
    return d.text ? [{ start: 0, text: d.text.trim() }] : [];
  },

  async azure(blob, name, o) {
    const r = (o.region || 'westeurope').trim();
    const host = r.includes('.') ? r.replace(/^https?:\/\//, '').replace(/\/.*$/, '') : `${r}.api.cognitive.microsoft.com`;
    const def = { enhancedMode: { enabled: true, model: o.model } };
    if (o.lang) def.locales = [o.lang];
    if (o.diarize) def.diarization = { enabled: true };
    const body = form([['audio', blob, name], ['definition', JSON.stringify(def)]]);
    const d = await call(`https://${host}/speechtotext/transcriptions:transcribe?api-version=2025-10-15`,
      { method: 'POST', headers: { 'Ocp-Apim-Subscription-Key': o.key }, body }, o.signal);
    if (d.phrases?.length) return d.phrases.map(p => ({
      start: (p.offsetMilliseconds || 0) / 1000, end: ((p.offsetMilliseconds || 0) + (p.durationMilliseconds || 0)) / 1000,
      text: String(p.text || '').trim(), speaker: p.speaker ?? null })).filter(s => s.text);
    const t = (d.combinedPhrases || []).map(p => p.text).join(' ').trim();
    return t ? [{ start: 0, text: t }] : [];
  },

  async gemini(blob, name, o) {
    const cfg = {};
    if (o.lang) cfg.languageCodes = [BCP47[o.lang] || o.lang];
    if (o.diarize) cfg.diarization = true; else cfg.wordTimestamp = true;
    const body = JSON.stringify({
      contents: [{ parts: [{ inlineData: { mimeType: blob.type || 'audio/wav', data: await b64(blob) } }] }],
      generationConfig: { audioTranscriptionConfig: cfg },
    });
    const d = await call(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(o.model)}:generateContent`,
      { method: 'POST', headers: { 'x-goog-api-key': o.key, 'Content-Type': 'application/json' }, body }, o.signal);
    const parts = d.candidates?.[0]?.content?.parts || [];
    const words = [];
    for (const p of parts) {
      const at = p.audioTranscription; if (!at) continue;
      for (const w of at.words || []) words.push({ text: w.word ?? w.text, start: secs(w.startOffset), end: secs(w.endOffset), speaker: w.speakerLabel ?? at.speakerLabel ?? null });
    }
    if (words.length) return groupWords(words);
    const t = parts.map(p => p.text || '').join(' ').trim();
    return t ? [{ start: 0, text: t }] : [];
  },

  async mistral(blob, name, o) {
    // Las marcas de tiempo no son compatibles con `language`: se prioriza
    // tener segmentos (y hablantes) y se deja la detección automática.
    const body = form([['model', o.model], ['timestamp_granularities', 'segment'], ['diarize', o.diarize ? 'true' : null], ['file', blob, name]]);
    const d = await call('https://api.mistral.ai/v1/audio/transcriptions', { method: 'POST', headers: bearer(o.key), body }, o.signal);
    if (d.segments?.length) return d.segments.map(s => ({ start: secs(s.start), end: secs(s.end), text: String(s.text || '').trim(), speaker: s.speaker_id ?? null })).filter(s => s.text);
    return d.text ? [{ start: 0, text: d.text.trim() }] : [];
  },

  async elevenlabs(blob, name, o) {
    const body = form([['model_id', o.model], ['language_code', o.lang], ['diarize', o.diarize ? 'true' : null], ['timestamps_granularity', 'word'], ['tag_audio_events', 'false'], ['file', blob, name]]);
    const d = await call('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': o.key }, body }, o.signal);
    if (d.words?.length) return groupWords(d.words.filter(w => w.type !== 'audio_event').map(w => ({ text: w.text, start: secs(w.start), end: secs(w.end), speaker: w.speaker_id })), '');
    return d.text ? [{ start: 0, text: d.text.trim() }] : [];
  },

  async cohere(blob, name, o) {
    const body = form([['model', o.model], ['language', o.lang], ['file', blob, name]]);
    const d = await call('https://api.cohere.com/v2/audio/transcriptions', { method: 'POST', headers: bearer(o.key), body }, o.signal);
    return d.text ? [{ start: 0, text: String(d.text).trim() }] : [];
  },
};

/* ============================================================
   Orquestación
   ============================================================ */
// Etiquetas de hablante estables y legibles: 1, 2, 3… por orden de aparición.
function speakerNamer() {
  const seen = new Map();
  return (block, id) => {
    if (id == null || id === '') return null;
    const k = block + '|' + id;
    if (!seen.has(k)) seen.set(k, seen.size + 1);
    return seen.get(k);
  };
}

/**
 * @param {object} a
 * @param {File} a.file           archivo original
 * @param {() => Promise<Float32Array>} a.decode  audio a 16 kHz mono (solo si hay que trocear)
 * @param {string} a.providerId · a.key · a.model · a.region · a.language (valor del selector)
 * @param {boolean} a.diarize
 * @param {(ev:object)=>void} a.onEvent  {type:'stage'|'progress', …}
 * @param {AbortSignal} a.signal
 * @returns {Promise<{chunks:Array, duration:number, blocks:number}>}
 */
export async function transcribeCloud(a) {
  const p = provider(a.providerId);
  if (!p || p.status === 'off') throw new CloudError('NO_PROVIDER');
  const lang = LANG[a.language] ?? null;
  if (p.only && lang && !p.only.includes(lang)) throw new CloudError('LANG', a.language);
  const o = { key: a.key.trim(), model: (a.model || p.model).trim(), region: a.region, lang, diarize: !!a.diarize && (p.diar || /diarize/.test(a.model || '')), signal: a.signal };
  const run = ADAPTERS[p.id];
  const name = speakerNamer();
  const direct = !p.noTs && a.file.size <= p.maxBytes && p.accept.test(a.file.name);
  const chunks = [];

  if (direct) {
    a.onEvent({ type: 'stage', stage: 'upload', blocks: 1 });
    const segs = await run(a.file, a.file.name, o);
    for (const s of segs) chunks.push({ start: s.start, end: s.end ?? s.start + 5, text: s.text, speaker: name(0, s.speaker) });
    const duration = chunks.length ? chunks[chunks.length - 1].end : 0;
    a.onEvent({ type: 'progress', chunks, position: duration, duration, block: 1, blocks: 1 });
    return { chunks, duration, blocks: 1 };
  }

  a.onEvent({ type: 'stage', stage: 'decode' });
  const pcm = await a.decode();
  const duration = pcm.length / SR;
  const cuts = splitPoints(pcm, p.chunkMin);
  const blocks = cuts.length - 1;
  for (let i = 0; i < blocks; i++) {
    a.onEvent({ type: 'stage', stage: 'upload', block: i + 1, blocks, position: cuts[i] / SR, duration });
    const off = cuts[i] / SR, end = cuts[i + 1] / SR;
    const segs = await run(wavBlob(pcm.subarray(cuts[i], cuts[i + 1])), `bloque_${i + 1}.wav`, o);
    const added = segs.map(s => ({ start: off + s.start, end: s.end != null ? off + s.end : end, text: s.text, speaker: name(i, s.speaker) }));
    chunks.push(...added);
    a.onEvent({ type: 'progress', chunks: added, position: end, duration, block: i + 1, blocks });
  }
  return { chunks, duration, blocks };
}
