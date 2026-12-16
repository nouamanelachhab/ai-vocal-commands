// Commandes flottantes affichées sur la page.
(() => {
  if (window.__voixWidget) { window.__voixWidget.show(); return; }

  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; font: inherit; color: inherit; margin: 0; }
  .w { --bg:#fbfcfb; --fg:#18211f; --mut:#5c6a66; --line:#d3dbd8; --fill:#edf1ef; --acc:#0b6b5c; --on:#fff; --rec:#c02f3f;
    position: fixed; z-index: 2147483647; right: 20px; bottom: 20px; width: 360px; max-width: calc(100vw - 16px); max-height: calc(100vh - 16px);
    display: flex; flex-direction: column; background: var(--bg); color: var(--fg); border: 1px solid var(--line); border-radius: 14px;
    box-shadow: 0 10px 32px rgba(10,25,20,.22); font: 14px/1.45 system-ui, "Segoe UI", sans-serif; overflow: hidden; }
  @media (prefers-color-scheme: dark) { .w { --bg:#17201e; --fg:#e8eeec; --mut:#9daca7; --line:#34413d; --fill:#222d2a; --acc:#62c9b4; --on:#0c1c18; --rec:#f0707d; } }
  [hidden] { display: none !important; }
  button { cursor: pointer; border: 0; background: none; border-radius: 8px; }
  button:disabled { opacity: .45; cursor: default; }
  :focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
  .bar { display: flex; align-items: center; gap: 8px; padding: 10px; cursor: grab; touch-action: none; user-select: none; }
  .rec { display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 14px; background: var(--acc); color: var(--on); font-weight: 600; white-space: nowrap; }
  .rec i { width: 10px; height: 10px; border-radius: 50%; background: currentColor; }
  .on .rec { background: var(--rec); } .on .rec i { border-radius: 2px; }
  .meter { flex: 1; min-width: 20px; height: 4px; border-radius: 2px; background: var(--fill); overflow: hidden; visibility: hidden; }
  .on .meter { visibility: visible; } .meter b { display: block; height: 100%; width: 100%; background: var(--rec); transform: scaleX(0); transform-origin: left; }
  .ic { width: 32px; height: 32px; color: var(--mut); display: grid; place-items: center; flex: none; } .ic:hover { background: var(--fill); color: var(--fg); }
  .ic svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .body { padding: 0 10px 10px; display: flex; flex-direction: column; gap: 8px; overflow: auto; }
  .row { display: flex; gap: 8px; }
  select, input, textarea { width: 100%; min-width: 0; background: var(--fill); border: 1px solid transparent; border-radius: 8px; padding: 7px 9px; }
  select { color-scheme: light dark; } option { background: Canvas; color: CanvasText; }
  textarea { resize: vertical; min-height: 70px; max-height: 30vh; display: block; } ::placeholder { color: var(--mut); opacity: 1; }
  .send { flex: none; padding: 7px 14px; background: var(--acc); color: var(--on); font-weight: 600; margin-left: auto; }
  .st { color: var(--mut); font-size: 13px; align-self: center; } .st.err { color: var(--rec); }
  .ans { border-top: 1px solid var(--line); padding-top: 10px; max-height: 45vh; overflow: auto; overflow-wrap: anywhere; user-select: text; }
  .ans.txt { white-space: pre-wrap; }
  .ans > * + * { margin-top: 8px; } .ans strong, .ans b, .ans h1, .ans h2, .ans h3, .ans h4, .ans th { font-weight: 650; } .ans em, .ans i { font-style: italic; }
  .ans h1, .ans h2 { font-size: 16px; } .ans ul, .ans ol { padding-left: 20px; } .ans a { color: var(--acc); text-decoration: underline; }
  .ans code { font: 12.5px ui-monospace, Consolas, monospace; background: var(--fill); border-radius: 4px; padding: 1px 4px; }
  .ans pre { background: var(--fill); border-radius: 8px; padding: 8px; overflow: auto; } .ans pre code { padding: 0; white-space: pre; }
  .ans blockquote { border-left: 2px solid var(--line); padding-left: 10px; } .ans table { border-collapse: collapse; } .ans th, .ans td { border: 1px solid var(--line); padding: 4px 7px; text-align: left; }`;

  // Construction sans innerHTML : compatible avec les pages à sécurité stricte (Trusted Types).
  const h = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k in e && k !== 'list' ? (e[k] = v) : e.setAttribute(k, v);
    e.append(...kids); return e;
  };
  const icon = (d) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); s.append(p); return s;
  };
  const opts = (o) => Object.entries(o).map(([value, t]) => h('option', { value }, t));

  const recLabel = h('span', {}, 'Enregistrer');
  const recBtn = h('button', { className: 'rec' }, h('i'), recLabel);
  const meter = h('b');
  const gear = h('button', { className: 'ic', title: 'Réglages', ariaLabel: 'Réglages' }, icon('M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4'));
  const close = h('button', { className: 'ic', title: 'Fermer', ariaLabel: 'Fermer' }, icon('M6 6l12 12M18 6L6 18'));
  const bar = h('div', { className: 'bar' }, recBtn, h('div', { className: 'meter' }, meter), gear, close);
  const source = h('select', { ariaLabel: 'Source audio' }, ...opts({ tab: "Son de l'onglet", mic: 'Micro', both: 'Onglet + micro' }));
  const lang = h('select', { ariaLabel: 'Langue parlée' }, ...opts({ 'fr-FR': 'Français', 'en-US': 'English', 'de-DE': 'Deutsch', 'es-ES': 'Español', 'ar-MA': 'العربية' }));
  const list = h('datalist', { id: 'chats' });
  const link = h('input', { type: 'url', placeholder: 'Lien de la discussion Claude', ariaLabel: 'Lien de la discussion Claude', list: 'chats', spellcheck: false });
  const text = h('textarea', { placeholder: 'La transcription apparaît ici. Vous pouvez la corriger.', ariaLabel: 'Transcription' });
  const st = h('div', { className: 'st', role: 'status' });
  const send = h('button', { className: 'send', disabled: true }, 'Envoyer');
  const ans = h('div', { className: 'ans', hidden: true });
  const root = h('div', { className: 'w' }, bar,
    h('div', { className: 'body' }, h('div', { className: 'row' }, source, lang), link, list, text, h('div', { className: 'row' }, st, send), ans));

  const host = document.createElement('voix-claude');
  const shadow = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet(); sheet.replaceSync(CSS); shadow.adoptedStyleSheets = [sheet];
  shadow.append(root);
  document.documentElement.append(host);
  // Les raccourcis clavier de la page ne doivent pas réagir à la saisie dans le widget.
  for (const t of ['keydown', 'keyup', 'keypress']) host.addEventListener(t, (e) => e.stopPropagation());

  // ---------- État ----------
  let state = 'idle'; // idle | recording | transcribing | asking
  let base = '', t0 = 0, tick, cfg = {};
  const status = (t = '', err = false) => { st.textContent = t; st.classList.toggle('err', err); };
  const setState = (s) => {
    state = s;
    root.classList.toggle('on', s === 'recording');
    recLabel.textContent = s === 'recording' ? 'Arrêter 0:00' : 'Enregistrer';
    recBtn.disabled = s === 'transcribing' || s === 'asking';
    source.disabled = lang.disabled = s !== 'idle';
    text.readOnly = s === 'recording' || s === 'transcribing';
    refresh();
    clearInterval(tick);
    if (s === 'recording') {
      t0 = Date.now();
      tick = setInterval(() => { const n = Math.floor((Date.now() - t0) / 1000); recLabel.textContent = `Arrêter ${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; }, 500);
    } else meter.style.transform = 'scaleX(0)';
  };
  const refresh = () => { send.disabled = state !== 'idle' || !text.value.trim(); };
  const bg = async (type, data = {}) => {
    let r;
    try { r = await chrome.runtime.sendMessage({ to: 'bg', type, ...data }); }
    catch { throw new Error("L'extension a été mise à jour : rechargez la page."); }
    if (!r?.ok) throw new Error(r?.error || 'Erreur inconnue.');
    return r;
  };

  async function load() {
    cfg = await chrome.storage.local.get({ source: 'tab', lang: 'fr-FR', engine: 'chrome', dest: 'chat', claudeUrl: '', autoSend: true });
    source.value = cfg.source; lang.value = cfg.lang;
    if (shadow.activeElement !== link) link.value = cfg.claudeUrl;
    link.hidden = cfg.dest === 'api';
  }
  async function loadChats() {
    try { list.replaceChildren(...(await bg('chats')).chats.map((c) => h('option', { value: c.url }, c.title))); } catch {}
  }
  chrome.storage.onChanged.addListener(load);
  source.onchange = () => chrome.storage.local.set({ source: source.value });
  lang.onchange = () => chrome.storage.local.set({ lang: lang.value });
  link.onfocus = loadChats;
  link.onchange = () => chrome.storage.local.set({ claudeUrl: link.value.trim() });
  text.oninput = refresh;
  text.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !send.disabled) ask(); };

  recBtn.onclick = async () => {
    if (state === 'recording') { setState('transcribing'); status('Transcription…'); bg('stop').catch(fail); return; }
    base = text.value.trim(); status();
    recBtn.disabled = true;
    try { await bg('start', { source: source.value, lang: lang.value, engine: cfg.engine }); setState('recording'); }
    catch (e) { fail(e); }
  };
  const fail = (e) => { setState('idle'); status(e.message || e, true); };

  async function ask() {
    if (cfg.dest === 'chat') {
      const url = link.value.trim();
      if (!url) { status('Collez le lien de la discussion Claude.', true); link.focus(); return; }
      await chrome.storage.local.set({ claudeUrl: url });
    }
    const msg = text.value.trim();
    setState('asking'); status('Envoi à Claude…'); ans.hidden = true; ans.replaceChildren();
    try { await bg('ask', { text: msg }); text.value = ''; setState('idle'); status('Réponse reçue'); }
    catch (e) { fail(e); }
  }
  send.onclick = ask;

  const TAGS = new Set('p h1 h2 h3 h4 h5 h6 ul ol li pre code strong b em i a blockquote table thead tbody tr th td br hr'.split(' '));
  const build = (n) => {
    if (typeof n === 'string') return document.createTextNode(n);
    if (!TAGS.has(n.t)) return document.createTextNode('');
    const e = document.createElement(n.t);
    if (n.t === 'a' && /^https?:/.test(n.h)) { e.href = n.h; e.target = '_blank'; e.rel = 'noreferrer'; }
    e.append(...n.c.map(build)); return e;
  };

  // Markdown courant -> même arbre que claude.js, tolérant aux textes incomplets (flux en cours)
  const inline = (s) => s.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:[^)\s]+\)|\*[^*\s][^*]*\*)/).filter(Boolean).map((p) => {
    let x;
    if ((x = /^\*\*(.+)\*\*$/.exec(p))) return { t: 'strong', c: [x[1]] };
    if ((x = /^`(.+)`$/.exec(p))) return { t: 'code', c: [x[1]] };
    if ((x = /^\[(.+)\]\((.+)\)$/.exec(p))) return { t: 'a', h: x[2], c: [x[1]] };
    if ((x = /^\*(.+)\*$/.exec(p))) return { t: 'em', c: [x[1]] };
    return p;
  });
  const markdown = (src) => {
    const out = []; let code = null, x;
    for (const l of src.split('\n')) {
      if (/^\s*```/.test(l)) { if (code) code = null; else out.push({ t: 'pre', c: [(code = { t: 'code', c: [''] })] }); continue; }
      if (code) { code.c[0] += l + '\n'; continue; }
      const prev = out.at(-1);
      if (!l.trim()) out.push(null);
      else if ((x = /^(#{1,4})\s+(.*)/.exec(l))) out.push({ t: 'h' + x[1].length, c: inline(x[2]) });
      else if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) out.push({ t: 'hr', c: [] });
      else if ((x = /^\s*([-*]|\d+[.)])\s+(.*)/.exec(l))) {
        const t = /\d/.test(x[1]) ? 'ol' : 'ul', li = { t: 'li', c: inline(x[2]) };
        const last = prev || out.at(-2);
        if (last?.t === t) last.c.push(li); else out.push({ t, c: [li] });
      } else if (prev?.t === 'p') prev.c.push({ t: 'br', c: [] }, ...inline(l));
      else out.push({ t: 'p', c: inline(l) });
    }
    return out.filter(Boolean);
  };

  chrome.runtime.onMessage.addListener((m) => {
    if (m.to !== 'widget') return;
    const join = (t) => [base, t].filter(Boolean).join(' ');
    if (m.type === 'level' && state === 'recording') meter.style.transform = `scaleX(${Math.min(1, Math.sqrt(m.value))})`;
    if (m.type === 'status' && state !== 'idle') { if (state === 'recording' && m.text === 'Transcription…') setState('transcribing'); status(m.text); }
    if (m.type === 'partial' && state === 'recording') { text.value = join(m.text); text.scrollTop = 1e6; }
    if (m.type === 'failed') fail(m.error);
    if (m.type === 'final') {
      text.value = join(m.text); setState('idle');
      if (!m.text) status(m.silent ? 'Aucun son capté. Vérifiez la source choisie.' : 'Aucune parole reconnue.', true);
      else { status('Relisez, puis envoyez'); if (cfg.autoSend) ask(); }
    }
    if (m.type === 'answer' && state === 'asking') {
      const bottom = ans.scrollHeight - ans.scrollTop - ans.clientHeight < 40;
      if (m.md != null) m.nodes = markdown(m.md);
      ans.hidden = false; ans.classList.toggle('txt', m.nodes.every((n) => typeof n === 'string'));
      ans.replaceChildren(...m.nodes.filter((n) => typeof n !== 'string' || n.trim()).map(build));
      status('Claude répond…'); if (bottom) ans.scrollTop = ans.scrollHeight;
    }
  });

  // ---------- Déplacement, réglages, fermeture ----------
  bar.onpointerdown = (e) => {
    if (e.target.closest('button')) return;
    const r = root.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    bar.setPointerCapture(e.pointerId);
    bar.onpointermove = (m) => {
      const x = Math.max(8, Math.min(innerWidth - r.width - 8, m.clientX - dx)), y = Math.max(8, Math.min(innerHeight - 60, m.clientY - dy));
      Object.assign(root.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto', maxHeight: `calc(100vh - ${y + 8}px)` });
    };
    bar.onpointerup = bar.onpointercancel = () => { bar.onpointermove = null; };
  };
  gear.onclick = () => bg('options').catch(fail);
  const abort = () => { if (state === 'recording' || state === 'transcribing') { bg('cancel').catch(() => {}); setState('idle'); status(); } };
  close.onclick = () => { abort(); bg('forget').catch(() => {}); host.style.display = 'none'; };
  addEventListener('pagehide', abort);

  window.__voixWidget = { show: () => { host.style.display = ''; loadChats(); } };
  load(); loadChats();
})();
