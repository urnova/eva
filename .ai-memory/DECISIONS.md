# DECISIONS — EVA — Projet D1/D2

## Décisions techniques validées

### Encodage fichiers
- Tous les fichiers `eva-pc/web/` et `EVA_V4_fixed_v4/` (HTML, CSS, JS) ont été normalisés en **UTF-8 propre sans BOM** (y compris `messages.js`, `memory.js` et `app-signup.html`)
- Jamais de caractères de contrôle C1 (`\u0080-\u009f`) — toujours encoder en UTF-8 valide (`\u2026`, `\u2014`, accents UTF-8)

### API IPC Electron
- `window.eva` exposé par `preload.ts` via `contextBridge.exposeInMainWorld`
- **`window.eva.ipc` N'EXISTE PAS** → utiliser les APIs exposées :
  - `window.eva.system.exec(cmd)` pour exécuter des commandes système
  - `window.eva.system.llmCheck()`, `llmStatus()`, `llmStart()`, `llmStop()`
  - `window.eva.fs.*` pour le système de fichiers
  - `window.eva.openExternal(url)` pour ouvrir des URLs externes
  - `window.eva.tts.speak(text)` pour TTS

### Scripts Python de patch
- Toujours passer par des fichiers `.py` dans `eva-pc/patches/`
- Ne JAMAIS utiliser `python -c "..."` avec `&&`, `||`, `{}` → PowerShell les interprète
- Vérifier le résultat avec `audit_regressions.py`

### Build pipeline
- `node deploy.js` depuis `eva-pc/` → auto-incrémente version → compile → publie GitHub Releases
- Ne PAS pré-incrémenter manuellement la version
- Node PATH : `F:\donnee_app\dev_tool\node`
- TEMP/TMP : `F:\temp`

### Modèle LLM
- Téléchargé dans `userData/models/EVA-PC-Agentic-3B-Q4_K_M-v5.gguf`
- Survit aux mises à jour (userData ≠ dossier app)
- `llm:check` cherche d'abord userData, puis resourcesPath/models, puis resourcesPath/llm (legacy)

### CloudWorks architecture (v5.6)
- `window.cwConfirmAndExecute` → défini dans `cw-modal.js` (ancien, maintenu)
- `window.CWModal` → défini dans `cw-modal-enhanced.js` (nouveau)
- `window.CWAgent` → défini dans `cw-agent.js`
- Flow dispatch depuis chat : LLM → `file-gen.js` → `cwConfirmAndExecute` → `executeEvaAction` → Firestore → `appendCloudWorksTracker`
- **Ne PAS supprimer `cw-modal.js`** même avec le nouveau moteur

### Contraintes NSIS
- Jamais de `$_` dans installer.nsh
- Kill ciblé `%EVA Assistant%` uniquement (pas `%EVA%` trop générique)

