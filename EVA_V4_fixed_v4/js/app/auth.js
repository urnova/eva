/* ═══ PURGE LOCAL STORAGE PAR COMPTE + ISOLATION MÉMOIRE ═══ */
var _LEGACY_USER_LS_KEYS = [
  'eva_config', 'eva_theme', 'eva_quotas_v2',
  'eva_connectors_v1', 'eva_gws_oauth', 'eva_gws_onboarding_dismissed',
  'eva_user_city', 'eva_experimental',
  'eva_voice_provider', 'eva_elevenlabs_key', 'eva_elevenlabs_voice',
  'eva_welcome_last_idx', 'eva_media_pollinations_last',
  'eva_tutorial_done_v1', 'cw_target_device'
];
function evaPurgeLegacyLocalData() {
  try {
    if (typeof localStorage !== 'undefined') {
      _LEGACY_USER_LS_KEYS.forEach(function(k) {
        try { localStorage.removeItem(k); } catch(_) {}
      });
    }
  } catch(_) {}
}
window.evaPurgeLegacyLocalData = evaPurgeLegacyLocalData;

function evaResetAccountMemory() {
  if (typeof S !== 'undefined' && S) {
    S.profile = null;
    S.config = {};
    S.keyPersonality = null;
    S.adaptationEnabled = true;
    S.evaMemory = null;
    S.convs = [];
    S.messages = [];
    S.convId = null;
    S.conv = {};
    S.events = [];
    S.notes = [];
    S.ttsOn = true;
    S.wakeWordOn = false;
  }
  if (window.EVAConnectors && typeof window.EVAConnectors.resetMemoryCache === 'function') {
    try { window.EVAConnectors.resetMemoryCache(); } catch(_) {}
  }
  if (window.EVAProviders && window.EVAProviders.EVAQuotas && typeof window.EVAProviders.EVAQuotas._resetMemory === 'function') {
    try { window.EVAProviders.EVAQuotas._resetMemory(); } catch(_) {}
  }
  if (window.EVAWakeWord && typeof window.EVAWakeWord.stop === 'function') {
    try { window.EVAWakeWord.stop(); } catch(_) {}
  }
}
window.evaResetAccountMemory = evaResetAccountMemory;

function _isEvaMobileApp() {
  return !!(
    (window.EVAMobile && typeof window.EVAMobile.isNativeAndroid === 'function' && window.EVAMobile.isNativeAndroid()) ||
    (window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform())
  );
}

window.evaSignOut = function(redirectUrl) {
  evaPurgeLegacyLocalData();
  evaResetAccountMemory();
  window._evaLastAuthUid = null;
  try { localStorage.removeItem('eva_session_id'); } catch(_) {}
  /* Sur Electron Desktop -> /app-login.html ; sur APK Android -> /app-mobile-login */
  var _isMobOut = _isEvaMobileApp();
  var target = window.eva
    ? '/app-login.html'
    : (_isMobOut ? '/app-mobile-login' : (redirectUrl || '/login'));
  if (typeof auth !== 'undefined' && auth && typeof auth.signOut === 'function') {
    return auth.signOut().catch(function() {}).then(function() {
      window.location.href = target;
    });
  }
  window.location.href = target;
};

