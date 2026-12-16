// Chef d'orchestre : reçoit les demandes du widget, pilote la capture audio
// (offscreen.js), l'onglet Claude (claude.js) ou l'API, et renvoie tout à l'onglet d'origine.

const SHORT = 'Réponds en 2 phrases maximum, sans outil ni recherche.';
const DEFAULTS = { short: true, dest: 'chat', claudeUrl: '', apiKey: '', apiModel: 'claude-haiku-5-5' };
const API_SYSTEM = "Le message de l'utilisateur vient d'une transcription vocale : tolère les erreurs de reconnaissance. Réponds dans la langue du message, en texte brut sans Markdown.";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const toTab = (tabId, msg) => chrome.tabs.sendMessage(tabId, { to: 'widget', ...msg }).catch(() => {});

// ---------- Affichage du widget ----------
chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['widget.js'] });
    await chrome.action.setBadgeText({ tabId: tab.id, text: '' });
  } catch {
    // Pages protégées par Chrome (chrome://, Web Store, PDF...)
    await chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
    await chrome.action.setTitle({ tabId: tab.id, title: 'Chrome interdit les extensions sur cette page.' });
  }
});

// ---------- Messages ----------
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.to !== 'bg') return;
  const handler = handlers[msg.type];
  if (!handler) return;
  handler(msg, sender.tab?.id)
    .then((data) => reply({ ok: true, ...data }))
    .catch((e) => reply({ ok: false, error: e.message || String(e) }));
  return true;
});

