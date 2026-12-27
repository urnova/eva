/**
 * pc-bridge.js — Pont EVA ↔ Electron
 * Chargé UNIQUEMENT quand l'app tourne dans Electron (window.eva existe).
 * Injecté dans chat.html et app-login.html via une balise <script>.
 */
(function() {
  'use strict';

  // Vérifier qu'on est bien dans Electron
  if (!window.eva) return;

  console.log('[PC Bridge] Initialisation du pont Electron ↔ EVA Web');

  /* ── 1. Titlebar : close/minimize/maximize active ── */
  var titlebar = document.getElementById('electronTitlebar');
  if (titlebar) {
    titlebar.style.display = 'flex';
    document.body.style.paddingTop = '32px';
  }

  /* ── 2. Bouton fermer : hover rouge ── */
  document.querySelectorAll('.tb-btn.close').forEach(function(btn) {
    btn.addEventListener('mouseenter', function() { btn.style.background = '#e81123'; btn.style.color = '#fff'; });
    btn.addEventListener('mouseleave', function() { btn.style.background = ''; btn.style.color = ''; });
  });

  /* ── 3. Cacher les boutons web inutiles sur PC ── */
  function hidePCUnnecessaryElements() {
    // Bouton "Ouvrir l'app" dans le header (on est déjà dans l'app)
    var installBtn = document.getElementById('installAppBtn');
    if (installBtn) installBtn.style.display = 'none';
    // Bannière PWA
    var pwaBanner = document.getElementById('pwaBanner');
    if (pwaBanner) pwaBanner.style.display = 'none';
  }

  /* ── 4. Badge plateforme retiré pour interface unifiée ── */

  /* ── 5. Auto-Lancement au démarrage (dans Compte → Paramètres) ── */
  window.eva.autoLaunch.get().then(function(enabled) {
    window._pcAutoLaunch = enabled;
  }).catch(function() {});

  /* ── 6. Ouvrir les liens <a target="_blank"> dans le navigateur système ── */
  document.addEventListener('click', function(e) {
    var link = e.target.closest('a[href^="http"]');
    if (link && link.target === '_blank') {
      e.preventDefault();
      if (window.eva && window.eva.openExternal) {
        window.eva.openExternal(link.href);
      }
    }
  }, true);

  /* ── 7. Ajouter un onglet "PC Settings" dans la modale des paramètres ── */
  function injectPCSettingsTab() {
    var navContainer = document.querySelector('.settings-nav-list') || document.querySelector('.modal-sidebar') || document.querySelector('.modal-nav');
    if (!navContainer || document.querySelector('[data-section="pc"]')) return;

    var pcBtn = document.createElement('button');
    pcBtn.className = 'settings-nav';
    pcBtn.setAttribute('data-section', 'pc');
    pcBtn.innerHTML =
      '<svg viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>' +
      'Application PC';
    pcBtn.addEventListener('click', function() {
      document.querySelectorAll('.settings-nav').forEach(function(n) { n.classList.remove('active'); });
      pcBtn.classList.add('active');
      renderPCSettings();
    });
    navContainer.appendChild(pcBtn);
  }

  /* ── 8. Rendu de la section PC Settings ── */
  async function renderPCSettings() {
    var c = document.getElementById('settingsContent');
    if (!c) return;

    var version = await window.eva.app.version().catch(function() { return '—'; });
    var autoLaunch = await window.eva.autoLaunch.get().catch(function() { return false; });

    c.innerHTML =
      '<div class="settings-section">' +
      '<div class="settings-section-title">Application PC</div>' +

      /* Version */
      '<div class="settings-row" style="padding:10px 0;border-bottom:1px solid var(--border)">' +
        '<div><div class="settings-row-label">Version</div><div class="settings-row-sub">EVA Desktop</div></div>' +
        '<div style="font-size:0.82em;color:var(--cyan)">v' + version + '</div>' +
      '</div>' +

      /* Démarrage auto */
      '<div class="settings-row" style="padding:10px 0;border-bottom:1px solid var(--border)">' +
        '<div><div class="settings-row-label">Démarrage automatique</div><div class="settings-row-sub">Lancer EVA au démarrage de Windows</div></div>' +
        '<label style="display:flex;align-items:center;gap:6px;cursor:pointer;">' +
          '<input type="checkbox" id="pcAutoLaunch"' + (autoLaunch ? ' checked' : '') + ' style="accent-color:var(--cyan);width:16px;height:16px;" onchange="window._setPCAutoLaunch(this.checked)">' +
          '<span style="font-size:0.78em;color:var(--text-muted)">Activé</span>' +
        '</label>' +
      '</div>' +

      /* Réduire dans le tray */
      '<div class="settings-row" style="padding:10px 0;border-bottom:1px solid var(--border)">' +
        '<div><div class="settings-row-label">Zone de notification</div><div class="settings-row-sub">Réduire dans le tray plutôt que fermer</div></div>' +
        '<span style="color:var(--cyan);font-size:0.75em">Auto</span>' +
      '</div>' +
      '</div>' +

      /* Commandes système */
      '<div class="settings-section">' +
      '<div class="settings-section-title">Commandes Système</div>' +
      '<div style="display:flex;flex-direction:column;gap:8px">' +
        '<button class="btn btn-secondary" onclick="window.eva.system.screenshot().then(function(p){if(p)toast(\'Capture : \'+p,\'success\')}).catch(function(){toast(\'Erreur capture\',\'error\')})" style="text-align:left">📸 Capture d\'écran</button>' +
        '<button class="btn btn-secondary" onclick="window.eva.app.path().then(function(p){toast(p,\'info\')})" style="text-align:left">📂 Chemin de l\'installation</button>' +
      '</div>' +
      '</div>';
  }

  /* ── 9. Handler global pour le toggle auto-launch ── */
  window._setPCAutoLaunch = function(enabled) {
    window.eva.autoLaunch.set(enabled)
      .then(function() {
        if (window.toast) toast('Démarrage automatique ' + (enabled ? 'activé' : 'désactivé'), 'success');
      })
      .catch(function(e) {
        if (window.toast) toast('Erreur : ' + e.message, 'error');
      });
  };

  /* ── 10. Navigation (depuis menu tray) ── */
  if (window.eva.onNavigate) {
    window.eva.onNavigate(function(route) {
      console.log('[PC Bridge] Navigation vers', route);
      if (typeof window.setView === 'function') {
        if (route === 'chat' || route === 'notes' || route === 'calendar' || route === 'mail' || route === 'drive' || route === 'cloudworks') {
          window.setView(route);
        } else if (route === 'settings' && typeof window.openSettings === 'function') {
          window.openSettings('profile');
        }
      }
    });
  }

  if (window.eva.onNewChat) {
    window.eva.onNewChat(function() {
      if (window.newConversation) window.newConversation();
    });
  }

  /* ══════════════════════════════════════════════════════════
     MODE JARVIS EN ARRIÈRE-PLAN (Bulle Vocale + TTS forcé + Boucle Conversationnelle)
     ══════════════════════════════════════════════════════════ */
  var FAREWELL_PROMPTS = [
    "Très bien, je reste à votre disposition !",
    "Parfait, je vous laisse !",
    "À votre service, bonne journée !",
    "Compris, à plus tard !"
  ];

  var CLOSING_REGEX = /^(?:non(?:\s+merci)?|c['’]est bon(?:\s+maintenant|\s+merci)?|c['’]est tout|rien d['’]autre|ça ira|merci(?:\s+beaucoup)?|au revoir|bonne (?:journée|soirée)|stop|ferme|quitter|rien|mets[- ]toi en veille|passe en veille|tu peux te mettre en veille|tu peux y aller|je (?:ne )?te parlais pas|laisse[- ]moi|pas besoin de toi)[.!?\s]*$/i;

  var _jarvisFollowUpTimer = null;
  var _jarvisFollowUpSilence = null;
  var _jarvisConvInitialized = false;

  /* ── Gestion de la Session Vocale Dédiée sur Firebase ── */
  async function startJarvisConversation() {
    if (window.S && window.S.convId) return window.S.convId;
    if (!window.S || !window.S.user || !window.db) return null;

    try {
      var uid = window.S.user.uid;
      var now = (typeof window.timestamp === 'function') ? window.timestamp() : new Date();
      var timeStr = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      var title = '🎙️ Session Vocale — ' + timeStr;

      var convRef = window.db.collection('users').doc(uid).collection('conversations').doc();
      var convId = convRef.id;

      window.S.convId = convId;
      if (!window.S.messages) window.S.messages = [];
      window.S.conv = {};
      _jarvisConvInitialized = true;

      var prov = (typeof window.getActiveProvider === 'function' ? window.getActiveProvider() : (window.S.config && window.S.config.aiProvider)) || 'gemini';
      var mdl = (typeof window.getActiveModel === 'function' ? window.getActiveModel() : (window.S.config && window.S.config.geminiModel)) || '';

      var data = {
        title: title,
        lastMessage: 'Session vocale démarrée...',
        createdAt: now,
        updatedAt: now,
        aiProvider: prov,
        aiModel: mdl,
        isVoiceSession: true
      };

      await convRef.set(data);

      if (!window.S.convs) window.S.convs = [];
      window.S.convs.unshift(Object.assign({ id: convId }, data));
      if (typeof window.renderConvs === 'function') window.renderConvs();

      var hdr = document.getElementById('convTitleHeader');
      if (hdr) hdr.textContent = title;

      var expWrap = document.getElementById('hdrExportWrap');
      if (expWrap) expWrap.style.display = '';

      var ml = document.getElementById('messagesList');
      var welcome = document.getElementById('chatWelcome');
      if (welcome) welcome.style.display = 'none';

      if (!window.S.messages || window.S.messages.length === 0) {
        if (ml && ml.children.length === 0) ml.innerHTML = '';
        if (window.EVAChatHandler && typeof window.EVAChatHandler.clearContext === 'function') {
          window.EVAChatHandler.clearContext();
        }
      }

      console.log('[Jarvis Firebase] Nouvelle conversation vocale créée avec ID:', convId);
      return convId;
    } catch(e) {
      console.warn('[Jarvis Firebase] Erreur création conversation:', e);
      return null;
    }
  }
  window.startJarvisConversation = startJarvisConversation;

  async function updateJarvisConversationTitle(cmdText) {
    if (!window.S || !window.S.user || !window.S.convId || !window.db || !cmdText) return;
    try {
      var clean = cmdText.trim();
      if (!clean) return;
      var newTitle = '🎙️ ' + clean.charAt(0).toUpperCase() + clean.slice(1);
      if (newTitle.length > 50) newTitle = newTitle.slice(0, 47) + '...';

      var convRef = window.db.collection('users').doc(window.S.user.uid).collection('conversations').doc(window.S.convId);
      await convRef.update({
        title: newTitle,
        updatedAt: (typeof window.timestamp === 'function') ? window.timestamp() : new Date()
      });

      var c = window.S.convs && window.S.convs.find(function(x){ return x.id === window.S.convId; });
      if (c) c.title = newTitle;
      var hdr = document.getElementById('convTitleHeader');
      if (hdr && window.S.convId) hdr.textContent = newTitle;
      if (typeof window.renderConvs === 'function') window.renderConvs();
    } catch(e) {
      console.warn('[Jarvis Firebase] Erreur renommage conversation:', e);
    }
  }
  window.updateJarvisConversationTitle = updateJarvisConversationTitle;

  var _jarvisThinkingWatchdog = null;
  function _startJarvisThinkingWatchdog() {
    if (_jarvisThinkingWatchdog) {
      clearTimeout(_jarvisThinkingWatchdog);
      _jarvisThinkingWatchdog = null;
    }
    _jarvisThinkingWatchdog = setTimeout(function() {
      if (window.S && (window.S.cwRunning || (window._cwActiveTrackers && Object.keys(window._cwActiveTrackers).length > 0))) {
        console.log('[Jarvis Watchdog] Tâche CloudWorks active — prolongation silencieuse du watchdog');
        _startJarvisThinkingWatchdog();
        return;
      }
      if (window._jarvisState === 'awaiting_approval') {
        _startJarvisThinkingWatchdog();
        return;
      }
      if (window._isJarvisActive && (window._jarvisState === 'processing' || window._jarvisState === 'thinking')) {
        console.warn('[Jarvis Watchdog] Délai de réflexion de 25s dépassé — déblocage automatique');
        if (window.S) {
          window.S.busy = false;
          window.S.cwRunning = false;
        }
        var timeoutMsg = "Le modèle met trop de temps à répondre. Veuillez réessayer votre question.";
        window._jarvisState = 'answering';
        if (window.eva && window.eva.overlay) {
          window.eva.overlay.show('speaking', timeoutMsg);
        }
        if (typeof window.saveEvaOnlyMsg === 'function') {
          window.saveEvaOnlyMsg(timeoutMsg).catch(function(){});
        }
        if (window.EVATTS && typeof window.EVATTS.speakTextStreaming === 'function') {
          window.EVATTS.speakTextStreaming(timeoutMsg, window.S ? window.S.config : {});
        } else {
          setTimeout(function() {
            if (window.eva && window.eva.overlay) window.eva.overlay.hide();
          }, 4000);
        }
      }
    }, 25000);
  }

  function _clearJarvisThinkingWatchdog() {
    if (_jarvisThinkingWatchdog) {
      clearTimeout(_jarvisThinkingWatchdog);
      _jarvisThinkingWatchdog = null;
    }
  }
  window._startJarvisThinkingWatchdog = _startJarvisThinkingWatchdog;
  window._clearJarvisThinkingWatchdog = _clearJarvisThinkingWatchdog;

  async function closeJarvisConversation() {
    _clearJarvisThinkingWatchdog();
    if (_jarvisFollowUpTimer) { clearTimeout(_jarvisFollowUpTimer); _jarvisFollowUpTimer = null; }
    if (_jarvisFollowUpSilence) { clearTimeout(_jarvisFollowUpSilence); _jarvisFollowUpSilence = null; }
    window._jarvisListener = null;

    var closingConvId = window.S && window.S.convId;
    if (window.S && window.S.user && closingConvId && window.db) {
      try {
        var convRef = window.db.collection('users').doc(window.S.user.uid).collection('conversations').doc(closingConvId);
        var msgSnap = await convRef.collection('messages').limit(1).get();
        if (msgSnap.empty) {
          await convRef.delete();
          if (Array.isArray(window.S.convs)) {
            window.S.convs = window.S.convs.filter(function(x) { return x.id !== closingConvId; });
            if (typeof window.renderConvs === 'function') window.renderConvs();
          }
          console.log('[Jarvis Firebase] Session vocale vide supprimée:', closingConvId);
        } else {
          await convRef.update({
            updatedAt: (typeof window.timestamp === 'function') ? window.timestamp() : new Date()
          });
        }
      } catch(e) {}
    }
    _jarvisConvInitialized = false;
    window.S.convId = null;
    window._isJarvisActive = false;
    window._jarvisState = 'idle';
    if (typeof window.evaResetWakeWordState === 'function') window.evaResetWakeWordState();
    console.log('[Jarvis Firebase] Session vocale clôturée.');
  }
  window.closeJarvisConversation = closeJarvisConversation;

  var _lastWakeDispatchText = '';
  var _lastWakeDispatchAt = 0;

  async function handleJarvisWakeWord(phrase, command) {
    var trimmedCheck = (command || phrase || '').trim().toLowerCase();
    var nowMs = Date.now();
    if (trimmedCheck && trimmedCheck === _lastWakeDispatchText && (nowMs - _lastWakeDispatchAt < 2000)) {
      console.log('[Jarvis] Doublon wakeword ignoré:', trimmedCheck);
      return;
    }
    if (window._isJarvisActive && ['processing', 'thinking', 'answering', 'awaiting_approval'].indexOf(window._jarvisState) !== -1) {
      if (!/\b(stop|annule|annuler|arrête|arrete|chut|tais-toi|tais toi)\b/i.test(trimmedCheck)) {
        console.log('[Jarvis] Requête déjà en cours, nouvelle entrée ignorée:', trimmedCheck);
        return;
      }
    }
    if (trimmedCheck) {
      _lastWakeDispatchText = trimmedCheck;
      _lastWakeDispatchAt = nowMs;
    }
    console.log('[Jarvis] handleJarvisWakeWord déclenché:', { phrase: phrase, command: command });
    window._isJarvisActive = true;

    // Toujours nettoyer les anciens timers et le listener interactif précédent
    _clearJarvisThinkingWatchdog();
    if (_jarvisFollowUpTimer) { clearTimeout(_jarvisFollowUpTimer); _jarvisFollowUpTimer = null; }
    if (_jarvisFollowUpSilence) { clearTimeout(_jarvisFollowUpSilence); _jarvisFollowUpSilence = null; }
    window._jarvisListener = null;

    var trimmedCmd = command ? command.trim() : '';

    // Intention vocale directe de mise en veille / fin d'interaction
    if (trimmedCmd && CLOSING_REGEX.test(trimmedCmd)) {
      window._jarvisCloseAfterSpeak = true;
      var sleepMsg = /parlais pas/i.test(trimmedCmd) ? "Compris, je repasse en veille." : FAREWELL_PROMPTS[Math.floor(Math.random() * FAREWELL_PROMPTS.length)];
      window._jarvisState = 'closing';
      if (window.eva && window.eva.overlay) {
        window.eva.overlay.show('speaking', sleepMsg);
        window.eva.overlay.setState('speaking', sleepMsg);
      }
      if (window.EVATTS && typeof window.EVATTS.speakTextStreaming === 'function') {
        window.EVATTS.speakTextStreaming(sleepMsg, window.S ? window.S.config : {});
      } else {
        setTimeout(function() {
          if (window.eva && window.eva.overlay) window.eva.overlay.hide();
          closeJarvisConversation();
        }, 1200);
      }
      return;
    }

    // Intention vocale directe : ouvrir/afficher l'application
    if (trimmedCmd && /\b(ouvre|ouvrir|affiche|montre|bascule|mets)\s+(l'application|l'appli|l'interface|eva|la fen[eê]tre)\b/i.test(trimmedCmd)) {
      if (window.eva && window.eva.window && typeof window.eva.window.show === 'function') {
        window.eva.window.show();
      }
      var appOpenMsg = "J'ai ouvert l'application EVA sur votre écran.";
      window._jarvisState = 'answering';
      if (window.eva && window.eva.overlay) {
        window.eva.overlay.show('speaking');
        window.eva.overlay.setState('speaking', appOpenMsg);
      }
      if (window.EVATTS && typeof window.EVATTS.speakTextStreaming === 'function') {
        window.EVATTS.speakTextStreaming(appOpenMsg, window.S ? window.S.config : {});
      }
      return;
    }

    if (trimmedCmd.length > 1) {
      if (!window.S || !window.S.convId) {
        await startJarvisConversation();
      }
      window._jarvisState = 'processing';
      updateJarvisConversationTitle(trimmedCmd);
      if (window.eva && window.eva.overlay) {
        window.eva.overlay.show('thinking', trimmedCmd);
        window.eva.overlay.setState('thinking', trimmedCmd);
      }
      _startJarvisThinkingWatchdog();
      _submitWakeWordCommand(trimmedCmd);
    } else {
      // L'utilisateur a dit "Eva" seul : affichage visuel en écoute pure et armement immédiat du listener
      // ZÉRO synthèse vocale ici pour éviter tout risque d'écho / auto-écoute !
      window._jarvisState = 'awaiting_command';
      if (typeof startJarvisListeningWindow === 'function') {
        startJarvisListeningWindow('Je vous écoute... Posez votre question.');
      } else if (window.eva && window.eva.overlay) {
        window.eva.overlay.show('listening', 'Je vous écoute... Posez votre question.');
        window.eva.overlay.setState('listening', 'Je vous écoute... Posez votre question.');
      }
    }
  }
  window.handleJarvisWakeWord = handleJarvisWakeWord;

  function handleJarvisVoiceCommand(query) {
    if (!query || !query.trim()) return;
    if (window._isJarvisActive && ['processing', 'thinking', 'answering', 'awaiting_approval'].indexOf(window._jarvisState) !== -1) {
      if (/\b(stop|annule|annuler|arrête|arrete|chut|tais-toi|tais toi)\b/i.test(query)) {
        if (window.EVATTS && typeof window.EVATTS.stopTTS === 'function') window.EVATTS.stopTTS();
        if (window.stopGeneration) window.stopGeneration();
        if (window.eva && window.eva.overlay) window.eva.overlay.hide();
        closeJarvisConversation();
      } else {
        console.log('[Jarvis] Commande ignorée pendant traitement actif:', query);
      }
      return;
    }
    console.log('[Jarvis] Commande vocale reçue en arrière-plan:', query);
    handleJarvisWakeWord(query, query);
  }
  window.handleJarvisVoiceCommand = handleJarvisVoiceCommand;

  if (window.eva && window.eva.tts && typeof window.eva.tts.onForceStop === 'function') {
    window.eva.tts.onForceStop(function() {
      console.log('[PC Bridge] Force stop TTS reçu depuis overlay');
      if (window.EVATTS && typeof window.EVATTS.stopTTS === 'function') window.EVATTS.stopTTS();
      if (window.stopGeneration) try { window.stopGeneration(); } catch(_) {}
      if (window._isJarvisActive) closeJarvisConversation();
    });
  }

  if (window.eva && window.eva.jarvis && window.eva.jarvis.onVoiceCommand) {
    window.eva.jarvis.onVoiceCommand(function(data) {
      var phrase = (data && data.phrase) || '';
      var cmd = (data && data.command !== undefined && data.command !== null) ? String(data.command).trim() : '';
      handleJarvisWakeWord(phrase, cmd);
    });
  }

  // Écouter les étapes d'actions CloudWorks/QuickWorks pour mettre à jour l'overlay en temps réel
  window.addEventListener('cw:step', function(e) {
    if (window._isJarvisActive && window.eva && window.eva.overlay && e && e.detail && e.detail.step) {
      window.eva.overlay.show('cloudworks', e.detail.step);
    }
  });

  // Validation vocale oui/non en arrière-plan (Mode Jarvis) lorsqu'une action sensible attend accord
  window.addEventListener('cw:approval-pending', function(e) {
    if (!window._isJarvisActive) return;
    _clearJarvisThinkingWatchdog();
    var detail = (e && e.detail) || {};
    var summary = detail.summary || ('Autoriser ' + (detail.tool || 'cette action'));
    window._jarvisState = 'awaiting_approval';

    if (window.eva && window.eva.overlay) {
      window.eva.overlay.show('approval', summary, detail);
    }

    var ask = summary + '. Dites oui pour autoriser ou non pour refuser.';
    if (window.EVATTS && typeof window.EVATTS.speakTextStreaming === 'function') {
      window.EVATTS.speakTextStreaming(ask, window.S ? window.S.config : {});
    }

    window._jarvisListener = function(text, isFinal) {
      if (!text || !text.trim()) return false;
      var clean = text.trim().toLowerCase();
      if (/dites oui pour autoriser|validation requise/.test(clean)) return true;
      if (window._lastTtsEndTime && (Date.now() - window._lastTtsEndTime < 650)) return true;

      if (/\b(oui|autorise|autoriser|ok|okay|vas[- ]?y|accepte|accepter|valide|valider|d'accord)\b/i.test(clean)) {
        window._jarvisListener = null;
        window._jarvisState = 'processing';
        _startJarvisThinkingWatchdog();
        window.respondCurrentCloudWorksApproval?.(true);
        return true;
      }
      if (/\b(non|refuse|refuser|annule|annuler|stop|interdis|pas question)\b/i.test(clean)) {
        window._jarvisListener = null;
        window._jarvisState = 'processing';
        window.respondCurrentCloudWorksApproval?.(false);
        return true;
      }
      return isFinal ? false : false;
    };
  });

  // Écouter la fin d'une tâche CloudWorks pour vocaliser le compte-rendu et relancer le cycle vocal
  window.addEventListener('cw:task-done', function(e) {
    _clearJarvisThinkingWatchdog();
    if (window._jarvisState === 'awaiting_approval') window._jarvisListener = null;
    console.log('[Jarvis CloudWorks] cw:task-done reçu :', e && e.detail);
    var detail = (e && e.detail) || {};
    var status = detail.status;
    var result = detail.result;

    if (window.S) {
      window.S.cwRunning = false;
      window.S.busy = false;
    }

    if (window._isJarvisActive) {
      var outputText = '';
      if (result && typeof result === 'object') {
        outputText = result.output || result.summary || (result.error ? ('Erreur : ' + result.error) : '');
      } else if (typeof result === 'string') {
        outputText = result;
      }

      var vocalReport = '';
      if (status === 'done' || status === 'completed') {
        vocalReport = outputText ? outputText : "C'est fait, j'ai terminé l'action demandée sur votre ordinateur.";
      } else if (status === 'cancelled' || status === 'aborted') {
        console.log('[Jarvis CloudWorks] Tâche annulée par l\'utilisateur, compte-rendu vocal ignoré.');
        return;
      } else {
        vocalReport = outputText ? ("Une difficulté est survenue : " + outputText) : "Je n'ai pas pu terminer l'action demandée.";
      }

      if (window.S && window.S.user && window.S.convId && window.db) {
        window.db.collection('users').doc(window.S.user.uid)
          .collection('conversations').doc(window.S.convId)
          .collection('messages').add({
            role: 'assistant',
            content: vocalReport,
            timestamp: (typeof window.timestamp === 'function') ? window.timestamp() : new Date()
          }).catch(function(){});
      }

      window._jarvisState = 'answering';
      if (window.eva && window.eva.overlay) {
        window.eva.overlay.show('speaking', vocalReport);
      }

      if (window.EVATTS && typeof window.EVATTS.speakTextStreaming === 'function') {
        window.EVATTS.speakTextStreaming(vocalReport, window.S ? window.S.config : {});
      }
    }
  });

  // Appelé à la fin de la réponse vocale d'EVA en mode Jarvis : ouvre l'écoute en silence sans phrase répétitive
  function handleJarvisFollowUp() {
    _clearJarvisThinkingWatchdog();
    if (!window._isJarvisActive) return;

    var openListen = function() {
      if (window.EVATTS && typeof window.EVATTS.isSpeaking === 'function' && window.EVATTS.isSpeaking()) {
        setTimeout(openListen, 150);
        return;
      }
      setTimeout(function() {
        if (!window._isJarvisActive) return;
        startJarvisListeningWindow();
      }, 450);
    };
    setTimeout(openListen, 200);
  }
  window.handleJarvisFollowUp = handleJarvisFollowUp;

  // Fenêtre d'écoute interactive pour la réponse utilisateur (dynamiquement prolongée pendant la parole)
  function startJarvisListeningWindow(customPrompt) {
    if (!window._isJarvisActive) return;
    if (window._jarvisState !== 'awaiting_command') window._jarvisState = 'awaiting_followup';
    var listenOpenedAt = Date.now();
    var latestUtterance = '';
    if (typeof window.evaResetWakeWordState === 'function') window.evaResetWakeWordState();
    if (window.eva && window.eva.stt && typeof window.eva.stt.reset === 'function') {
      try { window.eva.stt.reset(); } catch(_) {}
    }
    console.log('[Jarvis] Début fenêtre écoute réponse utilisateur (auto-prolongée si parole)...');

    function _armFollowUpIdleTimeout(ms) {
      if (_jarvisFollowUpTimer) clearTimeout(_jarvisFollowUpTimer);
      _jarvisFollowUpTimer = setTimeout(function() {
        if (!window._isJarvisActive || (window._jarvisState !== 'awaiting_followup' && window._jarvisState !== 'awaiting_command')) return;
        // Si une phrase longue est en cours de dictée sans silence final, la valider plutôt que couper au nez !
        if (latestUtterance && latestUtterance.length > 3 && !CLOSING_REGEX.test(latestUtterance)) {
          console.log('[Jarvis] Fin fenêtre avec texte en cours -> validation :', latestUtterance);
          if (_jarvisFollowUpSilence) { clearTimeout(_jarvisFollowUpSilence); _jarvisFollowUpSilence = null; }
          var pendingCmd = latestUtterance;
          latestUtterance = '';
          window._jarvisListener = null;
          window._jarvisState = 'processing';
          if (typeof window.evaResetWakeWordState === 'function') window.evaResetWakeWordState();
          if (window.eva && window.eva.stt && typeof window.eva.stt.reset === 'function') {
            try { window.eva.stt.reset(); } catch(_) {}
          }
          updateJarvisConversationTitle(pendingCmd);
          if (window.eva && window.eva.overlay) {
            window.eva.overlay.show('thinking', pendingCmd);
          }
          _submitWakeWordCommand(pendingCmd);
          return;
        }
        console.log('[Jarvis] Timeout écoute follow-up (silence) -> fermeture overlay');
        window._jarvisListener = null;
        if (window._isJarvisActive && window.eva && window.eva.overlay) {
          window.eva.overlay.hide();
        }
        closeJarvisConversation();
      }, ms || 12000);
    }

    if (window.eva && window.eva.overlay) {
      window.eva.overlay.show('listening', customPrompt || 'Je vous écoute...');
    }

    window._jarvisListener = function(text, isFinal) {
      if (!text || !text.trim()) return false;
      var clean = text.trim();

      // Filtrer les résidus juste après ouverture de fenêtre ou arrêt TTS
      if (Date.now() - listenOpenedAt < 450) {
        return true;
      }
      if (window._lastTtsEndTime && (Date.now() - window._lastTtsEndTime < 850)) {
        return true;
      }
      // Filtrer immédiatement l'écho de la question posée par EVA
      if (/(?:tout ce que je peux faire|faire pour vous|besoin d['’]autre|autre chose)/i.test(clean)) {
        return true;
      }

      console.log('[Jarvis Follow-up Listener]', clean, 'final:', isFinal);

      // Tant que l'utilisateur parle, repousser le timeout de fermeture à 15s
      _armFollowUpIdleTimeout(15000);

      // 1. Clôture de conversation (uniquement phrase courte / finale explicite)
      if (CLOSING_REGEX.test(clean) && (isFinal || clean.length < 40)) {
        if (_jarvisFollowUpTimer) { clearTimeout(_jarvisFollowUpTimer); _jarvisFollowUpTimer = null; }
        if (_jarvisFollowUpSilence) { clearTimeout(_jarvisFollowUpSilence); _jarvisFollowUpSilence = null; }
        latestUtterance = '';
        window._jarvisListener = null;
        window._jarvisState = 'closing';

        var bye = FAREWELL_PROMPTS[Math.floor(Math.random() * FAREWELL_PROMPTS.length)];
        if (window.eva && window.eva.overlay) {
          window.eva.overlay.show('speaking', bye);
        }
        if (window.EVATTS && typeof window.EVATTS.speakText === 'function') {
          window.EVATTS.speakText(bye, window.S ? window.S.config : {});
        }

        setTimeout(function() {
          if (window.eva && window.eva.overlay) window.eva.overlay.hide();
          closeJarvisConversation();
        }, 2500);

        return true;
      }

      // 2. Nouvelle commande utilisateur (supporte les phrases longues sans coupure prématurée)
      if (clean.length > 2) {
        latestUtterance = clean;
        if (window.eva && window.eva.overlay) {
          window.eva.overlay.show('listening', clean);
        }

        var doDispatchFollowUp = function() {
          var finalCmd = (latestUtterance || clean || '').trim();
          latestUtterance = '';
          if (_jarvisFollowUpTimer) { clearTimeout(_jarvisFollowUpTimer); _jarvisFollowUpTimer = null; }
          if (_jarvisFollowUpSilence) { clearTimeout(_jarvisFollowUpSilence); _jarvisFollowUpSilence = null; }
          if (!finalCmd) return;
          window._jarvisListener = null;
          window._jarvisState = 'processing';
          if (typeof window.evaResetWakeWordState === 'function') window.evaResetWakeWordState();
          if (window.eva && window.eva.stt && typeof window.eva.stt.reset === 'function') {
            try { window.eva.stt.reset(); } catch(_) {}
          }

          console.log('[Jarvis Follow-up] Nouvelle consigne validée :', finalCmd);
          updateJarvisConversationTitle(finalCmd);
          if (window.eva && window.eva.overlay) {
            window.eva.overlay.show('thinking', finalCmd);
          }
          _submitWakeWordCommand(finalCmd);
        };

        if (isFinal) {
          doDispatchFollowUp();
          return true;
        }

        if (_jarvisFollowUpSilence) clearTimeout(_jarvisFollowUpSilence);
        _jarvisFollowUpSilence = setTimeout(doDispatchFollowUp, 1650);
        return true;
      }

      return false;
    };

    _armFollowUpIdleTimeout(12000);
  }
  window.startJarvisListeningWindow = startJarvisListeningWindow;

  if (window.eva && window.eva.window && typeof window.eva.window.onVisibility === 'function') {
    window.eva.window.onVisibility(function(visible) {
      if (visible && window._isJarvisActive) {
        if (window.eva.overlay) try { window.eva.overlay.hide(); } catch(_) {}
        var hasMsgs = !!(window.S && Array.isArray(window.S.messages) && window.S.messages.length > 0);
        if (hasMsgs) {
          _clearJarvisThinkingWatchdog();
          if (_jarvisFollowUpTimer) { clearTimeout(_jarvisFollowUpTimer); _jarvisFollowUpTimer = null; }
          if (_jarvisFollowUpSilence) { clearTimeout(_jarvisFollowUpSilence); _jarvisFollowUpSilence = null; }
          window._jarvisListener = null;
          window._isJarvisActive = false;
          window._jarvisState = 'idle';
          if (typeof window.evaResetWakeWordState === 'function') window.evaResetWakeWordState();
        } else {
          closeJarvisConversation();
        }
      }
    });
  }

  /* ── Wake Word depuis l'overlay / Chat (application au premier plan) ── */
  // Canal principal : main.ts → chat via wakeword:command
  if (window.eva.onWakeWordCommand) {
    window.eva.onWakeWordCommand(function(text) {
      console.log('[PC Bridge] Wake word commande reçue:', text);
      if (window._isJarvisActive) closeJarvisConversation();
      _submitWakeWordCommand(text);
    });
  }
  // Canal secondaire : overlay → main → chat via overlay:action
  if (window.eva.overlay && window.eva.overlay.onAction) {
    window.eva.overlay.onAction(function(action, data) {
      if (action === 'wakeword' && data) {
        console.log('[PC Bridge] Wake word via overlay:', data);
        _submitWakeWordCommand(data);
      } else if (action === 'cancel') {
        console.log('[PC Bridge] Action Annuler reçue depuis l\'overlay');
        _clearJarvisThinkingWatchdog();
        window._isVoiceInterrupting = true;
        setTimeout(function() { window._isVoiceInterrupting = false; }, 1500);
        if (typeof window.cancelCurrentCloudWorksTask === 'function') {
          try { window.cancelCurrentCloudWorksTask(); } catch(_) {}
        }
        if (typeof window.stopGeneration === 'function') {
          try { window.stopGeneration(); } catch(_) {}
        }
        if (window.EVATTS && typeof window.EVATTS.stopTTS === 'function') {
          try { window.EVATTS.stopTTS(); } catch(_) {}
        }
        if (window.eva && window.eva.tts && typeof window.eva.tts.stop === 'function') {
          try { window.eva.tts.stop(); } catch(_) {}
        }
        if (window.eva && window.eva.overlay && typeof window.eva.overlay.hide === 'function') {
          try { window.eva.overlay.hide(); } catch(_) {}
        }
        if (window._isJarvisActive && typeof closeJarvisConversation === 'function') {
          closeJarvisConversation();
        }
      }
    });
  }

  async function _submitWakeWordCommand(text) {
    if (!text || !text.trim()) return;
    var t = text.trim();
    if (window._isJarvisActive && (!window.S || !window.S.convId)) {
      await startJarvisConversation();
    }
    if (window._isJarvisActive && typeof updateJarvisConversationTitle === 'function') {
      updateJarvisConversationTitle(t);
    }
    if (window.S) {
      window.S.busy = false;
      window.S.cwRunning = false;
    }
    if (typeof window.sendVoiceCommand === 'function') {
      window.sendVoiceCommand(t);
    } else if (typeof window.handleSend === 'function') {
      window.handleSend(t);
    } else {
      var input = document.getElementById('msgInput');
      if (input) {
        input.value = t;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      var sendBtn = document.getElementById('sendBtn');
      if (sendBtn) {
        sendBtn.disabled = false;
        sendBtn.click();
      }
    }
  }
  window._submitWakeWordCommand = _submitWakeWordCommand;

  /* ── 11. Initialisation du Node CloudWorks (Worker en arrière-plan) ── */
  function initCloudWorksNode() {
    if (!window.S || !window.S.user || !window.db) return;
    var uid = window.S.user.uid;
    
    // Récupérer ou générer un Device ID
    var deviceId = localStorage.getItem('cw_device_id');
    if (!deviceId) {
      deviceId = 'PC-' + Math.random().toString(36).substring(2, 9).toUpperCase();
      localStorage.setItem('cw_device_id', deviceId);
    }

    var deviceRef = window.db.collection('cloudworks').doc(uid).collection('devices').doc(deviceId);
    
    // Ping régulier
    function ping() {
      window.eva.system.info().then(function(info) {
        if (!info || !info.success) return;
        deviceRef.set({
          deviceId: deviceId,
          deviceName: info.hostname || 'PC Desktop',
          deviceType: window.eva.app.platform() === 'win32' ? 'windows' : window.eva.app.platform() === 'darwin' ? 'mac' : 'linux',
          osVersion: info.os || '',
          localIP: info.localIP || '',
          online: true,
          lastSeen: window.timestamp ? window.timestamp() : new Date()
        }, {merge: true}).catch(function(){});
      }).catch(function(){});
    }
    
    ping();
    setInterval(ping, 30000);
    
    window.addEventListener('beforeunload', function() {
      deviceRef.update({online: false, lastSeen: window.timestamp ? window.timestamp() : new Date()}).catch(function(){});
    });

    // Écouter les requêtes en attente
    window.db.collection('cloudworks').doc(uid).collection('commands')
      .where('deviceId', '==', deviceId)
      .where('status', '==', 'pending')
      .onSnapshot(function(snap) {
        snap.docChanges().forEach(function(change) {
          if (change.type === 'added') {
            var cmd = change.doc.data();
            var cmdId = change.doc.id;
            executeCommand(cmdId, cmd);
          }
        });
      }, function(error) {
        console.error('[CloudWorks] Node error:', error);
      });
      
    // Exécution locale
    function executeCommand(cmdId, cmd) {
      var cmdRef = window.db.collection('cloudworks').doc(uid).collection('commands').doc(cmdId);
      cmdRef.update({status: 'running', updatedAt: window.timestamp ? window.timestamp() : new Date()}).catch(function(){});
      
      var p = null;
      var isDirectResult = false;
      
      if (cmd.type === 'sysinfo') {
        p = window.eva.system.info();
      } else if (cmd.type === 'screenshot') {
        p = window.eva.system.screenshot().then(function(res) {
          if (res && res.success) {
            return { imageBase64: res.data };
          }
          throw new Error(res.error || 'Erreur screenshot');
        });
        isDirectResult = true;
      } else if (cmd.type === 'lock') {
        p = window.eva.system.lock();
      } else if (cmd.type === 'sleep') {
        p = window.eva.system.sleep();
      } else if (cmd.type === 'shutdown') {
        p = window.eva.system.shutdown();
      } else if (cmd.type === 'run_script') {
        p = window.eva.system.exec(cmd.payload.command).then(function(res) {
          return {
            stdout: res.stdout || '',
            stderr: res.stderr || '',
            exitCode: res.success ? 0 : 1
          };
        });
        isDirectResult = true;
      } else if (cmd.type === 'open_ide_file') {
        if (window.openFileInIDE) window.openFileInIDE(cmd.payload.filePath);
        p = Promise.resolve({ success: true, message: 'Fichier ouvert dans l\'IDE' });
        isDirectResult = true;
      }
      
      if (p && p.then) {
        p.then(function(res) {
          var result = isDirectResult ? res : (res && res.success !== undefined ? res : { success: true });
          if (cmd.type === 'sysinfo' && res.success) result = res;
          cmdRef.update({status: 'done', result: result, updatedAt: window.timestamp ? window.timestamp() : new Date()});
        }).catch(function(err) {
          cmdRef.update({status: 'error', error: err.message || String(err), updatedAt: window.timestamp ? window.timestamp() : new Date()});
        });
      }
    }
  }

  /* ── Init différée (attendre que le DOM soit prêt) ── */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() {
      hidePCUnnecessaryElements();
    if (window.eva && window.eva.app && window.eva.app.version) { window.eva.app.version().then(function(v){ var av = document.getElementById("aboutVersionLabel"); if (av) av.textContent = "E.V.A Desktop v" + v; }).catch(function(){}); }
    });
    document.addEventListener('eva:authReady', function() {
      injectPCSettingsTab();
      /* CW_UNIFIED_V2 */ // old second command consumer disabled
    });
  } else {
    hidePCUnnecessaryElements();
    document.addEventListener('eva:authReady', function() {
      injectPCSettingsTab();
      /* CW_UNIFIED_V2 */ // old second command consumer disabled
    });
  }

  console.log('[PC Bridge] Prêt.');
})();