### Dossiers interdits
- `E:\eva\` → INTERDIT en écriture (installation production)
- Lire uniquement pour debug si nécessaire

## Décisions UI/UX & Architecture D2 / V4.1 (implémentées)

- Redesign complet PC + Web aligné Showcase + Prototype V4 : palette matte `#111113 / #131316 / #18181b / #222228`, `--cyan: #00d4ff`, `--purple: #b794f6`, polices auto-hébergées `/assets/styles/fonts.css` (`Inter` + `Orbitron`) sans requêtes Google Fonts externes
- Suppression complète du panneau/personnage 3D `EvaCharacter`, de `#providerChip`, de `#localModeBanner`, du badge `#pcDesktopBadge`, de `#navVoiceChat`, des vues **Alarmes** (`#viewAlarms`) & **Rappels** (`#viewReminders`), des boutons header `#ttsBtn` / `#wakeWordBtn` (centralisés dans `#chatToolsMenu` & Paramètres), et des tutoriels legacy PC/Mobile (`tutorialOverlay`, `tutorial.js`, Step 8 `L'ORBE D'E.V.A` remplacé par Google Workspace OAuth 1 clic dans `onboarding.html`)
- WebLLM (`_getOrCreateWebLLMEngine`) interdit sur Electron `file://` (utilisation exclusive du moteur natif `node-llama-cpp`), activé avec `useIndexedDBCache: true` sur Web (`https://`) ; `EVAQuotas` sans blocage imposé (`0 = illimité`) avec compteur journalier réinitialisable
- Menus du composer (`#toneDropdown`, `#chatToolsMenu`, `#modelDropdown`) mutuellement exclusifs (`closeAllComposerMenus()`), placés devant `#messagesList` (`z-index: 80/600`) avec leviers `.eva-levier` / `.eva-switch` unifiés (aucune case à cocher brute visible)
- Modèles locaux (`eva`, `qwen`, `ollama`, `lmstudio`) isolés de la détection réseau (`timeoutMs: 120000`, `_isNetworkErr` ignoré en mode local, payload native GGUF borné <= 46 KB)
- Vue dédiée **`#viewMail`** (`window.EVAMail`) + **Agenda natif/Google sync** (`#viewCalendar` + `calGoogleSyncBtn`) + **Live Code** sandbox iframe sur blocs HTML/SVG/JS et `[ACTION:{"type":"live_code"}]`
- Connecteurs élargis (`calendar`, `gmail`, `gdrive`, `github`, `notion`, `slack`, `discord`, `linear`, `spotify`) + serveurs MCP personnalisés HTTP JSON-RPC 2.0 (`tools/list` / `tools/call`) mutuellement exclusifs par service (`js/features/connectors.js`) avec persistance Firestore sur `/users/{uid}.connectors` (compatible `firestore.rules`)
- Providers `GeminiProvider` + `EVAQuotas` + délai configurable (`1500 ms` par défaut) + cascade fallback strictement opt-in (`autoFallback: false` par défaut) + génération média (`EVAMedia`) désactivée par défaut
- Sessions & appareils unifiés avec empreinte déterministe `UUID`/`MAC`/`WEB` et révocation bidirectionnelle Compte ↔ CloudWorks
- Moteurs TTS conservés (Edge Neural, SAPI Windows, ElevenLabs, Piper, Kokoro) + ajout de **Google Gemini Voice** (`gemini-tts`, modèle `gemini-2.5-flash-preview-tts`, décodage PCM16 -> WAV)
- Aucun appel Puter autorisé (boot check, fallback, vision, mémoire) si `S.config.aiProvider !== 'puter'`
- WebLLM épinglé sur `@mlc-ai/web-llm@0.2.87` avec `cacheBackend: 'indexeddb'` et repli VRAM `3B -> 1B` ; `Compteurs réels & Régulation` placés dans Paramètres → Utilisation (`section === 'usage'`) et **Génération média** strictement dans Paramètres → IA (supprimée de `#chatToolsMenu` et suppression de `#chatToolsActiveDot`)
- **Connecteurs Drive, MCP/Codemod inline & Cartes persistantes V4.6** :
  - `Google Drive` (`gdrive`) activé en **Natif** par défaut avec vue dédiée **`#viewDrive`** (`EVADrive`), respectant la désactivation explicite (`userDisabledGdrive`, statut `Désactivé` affiché et remonté à l'IA).
  - Chaque carte connecteur (`renderSettingsSection` dans `connectors.js`) affiche un panneau de paramétrage inline pour `Codemod` (identifiant + endpoint + code) et `MCP` (URL JSON-RPC + Bearer/API Key + outil par défaut + bouton Tester).
  - Lecteur Gmail HTML (`EVAMail`) avec iframe sandboxed (`srcdoc`, images `cid:` résolues, liens `target="_blank"`) + Agent Mail animé (`#mailAiSummaryBox`) + exécution réelle Agenda/Mail/Drive dans `evaProcessConnectorActions` (`file-gen.js`/`messages.js`) avec rendu persistant via blocs Markdown ```` ```eva-agenda ````, ```` ```eva-mail ````, ```` ```eva-drive ```` dans `core.js` (`renderMdDom`).
  - Stabilité fournisseur IA : `loadProfile()` précède `initChatSession()` dans `auth.js`, `preloadLocalModel()` filtre `['eva','qwen']` avant `llmCheck()`, et `loadConv()` ne réécrit plus un provider cloud global (`gemini`) avec d'anciennes conversations locales.
- **Correctifs V4.7 (Voix/Interruption TTS, Médias persistants & Quotas 2026, Connecteurs Codemod/MCP, UI Live/CloudWorks/Mobile)** :
  - **Parité & interruption TTS unifiée** : `AbortController` (`_newSignal()`) et état asynchrone strict dans `tts.js` + `kokoro-tts.js` (phonémiseur IPA français intégré `_builtinFrenchIpa` sans dépendance CDN fragile) + ajout de `pollinations-audio` gratuit et synchronisation bidirectionnelle `#stopBtn` / `#skipTtsBtn` (`_evaSyncTtsStopUI`).
  - **Persistance des médias & Quotas novembre 2026** : images/audio générés compressés (`compressImageForFirestore`, <= 320 Ko JPEG) et persistés dans Firestore via blocs ```` ```eva-media ```` rendus par `core.js` (`.eva-media-card`) sans jamais mentionner le nom du fournisseur technique ni afficher de lien brut. Quotas appliqués : Pollinations Flux/Turbo à `45s` d'intervalle par utilisateur (`POLLINATIONS_COOLDOWN_MS = 45000`), Google Imagen 3/4 documenté comme payant (`billing required`), ajout de **AI Horde** (gratuit sans clé) et **Hugging Face FLUX.1-schnell**.
  - **Persistance Google Workspace & OAuth sur plan Spark** : `EVAMail.load()`, `EVADrive.load()`, `gdrive_query` et `modules.js` appellent `markGoogleAccountExpired()` au lieu de `disconnectGoogleWorkspace()` sur HTTP 401 afin de préserver les comptes enregistrés ; `auth.js` déclenche `EVAConnectors.syncViewsAfterProfile()` après chargement du profil Firestore. Sur hébergement statique sans Cloud Functions (plan Firebase Spark `$0/mois`), Google ne délivre pas de `refresh_token` permanent côté client (expiration standard 1h), d'où la reconnexion assistée en 1 clic sur le compte mémorisé.
  - **Connecteurs personnalisés unifiés (`MCP` & `Code Mode`)** : section unique dans `connectors.js` avec sélecteur `MCP` | `Code Mode`, interrupteur Activer/Désactiver (`uiToggleMcp`), édition inline (`uiEditMcp` / `uiSaveEditMcp`), test et exécution `codemod_call` / `mcp_call` filtrée par état actif.
  - **Mode Live Canvas, CloudWorks Executive Pro & Responsive Mobile** : canvas animé 60fps (`#evaLiveCanvas`) + ondes multi-harmoniques dans `live-mode.js`, refonte CloudWorks Web/PC (`cloudworks.css` / `cloudworks.js` / `chat.html`) avec suppression du badge `⚗ EXP` et des émojis du composer, et correction mobile `.modal-content` + `.input-toolbar` symétrique (`chat.css`).
- **Correctifs V4.8 (Multi-comptes Google Workspace, Masquage modules `off`, Persistance Web Firebase, Gemini Live WebSocket + STT Live corrigé, UI Mobile & Agenda/Mails/Drive)** :
  - **Multi-comptes unifiés & Masquage `off`** : `enabledAccounts` par section (`calendar`, `gmail`, `gdrive`, tous activés par défaut avec priorité au compte principal) + barre interactive `.gws-accounts-strip` affichant tous les comptes Google enregistrés, événements Agenda enrichis avec date complète `.event-date-pill` et e-mail source `.cal-g-tag`, adaptation dynamique de chaque vue selon le mode actif (`native` vs `mcp` vs `codemod`), et masquage automatique dans la barre latérale (`syncNavVisibility`) dès qu'un service passe sur `off`.
  - **Stabilité session Web Firebase (`Rester connecté`)** : suppression de la déconnexion automatique sur snapshot `!doc.exists` dans `EVA_V4_fixed_v4/js/app/auth.js`, persistance explicite `Persistence.LOCAL` sur Google Sign-In et création de compte dans `login.html` / `app-login.html`, et suppression du `getIdToken(true)` agressif dans `eva-pc/web/js/app/auth.js`. Sur plan Firebase Spark sans backend OAuth confidentiel, le jeton d'accès Google Workspace reste soumis à l'expiration standard de 1 h côté Google (rafraîchissement 1 clic par adresse mémorisée).
  - **Mode Live fonctionnel & Gemini Live WebSocket** : correction du décalage d'API entre `live-mode.js` et `stt.js` (`onResult(text, isFinal)` + minuterie de silence `1350 ms` + `forceRestart`, injection complète du prompt E.V.A), plus intégration WebSocket `BidiGenerateContent` (`models/gemini-2.5-flash-native-audio-preview-09-2025` avec repli automatique vers Live E.V.A STT+TTS).
  - **UI Mobile Composer & Refonte Agenda / Mails / Drive** : barre d'entrée mobile sur une seule ligne compacte (`Message à Eva...`, émoji de ton seul, icône outils, pilule modèle courte, Live, micro, envoi), suppression des badges `DISTANT` / `Contrôle distant`, maître-détail Mails mobile sans scroll horizontal (`.mail-grid.has-selection` + bouton retour), et explorateur Google Drive par cartes typées (`.drive-file-card`).
- **Correctifs V4.9 (Mode Live Gemini exclusif + Caméra/Outils/Cerveau/Vocal, Gemini Recommandé, Dictée Mobile, Capacités Images/Docs & Autofill)** :
  - **Mode Live exclusif Google Gemini** : `#liveModeBtn` et `openLiveMode()` restreints strictement à `aiProvider === 'gemini'` (avec clé configurée), suppression de la barre supérieure `.eva-live-hdr` (`Micro en pause` / croix haute), découplage total du bouton `Micro coupé` sur l'envoi micro sans interrompre la lecture audio sortante, barge-in vocal + AEC (`echoCancellation: true`), flux **Caméra** (`1 fps` JPEG vers `realtimeInput.mediaChunks`), outils natifs `functionDeclarations` / `toolResponse` (CloudWorks, Cerveau, Notes, Agenda, Workspace, Web) et persistance automatique dans l'onglet **Vocal** avec badge `Gemini Live` (`conversations.js`).
  - **Clé Google Gemini gratuite** : Google AI Studio (`https://aistudio.google.com/apikey`) reste le point d'entrée officiel sans carte bancaire (Google ne permet pas la création silencieuse de clé API Gemini depuis une SPA sans backend OAuth AI Studio) ; l'onboarding (`selectedProvider = 'gemini'`) et Paramètres → IA proposent un bouton 1-clic, un guide 3 étapes et un testeur instantané de clé.
  - **Matrice capacités & Dictée mobile** : `getProviderCapabilities(prov, modelId)` gouverne dynamiquement `#attachBtn`, `#fileInput.accept`, drag & drop et paste pour tous les providers/modèles ; `analyzeImage()` et `analyzePdfWithGemini()` routent directement sur le provider actif sans fallback Puter silencieux ; `stt.js` évite le blocage `getUserMedia` + Vosk manquant sur mobile (`prefersDirectSpeechRecognition`, `continuous = !isMob`, repli `MediaRecorder` + Gemini Audio).
- **Correctifs V4.10 (Cerveau isolé multi-providers & non destructif, Connecteurs Mail/Agenda/Drive, Barre réflexion/recherche épurée & Mode Live mobile stabilisé)** :
  - **Isolation stricte du Cerveau (`memory.js`)** : `extractUserInsights()` utilise `_callStatelessJsonProvider()` sur le provider actif via instances isolées (jamais `EVAChatHandler.sendMessage` sans `skipHistory: true`) pour éviter toute fuite JSON dans `conversationContext` ; filtrage des adresses e-mail/outils, fusion cumulative `_mergeNodeDetails()` sans écrasement de fiches existantes, et blocage de `remove_nodes` sans demande explicite.
  - **Connecteurs Mail / Agenda / Drive (`connectors.js`, `file-gen.js`)** : sélection automatique d'un jeton Google valide actif par section (`getGoogleToken(email, section)`), secours d'intention en écriture (envoi e-mail / création événement) et rendu différé des cartes de confirmation après la bulle E.V.A (`_evaPendingConfirmCards`).
  - **UI Réflexion/Recherche & Mode Live Mobile** : indicateur et historique de réflexion sans cadre lourd sur fond direct (`.typing-dots-d2`, `.eva-thought-rail`, `.thinking-icon-live`) ; verrouillage `100dvh` + suppression `filter: blur(56px)` et hauteur fixe `.eva-live-transcript` sur `#evaLiveOverlay` pour stopper clignotement et saut d'orbe sur téléphone ; sauvegarde `evaMemory` directement sur `users/{uid}` depuis `onboarding.html` et Live `remember_fact`.
- **Correctifs V4.11 (Isolation stricte par compte Firebase — zéro `localStorage` utilisateur)** :
  - Toute configuration/état lié au compte (`preferences`/clés API, `connectors`/comptes Google Workspace + jetons OAuth, `quotas`, `city`, `experimentalFeatures`, `tutorialCompleted`, préférences Voix/TTS) vit **exclusivement** dans Firestore (`users/{uid}`) et dans `window.S` isolé par UID. Seuls les identifiants matériels/session locale (`cw_device_id`, `cw_hostname`, `eva_device_fp`, `eva_session_id`), la détection cache navigateur WebLLM (`eva_webllm_cached_*`), l'alerte d'installation PWA (`pwa.js`) et le jeton Firebase Auth SDK (`firebase:authUser:...`) restent côté navigateur.
  - `auth.js` (`evaPurgeLegacyLocalData()`, `evaResetAccountMemory()`, `evaSignOut()`) purge activement les anciennes clés partagées `eva_*` et remet à zéro `S` + les caches `EVAConnectors`/`EVAQuotas` à chaque boot, changement d'utilisateur et déconnexion ; `loadProfile()` réassigne `S.config = Object.assign({}, S.profile.preferences || {})` sans jamais fusionner d'état résiduel.
  - Dans `settings-panel.js` (section `usage`), la résolution du modèle actif dépend strictement du provider actif (`_modelKeyByProv[_curProv]`) afin d'éviter qu'un champ d'un autre fournisseur (`pollinationsModel: 'openai'`) s'affiche sous Gemini.

## Dossiers vivants Astral Archive (Backblaze B2 — projet `p-i3qhju-mxwibu6j`)

- **Guide Officiel & Fonctionnement (L2+)** : `docKey: "eva-guide-officiel"` (`minGrade: "2"`, version actuelle `v1.1`, archive ID `arc-yyrbnp-mxxvpl6o`).
- **Architecture, Sécurité & Exploitation (L4+)** : `docKey: "eva-architecture-securite"` (`minGrade: "4"`, version actuelle `v1.1`, archive ID `arc-2xf3qh-mxxvpmm8`).
- **Logo officiel Brand Kit Astral Hub** : `br-logo-eva` (`https://eva.astraltechnologie.fr/assets/images/eva-logo.png`, SVG `eva-logo.svg`).
- **Astral Mail & Isolation JWT** :
  - `EVA_V4_fixed_v4/api/astral/mail.js` + `lib/astral/astralMailCore.js` (7 fonctions Vercel au total ≤ 12 Hobby) proxifient `https://www.astraltechnologie.fr/api/mail/*`.
  - Les JWT Astral Connect (`ssoToken`) et R-TOTP (`employeeSessionToken`) sont stockés exclusivement côté serveur dans `users/{uid}/astralPrivate/session` (`allow read, write: if false;`), jamais dans les documents profil lisibles par le client. L'expiration du JWT webmail ne révoque jamais la certification Employé R-TOTP permanente.
  - Les e-mails transactionnels serveur (`welcome`, `report-alert`, `support-reply`) utilisent `ASTRAL_MAIL_WEBHOOK_SECRET` (optionnel, dégradation gracieuse si absent) et `EVA_SUPPORT_ALERT_EMAIL`.
- **Règle de préservation Desktop** : ne JAMAIS écraser `eva-pc/web/chat.html` (`#chat-splash` + custom titlebar) ni `eva-pc/web/app-login.html` (portail navigateur Electron) par les versions Web.
- **Règle permanente** : à chaque évolution majeure d'architecture, de routes HTTP, de noms de variables `.env` ou de sécurité, régénérer le PDF concerné (logos Astral + E.V.A, thème sombre, noms de variables uniquement — jamais de valeur secrète) et le ré-uploader via `POST /api/agent/archives` avec le **même `docKey`** en incrémentant `version` (`v1.1`, `v2.0`, etc.). Ne pas publier de communiqué Discord/annonces sans validation explicite.
