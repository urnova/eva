
/* ═══════════════════════════════════════════════════
   UI SETUP
═══════════════════════════════════════════════════ */
function setupUI() {
  // Hamburger
  document.getElementById('hamburgerBtn').addEventListener('click', toggleSidebar);


  document.getElementById('sidebarOverlay').addEventListener('click', closeSidebar);

  // Send
  document.getElementById('sendBtn').addEventListener('click', handleSend);
  document.getElementById('sendBtn').disabled = false; /* FIX v5.6.15 : toujours actif */
  var _msgInputEl = document.getElementById('msgInput');
  _msgInputEl.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  });
  _msgInputEl.addEventListener('input', function() {
    autoResize(this);
    var hasAttach = S.image || S.document || (S.images && S.images.length) || (S.documents && S.documents.length);
    document.getElementById('sendBtn').disabled = !this.value.trim() && !hasAttach;
  });
  _msgInputEl.addEventListener('paste', function() {
    var el = this;
    setTimeout(function() { autoResize(el); }, 0);
  });
  window.addEventListener('resize', function() {
    var el = document.getElementById('msgInput');
    if (el && el.value) autoResize(el);
  });

  // TTS — état chargé depuis localStorage
  var ttsBtn = document.getElementById('ttsBtn');
  window.updateTtsBtn = function() {
    if (!ttsBtn) return;
    ttsBtn.classList.toggle('tts-on', S.ttsOn);
    ttsBtn.title = S.ttsOn ? 'Voix activée — cliquer pour désactiver' : 'Voix désactivée — cliquer pour activer';
    var iconEl = document.getElementById('ttsBtnIcon');
    if (iconEl) iconEl.innerHTML = S.ttsOn
      ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>'
      : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>';
  };
  window.toggleTtsState = function() {
    S.ttsOn = !S.ttsOn;
    if (!S.config) S.config = {};
    S.config.ttsOn = S.ttsOn;
    saveCfg();
    window.updateTtsBtn();
    if (window.syncChatToolsUI) window.syncChatToolsUI();
    toast(S.ttsOn ? '🔊 Voix activée' : '🔇 Voix désactivée');
  };
  window.toggleWakeWordState = function() {
    var isDesktopPc = !!(window.eva && (window.eva.app || window.eva.window || window.eva.tts));
    if (!isDesktopPc) {
      S.wakeWordOn = false;
      return;
    }
    S.wakeWordOn = !S.wakeWordOn;
    if (!S.config) S.config = {};
    S.config.wakeWordOn = S.wakeWordOn;
    saveCfg();
    var wwBtn = document.getElementById('wakeWordBtn');
    if (wwBtn) wwBtn.classList.toggle('active', S.wakeWordOn);
    if (window.syncChatToolsUI) window.syncChatToolsUI();
    if (S.wakeWordOn) {
      if (window.EVAWakeWord) window.EVAWakeWord.start();
      toast('🎤 Wake Word activé — Dites "Hey Eva"');
    } else {
      if (window.EVAWakeWord) window.EVAWakeWord.stop();
      toast('🔇 Wake Word désactivé');
    }
  };
  window.toggleGeolocationState = async function(explicitVal) {
    if (!S.config) S.config = {};
    var next = (typeof explicitVal === 'boolean') ? explicitVal : !S.config.geolocationEnabled;
    S.config.geolocationEnabled = next;
    saveCfg();
    if (window.syncChatToolsUI) window.syncChatToolsUI();
    var cb = document.getElementById('sGeolocationEnabled');
    if (cb) cb.checked = next;
    if (S.user && S.user.uid && typeof db !== 'undefined') {
      try { db.collection('users').doc(S.user.uid).set({ preferences: { geolocationEnabled: next } }, { merge: true }).catch(function(){}); } catch(_) {}
    }
    if (next) {
      if (window.EVALocation && typeof window.EVALocation.resolve === 'function') {
        var loc = await window.EVALocation.resolve(true);
        var approxSuffix = loc && loc.approximate ? ' (estimation IP)' : '';
        var cityTxt = loc && loc.city ? (' (' + loc.city + approxSuffix + ')') : '';
        var stEl = document.getElementById('sGeoStatusLabel');
        if (stEl) stEl.textContent = loc && loc.city ? ('Position détectée : ' + loc.city + (loc.countryCode ? ' (' + loc.countryCode + ')' : '') + approxSuffix) : 'Position activée';
        toast('📍 Accès à la position activé' + cityTxt, 'success');
      } else {
        toast('📍 Accès à la position activé', 'success');
      }
    } else {
      if (window.EVALocation && typeof window.EVALocation.clear === 'function') window.EVALocation.clear();
      var stElOff = document.getElementById('sGeoStatusLabel');
      if (stElOff) stElOff.textContent = 'Désactivée — EVA demandera la ville si besoin';
      toast('📍 Accès à la position désactivé', 'info');
    }
  };
  window.updateTtsBtn();
  if (window.updateProviderBadge) window.updateProviderBadge();
  if (ttsBtn) ttsBtn.addEventListener('click', window.toggleTtsState);

  // WAKE WORD -- strictement sur E.V.A Desktop PC (masqué sur navigateur)
  var _isDesktopPcUi = !!(window.eva && (window.eva.app || window.eva.window || window.eva.tts));
  var wakeWordBtn = document.getElementById('wakeWordBtn');
  if (wakeWordBtn) {
    if (_isDesktopPcUi) {
      wakeWordBtn.classList.toggle('active', S.wakeWordOn);
      wakeWordBtn.addEventListener('click', window.toggleWakeWordState);
    } else {
      wakeWordBtn.style.display = 'none';
    }
  }
  var toolWakeBtnInit = document.getElementById('toolWakeBtn');
  if (toolWakeBtnInit && !_isDesktopPcUi) toolWakeBtnInit.style.display = 'none';

  var evaToggleEl = document.getElementById('evaToggleBtn');
  if (evaToggleEl) {
    evaToggleEl.addEventListener('click', function() {
      var ep = document.getElementById('evaPanel');
      if (ep) { S.evaOpen = !S.evaOpen; ep.classList.toggle('collapsed', !S.evaOpen); }
    });
  }
  window.syncChatToolsUI = function() {
    var dsBtn = document.getElementById('deepSearchBtn');
    var dsSt = document.getElementById('deepSearchState');
    var tSt = document.getElementById('toolTtsState');
    var wBtn = document.getElementById('toolWakeBtn');
    var wSt = document.getElementById('toolWakeState');
    var gBtn = document.getElementById('toolGeoBtn');
    var gSt = document.getElementById('toolGeoState');
    var isDesktopPcTools = !!(window.eva && (window.eva.app || window.eva.window || window.eva.tts));
    if (wBtn) wBtn.style.display = isDesktopPcTools ? '' : 'none';
    var deepOn = !!window._evaDeepSearch;
    var ttsOn = !!(window.S && window.S.ttsOn);
    var wakeOn = isDesktopPcTools && !!(window.S && window.S.wakeWordOn);
    var geoOn = !!(window.S && window.S.config && window.S.config.geolocationEnabled);
    if (dsBtn) dsBtn.classList.toggle('active', deepOn);
    if (dsSt) dsSt.classList.toggle('on', deepOn);
    if (tSt) tSt.classList.toggle('on', ttsOn);
    if (wSt) wSt.classList.toggle('on', wakeOn);
    if (gBtn) gBtn.classList.toggle('active', geoOn);
    if (gSt) gSt.classList.toggle('on', geoOn);
  };
  window.closeChatToolsMenu = function() {
    var m = document.getElementById('chatToolsMenu');
    var b = document.getElementById('chatToolsBtn');
    if (m) m.classList.remove('open');
    if (b) b.classList.remove('active');
  };
  window.closeAllComposerMenus = function() {
    if (window.closeToneMenu) closeToneMenu();
    if (window.closeChatToolsMenu) closeChatToolsMenu();
    var rb = document.getElementById('reasoningBtn');
    var rd = document.getElementById('reasoningDropdown');
    if (rb) { rb.classList.remove('open'); rb.setAttribute('aria-expanded', 'false'); }
    if (rd) rd.classList.remove('open');
    var mb = document.getElementById('convModelBtn');
    var md = document.getElementById('modelDropdown');
    if (mb) { mb.classList.remove('open'); mb.setAttribute('aria-expanded', 'false'); }
    if (md) md.classList.remove('open');
  };
  window.toggleChatToolsMenu = function(e) {
    if (e) e.stopPropagation();
    var m = document.getElementById('chatToolsMenu');
    var b = document.getElementById('chatToolsBtn');
    if (!m) return;
    var open = m.classList.contains('open');
    window.closeAllComposerMenus();
    if (!open) {
      window.syncChatToolsUI();
      m.classList.add('open');
      if (b) b.classList.add('active');
    }
  };
  window.toggleDeepSearchOption = function() {
    window._evaDeepSearch = !window._evaDeepSearch;
    window.syncChatToolsUI();
    toast(window._evaDeepSearch ? 'Recherche approfondie activée' : 'Recherche approfondie désactivée', 'info');
  };
  setTimeout(window.syncChatToolsUI, 100);

  var liveBtn = document.getElementById('liveModeBtn');
  if (liveBtn && !liveBtn.dataset.evaLiveBound) {
    liveBtn.dataset.evaLiveBound = '1';
    liveBtn.addEventListener('click', function() {
      if (typeof window.toggleLiveMode === 'function') window.toggleLiveMode();
      else if (typeof window.openLiveMode === 'function') window.openLiveMode();
    });
  }

  // Nav
  document.querySelectorAll('.nav-item[data-view]').forEach(function(el) {
    el.addEventListener('click', function() {
      setView(this.dataset.view);
      if (window.innerWidth <= 820) closeSidebar();
    });
  });

  // New conv
  document.getElementById('newConvBtn').addEventListener('click', newConv);

  // ── Tone dropdown ──
  window.toggleToneMenu = function(e) {
    e.stopPropagation();
    var btn = document.getElementById('toneSelectBtn');
    var dd  = document.getElementById('toneDropdown');
    var open = dd && dd.classList.contains('open');
    if (window.closeAllComposerMenus) window.closeAllComposerMenus();
    if (!open && btn && dd) {
      btn.classList.add('open');
      dd.classList.add('open');
      btn.setAttribute('aria-expanded', 'true');
    }
  };
  window.closeToneMenu = function() {
    var btn = document.getElementById('toneSelectBtn');
    var dd  = document.getElementById('toneDropdown');
    if (btn) { btn.classList.remove('open'); btn.setAttribute('aria-expanded','false'); }
    if (dd)  { dd.classList.remove('open'); }
  };
  window.selectTone = function(optEl) {
    var tone  = optEl.dataset.tone;
    var icon  = optEl.dataset.icon;
    var label = optEl.dataset.label;
    // Update button display
    var iconEl  = document.getElementById('toneSelectIcon');
    var labelEl = document.getElementById('toneSelectLabel');
    if (iconEl)  iconEl.textContent  = icon;
    if (labelEl) labelEl.textContent = label;
    // Mark active (uniquement dans #toneDropdown)
    document.querySelectorAll('#toneDropdown .tone-option').forEach(function(o){ o.classList.remove('active'); });
    optEl.classList.add('active');
    // Apply tone to state
    S.tone = tone;
    closeToneMenu();
    /* Mode Code : désactiver la voix proprement sans verrouiller EVATTS._muted */
    if (tone === 'code' && S.ttsOn) {
      S.ttsOn = false;
      if (!S.config) S.config = {};
      S.config.ttsOn = false;
      saveCfg();
      if (window.EVATTS && typeof window.EVATTS.stopTTS === 'function') window.EVATTS.stopTTS();
      if (window.updateTtsBtn) window.updateTtsBtn();
      if (window.syncChatToolsUI) window.syncChatToolsUI();
      toast('🔇 Mode Code — voix désactivée', 'info');
    }
  };
  // Close dropdown on outside click
  document.addEventListener('click', function(e) {
    var wrap = document.getElementById('toneSelectWrap');
    if (wrap && !wrap.contains(e.target)) closeToneMenu();
    var toolsWrap = document.getElementById('chatToolsWrap');
    if (toolsWrap && !toolsWrap.contains(e.target) && window.closeChatToolsMenu) closeChatToolsMenu();
    var rWrap = document.getElementById('reasoningWrap');
    if (rWrap && !rWrap.contains(e.target)) {
      var rb = document.getElementById('reasoningBtn');
      var rd = document.getElementById('reasoningDropdown');
      if (rb) { rb.classList.remove('open'); rb.setAttribute('aria-expanded', 'false'); }
      if (rd) rd.classList.remove('open');
    }
    /* Fermer le dropdown modèle si clic ailleurs */
    var modelWrap = document.getElementById('convModelWrap');
    if (modelWrap && !modelWrap.contains(e.target)) {
      var mb = document.getElementById('convModelBtn');
      var md = document.getElementById('modelDropdown');
      if (mb) { mb.classList.remove('open'); mb.setAttribute('aria-expanded','false'); }
      if (md) md.classList.remove('open');
    }
  });
  // Close composer menus & open modals on Escape
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
      if (window.closeAllComposerMenus) window.closeAllComposerMenus();
      var nm = document.getElementById('noteModal');
      if (nm && nm.classList.contains('open') && window.closeNoteModal) closeNoteModal();
      var em = document.getElementById('eventModal');
      if (em && em.classList.contains('open') && window.closeEventModal) closeEventModal();
      var sm = document.getElementById('settingsModal');
      if (sm && sm.classList.contains('open') && window.closeSettings) closeSettings();
      var rm = document.getElementById('reportModal');
      if (rm && (rm.style.display === 'flex' || rm.classList.contains('open')) && window.closeReportModal) closeReportModal();
    }
  });

  // Prompt chips
  document.querySelectorAll('.prompt-chip').forEach(function(chip) {
    chip.addEventListener('click', function() {
      document.getElementById('msgInput').value = this.dataset.prompt;
      document.getElementById('sendBtn').disabled = false;
      handleSend();
    });
  });

  // Settings (menu utilisateur + clic direct icône engrenage)
  document.getElementById('settingsMenuBtn').addEventListener('click', function(e) {
    e.stopPropagation();
    var uc = document.getElementById('userCard');
    if (uc) uc.classList.remove('open');
    closeSidebar();
    openSettings('profile');
  });
  document.getElementById('closeSettingsBtn').addEventListener('click', closeSettings);
  document.getElementById('settingsModal').addEventListener('click', function(e) {
    if (e.target === this) closeSettings();
  });
  document.querySelectorAll('.settings-nav').forEach(function(nav) {
    nav.addEventListener('click', function() {
      document.querySelectorAll('.settings-nav').forEach(function(n){n.classList.remove('active');});
      this.classList.add('active');
      renderSettings(this.dataset.section);
      pushRoute('/chat/settings/' + this.dataset.section);
    });
  });

  // User menu
  document.getElementById('userCard').addEventListener('click', function(e) {
    e.stopPropagation();
    this.classList.toggle('open');
  });
  document.addEventListener('click', function(e) {
    var uc = document.getElementById('userCard');
    if (uc) uc.classList.remove('open');
    /* Fermer les dropdowns de conversation si clic ailleurs */
    if (!e.target.closest('.conv-menu-wrap')) {
      document.querySelectorAll('.conv-dropdown.open').forEach(function(d){ d.classList.remove('open'); });
    }
  });

  // Sign out
  document.getElementById('signOutBtn').addEventListener('click', function() {
    if (confirm('Se déconnecter de E.V.A ?')) {
      var outUrl = window.eva ? '/app-login.html' : '/';
      if (window.evaSignOut) { window.evaSignOut(outUrl); }
      else { auth.signOut().then(function() { window.location.href = outUrl; }); }
    }
  });

  // File attach
  document.getElementById('attachBtn').addEventListener('click', function() {
    document.getElementById('fileInput').click();
  });
  document.getElementById('fileInput').addEventListener('change', handleFileSelect);

  // Drag & drop + paste d'images
  if (window.initChatDragDropPaste) window.initChatDragDropPaste();

  // Mic
  document.getElementById('micBtn').addEventListener('click', handleMic);

  // Search
  document.getElementById('searchInput').addEventListener('input', function() { filterConvs(this.value); });

  // Events
  var newEventBtn = document.getElementById('newEventBtn');
  if (newEventBtn) newEventBtn.addEventListener('click', function() { openEventModal(null); });

  // Calendar nav
  var calPrevBtn = document.getElementById('calPrevBtn');
  if (calPrevBtn) calPrevBtn.addEventListener('click', function() {
    S.calMonth--; if (S.calMonth < 0) { S.calMonth = 11; S.calYear--; }
    renderCalendar();
    if (typeof loadEvents === 'function') loadEvents();
  });
  var calNextBtn = document.getElementById('calNextBtn');
  if (calNextBtn) calNextBtn.addEventListener('click', function() {
    S.calMonth++; if (S.calMonth > 11) { S.calMonth = 0; S.calYear++; }
    renderCalendar();
    if (typeof loadEvents === 'function') loadEvents();
  });

  // Notes
  var newNoteBtn = document.getElementById('newNoteBtn');
  if (newNoteBtn) newNoteBtn.addEventListener('click', function() { openNoteModal(null); });
}