/* ═══ AUTH ═══ */
function initAuth() {
  evaPurgeLegacyLocalData();
  var _isMobileAppInit = _isEvaMobileApp();
  if (_isMobileAppInit && document.documentElement) {
    document.documentElement.classList.add('eva-mobile-app');
  }
  auth.onAuthStateChanged(function(user) {
    evaPurgeLegacyLocalData();
    var _isMobileApp = _isEvaMobileApp();
    if (_isMobileApp && document.documentElement) {
      document.documentElement.classList.add('eva-mobile-app');
    }
    if (!user) {
      evaResetAccountMemory();
      window._evaLastAuthUid = null;
      window.location.href = window.eva ? '/app-login.html' : (_isMobileApp ? '/app-mobile-login' : '/login');
      return;
    }
    if (window._evaLastAuthUid && window._evaLastAuthUid !== user.uid) {
      evaResetAccountMemory();
    }
    window._evaLastAuthUid = user.uid;
    S.user = user;

    
    // Empreinte appareil/session déterministe + lien CloudWorks
    var appMode = window.eva
      ? ((location.protocol === 'file:' || location.protocol === 'app:') ? 'app' : 'dev')
      : (_isMobileApp ? 'mobile-app' : 'web');
    var fp = localStorage.getItem('eva_device_fp');
    if (!fp) {
      fp = (window._cwDeviceId || localStorage.getItem('cw_device_id') || ((_isMobileApp ? 'MOB-' : 'WEB-') + navigator.platform.replace(/\W/g,'') + '-' + (Math.random().toString(36).substr(2, 8).toUpperCase())));
      localStorage.setItem('eva_device_fp', fp);
    }
    S.deviceFingerprint = fp;
    S.sessionId = localStorage.getItem('eva_session_id') || ('SES-' + appMode.toUpperCase() + '-' + fp);
    localStorage.setItem('eva_session_id', S.sessionId);
    
    var devType = window.eva ? 'Application PC' : (_isMobileApp ? 'Application Mobile' : (/Mobi|Android/i.test(navigator.userAgent) ? 'Mobile' : 'Navigateur Web'));
    var browserName = window.eva ? 'E.V.A OS Agent' : (_isMobileApp ? 'E.V.A Mobile APK' : 'Navigateur');
    var osName = window.eva ? 'Windows' : (_isMobileApp ? 'Android' : (/Windows/i.test(navigator.userAgent) ? 'Windows' : (/Mac/i.test(navigator.userAgent) ? 'MacOS' : 'Inconnu')));
    
    if (typeof UAParser !== 'undefined' && !window.eva && !_isMobileApp) {
      var parser = new UAParser();
      var ua = parser.getResult();
      if (ua.device.type) devType = ua.device.type;
      if (ua.browser.name) browserName = ua.browser.name;
      if (ua.os.name) osName = ua.os.name;
    }
    
    // Vérifier uniquement si le compte est désactivé ou supprimé (ne jamais déconnecter sur erreur réseau/horloge transitoire)
    user.getIdToken().catch(function(err) {
      if (err && (err.code === 'auth/user-disabled' || err.code === 'auth/user-not-found')) {
        console.warn('[AUTH] Compte désactivé ou supprimé :', err);
        window.evaSignOut(window.eva ? '/app-login.html' : (_isMobileApp ? '/app-mobile-login' : '/login'));
      }
    });

    var sessionRef = db.collection('users').doc(user.uid).collection('sessions').doc(S.sessionId);
    sessionRef.get().then(function(docSnap) {
      if (docSnap.exists && docSnap.data().revoke === true) {
        console.warn('[AUTH] Session marquée comme révoquée, déconnexion immédiate...');
        window.evaSignOut(window.eva ? '/app-login.html' : (_isMobileApp ? '/app-mobile-login' : '/login'));
        return;
      }

      sessionRef.set({
        device: devType,
        browser: browserName,
        os: osName,
        appMode: appMode,
        fingerprint: fp,
        linkedDeviceId: window._cwDeviceId || localStorage.getItem('cw_device_id') || null,
        revoke: false,
        lastSeen: window.timestamp ? window.timestamp() : new Date(),
        connectedAt: window.timestamp ? window.timestamp() : new Date(),
        online: true
      }, { merge: true });
    }).catch(function(e) {
      console.warn('[AUTH] Erreur lecture session locale :', e);
    });
    
    // Keep alive every 5 minutes
    setInterval(function() {
      if (S.user) {
        sessionRef.update({
          lastSeen: window.timestamp ? window.timestamp() : new Date(),
          online: true
        }).catch(function(){});
      }
    }, 300000);
    
    window.addEventListener('beforeunload', function() {
      if (S.user && S.sessionId) {
        sessionRef.update({
          online: false,
          lastSeen: window.timestamp ? window.timestamp() : new Date()
        }).catch(function(){});
      }
    });

    // Écouter si la session a été révoquée en direct
    sessionRef.onSnapshot(function(doc) {
      if (doc.exists && doc.data().revoke === true) {
        console.warn('[AUTH] Session révoquée en temps réel');
        window.evaSignOut(window.eva ? '/app-login.html' : (_isMobileApp ? '/app-mobile-login' : '/login'));
      }
    });

    var _chatInitStarted = false;
    var _startChatOnce = function() {
      if (_chatInitStarted) return;
      _chatInitStarted = true;
      initChatSession();
    };
    loadProfile(user.uid).then(_startChatOnce, _startChatOnce);
    loadConvs();
    setTimeout(function(){ initFCM(); }, 3000);
    // Init wake word STRICTEMENT sur E.V.A Desktop PC (jamais sur navigateur)
    var _isDesktopPcInit = !!(window.eva && (window.eva.app || window.eva.window || window.eva.tts));
    if (_isDesktopPcInit && window.EVAWakeWord) {
      window.EVAWakeWord.init({
        wakeWords: ['eva', 'éva', 'hey eva', 'e.v.a', 'eh va', 'ok eva', 'dis eva', 'salut eva'],
        onCommand: function(cmd) {
          if (typeof window.sendVoiceCommand === 'function') window.sendVoiceCommand(cmd);
        }
      });
    }
  });
}

