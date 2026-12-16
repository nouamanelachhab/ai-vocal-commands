// Capture (onglet et/ou micro) puis transcription :
//  - "chrome"  : reconnaissance vocale de Chrome, texte en direct, audio traité par Google
//  - "whisper" : modèle local, texte à l'arrêt, rien ne sort du PC
// En cas d'échec du moteur Chrome, l'audio gardé en mémoire est transcrit par Whisper.

const RATE = 16000, MAX_MIN = 60;
const WHISPER = 'onnx-community/whisper-base';
let job = null;

chrome.runtime.onMessage.addListener((msg, _s, reply) => {
  if (msg.to !== 'offscreen') return;
  if (msg.type === 'start') {
    start(msg).then(reply, (e) => { release(); job = null; reply({ ok: false, error: e.message }); });
    return true;
  }
  if (job?.tabId === msg.tabId) {
    if (msg.type === 'stop') stop();
    if (msg.type === 'cancel') { const j = job; job = null; release(j); }
  }
  reply({ ok: true });
});

const tell = (j, payload) => chrome.runtime.sendMessage({ to: 'bg', type: 'relay', tabId: j.tabId, payload }).catch(() => {});

async function start({ tabId, source, lang, engine, streamId }) {
  if (job) return { ok: false, error: job.stopping ? 'La transcription précédente est en cours.' : 'Un enregistrement est déjà en cours dans un autre onglet.' };
  const j = job = { tabId, lang, engine, streams: [], ctxs: [], pcm: [], peak: 0, finalText: '', interim: '' };

  if (source !== 'tab') {
    const perm = await navigator.permissions.query({ name: 'microphone' });
    if (perm.state !== 'granted') { job = null; return { ok: false, needMic: true, error: 'Autorisez le micro dans la page qui vient de s’ouvrir, puis relancez.' }; }
  }
  if (streamId) {
    const s = await navigator.mediaDevices.getUserMedia({ audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } } });
    j.streams.push(s);
    // La capture coupe le son de l'onglet : on le rejoue dans les haut-parleurs.
    const out = new AudioContext(); j.ctxs.push(out);
    out.createMediaStreamSource(s).connect(out.destination);
  }
  if (source !== 'tab') j.streams.push(await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }));

  // Mixage mono 16 kHz
  const ctx = new AudioContext({ sampleRate: RATE }); j.ctxs.push(ctx);
  await ctx.audioWorklet.addModule('pcm-worklet.js');
  const pcm = new AudioWorkletNode(ctx, 'pcm', { channelCount: 1, channelCountMode: 'explicit' });
  const mix = ctx.createMediaStreamDestination();
  for (const s of j.streams) {
    const src = ctx.createMediaStreamSource(s);
    src.connect(pcm); src.connect(mix);
    s.getAudioTracks()[0].onended = () => { if (job === j) stop(); };
  }
  pcm.port.onmessage = ({ data }) => {
    j.pcm.push(data);
    let p = 0; for (const v of data) { const a = Math.abs(v); if (a > p) p = a; }
    p /= 32768; if (p > j.peak) j.peak = p;
    if (job !== j || j.stopping) return;
    tell(j, { type: 'level', value: p });
    if (j.pcm.length * 4096 > MAX_MIN * 60 * RATE) stop();
  };
  if (engine === 'whisper') loadModel(j).catch(() => {}); // prêt avant la fin de la dictée
  if (engine === 'chrome') listen(j, mix.stream.getAudioTracks()[0]);
  return { ok: true };
}

function listen(j, track) {
  const SR = self.SpeechRecognition || self.webkitSpeechRecognition;
  if (!SR) { j.speechError = 'indisponible'; return; }
  const run = () => {
    const rec = j.rec = new SR();
    rec.lang = j.lang; rec.continuous = true; rec.interimResults = true;
    rec.onresult = (e) => {
      j.interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) j.finalText = `${j.finalText} ${t}`.trim(); else j.interim += t;
      }
      if (job === j) tell(j, { type: 'partial', text: `${j.finalText} ${j.interim}`.trim() });
    };
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      j.speechError = e.error;
      if (job === j) tell(j, { type: 'status', text: `Reconnaissance Chrome indisponible (${e.error}). Le texte sera produit en local à l'arrêt.` });
    };
    rec.onend = () => {
      // Chrome coupe la reconnaissance après un silence : on relance.
      if (j.interim) { j.finalText = `${j.finalText} ${j.interim}`.trim(); j.interim = ''; }
      if (job === j && !j.stopping && !j.speechError) setTimeout(() => { if (job === j && !j.stopping) run(); }, 200);
      else { j.recDone = true; j.onRecDone?.(); }
    };
    try { rec.start(track); } catch (e) { j.speechError = e.name; j.recDone = true; }
  };
  run();
}

function release(j = job) {
  if (!j) return;
  try { j.rec?.abort(); } catch {}
  j.streams.forEach((s) => s.getTracks().forEach((t) => { t.onended = null; t.stop(); }));
  j.ctxs.forEach((c) => c.state !== 'closed' && c.close());
}

async function stop() {
  const j = job;
  if (!j || j.stopping) return;
  j.stopping = true;
  tell(j, { type: 'status', text: 'Transcription…' });
  try {
    if (j.rec && !j.recDone) {
      await new Promise((r) => { j.onRecDone = r; setTimeout(r, 500); try { j.rec.stop(); } catch { r(); } });
    } else await new Promise((r) => setTimeout(r, 300)); // dernier bloc audio
    release(j);
    let text = `${j.finalText} ${j.interim}`.trim();
    // Son trop faible : on n'interroge pas Whisper, qui invente du texte sur du silence.
    const heard = j.peak > 0.01;
    if (heard && (j.engine === 'whisper' || j.speechError || !text)) text = await whisper(j);
    if (job !== j) return;
    tell(j, { type: 'final', text, silent: !heard });
  } catch (e) {
    tell(j, { type: 'failed', error: `Transcription impossible : ${e.message}` });
  } finally { if (job === j) job = null; }
}

let asr;
async function loadModel(j) {
  if (!asr) {
    const { pipeline, env } = await import('./lib/transformers.js');
    env.allowLocalModels = false;
    env.backends.onnx.wasm.wasmPaths = chrome.runtime.getURL('lib/');
    env.backends.onnx.wasm.numThreads = 1;
    asr = pipeline('automatic-speech-recognition', WHISPER, {
      dtype: 'q8', device: 'wasm',
      progress_callback: (p) => { if (p.status === 'progress_total') tell(j, { type: 'status', text: `Téléchargement du modèle local (une seule fois) : ${Math.round(p.progress)} %` }); },
    });
    asr.catch(() => { asr = null; });
  }
  return asr;
}

async function whisper(j) {
  const model = await loadModel(j);
  tell(j, { type: 'status', text: 'Transcription locale…' });
  const audio = new Float32Array(j.pcm.reduce((n, b) => n + b.length, 0));
  let o = 0; for (const b of j.pcm) for (const v of b) audio[o++] = v / 32768;
  const r = await model(audio, { language: j.lang.slice(0, 2), task: 'transcribe', chunk_length_s: 30, stride_length_s: 5 });
  return r.text.trim();
}