function autoResize(el) {
  if (!el) return;
  var maxH = (typeof window !== 'undefined' && window.innerWidth && window.innerWidth <= 640) ? 160 : 220;
  el.style.height = 'auto';
  var sh = el.scrollHeight || 0;
  el.style.height = Math.max(24, Math.min(sh, maxH)) + 'px';
  el.style.overflowY = sh > maxH ? 'auto' : 'hidden';
}
window.autoResize = autoResize;

/* ═══ SIDEBAR ═══ */
function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('sidebarOverlay').classList.toggle('active');
}
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarOverlay').classList.remove('active');
}

/* ═══ ROUTING ═══ */
function pushRoute(p) {
  if (window.location.pathname !== p) history.pushState({}, '', p);
}
window.pushRoute = pushRoute;

window._initPathRouter = function() {
  var p = window.location.pathname;
  if (p === '/chat' || p === '/chat/' || p === '/chat.html') return;
  if (p.startsWith('/chat/settings')) {
    var sub = p.replace('/chat/settings', '').replace(/^\/+/, '') || 'profile';
    setTimeout(function() { openSettings(sub || 'profile'); }, 900);
  } else {
    var view = p.replace(/^\/chat\//, '') || 'chat';
    if (view === 'agenda') view = 'calendar';
    var valid = ['notes','calendar','mail','drive','cloudworks','reports','visionRepair','visionAssist'];
    if (valid.indexOf(view) !== -1) {
      setTimeout(function() { setView(view); }, 900);
    }
  }
};

window.addEventListener('popstate', function() {
  var p = window.location.pathname;
  if (p.startsWith('/chat/settings')) {
    var sub = p.replace('/chat/settings', '').replace(/^\/+/, '') || 'profile';
    openSettings(sub || 'profile');
  } else {
    var m = document.getElementById('settingsModal');
    if (m) m.classList.remove('open');
    var view = p.replace(/^\/chat\//, '') || 'chat';
    if (view === 'agenda') view = 'calendar';
    var valid = ['notes','calendar','mail','drive','cloudworks','reports','visionRepair','visionAssist'];
    setView(valid.indexOf(view) !== -1 ? view : 'chat');
  }
});

/* ═══ VIEWS ═══ */
function setView(name) {
  if (window.EVAConnectors && typeof window.EVAConnectors.loadState === 'function') {
    var _cst = window.EVAConnectors.loadState();
    var _svcMap = { calendar: 'calendar', mail: 'gmail', drive: 'gdrive' };
    var _svcK = _svcMap[name];
    if (_svcK && _cst[_svcK] && _cst[_svcK].mode === 'off') {
      name = 'chat';
    }
  }
  window._currentView = name;
  document.querySelectorAll('.view').forEach(function(v){v.classList.remove('active');});
  document.querySelectorAll('.nav-item').forEach(function(n){n.classList.remove('active');});
  var cap = name.charAt(0).toUpperCase() + name.slice(1);
  var vEl = document.getElementById('view'+cap);
  if (vEl) vEl.classList.add('active');
  var nEl = document.querySelector('.nav-item[data-view="'+name+'"]');
  if (nEl) nEl.classList.add('active');
  /* ── Mode pleine page pour les vues dédiées ── */
  document.body.setAttribute('data-view', name);
  if (name === 'notes') loadNotes();
  if (name === 'calendar') { loadEvents(); renderCalendar(); }
  if (name === 'mail' && window.EVAMail && window.EVAMail.load) window.EVAMail.load();
  if (name === 'drive' && window.EVADrive && window.EVADrive.load) window.EVADrive.load();
  if (name === 'cloudworks' && window.loadCloudWorks) loadCloudWorks();
  pushRoute(name === 'chat' ? '/chat' : '/chat/' + name);
}
window.setView = setView;

/* ═══════════════════════════════════════════════════
   CONVERSATIONS
═══════════════════════════════════════════════════ */