async function loadProfile(uid) {
  try {
    console.log('[loadProfile] Début chargement profil pour uid:', uid);
    var doc = await db.collection('users').doc(uid).get();
    console.log('[loadProfile] Réponse Firestore doc.exists:', doc.exists);
    if (doc.exists) {
      S.profile = doc.data() || {};
      if (S.profile.onboardingCompleted === false) {
        window.location.href = '/onboarding';
        return;
      }
      S.keyPersonality = S.profile.keyPersonality || null;
      S.adaptationEnabled = S.profile.adaptationEnabled !== false; // true par défaut

      var _normArr = function(val) {
        if (Array.isArray(val)) return val.filter(Boolean);
        if (val && typeof val === 'object') {
          return Object.keys(val).sort(function(a, b) { return Number(a) - Number(b); }).map(function(k) { return val[k]; }).filter(Boolean);
        }
        return [];
      };
      var _isPlaceholderDet = function(d) {
        var s = String(d || '').trim().toLowerCase();
        return !s || s === "l'utilisateur du compte." || s === 'profil principal.' || s === 'aucune information.';
      };
      var _mergeIntoMem = function(baseMem, srcNodes, srcLinks) {
        var changed = false;
        _normArr(srcNodes).forEach(function(mn) {
          if (!mn || typeof mn !== 'object') return;
          var nid = String(mn.id || mn.label || '').trim();
          if (!nid) return;
          var copyNode = Object.assign({}, mn, { id: nid });
          var ex = baseMem.nodes.find(function(n) { return n.id === nid || (copyNode.label && n.label && n.label.toLowerCase() === copyNode.label.toLowerCase()); });
          if (!ex) {
            baseMem.nodes.push(copyNode);
            changed = true;
          } else {
            if (_isPlaceholderDet(ex.details) && !_isPlaceholderDet(copyNode.details)) {
              ex.details = copyNode.details;
              changed = true;
            } else if (!_isPlaceholderDet(copyNode.details) && !_isPlaceholderDet(ex.details) && String(ex.details).toLowerCase().indexOf(String(copyNode.details).toLowerCase()) === -1 && String(copyNode.details).length > String(ex.details).length) {
              ex.details = ex.details + ' · ' + copyNode.details;
              changed = true;
            }
            if ((!ex.label || ex.label === 'Utilisateur') && copyNode.label) {
              ex.label = copyNode.label;
              changed = true;
            }
          }
        });
        _normArr(srcLinks).forEach(function(ml) {
          if (!ml || !ml.source || !ml.target) return;
          var sId = (typeof ml.source === 'object' ? ml.source.id : ml.source);
          var tId = (typeof ml.target === 'object' ? ml.target.id : ml.target);
          if (!sId || !tId || sId === tId) return;
          var lLbl = String(ml.label || 'lié à').trim();
          var exists = baseMem.links.some(function(el) {
            return ((el.source === sId && el.target === tId) || (el.source === tId && el.target === sId)) &&
              String(el.label || '').toLowerCase().trim() === lLbl.toLowerCase();
          });
          if (!exists) {
            baseMem.links.push({ source: sId, target: tId, label: lLbl });
            changed = true;
          }
        });
        return changed;
      };

      var _rawMem = S.profile.evaMemory;
      var baseMem = {
        nodes: _rawMem ? _normArr(_rawMem.nodes) : [],
        links: _rawMem ? _normArr(_rawMem.links) : [],
        resume: (_rawMem && typeof _rawMem.resume === 'string') ? _rawMem.resume : '',
        version: (_rawMem && _rawMem.version) || 1,
        lastUpdated: (_rawMem && _rawMem.lastUpdated) || new Date().toISOString()
      };
      var _diagSources = [];
      if (baseMem.nodes.length) _diagSources.push('users/{uid}.evaMemory (' + baseMem.nodes.length + ')');
      var mergedAny = false;
      var _permDeniedPaths = [];

      /* Récupération depuis éventuels autres champs racine du document profil */
      ['brain', 'memory', 'brainMap', 'knowledgeGraph'].forEach(function(altKey) {
        var altVal = S.profile[altKey];
        if (altVal && typeof altVal === 'object') {
          var aNodes = _normArr(altVal.nodes);
          var aLinks = _normArr(altVal.links);
          if (aNodes.length || aLinks.length) {
            if (_mergeIntoMem(baseMem, aNodes, aLinks)) mergedAny = true;
            _diagSources.push('users/{uid}.' + altKey + ' (' + aNodes.length + ')');
          }
          if (!baseMem.resume && typeof altVal.resume === 'string') baseMem.resume = altVal.resume;
        }
      });

      /* Récupération / fusion non-destructive depuis users/{uid}/brain/* et users/{uid}/memory/* */
      try {
        var brainColSnap = await db.collection('users').doc(uid).collection('brain').get();
        if (brainColSnap && !brainColSnap.empty) {
          brainColSnap.forEach(function(bDoc) {
            var bd = bDoc.data() || {};
            var bN = _normArr(bd.nodes);
            var bL = _normArr(bd.links);
            if (bN.length || bL.length) {
              if (_mergeIntoMem(baseMem, bN, bL)) mergedAny = true;
              _diagSources.push('brain/' + bDoc.id + ' (' + bN.length + ')');
            }
            if (!baseMem.resume && typeof bd.resume === 'string') baseMem.resume = bd.resume;
          });
        }
      } catch (brainErr) {
        if (brainErr && (brainErr.code === 'permission-denied' || String(brainErr.message || '').includes('permission'))) {
          _permDeniedPaths.push('users/' + uid + '/brain');
        }
        console.warn('[loadProfile] Récupération sous-collection brain:', brainErr && brainErr.message);
      }

      try {
        var memColSnap = await db.collection('users').doc(uid).collection('memory').get();
        if (memColSnap && !memColSnap.empty) {
          memColSnap.forEach(function(mDoc) {
            var md = mDoc.data() || {};
            var mN = _normArr(md.nodes);
            var mL = _normArr(md.links);
            if (mN.length || mL.length) {
              if (_mergeIntoMem(baseMem, mN, mL)) mergedAny = true;
              _diagSources.push('memory/' + mDoc.id + ' (' + mN.length + ')');
            } else if (md.entity || md.label || md.details || md.fact) {
              if (_mergeIntoMem(baseMem, [{ id: md.id || mDoc.id, label: md.label || md.entity || mDoc.id, details: md.details || md.fact || '', type: md.type || 'concept' }], [])) mergedAny = true;
              _diagSources.push('memory/' + mDoc.id);
            }
          });
        }
      } catch (memErr) {
        if (memErr && (memErr.code === 'permission-denied' || String(memErr.message || '').includes('permission'))) {
          _permDeniedPaths.push('users/' + uid + '/memory');
        }
      }

      /* Si le nœud utilisateur a un texte générique mais que bio/résumé existe, enrichir sans écraser */
      var uNode = baseMem.nodes.find(function(n) { return n.id === 'utilisateur' || n.id === 'user'; });
      var bioSeed = String(S.profile.bio || '').trim() || String(baseMem.resume || '').trim();
      if (uNode && _isPlaceholderDet(uNode.details) && bioSeed) {
        uNode.details = bioSeed;
        mergedAny = true;
      }
      if (mergedAny || (baseMem.nodes.length > 0)) {
        if (mergedAny) {
          baseMem.lastUpdated = new Date().toISOString();
          try { db.collection('users').doc(uid).set({ evaMemory: baseMem }, { merge: true }).catch(function(){}); } catch(_) {}
        }
        S.evaMemory = baseMem;
        S.profile.evaMemory = baseMem;
      } else {
        S.evaMemory = null;
      }
      window._evaBrainDiagnostics = {
        foundSources: _diagSources,
        permissionDeniedPaths: _permDeniedPaths,
        nodeCount: baseMem.nodes.length,
        linkCount: baseMem.links.length,
        hasResume: !!baseMem.resume,
        hasBio: !!String(S.profile.bio || '').trim()
      };
      if (!S.profile.memoryResetAt && S.adaptationEnabled !== false && !window._evaAutoRecoverRan) {
        var _needsAutoRecovery = (baseMem.nodes.length === 0) ||
          (baseMem.nodes.length === 1 && (baseMem.nodes[0].id === 'utilisateur' || baseMem.nodes[0].id === 'user') && _isPlaceholderDet(baseMem.nodes[0].details));
        if (_needsAutoRecovery) {
          window._evaAutoRecoverRan = true;
          setTimeout(function() {
            if (typeof window.recoverEvaMemoryFromHistory === 'function') {
              window.recoverEvaMemoryFromHistory({ scanConversations: true }).catch(function(){});
            }
          }, 1800);
        }
      }
      S._lastExtractTime = 0;

      // Nettoyage des liens corrompus (self-loops) et des doublons exacts
      try {
        if (S.evaMemory && Array.isArray(S.evaMemory.links)) {
            var initialLinkCount = S.evaMemory.links.length;
            var cleanedLinks = S.evaMemory.links.filter(function(l) { return l.source !== l.target; });
            var uniqueLinks = [];
            cleanedLinks.forEach(function(l) {
               var existing = uniqueLinks.find(function(ex) {
                   var sameNodes = (ex.source === l.source && ex.target === l.target) || 
                                   (ex.source === l.target && ex.target === l.source);
                   var sameLabel = (ex.label || '').toLowerCase().trim() === (l.label || '').toLowerCase().trim();
                   return sameNodes && sameLabel;
               });
               if (!existing) { uniqueLinks.push(l); }
            });
            S.evaMemory.links = uniqueLinks;
            if (S.evaMemory.links.length !== initialLinkCount) {
                try { db.collection('users').doc(S.user.uid).set({ evaMemory: S.evaMemory }, { merge: true }); } catch(e){}
            }
        }
      } catch(e) { console.error("Erreur nettoyage memoire:", e); }

      console.log('[loadProfile] Appel de renderUserUI...');
      renderUserUI(S.profile);
      /* Préférences strictement isolées par compte Firestore (jamais fusionnées avec d'anciens caches) */
      S.config = Object.assign({}, S.profile.preferences || {});
      if (S.profile.preferences) {
        // Migration automatique : openai-large est devenu payant sur Pollinations (nov 2026)
        if (S.config && S.config.pollinationsModel === 'openai-large') {
          S.config.pollinationsModel = 'openai-fast';
          // Persister dans Firestore pour sync multi-appareils
          try {
            if (typeof db !== 'undefined' && S.user) {
              db.collection('users').doc(S.user.uid).set(
                { preferences: { pollinationsModel: 'openai-fast' } }, { merge: true }
              ).catch(function(){});
            }
          } catch(e){}
        }

        /* Migration : remplacer les anciens moteurs doublons (eva-custom / piper) ou valeur vide par Edge Neural */
        if (!S.config.voiceProvider || S.config.voiceProvider === 'eva-custom' || S.config.voiceProvider === 'piper' || S.config.voiceProvider === 'piper-vits') {
          S.config.voiceProvider = 'edge-neural';
        }
        /* Langue d'interface (fr par défaut, en, ou auto navigateur) */
        if (window.EVAI18n && typeof window.EVAI18n.setLang === 'function') {
          var _uiLangPref = S.profile.uiLang || S.config.uiLang || (typeof localStorage !== 'undefined' && localStorage.getItem('eva_ui_lang')) || 'fr';
          window.EVAI18n.setLang(_uiLangPref, { silent: true });
        }
        /* Sync runtime state from Firebase config */
        var _isDesktopPcProf = !!(window.eva && (window.eva.app || window.eva.window || window.eva.tts));
        if (S.config.ttsOn !== undefined) S.ttsOn = S.config.ttsOn !== false;
        if (_isDesktopPcProf) {
          if (S.config.wakeWordOn !== undefined) S.wakeWordOn = !!S.config.wakeWordOn;
        } else {
          S.wakeWordOn = false;
        }
        if (window.updateTtsBtn) window.updateTtsBtn();
        if (window.updateProviderBadge) window.updateProviderBadge();
        var wwBtn = document.getElementById('wakeWordBtn');
        if (wwBtn) wwBtn.classList.toggle('active', S.wakeWordOn);
        /* Appliquer l'etat reel de la wake word APRES chargement Firestore (PC uniquement) */
        if (window.EVAWakeWord) {
          if (_isDesktopPcProf && S.wakeWordOn && !S.busy) {
            window.EVAWakeWord.start();
          } else {
            window.EVAWakeWord.stop();
          }
        }
        /* Synchroniser le chat handler et les labels avec la référence live S.config */
        var _prov = S.config.aiProvider || 'gemini';
        S.config.aiProvider = _prov;
        if (window.EVAChatHandler) {
          window.EVAChatHandler.initChatHandler(S.config);
        }
        if (window.updateProviderLabel) updateProviderLabel(_prov);
        if (window.updateModelSelectUI) updateModelSelectUI();
      }
      if (typeof setupReportsAccess === 'function') { setupReportsAccess(); updateReportBadge(); }
      if (typeof initVisionModules === 'function') { initVisionModules(); }
      /* Signaler que l'auth + profil sont prêts (notamment pour le tutorial) */
      console.log('[loadProfile] Dispatch eva:authReady');
      document.dispatchEvent(new CustomEvent('eva:authReady'));
      if (window.EVAConnectors && typeof window.EVAConnectors.syncViewsAfterProfile === 'function') {
        window.EVAConnectors.syncViewsAfterProfile();
      }
      /* Ouvrir la vue demandée par l'URL (ex: /chat/settings/profile) */
      if (window._initPathRouter) window._initPathRouter();
      /* Puter auto-check UNIQUEMENT si Puter est le fournisseur IA sélectionné */
      if (window.puter && S.config && S.config.aiProvider === 'puter') {
        setTimeout(async function() {
          try {
            var pu = await puter.auth.getUser();
            if (pu && pu.username) {
              S.config.puterUsername = pu.username;
              if (window.saveCfg) window.saveCfg();
            } else if (S.profile.puterUsername && S.config.aiProvider === 'puter') {
              /* Bannière reconnexion uniquement si l'utilisateur a choisi Puter comme provider actif */
              showPuterReconnectBanner(S.profile.puterUsername);
            }
          } catch(e) {
            /* Afficher la banniere UNIQUEMENT si Puter est le provider selectionne actuellement */
            if (S.profile.puterUsername && S.config.aiProvider === 'puter') {
              showPuterReconnectBanner(S.profile.puterUsername);
            }
          }
        }, 1500);
      }
    } else {
      console.log('[loadProfile] Profil inexistant, création en cours...');
      await createProfile(S.user);
    }
  } catch(e) { 
    console.error('[loadProfile] Erreur critique:', e); 
    var el = document.getElementById('userNameText');
    if (el) {
      el.textContent = 'Err: ' + e.message.substring(0,20);
      el.title = e.message;
      el.style.color = '#ef4444';
    }
    document.dispatchEvent(new CustomEvent('eva:authReady'));
    if (window._initPathRouter) window._initPathRouter();
  }
}

