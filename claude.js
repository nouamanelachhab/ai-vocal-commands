// Injecté dans l'onglet claude.ai. Uniquement des lectures/actions instantanées ;
// c'est background.js qui gère les attentes.
// Si Anthropic modifie l'interface, c'est SEL qu'il faut mettre à jour.
(() => {
  if (window.__voixClaude) return;
  window.__voixClaude = true;

  const SEL = {
    editor: ['[data-testid="chat-input"][contenteditable="true"]', 'div.ProseMirror[contenteditable="true"]', 'fieldset [contenteditable="true"]', '[contenteditable="true"][role="textbox"]'],
    send: ['button[data-testid="send-button"]', 'button[aria-label="Send message" i]', 'button[aria-label^="Send" i]', 'button[aria-label^="Envoyer" i]', 'fieldset button[type="submit"]'],
    stop: ['button[aria-label^="Stop" i]', 'button[aria-label^="Arrêter" i]', 'button[aria-label^="Interrompre" i]'],
    user: ['[data-testid="user-message"]'],
    answer: ['[data-is-streaming]', '.font-claude-response', '.font-claude-message'],
    body: '.standard-markdown, .progressive-markdown',
  };
  const all = (list) => { for (const s of list) { const n = [...document.querySelectorAll(s)]; if (n.length) return n; } return []; };
  const one = (list) => all(list).at(-1) || null;

  // Flux réseau relayé par claude-stream.js
  let live = { text: '', on: false, ended: false };
  addEventListener('message', (e) => {
    if (e.source !== window || !e.data?.voixFlux) return;
    if (e.data.voixFlux === 'start') live = { text: '', on: true, ended: false };
    if (e.data.voixFlux === 'text') live.text += e.data.text;
    if (e.data.voixFlux === 'end') { live.on = false; live.ended = true; }
  });

  let before = { answers: new Set(), user: null };
  const streaming = () => !!document.querySelector('[data-is-streaming="true"]') || !!one(SEL.stop);

  const cmds = {
    ready: () => ({ ready: !!one(SEL.editor) }),

    insert(text) {
      const ed = one(SEL.editor);
      if (streaming()) return { error: 'Claude est déjà en train de répondre dans cette discussion.' };
      if (ed.innerText.trim()) return { error: 'Un brouillon est présent dans la zone de saisie de Claude. Envoyez-le ou effacez-le, puis réessayez.' };
      live = { text: '', on: false, ended: false };
      before = { answers: new Set(all(SEL.answer)), user: one(SEL.user) };
      ed.focus();
      const range = document.createRange();
      range.selectNodeContents(ed);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
      const flat = text.replace(/\s+/g, ' ').trim();
      document.execCommand('insertText', false, flat);
      if (!ed.innerText.trim()) {
        const data = new DataTransfer(); data.setData('text/plain', flat);
        ed.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      }
      return {};
    },

    submit() {
      const btn = all(SEL.send).find((b) => !b.disabled && b.getAttribute('aria-disabled') !== 'true');
      if (!btn) return { sent: false };
      btn.click();
      return { sent: true };
    },

    read() {
      if (live.text.trim()) return { md: live.text, hasText: true, streaming: live.on, ended: live.ended };
      const follows = (a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING;
      const user = one(SEL.user);
      const userIsNew = user && user !== before.user;
      const el = all(SEL.answer).filter((e) => !before.answers.has(e) && (!user || (userIsNew && follows(user, e)))).at(-1);
      if (!el) return { nodes: [], hasText: false, streaming: streaming() };
      // Parties « réponse » seulement, sans le bloc de réflexion ni les boutons
      const parts = [...el.querySelectorAll(SEL.body)].filter((p) => !p.parentElement.closest(SEL.body));
      const nodes = (parts.length ? parts : [el]).flatMap(serialize);
      return { nodes, hasText: /[^\s"[\],{}]/.test(textOf(nodes)), streaming: streaming() };
    },
  };

  const KEEP = new Set('P H1 H2 H3 H4 H5 H6 UL OL LI PRE CODE STRONG B EM I A BLOCKQUOTE TABLE THEAD TBODY TR TH TD BR HR'.split(' '));
  const SKIP = 'button, svg, style, script, input, textarea, [aria-hidden="true"], .sr-only';
  // Arbre minimal : "texte" | { t: balise, h?: lien, c: [enfants] }
  function serialize(node) {
    if (node.nodeType === 3) return node.data ? [node.data] : [];
    if (node.nodeType !== 1) return [];
    if (node.classList.contains('katex')) return [node.querySelector('annotation')?.textContent || node.textContent];
    if (node.matches(SKIP)) return [];
    const c = [...node.childNodes].flatMap(serialize);
    if (!KEEP.has(node.tagName)) return c;
    const out = { t: node.tagName.toLowerCase(), c };
    if (node.tagName === 'A') out.h = node.href;
    return [out];
  }
  const textOf = (nodes) => nodes.map((n) => (typeof n === 'string' ? n : textOf(n.c))).join('');

  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg.to !== 'claude') return;
    try { reply(cmds[msg.cmd](msg.text)); } catch (e) { reply({ error: `Page Claude : ${e.message}` }); }
  });
})();
