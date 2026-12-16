const $ = (id) => document.getElementById(id);
const D = { engine: 'chrome', dest: 'chat', autoSend: true, short: true, apiKey: '', apiModel: 'claude-haiku-5-5' };

(async () => {
  const s = await chrome.storage.local.get(D);
  for (const n of ['engine', 'dest']) document.querySelector(`[name=${n}][value=${s[n]}]`).checked = true;
  $('autoSend').checked = s.autoSend; $('short').checked = s.short; $('apiKey').value = s.apiKey; $('apiModel').value = s.apiModel;
  $('api').hidden = s.dest !== 'api';
  const perm = await navigator.permissions.query({ name: 'microphone' });
  const show = () => {
    $('micState').textContent = { granted: 'Micro autorisé.', denied: "Micro bloqué. Débloquez-le avec l'icône à gauche de la barre d'adresse.", prompt: "À autoriser une fois pour utiliser le micro." }[perm.state];
    $('mic').hidden = perm.state !== 'prompt';
  };
  perm.onchange = show; show();
})();

document.addEventListener('change', async (e) => {
  const t = e.target, key = t.name || t.id;
  const value = t.type === 'checkbox' ? t.checked : t.value.trim() || D[key];
  await chrome.storage.local.set({ [key]: value });
  if (key === 'dest') $('api').hidden = value !== 'api';
  $('saved').textContent = 'Réglage enregistré.';
});
$('mic').onclick = async () => {
  try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop()); }
  catch (e) { $('micState').textContent = `Autorisation refusée (${e.name}).`; }
};