function showPuterReconnectBanner(username) {
  if (document.getElementById('puterReconnectBanner')) return;
  var banner = document.createElement('div');
  banner.id = 'puterReconnectBanner';
  banner.style.cssText = 'position:fixed;bottom:70px;left:50%;transform:translateX(-50%);z-index:9999;background:rgba(20,20,30,0.95);border:1px solid var(--cyan);border-radius:14px;padding:12px 18px;display:flex;align-items:center;gap:12px;font-size:0.78em;color:var(--text);box-shadow:0 4px 24px rgba(123,139,245,0.15);max-width:90vw;';
  banner.innerHTML =
    '<span style="color:var(--cyan);font-size:1.2em;">☁️</span>' +
    '<div><div style="font-weight:600;margin-bottom:2px;">Compte Puter détecté</div>' +
    '<div style="color:var(--text-muted);font-size:0.88em;">@'+username+' — Reconnectez-vous pour activer les fonctions Puter.</div></div>' +
    '<button onclick="connectPuter();document.getElementById(\'puterReconnectBanner\').remove();" style="background:var(--cyan);color:#000;border:none;border-radius:8px;padding:6px 12px;font-size:0.85em;font-weight:700;cursor:pointer;white-space:nowrap;">Se reconnecter</button>' +
    '<button onclick="this.closest(\'#puterReconnectBanner\').remove();" style="background:transparent;border:none;color:var(--text-muted);cursor:pointer;font-size:1.1em;padding:0 4px;">×</button>';
  document.body.appendChild(banner);
  setTimeout(function(){ if(banner.parentNode) banner.remove(); }, 12000);
}
window.showPuterReconnectBanner = showPuterReconnectBanner;

