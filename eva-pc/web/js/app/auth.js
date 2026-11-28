/* ═══ AUTH ═══ */
function initAuth() {
  auth.onAuthStateChanged(function(user) {
    if (!user) { window.location.href = window.eva ? '/app-login.html' : '/login'; return; }
    S.user = user;

    
    // Empreinte appareil/session déterministe + lien CloudWorks
    var appMode = window.eva ? ((location.protocol === 'file:' || location.protocol === 'app:') ? 'app' : 'dev') : 'web';
    var fp = localStorage.getItem('eva_device_fp');
    if (!fp) {
      fp = (window._cwDeviceId || localStorage.getItem('cw_device_id') || ('WEB-' + navigator.platform.replace(/\W/g,'') + '-' + (Math.random().toString(36).substr(2, 8).toUpperCase())));
      localStorage.setItem('eva_device_fp', fp);
    }
    S.deviceFingerprint = fp;
    S.sessionId = localStorage.getItem('eva_session_id') || ('SES-' + appMode.toUpperCase() + '-' + fp);
    localStorage.setItem('eva_session_id', S.sessionId);
    
    var devType = window.eva ? 'Application PC' : (/Mobi|Android/i.test(navigator.userAgent) ? 'Mobile' : 'Navigateur Web');
    var browserName = window.eva ? 'E.V.A OS Agent' : 'Navigateur';
    var osName = window.eva ? 'Windows' : (/Windows/i.test(navigator.userAgent) ? 'Windows' : (/Mac/i.test(navigator.userAgent) ? 'MacOS' : 'Inconnu'));
    
    if (typeof UAParser !== 'undefined') {
      var parser = new UAParser();
      var ua = parser.getResult();
      if (!window.eva && ua.device.type) devType = ua.device.type;
      if (!window.eva && ua.browser.name) browserName = ua.browser.name;
      if (!window.eva && ua.os.name) osName = ua.os.name;
    }
    
    // Vérifier si le token ou la session a été révoqué(e)
    user.getIdToken(true).catch(function(err) {
      if (err && (err.code === 'auth/user-token-expired' || err.code === 'auth/user-disabled' || err.code === 'auth/invalid-user-token' || err.code === 'auth/user-not-found')) {
        console.warn('[AUTH] Session ou token Firebase révoqué :', err);
        auth.signOut().then(function() {
          localStorage.removeItem('eva_session_id');
          window.location.href = '/login';
        });
      }
    });

    var sessionRef = db.collection('users').doc(user.uid).collection('sessions').doc(S.sessionId);
    sessionRef.get().then(function(docSnap) {
      if (docSnap.exists && docSnap.data().revoke === true) {
        console.warn('[AUTH] Session marquée comme révoquée, déconnexion immédiate...');
        auth.signOut().then(function() {
          localStorage.removeItem('eva_session_id');
          window.location.href = '/login';
        });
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
        auth.signOut().then(function() {
          localStorage.removeItem('eva_session_id');
          window.location.href = '/login';
        });
      }
    });

    loadProfile(user.uid);
    initChatSession();
    loadConvs();
    setTimeout(function(){ initFCM(); }, 3000);
    // Init wake word (stays off until user activates)
    // wake-word.js PC gere le dispatch en premier plan via window.sendVoiceCommand
    if (window.EVAWakeWord) {
      window.EVAWakeWord.init({
        wakeWords: ['eva', 'u00e9va', 'hey eva', 'e.v.a', 'eh va', 'eva,', 'u00e9va,']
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
      S.evaMemory = S.profile.evaMemory || null;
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
      if (S.profile.preferences) {
        /* Firebase gagne sur le cache localStorage — sync multi-appareils */
        S.config = Object.assign({}, S.config, S.profile.preferences);
        // Migration automatique : openai-large est devenu payant sur Pollinations (nov 2026)
        if (S.config && S.config.pollinationsModel === 'openai-large') {
          S.config.pollinationsModel = 'openai-fast';
          try { localStorage.setItem('eva_config', JSON.stringify(S.config)); } catch(e){}
          // Persister dans Firestore pour sync multi-appareils
          try {
            if (typeof db !== 'undefined' && S.user) {
              db.collection('users').doc(S.user.uid).set(
                { preferences: { pollinationsModel: 'openai-fast' } }, { merge: true }
              ).catch(function(){});
            }
          } catch(e){}
        }

        /* Migration : si l'ancien provider par défaut 'native' est stocké, passer à 'eva-custom' */
        if (!S.config.voiceProvider || S.config.voiceProvider === 'native') {
          S.config.voiceProvider = 'eva-custom';
        }
        /* Sync runtime state from merged config */
        if (S.config.ttsOn !== undefined) S.ttsOn = S.config.ttsOn !== false;
        if (S.config.wakeWordOn !== undefined) S.wakeWordOn = !!S.config.wakeWordOn;
        if (window.updateTtsBtn) window.updateTtsBtn();
        if (window.updateProviderBadge) window.updateProviderBadge();
        var wwBtn = document.getElementById('wakeWordBtn');
        if (wwBtn) wwBtn.classList.toggle('active', S.wakeWordOn);
        /* Appliquer l'etat reel de la wake word APRES chargement Firestore */
        if (window.EVAWakeWord) {
          if (S.wakeWordOn && !S.busy) {
            window.EVAWakeWord.start();
          } else {
            window.EVAWakeWord.stop();
          }
        }
        /* Re-apply panel pref now that Firebase config is loaded */
        
        /* Persist merged config back to localStorage as cache */
        try { localStorage.setItem('eva_config', JSON.stringify(S.config)); } catch(e){}
      }
      if (typeof setupReportsAccess === 'function') { setupReportsAccess(); updateReportBadge(); }
      if (typeof initVisionModules === 'function') { initVisionModules(); }
      /* Signaler que l'auth + profil sont prêts (notamment pour le tutorial) */
      console.log('[loadProfile] Dispatch eva:authReady');
      document.dispatchEvent(new CustomEvent('eva:authReady'));
      /* Ouvrir la vue demandée par l'URL (ex: /chat/settings/profile) */
      if (window._initPathRouter) window._initPathRouter();
      /* Puter auto-check après chargement Firebase */
      if (window.puter) {
        setTimeout(async function() {
          try {
            var pu = await puter.auth.getUser();
            if (pu && pu.username) {
              S.config.puterUsername = pu.username;
              try { localStorage.setItem('eva_config', JSON.stringify(S.config)); } catch(e){}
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
    preferences: { aiProvider: 'pollinations', pollinationsModel: 'openai-fast', voiceProvider: 'eva-custom', voiceLang: 'fr-FR' }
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

  /* Cas 1 : clé dev avec label + couleur (cas nominal après activateDevKeyDirect) */
  if (devLabel && devColor) {
    return { text: (devEmoji ? devEmoji + ' ' : '') + devLabel, color: devColor, emoji: devEmoji };
  }

  /* Cas 2 : clé dev avec label + emoji (sans couleur) */
  if (devLabel && devEmoji) {
    return { text: devEmoji + ' ' + devLabel, color: null, emoji: devEmoji };
  }

  /* Cas 3 : clé dev avec label seulement (pas de couleur ni emoji) */
  if (devLabel) {
    return { text: devLabel, color: null, emoji: null };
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
  var name = p.displayName || p.email || 'Utilisateur';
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
    var hr = new Date().getHours();
    var period = hr >= 18 || hr < 4 ? 'Bonsoir' : (hr >= 12 ? 'Bon après-midi' : 'Bonjour');
    var variants = name ? [
      period + ' ' + name,
      'Prêt à avancer, ' + name + ' ?',
      'Content de vous retrouver, ' + name,
      'Que préparons-nous, ' + name + ' ?',
      period + ' ' + name + ' — EVA est prête'
    ] : [
      period + ' !',
      'Que préparons-nous ?',
      'EVA est prête'
    ];
    window._evaWelcomeIdx = ((window._evaWelcomeIdx || 0) + 1) % variants.length;
    var wEl = document.getElementById('welcomeGreeting');
    if (wEl) wEl.textContent = variants[window._evaWelcomeIdx];

    var now = new Date();
    var dateStr = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    var subEl = document.getElementById('welcomeSub');
    if (subEl) subEl.textContent = dateStr.charAt(0).toUpperCase() + dateStr.slice(1) + ' · Assistant IA personnel';

    var metaRow = document.getElementById('welcomeMetaRow');
    if (metaRow) {
      var prov = (window.S && window.S.config && (window.S.config.aiProvider || window.S.config.provider)) || 'pollinations';
      var provNames = { eva: 'EVA Local', qwen: 'Qwen Local GPU', gemini: 'Google Gemini', openai: 'OpenAI', claude: 'Claude', groq: 'Groq', deepseek: 'DeepSeek', pollinations: 'EVA Cloud', ollama: 'Ollama', lmstudio: 'LM Studio', puter: 'Puter AI' };
      var provLabel = provNames[prov] || prov.toUpperCase();
      var netStr = (typeof navigator !== 'undefined' && navigator.onLine === false) ? 'Hors-ligne' : (window.eva?.isElectron ? 'Application PC' : 'Web connecté');
      var evCount = (window.S && Array.isArray(window.S.events)) ? window.S.events.length : null;
      var pills = [
        '<span class="welcome-meta-pill"><span class="wmp-dot"></span>' + esc(provLabel) + '</span>',
        '<span class="welcome-meta-pill">' + esc(netStr) + '</span>'
      ];
      if (evCount !== null && evCount > 0) {
        pills.push('<span class="welcome-meta-pill" onclick="setView(\'calendar\')" style="cursor:pointer;">📅 ' + evCount + ' événement' + (evCount > 1 ? 's' : '') + '</span>');
      } else {
        pills.push('<span class="welcome-meta-pill" onclick="if(window.openLiveMode)openLiveMode()" style="cursor:pointer;">🎙️ Mode Live vocal</span>');
      }
      metaRow.innerHTML = pills.join('');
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


