# STATE — E.V.A Multiplateforme

- **Phase actuelle** : **V4.3 publiée** (`eva-pc` **v5.6.39** compilée et publiée sur GitHub Releases (`E.V.A-Setup-5.6.39.exe`) + miroir complet `EVA_V4_fixed_v4/` synchronisé pour `origin/main` / Vercel).
- **Correctifs V4.3 (IA locale/WebLLM/Quotas, Composer Popovers, Leviers, Mode Live, Modules & Vitrine)** :
  - **IA Locale & Quotas** : garde explicite sur Electron (`file://`) bloquant WebLLM CDN `Cache.add()` au profit du moteur natif GPU (`node-llama-cpp`), `useIndexedDBCache: true` + résolution dynamique `prebuiltAppConfig.model_list` sur Web, double endpoint Pollinations (`text.pollinations.ai` + `gen.pollinations.ai`), et `EVAQuotas` basé sur des compteurs journaliers réels avec bouton Réinitialiser + plafond personnel optionnel (`0 = illimité`).
  - **Nettoyage Interface & Sidebar/Header** : suppression du badge `#pcDesktopBadge` (`PC DESKTOP`), de `#navVoiceChat` (*Chat vocal Live*), des vues/onglets **Alarmes** (`#viewAlarms`) et **Rappels** (`#viewReminders`), ainsi que des boutons `#ttsBtn` / `#wakeWordBtn` dans `.header-right` (désormais centralisés en leviers On/Off dans `#chatToolsMenu` et Paramètres → Voix & Audio).
  - **Menus Composer & Leviers Universels** : `.input-area` / `.tone-dropdown` passés au premier plan (`z-index: 80/600`), fermeture mutuellement exclusive via `window.closeAllComposerMenus()`, suppression de `::after ✓` dans `#chatToolsMenu`, et remplacement de toutes les cases carrées par `.eva-levier` / `.eva-switch`.
  - **Accueil Personnalisé & Mode Live** : `.chat-welcome` remonté vers le haut avec rotation dynamique du message (`renderDynamicWelcome`) + 3 pilules contextuelles au-dessus du filigrane EVA transparent, et refonte complète de `live-mode.js` (visualiseur audio `AudioContext`/`AnalyserNode`, délai de grâce TTS 750 ms avant polling `isSpeaking()`, repli saisie texte inline).
  - **Refonte Connecteurs, Notes, Agenda (`.cal-bento`), Mails & CloudWorks** : regroupement Linear/SaaS `#18181c` épuré sans surcharge néon, grille 2 colonnes `.cal-bento` sur desktop, et mise à jour de `index.html`, `conditions.html` et `cookies.html`.
- **Vérifications exécutées (V4.3)** :
  - `verify_v41_all.js` : **170 fichiers** (`128` JS, `28` HTML), 0 erreur ;
  - `npx tsc --noEmit` (PC) : exit `0` ;
  - `py -m py_compile eva-pc\scripts\eva_whisper_service.py` : exit `0` ;
  - `node deploy.js` (`eva-pc` v5.6.39) : compilé + `E.V.A-Setup-5.6.39.exe` publié sur GitHub Releases.