async function createProfile(user) {
  var name = user.displayName || user.email.split('@')[0];
  var p = {
    email: user.email, displayName: name,
    photoURL: user.photoURL || null,
    createdAt: window.timestamp(), role: 'user', onboardingCompleted: false,
    preferences: { aiProvider: 'pollinations', pollinationsModel: 'openai-fast', voiceProvider: 'edge-neural', voiceLang: 'fr-FR' }
  };
  try {
    await db.collection('users').doc(user.uid).set(p);
    window.location.href = '/onboarding';
  } catch(e) {}
}

/* ═══ RÉSOLUTION DU LABEL DE RÔLE ═══
   Prend les données du profil Firestore et retourne {text, color, emoji}
   Gère tous les cas : clé dev avec couleur/emoji, rôle string long, rôle clé courte, fallback.
*/
function resolveRoleLabel(p) {
  if (!p) return { text: '👤 Utilisateur', color: null, emoji: null };

  var roleKey = (p.role || 'user').toLowerCase().trim();
  var devLabel = p.devKeyLabel || null;
  var devColor = p.devKeyColor || null;
  var devEmoji = p.devKeyEmoji || null;
  var astralSum = (typeof window !== 'undefined' && window.EVAAstral && typeof window.EVAAstral.getAstralIdentitySummary === 'function')
    ? window.EVAAstral.getAstralIdentitySummary(p)
    : null;
  var empSuffix = (astralSum && astralSum.hasCertifiedEmployee)
    ? ' · ✓ Astral'
    : '';

  /* Cas 1 : clé dev avec label + couleur (cas nominal après activateDevKeyDirect) */
  if (devLabel && devColor) {
    return { text: (devEmoji ? devEmoji + ' ' : '') + devLabel + empSuffix, color: devColor, emoji: devEmoji };
  }

  /* Cas 2 : clé dev avec label + emoji (sans couleur) */
  if (devLabel && devEmoji) {
    return { text: devEmoji + ' ' + devLabel + empSuffix, color: null, emoji: devEmoji };
  }

  /* Cas 3 : clé dev avec label seulement (pas de couleur ni emoji) */
  if (devLabel) {
    return { text: devLabel + empSuffix, color: null, emoji: null };
  }

  /* Cas 3b : Employé Astral certifié sans clé dev */
  if (astralSum && astralSum.hasCertifiedEmployee) {
    return {
      text: '🛡️ ' + (astralSum.roleTitle || 'Employé Astral') + (astralSum.grade ? ' · ' + astralSum.grade : ''),
      color: '#34d399',
      emoji: '🛡️'
    };
  }
  if (astralSum && astralSum.hasAstralConnect && astralSum.isEmployee) {
    return {
      text: '⚡ ' + (astralSum.roleTitle || 'Employé Astral Hub'),
      color: '#00d4ff',
      emoji: '⚡'
    };
  }

  /* Cas 4 : rôle clé courte standard */
  var rolesMap = {
    creator:       '👑 Créateur — PDG Astral',
    createur:      '👑 Créateur — PDG Astral',
    créateur:      '👑 Créateur — PDG Astral',
    developer:     '⚙️ Développeur',
    developpeur:   '⚙️ Développeur',
    développeur:   '⚙️ Développeur',
    creator_wife:  '💎 Épouse du Créateur',
    admin:         '🛡 Admin',
    premium:       '⭐ Premium',
    user:          '👤 Utilisateur'
  };
  if (rolesMap[roleKey]) {
    return { text: rolesMap[roleKey], color: null, emoji: null };
  }

  /* Cas 5 : rôle est une chaîne longue arbitraire (ex: "Créateur — PDG Astral")
     → l'afficher directement avec une couleur or si ça ressemble à un rôle élevé */
  if (p.role && p.role !== 'user') {
    var roleLower = p.role.toLowerCase();
    var isHighRole = roleLower.indexOf('créateur') !== -1 || roleLower.indexOf('createur') !== -1 ||
                     roleLower.indexOf('pdg') !== -1 || roleLower.indexOf('fondateur') !== -1;
    return {
      text: (isHighRole ? '👑 ' : '') + p.role,
      color: isHighRole ? '#FFD700' : null,
      emoji: isHighRole ? '👑' : null
    };
  }

  return { text: '👤 Utilisateur', color: null, emoji: null };
}
window.resolveRoleLabel = resolveRoleLabel;

