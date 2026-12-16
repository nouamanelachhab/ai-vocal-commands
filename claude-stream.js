// Exécuté dans la page claude.ai : copie le flux de la réponse dès son arrivée du réseau,
// sans dépendre de l'affichage (ralenti quand l'onglet est caché).
(() => {
  if (window.__voixFlux) return;
  window.__voixFlux = true;
  const post = (kind, text) => window.postMessage({ voixFlux: kind, text }, location.origin);
  const original = window.fetch;
  window.fetch = async function (...args) {
    const res = await original.apply(this, args);
    try {
      const url = String(args[0]?.url || args[0]);
      if (/\/(retry_)?completion(\?|$)/.test(url) && res.ok && res.body) follow(res.clone());
    } catch {}
    return res;
  };
  async function follow(res) {
    post('start');
    try {
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = '', blocks = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += value;
        const lines = buf.split('\n'); buf = lines.pop();
        let out = '';
        for (const l of lines) {
          if (!l.startsWith('data:')) continue;
          let ev; try { ev = JSON.parse(l.slice(5)); } catch { continue; }
          if (ev.type === 'content_block_start' && ev.content_block?.type === 'text' && blocks++) out += '\n\n';
          if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') out += ev.delta.text;
        }
        if (out) post('text', out);
      }
    } catch {}
    post('end');
  }
})();
