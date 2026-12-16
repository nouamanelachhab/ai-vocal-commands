# Voix vers Claude

## Installation
1. Décompressez l'archive dans un dossier que vous garderez.
2. Ouvrez `chrome://extensions` et activez le mode développeur.
3. Cliquez sur « Charger l'extension non empaquetée » et choisissez le dossier `voix-vers-claude`.

## Utilisation
1. Sur la page voulue, cliquez sur l'icône de l'extension (ou Alt+Maj+V).
2. Collez le lien `https://claude.ai/chat/…`, ou choisissez une discussion ouverte dans la liste.
3. Enregistrer, puis Arrêter : le texte part à Claude et la réponse s'affiche dans le widget.

## Fichiers
- `widget.js` : commandes flottantes
- `background.js` : orchestration, onglet Claude, API
- `claude-stream.js` : lecture en direct du flux de réponse
- `claude.js` : lecture et écriture dans claude.ai. Si l'interface change, corrigez les sélecteurs `SEL` en haut du fichier.
- `offscreen.js` : capture audio et transcription
- `options.*` : réglages
- `lib/` : Transformers.js et ONNX Runtime (transcription locale)