function renderUserUI(p) {
  if (!p) return;
  var astralSum = (typeof window !== 'undefined' && window.EVAAstral && typeof window.EVAAstral.getAstralIdentitySummary === 'function')
    ? window.EVAAstral.getAstralIdentitySummary(p)
    : null;
  var name = (astralSum && astralSum.isCertifiedPseudoLocked && astralSum.certifiedDisplayName)
    ? astralSum.certifiedDisplayName
    : (p.displayName || p.email || 'Utilisateur');
  var el = document.getElementById('userNameText');
  if (el) el.textContent = name;

  var badge = document.getElementById('userBadgeText');
  if (badge) {
    var resolved = resolveRoleLabel(p);
    if (resolved.color) {
      badge.innerHTML =
        '<span style="display:inline-block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom;' +
        'border:1px solid ' + resolved.color + '88;' +
        'color:' + resolved.color + ';' +
        'border-radius:999px;padding:1px 8px;font-size:0.92em;font-weight:700;letter-spacing:0.02em;' +
        'background:rgba(255,215,0,0.06);">' +
        esc(resolved.text) + '</span>';
    } else {
      badge.textContent = resolved.text;
      badge.removeAttribute('style');
    }
  }

  var firstLabel = (p.nickname || p.displayName || (p.email ? p.email.split('@')[0] : '') || '').trim();
  window.renderDynamicWelcome = function(prof) {
    var profile = prof || (window.S && window.S.profile) || {};
    var fLabel = (profile.nickname || profile.displayName || (profile.email ? profile.email.split('@')[0] : '') || '').trim();
    var name = fLabel ? fLabel.split(/\s+/)[0] : '';
    var isEn = !!(window.EVAI18n && typeof window.EVAI18n.getLang === 'function' && window.EVAI18n.getLang() === 'en');
    var hr = new Date().getHours();
    var period = isEn
      ? (hr >= 18 || hr < 4 ? 'Good evening' : (hr >= 12 ? 'Good afternoon' : 'Good morning'))
      : (hr >= 18 || hr < 4 ? 'Bonsoir' : (hr >= 12 ? 'Bon après-midi' : 'Bonjour'));
    var variants = isEn
      ? (name ? [
          period + ' ' + name,
          'Ready to build, ' + name + '?',
          'Good to see you, ' + name,
          'What are we working on, ' + name + '?',
          'Session ready, ' + name,
          period + ', ' + name
        ] : [
          period,
          'What are we working on?',
          'Session ready'
        ])
      : (name ? [
          period + ' ' + name,
          'Prêt à avancer, ' + name + ' ?',
          'Ravi de vous retrouver, ' + name,
          'Sur quoi travaillons-nous, ' + name + ' ?',
          'Session prête, ' + name,
          period + ', ' + name
        ] : [
          period,
          'Que préparons-nous ?',
          'Session prête'
        ]);
    var lastIdx = (typeof window._evaWelcomeLastIdx === 'number') ? window._evaWelcomeLastIdx : -1;
    var idx = Math.floor(Math.random() * variants.length);
    if (variants.length > 1 && idx === lastIdx) idx = (idx + 1) % variants.length;
    window._evaWelcomeLastIdx = idx;
    var wEl = document.getElementById('welcomeGreeting');
    if (wEl) wEl.textContent = variants[idx];

    function _updateClock() {
      var now = new Date();
      var locale = (window.EVAI18n && window.EVAI18n.getLang && window.EVAI18n.getLang() === 'en') ? 'en-US' : 'fr-FR';
      var dateStr = now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
      var timeStr = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
      var subEl = document.getElementById('welcomeSub');
      if (subEl) subEl.textContent = dateStr.charAt(0).toUpperCase() + dateStr.slice(1) + '  ·  ' + timeStr;
    }
    _updateClock();
    if (!window._evaWelcomeClockTimer) {
      window._evaWelcomeClockTimer = setInterval(_updateClock, 15000);
    }
  };
  window.renderDynamicWelcome(p);

  var ava = document.getElementById('userAvatar');
  if (ava) {
    if (p.photoURL) {
      ava.innerHTML = '<img src="'+p.photoURL+'" alt="avatar">';
    } else {
      var ini = (firstLabel || 'E').split(/s+/).map(function(n){return n[0]||'';}).join('').toUpperCase().slice(0,2) || 'E';
      ava.textContent = ini;
    }
  }
  
  var msgAvas = document.querySelectorAll('.message.user .msg-ava');
  msgAvas.forEach(function(avaNode) {
    if (p.photoURL) {
      avaNode.innerHTML = '<img src="' + p.photoURL + '" style="width:100%;height:100%;border-radius:50%;object-fit:cover;">';
    } else {
      var un = p.nickname || p.displayName || (p.email ? p.email.split('@')[0] : '') || '?';
      avaNode.innerHTML = '<span>' + un.charAt(0).toUpperCase() + '</span>';
    }
  });
}
/* ── Wrapper pour l'auth Puter (Popup Native) ── */
window.evaSafePuterSignIn = async function() {
  return await puter.auth.signIn();
};