const handlers = {
  async start({ source, lang, engine }, tabId) {
    await ensureOffscreen();
    let streamId = null;
    if (source !== 'mic') {
      try {
        streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
      } catch (e) {
        throw new Error(/invoked|activeTab/i.test(e.message)
          ? "Chrome demande une nouvelle autorisation : cliquez sur l'icône de l'extension, puis relancez."
          : `Capture de l'onglet impossible : ${e.message}`);
      }
    }
    const r = await chrome.runtime.sendMessage({ to: 'offscreen', type: 'start', tabId, source, lang, engine, streamId });
    if (r?.needMic) await chrome.tabs.create({ url: chrome.runtime.getURL('options.html#micro') });
    if (!r?.ok) throw new Error(r?.error || 'Enregistrement impossible.');
    warmUp(); // l'onglet Claude est prêt avant la fin de la dictée
  },
  async stop(_m, tabId) { await chrome.runtime.sendMessage({ to: 'offscreen', type: 'stop', tabId }); },
  async cancel(_m, tabId) {
    if (await chrome.offscreen.hasDocument()) await chrome.runtime.sendMessage({ to: 'offscreen', type: 'cancel', tabId });
  },
  // Relais offscreen -> widget (l'offscreen n'a pas accès à chrome.tabs)
  async relay({ tabId, payload }) { await toTab(tabId, payload); },
  async chats() {
    const tabs = await chrome.tabs.query({ url: 'https://claude.ai/*' });
    return { chats: tabs.filter((t) => chatId(t.url)).map((t) => ({ url: t.url.split(/[?#]/)[0], title: t.title })) };
  },
  async options() { await chrome.runtime.openOptionsPage(); },
  async ask({ text }, tabId) {
    const s = await chrome.storage.local.get(DEFAULTS);
    if (s.short && s.dest === 'chat') text += ` (${SHORT})`;
    return s.dest === 'api' ? askApi(text, tabId, s) : askChat(text, tabId, s);
  },
  async forget(_m, tabId) { await chrome.storage.session.remove('hist' + tabId); },
};

let creating;
async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  creating ??= chrome.offscreen.createDocument({
    url: 'offscreen.html', reasons: ['USER_MEDIA'], justification: "Capture et transcription de l'audio",
  }).finally(() => { creating = null; });
  await creating;
}

// ---------- Destination 1 : discussion claude.ai déjà ouverte ----------
function chatId(url) { return /^https:\/\/claude\.ai\/(?:.*\/)?chat\/([0-9a-f-]{36})/i.exec(url || '')?.[1]?.toLowerCase(); }

async function openChatTab(url) {
  const id = chatId(url);
  if (!id) throw new Error('Lien de discussion invalide. Format attendu : https://claude.ai/chat/…');
  const tabs = await chrome.tabs.query({ url: 'https://claude.ai/*' });
  let tab = tabs.find((t) => chatId(t.url) === id);
  if (!tab) tab = await chrome.tabs.create({ url, active: false });
  else if (tab.discarded) await chrome.tabs.reload(tab.id);
  await chrome.tabs.update(tab.id, { autoDiscardable: false });
  for (let i = 0; i < 60 && (await chrome.tabs.get(tab.id)).status !== 'complete'; i++) await sleep(500);
  return tab.id;
}

// Toutes les attentes se font ici : les minuteurs d'un onglet en arrière-plan
// sont ralentis par Chrome, pas ceux du service worker.
async function chatCall(claudeTab, cmd, text) {
  const call = chrome.tabs.sendMessage(claudeTab, { to: 'claude', cmd, text });
  const r = await Promise.race([call, sleep(15000).then(() => null)]);
  if (!r) throw new Error("L'onglet Claude ne répond pas. Affichez-le une fois, puis réessayez.");
  if (r.error) throw new Error(r.error);
  return r;
}
async function waitFor(fn, tries, delay, error) {
  for (let i = 0; i < tries; i++) { const r = await fn(); if (r) return r; await sleep(delay); }
  throw new Error(error);
}

async function warmUp() {
  const { dest, claudeUrl } = await chrome.storage.local.get(DEFAULTS);
  if (dest !== 'chat' || !chatId(claudeUrl)) return;
  try { await chrome.scripting.executeScript({ target: { tabId: await openChatTab(claudeUrl) }, files: ['claude.js'] }); } catch {}
}

const busy = new Set();
async function askChat(text, origin, { claudeUrl }) {
  const id = chatId(claudeUrl);
  if (busy.has(id)) throw new Error('Une réponse est déjà en cours dans cette discussion.');
  busy.add(id);
  try {
    toTab(origin, { type: 'status', text: 'Envoi à Claude…' });
    const tab = await openChatTab(claudeUrl);
    await chrome.scripting.executeScript({ target: { tabId: tab }, files: ['claude.js'] });
    await waitFor(async () => (await chatCall(tab, 'ready')).ready, 200, 100,
      'Zone de saisie introuvable. Vérifiez que vous êtes connectée et que la discussion est accessible.');
    await chatCall(tab, 'insert', text);
    await waitFor(async () => (await chatCall(tab, 'submit')).sent, 150, 50,
      "Bouton d'envoi introuvable ou inactif. Le texte est resté dans la zone de saisie de Claude.");

    toTab(origin, { type: 'status', text: 'Claude réfléchit…' });
    let last = '', changedAt = Date.now(), got = false;
    for (;;) {
      await sleep(80);
      const r = await chatCall(tab, 'read');
      const snap = r.md ?? JSON.stringify(r.nodes);
      if (snap !== last) {
        last = snap; changedAt = Date.now();
        if (r.hasText) { got = true; toTab(origin, { type: 'answer', nodes: r.nodes, md: r.md }); }
      }
      if (got && r.ended) break;
      const quiet = Date.now() - changedAt;
      if (got && !r.streaming && quiet > 1000) break;
      if (!got && !r.streaming && quiet > 60000) throw new Error("Aucune réponse détectée. Regardez l'onglet Claude (limite d'utilisation, erreur…).");
      if (quiet > 300000) throw new Error("La réponse n'avance plus depuis 5 minutes. Regardez l'onglet Claude.");
    }
    return {};
  } finally { busy.delete(id); }
}

// ---------- Destination 2 : API Anthropic ----------
async function askApi(text, origin, { apiKey, apiModel, short }) {
  if (!apiKey) throw new Error("Ajoutez votre clé API dans les réglages de l'extension.");
  const key = 'hist' + origin;
  const past = (await chrome.storage.session.get(key))[key] || [];
  const messages = [...past, { role: 'user', content: text }];
  toTab(origin, { type: 'status', text: 'Claude réfléchit…' });
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json', 'x-api-key': apiKey,
      'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({ model: apiModel, max_tokens: 4096, system: short ? `${API_SYSTEM} ${SHORT}` : API_SYSTEM, messages, stream: true }),
  });
  if (!res.ok) {
    const e = await res.json().catch(() => null);
    throw new Error(`API (${res.status}) : ${e?.error?.message || res.statusText}`);
  }
  let buf = '', out = '';
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += value;
    const lines = buf.split('\n'); buf = lines.pop();
    for (const l of lines) {
      if (!l.startsWith('data:')) continue;
      const ev = JSON.parse(l.slice(5));
      if (ev.type === 'error') throw new Error(`API : ${ev.error?.message}`);
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') out += ev.delta.text;
    }
    if (out) toTab(origin, { type: 'answer', md: out });
  }
  if (!out) throw new Error("L'API a renvoyé une réponse vide.");
  await chrome.storage.session.set({ [key]: [...messages, { role: 'assistant', content: out }].slice(-20) });
  return {};
}
