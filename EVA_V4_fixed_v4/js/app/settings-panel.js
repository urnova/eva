/* ═══════════════════════════════════════════════════
   SETTINGS
═══════════════════════════════════════════════════ */
function openSettings(section) {
  var sec = section || 'profile';
  document.getElementById('settingsModal').classList.add('open');
  document.querySelectorAll('.settings-nav').forEach(function(n){
    n.classList.toggle('active', n.dataset.section === sec);
  });
  if (S.profile) renderUserUI(S.profile);
  var c = document.getElementById('settingsContent');
  if (c) c.scrollTop = 0;
  renderSettings(sec);
  if (c) requestAnimationFrame(function(){ c.scrollTop = 0; });
  pushRoute('/chat/settings/' + sec);
}
window.openSettings = openSettings;

function closeSettings() {
  document.getElementById('settingsModal').classList.remove('open');
  var view = window._currentView || 'chat';
  pushRoute(view === 'chat' ? '/chat' : '/chat/' + view);
}

function renderSettings(section) {
  var c = document.getElementById('settingsContent');
  if (!c) return;
  var p = S.profile || {};
  var cfg = S.config;

  if (section === 'profile') {
    var roleLabels = {creator:'👑 Créateur',developer:'⚙️ Développeur',creator_wife:'💎 Épouse du créateur',user:'👤 Utilisateur'};
    var _astralSum = (window.EVAAstral && typeof window.EVAAstral.getAstralIdentitySummary === 'function')
      ? window.EVAAstral.getAstralIdentitySummary(p)
      : { isCertifiedPseudoLocked: false };
    var _effectiveDisplayName = (_astralSum.isCertifiedPseudoLocked && _astralSum.certifiedDisplayName)
      ? _astralSum.certifiedDisplayName
      : (p.displayName || '');
    var _pInitials = (_effectiveDisplayName || '?').split(' ').map(function(n){return n[0]||'';}).join('').toUpperCase().slice(0,2)||'?';
    var _pPhoto = p.photoURL || '';
    var _curUiLang = (window.EVAI18n && window.EVAI18n.getPref) ? window.EVAI18n.getPref() : (p.uiLang || (cfg && cfg.uiLang) || 'fr');
    var _isEnProf = (window.EVAI18n && window.EVAI18n.getLang && window.EVAI18n.getLang() === 'en');
    var _savedLocs = (window.EVALocation && typeof window.EVALocation.getSavedLocations === 'function')
      ? window.EVALocation.getSavedLocations()
      : (Array.isArray(cfg && cfg.savedLocations) ? cfg.savedLocations : []);
    var _homeLoc = _savedLocs.find(function(l) { return l && l.id === 'home'; });
    var _workLoc = _savedLocs.find(function(l) { return l && l.id === 'work'; });
    var _homeCityVal = (_homeLoc && _homeLoc.city) || (cfg && cfg.manualCity) || p.city || '';
    var _workCityVal = (_workLoc && _workLoc.city) || '';
    var _extraLocs = _savedLocs.filter(function(l) { return l && l.id !== 'home' && l.id !== 'work'; });
    window._profileExtraLocs = _extraLocs.map(function(l) { return { id: l.id, label: l.label || '', city: l.city || '' }; });

    var _renderExtraLocRows = function() {
      var host = document.getElementById('sExtraLocationsList');
      if (!host) return;
      var arr = Array.isArray(window._profileExtraLocs) ? window._profileExtraLocs : [];
      if (!arr.length) { host.innerHTML = ''; return; }
      host.innerHTML = arr.map(function(item, idx) {
        return '<div class="prof-extra-loc-row" style="display:flex;gap:8px;align-items:center;margin-top:8px;">' +
          '<input type="text" class="form-input" style="flex:0.9;min-width:95px;" value="'+esc(item.label||'')+'" placeholder="'+(_isEnProf?'Label (e.g. Gym)':'Nom (ex: Sport)')+'" oninput="if(window._profileExtraLocs['+idx+'])window._profileExtraLocs['+idx+'].label=this.value">' +
          '<input type="text" class="form-input" style="flex:1.2;min-width:110px;" value="'+esc(item.city||'')+'" placeholder="'+(_isEnProf?'City (e.g. Lyon)':'Ville (ex: Lyon)')+'" oninput="if(window._profileExtraLocs['+idx+'])window._profileExtraLocs['+idx+'].city=this.value">' +
          '<button type="button" onclick="window._removeProfileExtraLoc('+idx+')" aria-label="Supprimer" style="width:32px;height:36px;flex-shrink:0;border-radius:9px;border:1px solid rgba(239,68,68,0.35);background:rgba(239,68,68,0.08);color:#fca5a5;cursor:pointer;">×</button>' +
        '</div>';
      }).join('');
    };
    window._renderExtraLocRows = _renderExtraLocRows;
    window._addProfileExtraLoc = function() {
      if (!Array.isArray(window._profileExtraLocs)) window._profileExtraLocs = [];
      if (window._profileExtraLocs.length >= 4) { toast(_isEnProf ? 'Maximum 4 extra places' : 'Maximum 4 lieux supplémentaires', 'warning'); return; }
      window._profileExtraLocs.push({ id: 'loc_' + Date.now(), label: '', city: '' });
      _renderExtraLocRows();
    };
    window._removeProfileExtraLoc = function(idx) {
      if (!Array.isArray(window._profileExtraLocs)) return;
      window._profileExtraLocs.splice(idx, 1);
      _renderExtraLocRows();
    };
    setTimeout(_renderExtraLocRows, 0);

    c.innerHTML =
      '<div class="settings-section">' +
      '<div class="settings-section-title">' + (_isEnProf ? 'User Profile' : 'Profil Utilisateur') + '</div>' +
      /* ── Photo de profil ── */
      '<div class="settings-ava-wrap">' +
      '<div class="settings-ava" id="sAvaPreview" onclick="document.getElementById(\'sAvaFile\').click()" title="' + (_isEnProf ? 'Click to change photo' : 'Cliquer pour changer la photo') + '">' +
      (_pPhoto ? '<img src="'+_pPhoto+'" alt="Photo de profil">' : '<span id="sAvaInitials">'+_pInitials+'</span>') +
      '<div class="settings-ava-overlay">' + (_isEnProf ? 'CHANGE' : 'CHANGER') + '</div>' +
      '</div>' +
      '<input type="file" id="sAvaFile" accept="image/*" style="display:none" onchange="_settingsHandleAvaFile(event)">' +
      '<div class="settings-ava-hint">' + (_isEnProf ? 'Click to change your avatar' : 'Cliquer pour changer la photo de profil') + '</div>' +
      '<div class="settings-ava-actions">' +
      '<button class="btn btn-secondary" style="font-size:0.73em;padding:4px 12px;" onclick="document.getElementById(\'sAvaFile\').click()">' + (_isEnProf ? 'Choose photo' : 'Choisir une photo') + '</button>' +
      (_pPhoto ? '<button class="btn btn-secondary" style="font-size:0.73em;padding:4px 12px;border-color:rgba(239,68,68,0.4);color:#ef4444;" onclick="_settingsRemovePhoto()">' + (_isEnProf ? 'Remove' : 'Supprimer') + '</button>' : '') +
      '</div>' +
      '</div>' +
      '<div class="form-field"><label class="form-label">' + (_isEnProf ? 'Display name' : 'Nom affiché') +
      (_astralSum.isCertifiedPseudoLocked
        ? ' <span style="display:inline-flex;align-items:center;gap:4px;margin-left:6px;padding:1px 8px;border-radius:999px;background:rgba(16,185,129,0.14);border:1px solid rgba(16,185,129,0.42);color:#34d399;font-size:0.78em;font-weight:700;vertical-align:middle;">✓ Certifié Astral</span>'
        : '') +
      '</label>' +
      '<input type="text" class="form-input" id="sDisplayName" value="'+esc(_effectiveDisplayName)+'" placeholder="' + (_isEnProf ? 'Your name' : 'Votre nom complet') + '" oninput="_settingsUpdateInitials()"' +
      (_astralSum.isCertifiedPseudoLocked ? ' readonly style="opacity:0.86;cursor:not-allowed;border-color:rgba(0,212,255,0.35);background:rgba(0,212,255,0.04)"' : '') + '>' +
      (_astralSum.isCertifiedPseudoLocked
        ? '<div style="font-size:0.7em;color:#7dd3fc;margin-top:4px">' + (_isEnProf ? 'Locked by your Astral Hub accreditation' : 'Pseudo verrouillé par votre accréditation Astral Hub') + (_astralSum.employeeId ? ' (' + esc(_astralSum.employeeId) + ')' : '') + '.</div>'
        : '') +
      '</div>' +
      '<div class="form-field"><label class="form-label">' + (_isEnProf ? 'Nickname' : 'Surnom') + '</label>' +
      '<input type="text" class="form-input" id="sNickname" value="'+esc(p.nickname||'')+'" placeholder="' + (_isEnProf ? 'How E.V.A calls you — e.g. Alex, Enzo...' : 'Comment EVA vous appellera — ex: Enzo, Sofia...') + '"></div>' +
      '<div class="form-field"><label class="form-label">' + (_isEnProf ? 'Bio / Personal context' : 'Bio / Contexte personnel') + '</label>' +
      '<textarea class="form-textarea" id="sBio" placeholder="' + (_isEnProf ? 'Tell E.V.A about you: interests, job, preferences...' : 'Dites à EVA qui vous êtes : vos intérêts, votre métier, vos préférences...') + '" style="min-height:74px">'+esc(p.bio||'')+'</textarea></div>' +

      /* ── Langues (Interface + Réponse IA) ── */
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;padding:12px;border-radius:12px;background:rgba(255,255,255,0.025);border:1px solid var(--border);margin-top:8px;">' +
        '<div class="form-field" style="margin:0;"><label class="form-label">' + (_isEnProf ? 'Interface language' : 'Langue de l\'interface') + '</label>' +
        '<select class="form-select" id="sUiLang" onchange="if(window.EVAI18n)window.EVAI18n.setLang(this.value,{persist:true})">' +
        '<option value="fr"'+(_curUiLang==='fr'?' selected':'')+'>🇫🇷 Français</option>' +
        '<option value="en"'+(_curUiLang==='en'?' selected':'')+'>🇬🇧 English</option>' +
        '<option value="auto"'+(_curUiLang==='auto'?' selected':'')+'>🌐 ' + (_isEnProf ? 'Browser default' : 'Auto (navigateur)') + '</option>' +
        '</select></div>' +
        '<div class="form-field" style="margin:0;"><label class="form-label">' + (_isEnProf ? 'E.V.A reply language' : 'Langue de réponse d\'E.V.A') + '</label>' +
        '<select class="form-select" id="sLang">' +
        '<option value="fr"'+((!p.lang||p.lang==='fr')?' selected':'')+'>🇫🇷 Français</option>' +
        '<option value="en"'+(p.lang==='en'?' selected':'')+'>🇬🇧 English</option>' +
        '<option value="es"'+(p.lang==='es'?' selected':'')+'>🇪🇸 Español</option>' +
        '</select></div>' +
      '</div>' +

      /* ── Localisation & Météo multi-lieux (concise, toujours éditable) ── */
      '<div style="padding:12px;border-radius:12px;background:rgba(255,255,255,0.025);border:1px solid var(--border);margin-top:10px;">' +
        '<div class="settings-row mobile-stack" style="padding:0 0 10px 0;border-bottom:1px solid var(--border);margin:0 0 10px 0;">' +
          '<div><div class="settings-row-label">' + (_isEnProf ? 'Automatic location' : 'Position automatique') + '</div>' +
          '<div id="sGeoStatusLabel" style="font-size:0.72em;color:var(--text-muted);">' +
          ((cfg && cfg.geolocationEnabled)
            ? ((S.userLocation && S.userLocation.city) ? ((_isEnProf ? 'Active: ' : 'Position active : ') + esc(S.userLocation.city) + (S.userLocation.countryCode ? ' (' + esc(S.userLocation.countryCode) + ')' : '') + (S.userLocation.approximate ? ' · IP' : '')) : (_isEnProf ? 'Enabled' : 'Activée'))
            : (_isEnProf ? 'Off — saved places still work' : 'Désactivée — les lieux enregistrés restent actifs')) +
          '</div></div>' +
          '<label class="eva-switch"><input type="checkbox" id="sGeolocationEnabled"' + ((cfg && cfg.geolocationEnabled) ? ' checked' : '') + ' onchange="if(window.toggleGeolocationState)toggleGeolocationState(this.checked)"><span class="eva-switch-track"></span></label>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;">' +
          '<div class="form-field" style="margin:0;"><label class="form-label">' + (_isEnProf ? 'Home city' : 'Ville domicile') + '</label>' +
          '<input type="text" class="form-input" id="sHomeCity" value="'+esc(_homeCityVal)+'" placeholder="ex: Feurs, Lyon..."></div>' +
          '<div class="form-field" style="margin:0;"><label class="form-label">' + (_isEnProf ? 'Work city' : 'Ville travail / boulot') + '</label>' +
          '<input type="text" class="form-input" id="sWorkCity" value="'+esc(_workCityVal)+'" placeholder="ex: Lyon, Paris..."></div>' +
        '</div>' +
        '<div id="sExtraLocationsList"></div>' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:9px;">' +
          '<span style="font-size:0.69em;color:var(--text-dim);flex:1;min-width:170px;">' + (_isEnProf ? 'If empty, E.V.A asks. Otherwise she shows weather cards for every saved place.' : 'Si vide, E.V.A demande la ville. Sinon, elle affiche la météo de chaque lieu.') + '</span>' +
          '<button type="button" class="btn btn-secondary" style="font-size:0.7em;padding:4px 10px;" onclick="window._addProfileExtraLoc()">' + (_isEnProf ? '+ Add place' : '+ Ajouter un lieu') + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="settings-row mobile-stack" style="padding:10px 0;border-top:1px solid var(--border);margin-top:8px">' +
      '<div><div class="settings-row-label">Email</div><div style="font-size:0.76em;color:var(--text-muted);word-break:break-all">'+esc((S.user&&S.user.email)||'—')+'</div></div>' +
      '<div><div class="settings-row-label">Rôle</div><div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:3px;">' + (function(){
        var dLabel = p.devKeyLabel || null;
        var dColor = p.devKeyColor || null;
        var dEmoji = p.devKeyEmoji || null;
        var html = '';
        if (dLabel && dColor) {
          var lt = (dEmoji ? dEmoji + ' ' : '') + dLabel;
          html += '<div style="display:inline-flex;align-items:center;border:1.5px solid '+dColor+';color:'+dColor+';border-radius:20px;padding:1px 10px 2px 8px;font-size:0.78em;font-weight:700;letter-spacing:0.03em;box-shadow:0 0 7px '+dColor+'44;white-space:nowrap;">'+esc(lt)+'</div>';
        } else if (dLabel && dEmoji) {
          html += '<div style="font-size:0.78em;color:var(--cyan)">'+esc(dEmoji+' '+dLabel)+'</div>';
        } else {
          html += '<div style="font-size:0.78em;color:var(--cyan)">'+esc(roleLabels[(p.role||'user').toLowerCase()]||dLabel||p.role||roleLabels.user)+'</div>';
        }
        if (_astralSum && _astralSum.hasCertifiedEmployee) {
          html += '<div style="display:inline-flex;align-items:center;border:1px solid rgba(16,185,129,0.4);background:rgba(16,185,129,0.1);color:#34d399;border-radius:20px;padding:1px 9px 2px;font-size:0.72em;font-weight:700;white-space:nowrap;">✓ Employé Astral</div>';
        }
        return html;
      })() + '</div></div>' +
      '</div>' +
      '</div>' +
      '<div style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-primary" onclick="saveProfileSettings()">Sauvegarder le profil</button></div>';

  } else if (section === 'appearance') {
    c.innerHTML =
      '<div class="settings-section">' +
      '<div class="settings-section-title">Apparence</div>' +
      '<div style="padding:16px;background:var(--surface2);border-radius:12px;border:1px solid var(--border);display:flex;align-items:center;gap:14px;">' +
      '<div style="font-size:2em;">🌙</div>' +
      '<div>' +
      '<div style="font-size:0.82em;font-weight:700;color:var(--text);margin-bottom:4px;">Mode sombre</div>' +
      '<div style="font-size:0.7em;color:var(--text-muted);">E.V.A utilise un thème sombre optimisé pour réduire la fatigue visuelle.</div>' +
      '</div>' +
      '</div>' +
      '</div>';

  } else if (section === 'ai') {
    var cur = cfg.aiProvider || 'pollinations';
    var _brandIcon = function(k) {
      var icons = {
        gemini: '<svg viewBox="0 0 24 24" width="28" height="28"><defs><linearGradient id="gGem" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38bdf8"/><stop offset="50%" stop-color="#6366f1"/><stop offset="100%" stop-color="#ec4899"/></linearGradient></defs><path fill="url(#gGem)" d="M12 1.5C12.7 7.1 16.9 11.3 22.5 12C16.9 12.7 12.7 16.9 12 22.5C11.3 16.9 7.1 12.7 1.5 12C7.1 11.3 11.3 7.1 12 1.5Z"/></svg>',
        pollinations: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#f472b6" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2.6" fill="#f472b6"/><path d="M12 3c2 2.2 2 5 0 6.5C10 8 10 5.2 12 3Z" fill="rgba(244,114,182,0.22)"/><path d="M12 21c2-2.2 2-5 0-6.5C10 16 10 18.8 12 21Z" fill="rgba(244,114,182,0.22)"/><path d="M3 12c2.2-2 5-2 6.5 0C8 14 5.2 14 3 12Z" fill="rgba(244,114,182,0.22)"/><path d="M21 12c-2.2-2-5-2-6.5 0c1.5 2 4.3 2 6.5 0Z" fill="rgba(244,114,182,0.22)"/></svg>',
        puter: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a5 5 0 1 1 .9-9.9A6 6 0 0 1 21 12a4.5 4.5 0 0 1-3.5 7Z" fill="rgba(56,189,248,0.14)"/></svg>',
        qwen: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6" width="12" height="12" rx="2" fill="rgba(245,158,11,0.14)"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M1 9h3M1 15h3M20 9h3M20 15h3"/><circle cx="12" cy="12" r="2.2" fill="#f59e0b"/></svg>',
        openai: '<svg viewBox="0 0 24 24" width="26" height="26" fill="#e2e8f0"><path d="M22.28 9.82a5.98 5.98 0 0 0-.52-4.91 6.05 6.05 0 0 0-6.51-2.9A6.07 6.07 0 0 0 10.68 0a6.05 6.05 0 0 0-5.77 4.18 5.99 5.99 0 0 0-4 2.9 6.06 6.06 0 0 0 .75 7.1 5.98 5.98 0 0 0 .51 4.91 6.05 6.05 0 0 0 6.52 2.9A5.99 5.99 0 0 0 13.21 24a6.06 6.06 0 0 0 5.77-4.18 5.99 5.99 0 0 0 4-2.9 6.06 6.06 0 0 0-.7-7.1ZM13.21 22.43a4.48 4.48 0 0 1-2.88-1.04l.14-.08 4.78-2.76a.79.79 0 0 0 .4-.68v-6.74l2.02 1.17c.02.01.03.03.04.05v5.58a4.5 4.5 0 0 1-4.5 4.5ZM3.6 18.3a4.47 4.47 0 0 1-.54-3.01l.14.08 4.78 2.76a.77.77 0 0 0 .78 0l5.84-3.37v2.33a.08.08 0 0 1-.03.06l-4.84 2.79a4.5 4.5 0 0 1-6.13-1.64ZM2.34 7.9a4.48 4.48 0 0 1 2.36-1.97v5.69a.77.77 0 0 0 .39.67l5.82 3.36-2.02 1.17a.08.08 0 0 1-.07 0L3.99 14.03A4.5 4.5 0 0 1 2.34 7.9Zm16.6 3.85-5.83-3.37 2.02-1.16a.08.08 0 0 1 .07 0l4.83 2.79a4.49 4.49 0 0 1-.68 8.1v-5.68a.79.79 0 0 0-.4-.68Zm2.01-3.02-.14-.09-4.78-2.78a.78.78 0 0 0-.78 0L9.41 9.23V6.9a.07.07 0 0 1 .03-.06l4.83-2.79a4.5 4.5 0 0 1 6.68 4.68ZM8.31 12.86 6.29 11.7a.08.08 0 0 1-.04-.06V6.07a4.5 4.5 0 0 1 7.38-3.45l-.14.08-4.78 2.76a.79.79 0 0 0-.4.68v6.72Zm1.1-2.37 2.6-1.5 2.6 1.5v3l-2.6 1.5-2.6-1.5v-3Z"/></svg>',
        claude: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#d97757" stroke-width="2.1" stroke-linecap="round"><path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5L4.2 16.5"/><circle cx="12" cy="12" r="2.2" fill="#d97757" stroke="none"/></svg>',
        lmstudio: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#a78bfa" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3" fill="rgba(167,139,250,0.12)"/><path d="m8 9 3 3-3 3M13 15h4"/></svg>',
        ollama: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10V5.5C7 4.1 8 3 9.2 3c.9 0 1.6.7 1.8 1.8h2C13.2 3.7 13.9 3 14.8 3c1.2 0 2.2 1.1 2.2 2.5V10c1.4.8 2 2.3 2 4.2 0 3.4-2.6 6.3-7 6.3s-7-2.9-7-6.3c0-1.9.6-3.4 2-4.2Z" fill="rgba(255,255,255,0.08)"/><circle cx="9.8" cy="12.5" r="1" fill="#e2e8f0"/><circle cx="14.2" cy="12.5" r="1" fill="#e2e8f0"/><path d="M10.5 16c1 .8 2 .8 3 0"/></svg>'
      };
      return icons[k] || '';
    };
    window._evaBrandIcon = _brandIcon;
    var provDefs = {
      eva:              { label:'EVA IA', icon:'', tag:'LOCAL', tagColor:'#a855f7', desc:'Gamme locale officielle EVA Origin v1 (GGUF Q4_K_M). 100 % local, 100 % privé. Installation prochainement.', models:[{id:'EVA-Lyria-1',label:'EVA Lyria 1 — E2B · Rapide & équilibré (Prochainement)'},{id:'EVA-Vega-1',label:'EVA Vega 1 — E4B · Recommandé (Prochainement)'}], modelKey:'evaModel' },
      'eva-uncensored': { label:'EVA IA Uncensored', icon:'', tag:'LOCAL', tagColor:'#ef4444', desc:'Gamme locale officielle EVA Origin v1 NON CENSURÉE (sans filtre). Astral Technologie ne fait que mettre à disposition un outil local et décline toute responsabilité quant aux réponses générées.', models:[{id:'EVA-Lyria-1-Uncensored',label:'EVA Lyria 1 Uncensored — E2B · Sans filtre (Prochainement)'},{id:'EVA-Vega-1-Uncensored',label:'EVA Vega 1 Uncensored — E4B · Sans filtre (Prochainement)'}], modelKey:'evaUncensoredModel' },
      puter:    { label:'Puter Cloud', icon:'☁️', tag:'GRATUIT', tagColor:'#06b6d4', desc:'Accès gratuit via Puter.com. Modèles GPT-4o disponibles. Quota : ~50 à 100 messages par jour et par compte.', models:[{id:'gpt-4o-mini',label:'GPT-4o Mini — Rapide'},{id:'gpt-4o',label:'GPT-4o — Expert'}], modelKey:'puterModel' },
      gemini:       { label:'Google Gemini', icon:'💎', tag:'GRATUIT', tagColor:'#38bdf8', desc:'API officielle Google Gemini (3.8 Flash, 2.5 Flash, Pro). Nécessite une clé gratuite Google AI Studio (aistudio.google.com).', models:[{id:'gemini-2.5-flash',label:'Gemini 2.5 Flash — Rapide & Gratuit'},{id:'gemini-3.8-flash',label:'Gemini 3.8 Flash — Nouvelle génération'},{id:'gemini-2.5-flash-lite',label:'Gemini 2.5 Flash-Lite — Ultra-rapide'},{id:'gemini-2.5-pro',label:'Gemini 2.5 Pro — Raisonnement'}], modelKey:'geminiModel' },
      pollinations: { label:'Pollinations', icon:'🌸', tag:'GRATUIT', tagColor:'#06b6d4', desc:'Gratuit sans compte avec openai-fast / openai. Ajoutez une clé Pollinations (enter.pollinations.ai) pour débloquer DeepSeek V4, Grok, Musique et Vidéo.', models:[{id:'openai-fast',label:'GPT-5 Nano — Rapide & Sans clé'},{id:'openai',label:'GPT-5.4 Nano — Polyvalent'},{id:'deepseek-v4',label:'DeepSeek V4 (Clé Pollinations)'},{id:'grok',label:'Grok 4.20 (Clé Pollinations)'},{id:'llama',label:'Llama 3.3 70B (Clé Pollinations)'},{id:'mistral-large-3',label:'Mistral Large 3 (Clé Pollinations)'}], modelKey:'pollinationsModel' },
      openai:   { label:'OpenAI',      icon:'🤖', tag:'PAYANT',  tagColor:'#10b981', desc:'GPT-4o, GPT-4.1, o4-mini. Nécessite une clé API OpenAI. Supporte la vision (analyse d\'images).', models:[{id:'gpt-4o-mini',label:'GPT-4o Mini — Rapide'},{id:'gpt-4o',label:'GPT-4o — Expert'},{id:'gpt-4.1',label:'GPT-4.1 — Avancé'},{id:'gpt-4.1-mini',label:'GPT-4.1 Mini — Économique'},{id:'o4-mini',label:'o4-mini — Raisonnement'}], modelKey:'openaiModel' },
      claude:   { label:'Claude',      icon:'🧠', tag:'PAYANT',  tagColor:'#10b981', desc:'Claude Sonnet 5.5, Haiku 5.5 et Opus 5.5 d\'Anthropic. Supporte la vision et les documents.', models:[{id:'claude-sonnet-5-5',label:'Claude Sonnet 5.5 — Équilibré'},{id:'claude-haiku-5-5',label:'Claude Haiku 5.5 — Rapide'},{id:'claude-opus-5-5',label:'Claude Opus 5.5 — Ultra'},{id:'claude-sonnet-4-6',label:'Claude Sonnet 4.6 — Stable'}], modelKey:'claudeModel' },
      qwen:     { label:'Local Privé', icon:'🖥️', tag:'LOCAL',   tagColor:'#f59e0b', desc:'Modèles WebGPU vérifiés (@mlc-ai/web-llm 0.2.87), 100 % privés et hors-ligne après téléchargement.', models:[{id:'Qwen3.5-4B-q4f16_1-MLC',label:'Qwen 3.5 4B — Recommandé · Raisonnement (~3.9 GB)'},{id:'Qwen3.5-2B-q4f16_1-MLC',label:'Qwen 3.5 2B — Équilibré · Raisonnement (~2.2 GB)'},{id:'Qwen3.5-0.8B-q4f16_1-MLC',label:'Qwen 3.5 0.8B — Ultra-rapide (~1.6 GB)'},{id:'Qwen3-8B-q4f16_1-MLC',label:'Qwen 3 8B — Puissant · Raisonnement (~5.7 GB)'},{id:'DeepSeek-R1-Distill-Qwen-1.5B-q4f16_1-MLC',label:'DeepSeek-R1 1.5B — Raisonnement léger (~1.6 GB)'},{id:'DeepSeek-R1-Distill-Qwen-7B-q4f16_1-MLC',label:'DeepSeek-R1 7B — Raisonnement avancé (~5.1 GB)'},{id:'Llama-3.2-3B-Instruct-q4f16_1-MLC',label:'Llama 3.2 3B — Rapide classique (~2.3 GB)'},{id:'Qwen2.5-Coder-3B-Instruct-q4f16_1-MLC',label:'Qwen 2.5 Coder 3B — Code (~2.5 GB)'}], modelKey:'qwenModel' },
      lmstudio: { label:'LM Studio',  icon:'💻', tag:'LOCAL',   tagColor:'#f59e0b', desc:'Serveur local via LM Studio. Nécessite LM Studio installé sur votre machine.', models:[], modelKey:'customModel' },
      ollama:   { label:'Ollama',      icon:'🦙', tag:'LOCAL',   tagColor:'#f59e0b', desc:'Serveur local Ollama. Complètement privé, fonctionne sans internet.', models:[], modelKey:'ollamaModel' }
    };
    var curDef = provDefs[cur] || provDefs.pollinations;
    var curModel = cfg[curDef.modelKey] || (curDef.models[0] && curDef.models[0].id) || '';

    function buildModelOpts(provKey, selModel) {
      var def = provDefs[provKey]; if (!def || !def.models.length) return '';
      return def.models.map(function(m){ return '<option value="'+m.id+'"'+(m.id===selModel?' selected':'')+'>'+m.label+'</option>'; }).join('');
    }

    function cardStyle(key) {
      var active = key === cur;
      return 'cursor:pointer;border-radius:14px;padding:16px 14px;border:2px solid '+(active?'var(--cyan)':'rgba(255,255,255,0.08)')+';background:'+(active?'rgba(0,220,220,0.07)':'rgba(255,255,255,0.02)')+';transition:all 0.2s;text-align:center;position:relative;';
    }
    function tagBadge(d) {
      return '<span style="font-size:0.55em;font-weight:700;letter-spacing:0.06em;background:'+d.tagColor+';color:#000;border-radius:4px;padding:2px 6px;position:absolute;top:10px;right:10px;">'+d.tag+'</span>';
    }
    var _imgGenOn = (cfg.mediaImageEnabled !== undefined) ? (cfg.mediaImageEnabled === true) : (cfg.mediaEnabled === true);
    var _audGenOn = cfg.mediaAudioEnabled === true;
    var _vidGenOn = cfg.mediaVideoEnabled === true;

    c.innerHTML =
      '<div class="settings-section">' +
      '<div class="settings-section-title">Intelligence Artificielle</div>' +

      /* Hidden input — lu par saveAISettings() */
      '<input type="hidden" id="sProvider" value="'+cur+'">' +

      /* === EVA IA [LOCAL] & EVA IA UNCENSORED [LOCAL] — PROCHAINEMENT === */
      '<div style="font-size:0.65em;color:#c084fc;letter-spacing:0.1em;text-transform:uppercase;margin-bottom:10px;font-weight:700;">⚡ Officiel Astral · Local</div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:20px;">' +

        /* EVA IA [LOCAL] — même charte exacte que Google Gemini / Pollinations */
        '<div id="aicard-eva" style="'+cardStyle('eva')+'" onclick="window._selectAIProv(\'eva\')">' +
          (cur==='eva' ? '<div class="aicard-check" style="position:absolute;top:10px;left:10px;color:var(--cyan);font-size:0.9em;">✓</div>' : '') +
          '<span style="font-size:0.52em;font-weight:800;letter-spacing:0.06em;background:linear-gradient(135deg,#a855f7,#6366f1);color:#fff;border-radius:4px;padding:2px 7px;position:absolute;top:10px;right:10px;">LOCAL</span>' +
          '<div style="margin-bottom:6px;display:flex;align-items:center;justify-content:center;height:32px;"><img src="/assets/images/eva-icon.png" alt="EVA IA" style="height:28px;width:28px;border-radius:7px;object-fit:contain;" onerror="this.style.display=\'none\'"></div>' +
          '<div style="font-weight:700;font-size:0.86em;margin-bottom:4px;color:var(--text);">EVA IA</div>' +
          '<div style="font-size:0.65em;color:var(--text-muted);line-height:1.45;">Lyria 1 (E2B) · Vega 1 (E4B)<br><span style="color:#fbbf24;font-weight:600;">Prochainement</span></div>' +
        '</div>' +

        /* EVA IA Uncensored [LOCAL] — même charte sobre & cohérente, accent rouge propre */
        '<div id="aicard-eva-uncensored" style="cursor:pointer;border-radius:14px;padding:16px 14px;border:2px solid '+(cur==='eva-uncensored'?'#ef4444':'rgba(255,255,255,0.08)')+';background:'+(cur==='eva-uncensored'?'rgba(239,68,68,0.09)':'rgba(255,255,255,0.02)')+';transition:all 0.2s;text-align:center;position:relative;" onclick="window._selectAIProv(\'eva-uncensored\')">' +
          (cur==='eva-uncensored' ? '<div class="aicard-check" style="position:absolute;top:10px;left:10px;color:#f87171;font-size:0.9em;">✓</div>' : '') +
          '<span style="font-size:0.52em;font-weight:800;letter-spacing:0.06em;background:#dc2626;color:#fff;border-radius:4px;padding:2px 7px;position:absolute;top:10px;right:10px;">LOCAL</span>' +
          '<div style="margin-bottom:6px;display:flex;align-items:center;justify-content:center;height:32px;">' +
            '<span style="display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:8px;border:1px solid rgba(239,68,68,0.45);background:rgba(239,68,68,0.08);">' +
              '<img src="/assets/images/eva-icon.png" alt="EVA IA Uncensored" style="height:22px;width:22px;border-radius:5px;object-fit:contain;" onerror="this.style.display=\'none\'">' +
            '</span>' +
          '</div>' +
          '<div style="font-weight:700;font-size:0.86em;margin-bottom:4px;color:var(--text);">EVA IA <span style="color:#f87171;">Uncensored</span></div>' +
          '<div style="font-size:0.65em;color:var(--text-muted);line-height:1.45;">Sans filtre · Lyria 1 / Vega 1<br><span style="color:#fca5a5;font-weight:600;">Non censuré</span> · <span style="color:#fbbf24;font-weight:600;">Prochainement</span></div>' +
        '</div>' +

      '</div>' +

      /* === RECOMMANDÉS === */
      '<div style="font-size:0.65em;color:var(--text-muted);letter-spacing:0.1em;text-transform:uppercase;margin-bottom:10px;">⭐ Recommandés</div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:12px;margin-bottom:20px;">' +

      /* Google Gemini — RECOMMANDÉ EN PREMIER */
      '<div id="aicard-gemini" style="'+cardStyle('gemini')+'" onclick="window._selectAIProv(\'gemini\')">' +
        (cur==='gemini' ? '<div class="aicard-check" style="position:absolute;top:10px;left:10px;color:var(--cyan);font-size:0.9em;">✓</div>' : '') +
        '<span style="font-size:0.5em;font-weight:800;letter-spacing:0.05em;background:linear-gradient(135deg,#38bdf8,#6366f1);color:#fff;border-radius:4px;padding:2px 7px;position:absolute;top:10px;right:10px;">RECOMMANDÉ</span>' +
        '<div style="margin-bottom:6px;display:flex;align-items:center;justify-content:center;height:32px;">'+_brandIcon('gemini')+'</div>' +
        '<div style="font-weight:700;font-size:0.85em;margin-bottom:4px;">Google Gemini</div>' +
        '<div style="font-size:0.65em;color:var(--text-muted);line-height:1.4;">Live Audio &amp; Caméra<br>Photos · Docs · Clé AI Studio</div>' +
      '</div>' +

      /* Pollinations card — gratuit sans clé */
      '<div id="aicard-pollinations" style="'+cardStyle('pollinations')+'" onclick="window._selectAIProv(\'pollinations\')">' +
        (cur==='pollinations' ? '<div class="aicard-check" style="position:absolute;top:10px;left:10px;color:var(--cyan);font-size:0.9em;">✓</div>' : '') +
        '<span style="font-size:0.52em;font-weight:800;letter-spacing:0.05em;background:linear-gradient(135deg,#22c55e,#16a34a);color:#fff;border-radius:4px;padding:2px 7px;position:absolute;top:10px;right:10px;">SANS CLÉ</span>' +
        '<div style="margin-bottom:6px;display:flex;align-items:center;justify-content:center;height:32px;">'+_brandIcon('pollinations')+'</div>' +
        '<div style="font-weight:700;font-size:0.85em;margin-bottom:4px;">Pollinations</div>' +
        '<div style="font-size:0.65em;color:var(--text-muted);line-height:1.4;">Sans compte ni clé<br>Gratuit · Texte &amp; Docs</div>' +
      '</div>' +
      '</div>' +

      /* === AUTRES FOURNISSEURS === */
      '<div style="font-size:0.65em;color:var(--text-muted);letter-spacing:0.1em;text-transform:uppercase;margin-bottom:10px;">Autres fournisseurs</div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:10px;margin-bottom:20px;">' +

      '<div id="aicard-puter" style="'+cardStyle('puter')+'" onclick="window._selectAIProv(\'puter\')">' +
        (cur==='puter' ? '<div class="aicard-check" style="position:absolute;top:10px;left:10px;color:var(--cyan);font-size:0.9em;">✓</div>' : '') + tagBadge(provDefs.puter) +
        '<div style="margin-bottom:6px;display:flex;align-items:center;justify-content:center;height:28px;">'+_brandIcon('puter')+'</div>' +
        '<div style="font-weight:700;font-size:0.8em;margin-bottom:3px;">Puter Cloud</div>' +
        '<div style="font-size:0.64em;color:var(--text-muted);">GPT-4o · Quota limité<br>Compte Puter requis</div>' +
      '</div>' +

      '<div id="aicard-qwen" style="'+cardStyle('qwen')+'" onclick="window._selectAIProv(\'qwen\')">' +
        (cur==='qwen' ? '<div class="aicard-check" style="position:absolute;top:10px;left:10px;color:var(--cyan);font-size:0.9em;">✓</div>' : '') + tagBadge(provDefs.qwen) +
        '<div style="margin-bottom:6px;display:flex;align-items:center;justify-content:center;height:28px;">'+_brandIcon('qwen')+'</div>' +
        '<div style="font-weight:700;font-size:0.8em;margin-bottom:3px;">LocalAI Privé</div>' +
        '<div style="font-size:0.64em;color:var(--text-muted);">Offline WebGPU<br>Texte &amp; Documents</div>' +
      '</div>' +

      '<div id="aicard-openai" style="'+cardStyle('openai')+'" onclick="window._selectAIProv(\'openai\')">' +
        (cur==='openai' ? '<div class="aicard-check" style="position:absolute;top:10px;left:10px;color:var(--cyan);font-size:0.9em;">✓</div>' : '') + tagBadge(provDefs.openai) +
        '<div style="margin-bottom:6px;display:flex;align-items:center;justify-content:center;height:28px;">'+_brandIcon('openai')+'</div>' +
        '<div style="font-weight:700;font-size:0.8em;margin-bottom:3px;">OpenAI</div>' +
        '<div style="font-size:0.64em;color:var(--text-muted);">GPT-4o · Photos &amp; Docs<br>Clé API requise</div>' +
      '</div>' +

      '<div id="aicard-claude" style="'+cardStyle('claude')+'" onclick="window._selectAIProv(\'claude\')">' +
        (cur==='claude' ? '<div class="aicard-check" style="position:absolute;top:10px;left:10px;color:var(--cyan);font-size:0.9em;">✓</div>' : '') + tagBadge(provDefs.claude) +
        '<div style="margin-bottom:6px;display:flex;align-items:center;justify-content:center;height:28px;">'+_brandIcon('claude')+'</div>' +
        '<div style="font-weight:700;font-size:0.8em;margin-bottom:3px;">Claude</div>' +
        '<div style="font-size:0.64em;color:var(--text-muted);">Anthropic · Photos &amp; Docs<br>Clé API requise</div>' +
      '</div>' +

      '<div id="aicard-lmstudio" style="'+cardStyle('lmstudio')+'" onclick="window._selectAIProv(\'lmstudio\')">' +
        (cur==='lmstudio' ? '<div class="aicard-check" style="position:absolute;top:10px;left:10px;color:var(--cyan);font-size:0.9em;">✓</div>' : '') + tagBadge(provDefs.lmstudio) +
        '<div style="margin-bottom:6px;display:flex;align-items:center;justify-content:center;height:28px;">'+_brandIcon('lmstudio')+'</div>' +
        '<div style="font-weight:700;font-size:0.8em;margin-bottom:3px;">LM Studio</div>' +
        '<div style="font-size:0.64em;color:var(--text-muted);">Local · Serveur perso<br>LM Studio requis</div>' +
      '</div>' +

      '<div id="aicard-ollama" style="'+cardStyle('ollama')+'" onclick="window._selectAIProv(\'ollama\')">' +
        (cur==='ollama' ? '<div class="aicard-check" style="position:absolute;top:10px;left:10px;color:var(--cyan);font-size:0.9em;">✓</div>' : '') + tagBadge(provDefs.ollama) +
        '<div style="margin-bottom:6px;display:flex;align-items:center;justify-content:center;height:28px;">'+_brandIcon('ollama')+'</div>' +
        '<div style="font-weight:700;font-size:0.8em;margin-bottom:3px;">Ollama</div>' +
        '<div style="font-size:0.64em;color:var(--text-muted);">Local · 100% privé<br>Ollama requis</div>' +
      '</div>' +
      '</div>' +

      /* === AVERTISSEMENT QWEN === */
      '<div id="qwenWarningBox" style="'+(cur==='qwen'?'':'display:none;')+'background:rgba(245,158,11,0.1);border:1px solid rgba(245,158,11,0.4);border-radius:10px;padding:10px 14px;margin-bottom:16px;font-size:0.72em;color:#fbbf24;line-height:1.5;">' +
        '⚠️ <strong>Mode local WebGPU (@mlc-ai/web-llm 0.2.87)</strong> — Les modèles Qwen 3.5 / 3 et DeepSeek-R1 sont vérifiés et compatibles raisonnement (<code>&lt;think&gt;</code>). Préférez <strong>Qwen 3.5 4B</strong> (recommandé) ou <strong>Qwen 3.5 2B</strong>.<br>' +
        '<span style="color:#fde68a;">Ces modèles tiers s\'exécutent localement sous votre responsabilité : Astral Technologie n\'est pas responsable du contenu généré.</span>' +
      '</div>' +

      /* === CONFIG DYNAMIQUE === */
      '<div id="aiDynConfig">' +

      /* EVA IA config — suite locale standard (Prochainement) */
      '<div id="apiKeyFieldEva" style="'+(cur==='eva'?'':'display:none')+'">' +
        '<div style="background:rgba(168,85,247,0.08);border:1px solid rgba(168,85,247,0.35);border-radius:12px;padding:13px 15px;margin-bottom:12px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">' +
            '<div style="font-size:0.78em;font-weight:700;color:#c084fc;font-family:Orbitron,monospace;letter-spacing:0.04em;">⚡ EVA IA — LOCAL</div>' +
            '<span style="font-size:0.62em;font-weight:800;padding:2px 8px;border-radius:999px;background:rgba(245,158,11,0.16);border:1px solid rgba(245,158,11,0.4);color:#fbbf24;">PROCHAINEMENT</span>' +
          '</div>' +
          '<div style="font-size:0.72em;color:#e2d4f8;line-height:1.6;">100 % local · 100 % privé · Format <strong>GGUF Q4_K_M</strong>.<br>Gamme <strong>EVA Origin v1</strong> prête : <code>EVA Lyria 1 (E2B)</code> et <code>EVA Vega 1 (E4B)</code> seront disponibles après validation finale.</div>' +
        '</div>' +
      '</div>' +

      /* EVA IA Uncensored config — avertissement légal explicite + Prochainement */
      '<div id="apiKeyFieldEvaUncensored" style="'+(cur==='eva-uncensored'?'':'display:none')+'">' +
        '<div style="background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.52);border-radius:12px;padding:13px 15px;margin-bottom:12px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">' +
            '<div style="font-size:0.78em;font-weight:800;color:#f87171;font-family:Orbitron,monospace;letter-spacing:0.04em;">⚠ EVA IA UNCENSORED — LOCAL</div>' +
            '<span style="font-size:0.62em;font-weight:800;padding:2px 8px;border-radius:999px;background:rgba(245,158,11,0.16);border:1px solid rgba(245,158,11,0.4);color:#fbbf24;">PROCHAINEMENT</span>' +
          '</div>' +
          '<div style="font-size:0.72em;color:#fecaca;line-height:1.6;"><strong>Modèles NON CENSURÉS (sans filtre)</strong> exécutés 100 % en local : <code>EVA Lyria 1 Uncensored (E2B)</code> et <code>EVA Vega 1 Uncensored (E4B)</code>.<br><strong>Exclusion de responsabilité :</strong> Astral Technologie n\'est pas responsable des réponses générées. Seul l\'utilisateur est responsable du contenu qu\'il génère — nous ne faisons que mettre à disposition un outil. Un bandeau rouge permanent restera affiché dans le chat.</div>' +
        '</div>' +
      '</div>' +

      /* Puter connect */
      '<div id="puterConnectField" style="'+(cur==='puter'?'':'display:none')+'">'+
        '<div class="puter-connect-block" id="puterConnectBlock">' +
          '<div id="puterConnectStatus" style="font-size:0.78em;color:var(--text-muted);margin-bottom:10px">Vérification du statut Puter...</div>' +
          '<div id="puterConnectButtons"></div>' +
        '</div>' +
      '</div>' +

      /* Modèle sélectionnable */
      '<div class="form-field" id="sModelField" style="'+(curDef.models.length?'':'display:none')+'"><label class="form-label">Modèle</label>' +
        '<select class="form-select" id="sModel" onchange="if(window._refreshAICapsBadge)window._refreshAICapsBadge();if(window._refreshReasoningControls)window._refreshReasoningControls();">'+buildModelOpts(cur,curModel)+'</select>' +
        '<div style="font-size:0.66em;color:var(--text-muted);margin-top:4px">Le modèle peut aussi être changé directement dans la barre de chat.</div>' +
      '</div>' +
      '<div id="aiModelCapsHint" style="display:flex;flex-wrap:wrap;gap:6px;margin:-4px 0 12px;"></div>' +

      /* === RAISONNEMENT & EFFORT (essentiels uniquement, adapté au modèle) === */
      '<div id="aiReasoningBox" style="background:var(--surface2);border:1px solid var(--border);border-radius:12px;padding:13px 14px;margin:0 0 14px;">' +
        '<input type="hidden" id="sReasoningEffort" value="'+esc(cfg.reasoningEffort||'high')+'">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">' +
          '<div>' +
            '<div style="font-size:0.74em;font-weight:700;color:#bae6fd;letter-spacing:0.05em;text-transform:uppercase;">Mode raisonnement</div>' +
            '<div id="aiReasoningStatus" style="font-size:0.68em;color:var(--text-muted);margin-top:2px;">Analyse la capacité du modèle sélectionné…</div>' +
          '</div>' +
          '<label class="eva-switch" id="sReasoningSwitchWrap"><input type="checkbox" id="sReasoningEnabled"'+((cfg.reasoningEnabled!==false)?' checked':'')+' onchange="if(window._refreshReasoningControls)window._refreshReasoningControls();"><span class="eva-switch-track"></span></label>' +
        '</div>' +
        '<div style="margin-top:11px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.06);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">' +
          '<div>' +
            '<div style="font-size:0.71em;font-weight:600;color:var(--text);">Effort de raisonnement</div>' +
            '<div id="aiEffortStatus" style="font-size:0.66em;color:var(--text-muted);">Par défaut : Élevé</div>' +
          '</div>' +
          '<div id="aiEffortSeg" style="display:inline-flex;gap:4px;background:rgba(255,255,255,0.04);border:1px solid var(--border);border-radius:9px;padding:3px;">' +
            '<button type="button" class="eva-effort-btn" data-effort="low" onclick="window._setReasoningEffort(\'low\')">Faible</button>' +
            '<button type="button" class="eva-effort-btn" data-effort="medium" onclick="window._setReasoningEffort(\'medium\')">Moyen</button>' +
            '<button type="button" class="eva-effort-btn" data-effort="high" onclick="window._setReasoningEffort(\'high\')">Élevé</button>' +
          '</div>' +
        '</div>' +
      '</div>' +

      /* Google Gemini key + Assistant 1 clic */
      '<div class="form-field" id="apiKeyFieldGemini" style="'+(cur==='gemini'?'':'display:none')+'">' +
        '<div style="background:rgba(56,189,248,0.07);border:1px solid rgba(56,189,248,0.28);border-radius:12px;padding:12px 14px;margin-bottom:10px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:8px;">' +
            '<div style="font-size:0.78em;font-weight:700;color:#7dd3fc;">💎 Configuration rapide &amp; gratuite (1 clic)</div>' +
            '<button type="button" class="btn btn-primary" style="padding:6px 12px;font-size:0.74em;" onclick="var u=\'https://aistudio.google.com/apikey\';if(window.eva&&window.eva.shell&&window.eva.shell.openExternal){window.eva.shell.openExternal(u);}else{window.open(u,\'_blank\',\'noopener\');}">🔑 Obtenir ma clé gratuite</button>' +
          '</div>' +
          '<div style="font-size:0.69em;color:var(--text-muted);line-height:1.55;">' +
            '<strong>1.</strong> Cliquez sur <em>Obtenir ma clé gratuite</em> (Google AI Studio)<br>' +
            '<strong>2.</strong> Cliquez sur <strong>Create API key</strong> puis copiez la clé<br>' +
            '<strong>3.</strong> Collez la clé ci-dessous et cliquez sur <strong>Tester</strong>' +
          '</div>' +
        '</div>' +
        '<label class="form-label">Clé API Google Gemini</label>' +
        '<div style="display:flex;gap:8px;align-items:center;">' +
          '<input type="password" class="form-input" id="sApiKeyGemini" name="eva_gemini_key" autocomplete="new-password" placeholder="AIza..." value="'+esc(cfg.geminiApiKey||'')+'" style="flex:1">' +
          '<button type="button" class="btn btn-secondary" id="testGeminiKeyBtn" onclick="window._testGeminiKeyUI()" style="white-space:nowrap;padding:8px 12px;font-size:0.76em;">✓ Tester</button>' +
        '</div>' +
        '<div id="geminiKeyTestMsg" style="font-size:0.69em;margin-top:5px;min-height:16px;"></div>' +
      '</div>' +

      /* OpenAI key */
      '<div class="form-field" id="apiKeyFieldOpenAI" style="'+(cur==='openai'?'':'display:none')+'">' +
        '<label class="form-label">Clé API OpenAI</label>' +
        '<input type="password" class="form-input" id="sApiKeyOpenAI" placeholder="sk-..." value="'+esc(cfg.openaiApiKey||'')+'">' +
        '<div style="font-size:0.66em;color:var(--text-muted);margin-top:4px">Disponible sur <strong>platform.openai.com</strong> · Service payant à l\'usage</div>' +
      '</div>' +

      /* Claude key */
      '<div class="form-field" id="apiKeyFieldClaude" style="'+(cur==='claude'?'':'display:none')+'">' +
        '<label class="form-label">Clé API Anthropic (Claude)</label>' +
        '<input type="password" class="form-input" id="sApiKeyClaude" placeholder="sk-ant-..." value="'+esc(cfg.claudeApiKey||'')+'">' +
        '<div style="font-size:0.66em;color:var(--text-muted);margin-top:4px">Disponible sur <strong>console.anthropic.com</strong> · Service payant à l\'usage</div>' +
      '</div>' +

      /* LM Studio */
      '<div class="form-field" id="apiKeyFieldLMStudio" style="'+(cur==='lmstudio'?'':'display:none')+'">' +
        '<label class="form-label">URL LM Studio</label>' +
        '<input type="text" class="form-input" id="sLMStudioURL" placeholder="http://localhost:1234" value="'+esc(cfg.lmstudioUrl||'http://localhost:1234')+'">' +
        '<div style="margin-top:8px;padding:8px 10px;border-radius:8px;background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.32);font-size:0.68em;color:#fde68a;line-height:1.45;">Vous faites tourner vos propres modèles locaux : <strong>Astral Technologie n\'est pas responsable</strong> des réponses ou du contenu généré.</div>' +
      '</div>' +

      /* Ollama */
      '<div class="form-field" id="apiKeyFieldOllama" style="'+(cur==='ollama'?'':'display:none')+'">' +
        '<label class="form-label">URL Ollama</label>' +
        '<input type="text" class="form-input" id="sOllamaURL" placeholder="http://localhost:11434" value="'+esc(cfg.ollamaUrl||'http://localhost:11434')+'">' +
        '<label class="form-label" style="margin-top:8px">Modèle Ollama</label>' +
        '<input type="text" class="form-input" id="sOllamaModel" placeholder="ex: qwen3:4b, deepseek-r1:7b, llama3.2..." value="'+esc(cfg.ollamaModel||'')+'" oninput="if(window._refreshReasoningControls)window._refreshReasoningControls(\'ollama\');">' +
        '<div style="margin-top:8px;padding:8px 10px;border-radius:8px;background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.32);font-size:0.68em;color:#fde68a;line-height:1.45;">Vous faites tourner vos propres modèles locaux : <strong>Astral Technologie n\'est pas responsable</strong> des réponses ou du contenu généré.</div>' +
      '</div>' +
      '</div>' + /* fin aiDynConfig */

      /* === 1. GÉNÉRATION IMAGE === */
      '<div style="background:var(--surface2);border:1px solid var(--border);border-radius:12px;padding:14px;margin:14px 0 10px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">' +
          '<div style="font-size:0.72em;font-weight:700;color:#f9a8d4;letter-spacing:0.06em;text-transform:uppercase;">🎨 Génération Image</div>' +
          '<label class="eva-switch"><input type="checkbox" id="sMediaImageEnabled" '+(_imgGenOn?'checked':'')+'><span class="eva-switch-track"></span></label>' +
        '</div>' +
        '<div style="font-size:0.7em;color:var(--text-muted);margin-bottom:10px;line-height:1.45;">Désactivée par défaut. Si coupée, E.V.A sait qu\'elle ne peut pas créer d\'images.</div>' +
        '<div class="form-field" style="margin-bottom:8px;"><label class="form-label">Modèle de génération d\'image</label>' +
          '<select class="form-select" id="sMediaImageProvider" onchange="if(window._syncMediaKeyFields)window._syncMediaKeyFields();">' +
            '<option value="pollinations-flux"'+((cfg.mediaImageProvider||'pollinations-flux')==='pollinations-flux'?' selected':'')+'>Pollinations Flux / Sana (Gratuit sans clé)</option>' +
            '<option value="ai-horde"'+(cfg.mediaImageProvider==='ai-horde'?' selected':'')+'>AI Horde / Stable Diffusion (Gratuit sans clé)</option>' +
            '<option value="pollinations-zimage"'+(cfg.mediaImageProvider==='pollinations-zimage'?' selected':'')+'>Pollinations Z-Image Turbo (Clé Pollinations recommandée)</option>' +
            '<option value="puter-image"'+(cfg.mediaImageProvider==='puter-image'?' selected':'')+'>Puter Image (Compte Puter connecté)</option>' +
            '<option value="gemini-imagen"'+(cfg.mediaImageProvider==='gemini-imagen'?' selected':'')+'>Google Gemini 3.1 / 2.5 Image &amp; Imagen (Clé Gemini)</option>' +
            '<option value="openai-image"'+(cfg.mediaImageProvider==='openai-image'?' selected':'')+'>OpenAI GPT-Image-1 / DALL-E 3 (Clé OpenAI)</option>' +
            '<option value="huggingface-flux"'+(cfg.mediaImageProvider==='huggingface-flux'?' selected':'')+'>Hugging Face FLUX.1 (Token hf_...)</option>' +
          '</select>' +
        '</div>' +
      '</div>' +

      /* === 2. GÉNÉRATION AUDIO === */
      '<div style="background:var(--surface2);border:1px solid var(--border);border-radius:12px;padding:14px;margin:10px 0;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">' +
          '<div style="font-size:0.72em;font-weight:700;color:#67e8f9;letter-spacing:0.06em;text-transform:uppercase;">🎵 Génération Audio &amp; Musique</div>' +
          '<label class="eva-switch"><input type="checkbox" id="sMediaAudioEnabled" '+(_audGenOn?'checked':'')+'><span class="eva-switch-track"></span></label>' +
        '</div>' +
        '<div style="font-size:0.7em;color:var(--text-muted);margin-bottom:10px;line-height:1.45;">Parole HD gratuite sans clé, ou génération musicale/SFX avec clé dédiée.</div>' +
        '<div class="form-field" style="margin-bottom:0;"><label class="form-label">Modèle de génération audio</label>' +
          '<select class="form-select" id="sMediaAudioProvider" onchange="if(window._syncMediaKeyFields)window._syncMediaKeyFields();">' +
            '<option value="eva-edge-audio"'+((!cfg.mediaAudioProvider||cfg.mediaAudioProvider==='eva-edge-audio')?' selected':'')+'>Parole HD E.V.A (100% Gratuit sans clé)</option>' +
            '<option value="puter-audio"'+(cfg.mediaAudioProvider==='puter-audio'?' selected':'')+'>Puter Speech (Compte Puter connecté)</option>' +
            '<option value="pollinations-music"'+(cfg.mediaAudioProvider==='pollinations-music'?' selected':'')+'>Musique ElevenLabs v2 (Clé Pollinations)</option>' +
            '<option value="pollinations-lyria"'+(cfg.mediaAudioProvider==='pollinations-lyria'?' selected':'')+'>Musique Google Lyria 3 (Clé Pollinations)</option>' +
            '<option value="pollinations-audio"'+(cfg.mediaAudioProvider==='pollinations-audio'?' selected':'')+'>Pollinations OpenAI TTS-1 (Clé Pollinations)</option>' +
            '<option value="huggingface-music"'+(cfg.mediaAudioProvider==='huggingface-music'?' selected':'')+'>Hugging Face MusicGen (Token hf_...)</option>' +
            '<option value="gemini-audio"'+(cfg.mediaAudioProvider==='gemini-audio'?' selected':'')+'>Google Gemini 2.5 Audio (Clé Gemini)</option>' +
            '<option value="openai-audio"'+(cfg.mediaAudioProvider==='openai-audio'?' selected':'')+'>OpenAI TTS-1 HD (Clé OpenAI)</option>' +
            '<option value="elevenlabs-audio"'+(cfg.mediaAudioProvider==='elevenlabs-audio'?' selected':'')+'>ElevenLabs Sound Effects (Clé ElevenLabs)</option>' +
          '</select>' +
        '</div>' +
      '</div>' +

      /* === 3. GÉNÉRATION VIDÉO === */
      '<div style="background:var(--surface2);border:1px solid var(--border);border-radius:12px;padding:14px;margin:10px 0 14px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">' +
          '<div style="font-size:0.72em;font-weight:700;color:#c4b5fd;letter-spacing:0.06em;text-transform:uppercase;">🎬 Génération Vidéo</div>' +
          '<label class="eva-switch"><input type="checkbox" id="sMediaVideoEnabled" '+(_vidGenOn?'checked':'')+'><span class="eva-switch-track"></span></label>' +
        '</div>' +
        '<div style="font-size:0.7em;color:var(--text-muted);margin-bottom:10px;line-height:1.45;">Désactivée par défaut. Tous les générateurs vidéo actuels nécessitent un compte/clé API.</div>' +
        '<div class="form-field" style="margin-bottom:8px;"><label class="form-label">Modèle de génération vidéo</label>' +
          '<select class="form-select" id="sMediaVideoProvider" onchange="if(window._syncMediaKeyFields)window._syncMediaKeyFields();">' +
            '<option value="pollinations-seedance"'+((!cfg.mediaVideoProvider||cfg.mediaVideoProvider==='pollinations-seedance'||cfg.mediaVideoProvider==='pollinations-veo')?' selected':'')+'>Seedance 2.0 (Clé Pollinations · enter.pollinations.ai)</option>' +
            '<option value="pollinations-wan"'+(cfg.mediaVideoProvider==='pollinations-wan'?' selected':'')+'>Wan 2.7 Vidéo (Clé Pollinations)</option>' +
            '<option value="pollinations-pvideo"'+(cfg.mediaVideoProvider==='pollinations-pvideo'?' selected':'')+'>Pruna Video (Clé Pollinations)</option>' +
            '<option value="pollinations-grok"'+(cfg.mediaVideoProvider==='pollinations-grok'?' selected':'')+'>Grok Imagine Video (Clé Pollinations)</option>' +
            '<option value="puter-video"'+(cfg.mediaVideoProvider==='puter-video'?' selected':'')+'>Puter Wan 2.7 Vidéo (Compte Puter connecté)</option>' +
            '<option value="gemini-veo"'+(cfg.mediaVideoProvider==='gemini-veo'?' selected':'')+'>Google Veo 3 / 2 (Clé Gemini facturée)</option>' +
            '<option value="openai-sora"'+(cfg.mediaVideoProvider==='openai-sora'?' selected':'')+'>OpenAI Sora 2 (Clé OpenAI)</option>' +
            '<option value="huggingface-wan"'+(cfg.mediaVideoProvider==='huggingface-wan'?' selected':'')+'>Wan 2.1 T2V 14B (Token Hugging Face hf_...)</option>' +
          '</select>' +
        '</div>' +
        '<div class="form-field" id="apiKeyFieldPollinations" style="margin-bottom:8px;'+((cur==='pollinations'||(cfg.mediaImageProvider==='pollinations-zimage')||/^pollinations-/.test(cfg.mediaAudioProvider||'')||/^pollinations-/.test(cfg.mediaVideoProvider||'seedance'))?'':'display:none')+'">' +
          '<label class="form-label" style="display:flex;justify-content:space-between;align-items:center;"><span>Clé API Pollinations (Image HD / Musique / Vidéo)</span><a href="https://enter.pollinations.ai/keys" target="_blank" rel="noopener" style="font-size:0.85em;color:var(--cyan);text-decoration:underline;">Obtenir une clé</a></label>' +
          '<input type="password" class="form-input" id="sApiKeyPollinations" placeholder="pk_... ou sk_..." value="'+esc(cfg.pollinationsApiKey||'')+'">' +
        '</div>' +
        '<div class="form-field" id="apiKeyFieldHf" style="margin-bottom:0;'+(cfg.mediaImageProvider==='huggingface-flux'||cfg.mediaAudioProvider==='huggingface-music'||cfg.mediaVideoProvider==='huggingface-wan'?'':'display:none')+'">' +
          '<label class="form-label">Token Hugging Face (FLUX / MusicGen / Wan)</label>' +
          '<input type="password" class="form-input" id="sApiKeyHf" placeholder="hf_..." value="'+esc(cfg.hfApiKey||'')+'">' +
        '</div>' +
      '</div>' +

      '</div>' + /* fin settings-section */
      '<div style="display:flex;gap:8px"><button class="btn btn-primary" id="applyAIBtn" onclick="saveAISettings()">Appliquer</button></div>';

    setTimeout(function() {
      window._syncMediaKeyFields = function() {
        var imgSel = document.getElementById('sMediaImageProvider');
        var audSel = document.getElementById('sMediaAudioProvider');
        var vidSel = document.getElementById('sMediaVideoProvider');
        var pCur = (document.getElementById('sProvider') && document.getElementById('sProvider').value) || cur;
        var hf = document.getElementById('apiKeyFieldHf');
        if (hf) {
          var showHf = (imgSel && imgSel.value === 'huggingface-flux') || (audSel && audSel.value === 'huggingface-music') || (vidSel && vidSel.value === 'huggingface-wan');
          hf.style.display = showHf ? '' : 'none';
        }
        var pol = document.getElementById('apiKeyFieldPollinations');
        if (pol) {
          var showPol = (pCur === 'pollinations') || (imgSel && imgSel.value === 'pollinations-zimage') || (audSel && /^pollinations-/.test(audSel.value)) || (vidSel && /^pollinations-/.test(vidSel.value));
          pol.style.display = showPol ? '' : 'none';
        }
      };

      window._selectAIProv = function(v) {
        /* Mettre à jour le hidden input */
        var hi = document.getElementById('sProvider'); if(hi) hi.value = v;

        /* Mettre à jour l'apparence des cartes */
        ['eva','eva-uncensored','puter','pollinations','gemini','openai','claude','qwen','lmstudio','ollama'].forEach(function(k) {
          var card = document.getElementById('aicard-'+k);
          if (!card) return;
          var active = k === v;
          if (k === 'eva-uncensored') {
            card.style.border = '2px solid '+(active?'#ef4444':'rgba(255,255,255,0.08)');
            card.style.background = active?'rgba(239,68,68,0.09)':'rgba(255,255,255,0.02)';
          } else {
            card.style.border = '2px solid '+(active?'var(--cyan)':'rgba(255,255,255,0.08)');
            card.style.background = active?'rgba(0,220,220,0.07)':'rgba(255,255,255,0.02)';
          }
          /* check mark */
          var existing = card.querySelector('.aicard-check');
          if (active && !existing) {
            var chk = document.createElement('div');
            chk.className = 'aicard-check';
            chk.style.cssText = 'position:absolute;top:10px;left:10px;color:'+(k==='eva-uncensored'?'#f87171':'var(--cyan)')+';font-size:0.9em;';
            chk.textContent = '✓';
            card.appendChild(chk);
          } else if (!active && existing) {
            existing.remove();
          }
        });

        /* Avertissement Qwen */
        var warn = document.getElementById('qwenWarningBox');
        if (warn) warn.style.display = v==='qwen' ? '' : 'none';

        /* Champs API/URL */
        ['Eva','EvaUncensored','Gemini','OpenAI','Claude','LMStudio','Ollama'].forEach(function(x){
          var f = document.getElementById('apiKeyField'+x); if(f) f.style.display='none';
        });
        var puterF = document.getElementById('puterConnectField');
        if (puterF) puterF.style.display = v==='puter' ? '' : 'none';
        var apiShow = {eva:'Eva','eva-uncensored':'EvaUncensored',gemini:'Gemini',openai:'OpenAI',claude:'Claude',lmstudio:'LMStudio',ollama:'Ollama'}[v];
        if (apiShow) { var f=document.getElementById('apiKeyField'+apiShow); if(f) f.style.display=''; }

        /* Modèles */
        var modelField = document.getElementById('sModelField');
        var modelSel = document.getElementById('sModel');
        var def = provDefs[v] || {};
        if (def.models && def.models.length) {
          var selModel = cfg[def.modelKey] || (def.models[0] && def.models[0].id) || '';
          if (modelSel) modelSel.innerHTML = def.models.map(function(m){ return '<option value="'+m.id+'"'+(m.id===selModel?' selected':'')+'>'+m.label+'</option>'; }).join('');
          if (modelField) modelField.style.display = '';
        } else {
          if (modelField) modelField.style.display = 'none';
        }
        if (v==='puter') refreshPuterStatusUI();
        if (window._syncMediaKeyFields) window._syncMediaKeyFields();
        if (window._refreshAICapsBadge) window._refreshAICapsBadge(v);
        if (window._refreshReasoningControls) window._refreshReasoningControls(v);
      };

      window._setReasoningEffort = function(eff) {
        var inp = document.getElementById('sReasoningEffort');
        if (inp) inp.value = eff;
        if (window._refreshReasoningControls) window._refreshReasoningControls();
      };

      window._refreshReasoningControls = function(provOverride) {
        var pv = provOverride || (document.getElementById('sProvider') && document.getElementById('sProvider').value) || cur;
        var ms = document.getElementById('sModel');
        var md = (pv === 'ollama')
          ? ((document.getElementById('sOllamaModel') && document.getElementById('sOllamaModel').value) || cfg.ollamaModel || '')
          : ((ms && ms.value) || '');
        var caps = (window.EVAProviders && typeof window.EVAProviders.getReasoningCapabilities === 'function')
          ? window.EVAProviders.getReasoningCapabilities(pv, md)
          : { supportsToggle: false, forcedEnabled: false, defaultEnabled: false, supportsEffort: false, defaultEffort: 'high', note: 'Mode par défaut.' };

        var cb = document.getElementById('sReasoningEnabled');
        var swWrap = document.getElementById('sReasoningSwitchWrap');
        var stEl = document.getElementById('aiReasoningStatus');
        var efEl = document.getElementById('aiEffortStatus');
        var efInp = document.getElementById('sReasoningEffort');
        var seg = document.getElementById('aiEffortSeg');

        var effectiveOn = false;
        if (cb) {
          if (caps.forcedEnabled) {
            cb.checked = true;
            cb.disabled = true;
            if (swWrap) swWrap.style.opacity = '0.62';
            effectiveOn = true;
          } else if (!caps.supportsToggle) {
            cb.checked = false;
            cb.disabled = true;
            if (swWrap) swWrap.style.opacity = '0.45';
            effectiveOn = false;
          } else {
            cb.disabled = false;
            if (swWrap) swWrap.style.opacity = '1';
            effectiveOn = !!cb.checked;
          }
        }
        if (stEl) {
          if (caps.forcedEnabled) {
            stEl.innerHTML = '<span style="color:#38bdf8;font-weight:600;">Activé par défaut (obligatoire)</span> · ' + esc(caps.note || '');
          } else if (!caps.supportsToggle) {
            stEl.innerHTML = '<span style="color:var(--text-dim);">Désactivé (non disponible sur ce modèle)</span> · ' + esc(caps.note || '');
          } else {
            stEl.textContent = (effectiveOn ? 'Activé' : 'Désactivé') + ' · ' + (caps.note || '');
          }
        }

        var effVal = (efInp && efInp.value) || 'high';
        if (['low','medium','high'].indexOf(effVal) === -1) effVal = 'high';
        var effortEnabled = !!(caps.supportsEffort && effectiveOn);
        var effLabels = { low: 'Faible', medium: 'Moyen', high: 'Élevé' };
        if (efEl) {
          if (!caps.supportsEffort || !effectiveOn) {
            efEl.textContent = 'Mode par défaut' + (!caps.supportsEffort ? ' (non réglable sur ce modèle)' : ' (raisonnement coupé)');
          } else {
            efEl.textContent = 'Niveau actif : ' + effLabels[effVal] + (effVal === 'high' ? ' (par défaut)' : '');
          }
        }
        if (seg) {
          seg.style.opacity = effortEnabled ? '1' : '0.42';
          seg.querySelectorAll('.eva-effort-btn').forEach(function(b) {
            var k = b.getAttribute('data-effort');
            var active = effortEnabled && k === effVal;
            b.disabled = !effortEnabled;
            b.classList.toggle('active', active);
          });
        }
      };

      window._refreshAICapsBadge = function(provOverride) {
        var box = document.getElementById('aiModelCapsHint');
        if (!box) return;
        var pv = provOverride || (document.getElementById('sProvider') && document.getElementById('sProvider').value) || cur;
        var ms = document.getElementById('sModel');
        var md = (ms && ms.value) || '';
        var caps = window.getProviderCapabilities ? window.getProviderCapabilities(pv, md) : { image: true, document: true };
        var pill = function(ok, lbl) {
          return '<span style="font-size:0.66em;padding:3px 8px;border-radius:999px;border:1px solid '+(ok?'rgba(52,211,153,0.4)':'rgba(255,255,255,0.12)')+';background:'+(ok?'rgba(16,185,129,0.1)':'rgba(255,255,255,0.03)')+';color:'+(ok?'#34d399':'var(--text-dim)')+';">'+(ok?'✓ ':'✕ ')+lbl+'</span>';
        };
        box.innerHTML = pill(caps.image, 'Photos / Images') + pill(caps.document, 'Documents (PDF, Word…)') + (pv === 'gemini' ? pill(true, 'Live Audio & Caméra') : pill(false, 'Mode Live (Gemini uniquement)'));
      };

      window._testGeminiKeyUI = async function() {
        var inp = document.getElementById('sApiKeyGemini');
        var msg = document.getElementById('geminiKeyTestMsg');
        var btn = document.getElementById('testGeminiKeyBtn');
        var key = (inp && inp.value || '').trim();
        if (!key) { if (msg) { msg.style.color = '#f87171'; msg.textContent = 'Collez d\'abord votre clé Gemini (AIza...)'; } return; }
        if (btn) btn.disabled = true;
        if (msg) { msg.style.color = 'var(--text-muted)'; msg.textContent = '⏳ Vérification auprès de Google Gemini...'; }
        try {
          var r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?key=' + encodeURIComponent(key));
          var d = await r.json().catch(function(){ return {}; });
          if (!r.ok || d.error) throw new Error((d.error && d.error.message) || ('Erreur HTTP ' + r.status));
          if (S.config) { S.config.geminiApiKey = key; }
          if (msg) { msg.style.color = '#4ade80'; msg.textContent = '✓ Clé Gemini valide ! Live Audio, Caméra, Photos & PDF prêts. Cliquez sur Appliquer.'; }
          toast('Clé Google Gemini validée ✓', 'success');
        } catch(e) {
          if (msg) { msg.style.color = '#f87171'; msg.textContent = '✕ Clé invalide : ' + (e.message || e); }
        } finally {
          if (btn) btn.disabled = false;
        }
      };

      window._refreshAICapsBadge(cur);
      if (window._refreshReasoningControls) window._refreshReasoningControls(cur);
      if (cur==='puter') refreshPuterStatusUI();
    }, 50);

  } else if (section === 'connectors') {
    if (window.EVAConnectors && typeof window.EVAConnectors.renderSettingsSection === 'function') {
      window.EVAConnectors.renderSettingsSection(c);
    } else {
      c.innerHTML = '<div class="settings-section"><div class="settings-section-title">Connecteurs</div><div style="font-size:0.8em;color:var(--text-muted);">Module Connecteurs en cours de chargement...</div></div>';
    }
  } else if (section === 'voice') {
    var curTTSProv = cfg.voiceProvider || 'edge-neural';
    if (curTTSProv === 'piper' || curTTSProv === 'eva-custom' || curTTSProv === 'piper-vits') curTTSProv = 'edge-neural';
    var _ttsBrandIcon = function(k) {
      var ic = {
        'edge-neural': '<svg viewBox="0 0 24 24" width="26" height="26"><defs><linearGradient id="gEdge" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#10b981"/></linearGradient></defs><path fill="url(#gEdge)" d="M21 12.2A9 9 0 1 1 5.6 5.9C7.8 3.8 11.4 3.4 14.3 4.8c2.6 1.2 4.1 3.7 3.7 5.7-.3 1.4-1.7 2.1-3.2 1.8-1.4-.3-2.2-1.3-2.1-2.5-.9-.4-2.1-.2-3 .5a4.5 4.5 0 0 0 2.5 8.1c2.8.1 5.6-1.1 7.3-3.4.9-1.1 1.4-2.1 1.5-2.8Z"/></svg>',
        'pollinations-audio': '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#06b6d4" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="2.5" fill="#06b6d4"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/></svg>',
        'gemini-tts': '<svg viewBox="0 0 24 24" width="26" height="26"><defs><linearGradient id="gGemT" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38bdf8"/><stop offset="55%" stop-color="#6366f1"/><stop offset="100%" stop-color="#ec4899"/></linearGradient></defs><path fill="url(#gGemT)" d="M12 2C12.7 7.3 16.7 11.3 22 12C16.7 12.7 12.7 16.7 12 22C11.3 16.7 7.3 12.7 2 12C7.3 11.3 11.3 7.3 12 2Z"/></svg>',
        elevenlabs: '<svg viewBox="0 0 24 24" width="26" height="26" fill="#e2e8f0"><rect x="7" y="4" width="3.4" height="16" rx="1.2"/><rect x="13.6" y="4" width="3.4" height="16" rx="1.2"/></svg>',
        openai: '<svg viewBox="0 0 24 24" width="26" height="26" fill="#e2e8f0"><path d="M22.28 9.82a5.98 5.98 0 0 0-.52-4.91 6.05 6.05 0 0 0-6.51-2.9A6.07 6.07 0 0 0 10.68 0a6.05 6.05 0 0 0-5.77 4.18 5.99 5.99 0 0 0-4 2.9 6.06 6.06 0 0 0 .75 7.1 5.98 5.98 0 0 0 .51 4.91 6.05 6.05 0 0 0 6.52 2.9A5.99 5.99 0 0 0 13.21 24a6.06 6.06 0 0 0 5.77-4.18 5.99 5.99 0 0 0 4-2.9 6.06 6.06 0 0 0-.7-7.1Z"/></svg>',
        eva: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#c084fc" stroke-width="1.9" stroke-linecap="round"><path d="M4 12v-1a8 8 0 0 1 16 0v1"/><rect x="3" y="12" width="3.5" height="6.5" rx="1.5" fill="rgba(192,132,252,0.18)"/><rect x="17.5" y="12" width="3.5" height="6.5" rx="1.5" fill="rgba(192,132,252,0.18)"/><path d="M9.5 14v2M12 12.5v5M14.5 14v2"/></svg>',
        'native': '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#94a3b8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="rgba(148,163,184,0.15)"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.8a9 9 0 0 1 0 12.4"/></svg>'
      };
      return ic[k] || '';
    };
    function ttsCardSt(key) {
      var a = key === curTTSProv;
      return 'cursor:pointer;border-radius:14px;padding:15px 12px;border:2px solid '+(a?'var(--cyan)':'rgba(255,255,255,0.08)')+';background:'+(a?'rgba(0,220,220,0.07)':'rgba(255,255,255,0.02)')+';transition:all 0.2s;text-align:center;position:relative;';
    }
    function ttsTag(color, lbl) {
      return '<span style="font-size:0.53em;font-weight:700;letter-spacing:0.06em;background:'+color+';color:#000;border-radius:4px;padding:2px 6px;position:absolute;top:8px;right:8px;">'+lbl+'</span>';
    }
    function ttsDualTag(c1, l1, c2, l2) {
      return '<div style="position:absolute;top:6px;right:6px;display:flex;flex-direction:column;gap:2px;align-items:flex-end;">' +
        '<span style="font-size:0.5em;font-weight:800;letter-spacing:0.05em;background:'+c1+';color:#fff;border-radius:4px;padding:1px 5px;">'+l1+'</span>' +
        '<span style="font-size:0.5em;font-weight:800;letter-spacing:0.05em;background:'+c2+';color:#000;border-radius:4px;padding:1px 5px;">'+l2+'</span>' +
      '</div>';
    }
    function ttsChk(key) {
      return curTTSProv===key?'<div class="tts-chk" style="position:absolute;top:8px;left:8px;color:var(--cyan);font-size:0.85em;">✓</div>':'';
    }

    c.innerHTML =
      '<div class="settings-section">' +
      '<div class="settings-section-title">🗣️ Voix &amp; Audio</div>' +
      '<div style="font-size:0.73em;color:var(--text-muted);margin:-4px 0 12px;line-height:1.5;">Choisissez le moteur vocal d\'E.V.A : voix humaines naturelles en ligne ou synthèse hors-ligne/système.</div>' +

      /* Toggles */
      '<div class="settings-row" style="padding:10px 0;border-bottom:1px solid var(--border)">' +
        '<div><div class="settings-row-label">🔊 Synthèse vocale</div><div class="settings-row-sub">E.V.A vous répond à voix haute dans le chat et en Jarvis</div></div>' +
        '<label class="eva-switch"><input type="checkbox" id="sTTS"'+(S.ttsOn?' checked':'')+'><span class="eva-switch-track"></span></label>' +
      '</div>' +
      ((typeof window !== 'undefined' && window.eva && (window.eva.app || window.eva.window || window.eva.tts))
        ? '<div class="settings-row" style="padding:10px 0;border-bottom:1px solid var(--border)">' +
            '<div><div class="settings-row-label">🎙️ Mot d\'activation (« Hey Eva »)</div><div class="settings-row-sub">Écoute vocale hors-ligne (E.V.A Desktop Windows uniquement)</div></div>' +
            '<label class="eva-switch"><input type="checkbox" id="sWakeWord"'+(S.wakeWordOn?' checked':'')+'><span class="eva-switch-track"></span></label>' +
          '</div>'
        : '') +

      /* Vitesse */
      '<div class="form-field" style="margin-top:12px;"><label class="form-label">⏱️ Vitesse de parole</label>' +
        '<div style="display:flex;align-items:center;gap:10px">' +
          '<input type="range" min="0.5" max="2" step="0.1" id="sSpeechRate" value="'+(cfg.speechRate||1.0)+'" style="flex:1;accent-color:var(--cyan)">' +
          '<span id="sSpeechRateVal" style="font-size:0.78em;color:var(--cyan);min-width:34px;font-weight:700;">'+(cfg.speechRate||1.0)+'x</span>' +
        '</div>' +
      '</div>' +

      '<input type="hidden" id="sTTSProvider" value="'+curTTSProv+'">' +

      /* === VOIX HUMAINES NATURELLES (GRATUITES) === */
      '<div style="font-size:0.65em;color:#38bdf8;letter-spacing:0.1em;text-transform:uppercase;margin:14px 0 8px;font-weight:700;">✨ Voix Humaines HD (Gratuites)</div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:16px;">' +

        '<div id="ttscard-edge-neural" style="'+ttsCardSt('edge-neural')+'" onclick="window._selectTTS(\'edge-neural\')">' +
          ttsChk('edge-neural') + ttsDualTag('#0ea5e9','HUMAINE HD','#10b981','GRATUIT') +
          '<div style="margin:6px 0 6px;display:flex;align-items:center;justify-content:center;height:28px;">'+_ttsBrandIcon('edge-neural')+'</div>' +
          '<div style="font-weight:700;font-size:0.84em;margin-bottom:4px;">Edge Neural</div>' +
          '<div style="font-size:0.67em;color:var(--text-muted);line-height:1.4;">Voix Microsoft Denise / Éloïse<br>Humaine HD · PC &amp; Web · Sans clé</div>' +
        '</div>' +

        '<div id="ttscard-pollinations-audio" style="'+ttsCardSt('pollinations-audio')+'" onclick="window._selectTTS(\'pollinations-audio\')">' +
          ttsChk('pollinations-audio') + ttsDualTag('#06b6d4','HUMAINE HD','#10b981','SANS CLÉ') +
          '<div style="margin:6px 0 6px;display:flex;align-items:center;justify-content:center;height:28px;">'+_ttsBrandIcon('pollinations-audio')+'</div>' +
          '<div style="font-weight:700;font-size:0.84em;margin-bottom:4px;">Pollinations Audio</div>' +
          '<div style="font-size:0.67em;color:var(--text-muted);line-height:1.4;">Voix Nova / Shimmer / Coral<br>Cloud fluide · Sans clé</div>' +
        '</div>' +
      '</div>' +

      /* === VOIX STUDIO API === */
      '<div style="font-size:0.65em;color:var(--text-muted);letter-spacing:0.1em;text-transform:uppercase;margin-bottom:8px;font-weight:700;">💎 Voix Studio &amp; API</div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-bottom:16px;">' +

        '<div id="ttscard-gemini-tts" style="'+ttsCardSt('gemini-tts')+'" onclick="window._selectTTS(\'gemini-tts\')">' +
          ttsChk('gemini-tts') + ttsDualTag('#38bdf8','STUDIO','#a78bfa','CLÉ GEMINI') +
          '<div style="margin:6px 0 5px;display:flex;align-items:center;justify-content:center;height:26px;">'+_ttsBrandIcon('gemini-tts')+'</div>' +
          '<div style="font-weight:700;font-size:0.82em;margin-bottom:3px;">Google Gemini</div>' +
          '<div style="font-size:0.65em;color:var(--text-muted);">Voix 2.5 Flash HD<br>Réutilise votre clé IA</div>' +
        '</div>' +

        '<div id="ttscard-elevenlabs" style="'+ttsCardSt('elevenlabs')+'" onclick="window._selectTTS(\'elevenlabs\')">' +
          ttsChk('elevenlabs') + ttsTag('#10b981','CLÉ API') +
          '<div style="margin:6px 0 5px;display:flex;align-items:center;justify-content:center;height:26px;">'+_ttsBrandIcon('elevenlabs')+'</div>' +
          '<div style="font-weight:700;font-size:0.82em;margin-bottom:3px;">ElevenLabs</div>' +
          '<div style="font-size:0.65em;color:var(--text-muted);">Réalisme studio maximal<br>Clé API requise</div>' +
        '</div>' +

        '<div id="ttscard-openai" style="'+ttsCardSt('openai')+'" onclick="window._selectTTS(\'openai\')">' +
          ttsChk('openai') + ttsTag('#10b981','CLÉ API') +
          '<div style="margin:6px 0 5px;display:flex;align-items:center;justify-content:center;height:26px;">'+_ttsBrandIcon('openai')+'</div>' +
          '<div style="font-weight:700;font-size:0.82em;margin-bottom:3px;">OpenAI TTS</div>' +
          '<div style="font-size:0.65em;color:var(--text-muted);">Modèle TTS-1 HD<br>Clé OpenAI requise</div>' +
        '</div>' +
      '</div>' +

      /* === HORS-LIGNE & SYSTÈME === */
      '<div style="font-size:0.65em;color:var(--text-muted);letter-spacing:0.1em;text-transform:uppercase;margin-bottom:8px;font-weight:700;">🔌 Hors-ligne &amp; Système</div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:16px;">' +

        '<div id="ttscard-eva" style="'+ttsCardSt('eva')+'" onclick="window._selectTTS(\'eva\')">' +
          ttsChk('eva') + ttsDualTag('#a855f7','NEURAL LOCAL','#4ade80','GRATUIT') +
          '<div style="margin:6px 0 5px;display:flex;align-items:center;justify-content:center;height:26px;">'+_ttsBrandIcon('eva')+'</div>' +
          '<div style="font-weight:700;font-size:0.82em;margin-bottom:3px;">Kokoro 82M (Local)</div>' +
          '<div style="font-size:0.65em;color:var(--text-muted);">Voix neuronale ONNX FR<br>~80 Mo au 1er usage</div>' +
        '</div>' +

        '<div id="ttscard-native" style="'+ttsCardSt('native')+'" onclick="window._selectTTS(\'native\')">' +
          ttsChk('native') + ttsTag('#64748b','ROBOTIQUE / OS') +
          '<div style="margin:6px 0 5px;display:flex;align-items:center;justify-content:center;height:26px;">'+_ttsBrandIcon('native')+'</div>' +
          '<div style="font-weight:700;font-size:0.82em;margin-bottom:3px;">Navigateur / Système</div>' +
          '<div style="font-size:0.65em;color:var(--text-muted);">Voix intégrée Chrome/Edge/OS<br>Sélecteur de voix inclus</div>' +
        '</div>' +
      '</div>' +

      /* Options dynamiques du provider sélectionné */
      '<div id="sTTSProvOpts"></div>' +
      '</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
        '<button class="btn btn-secondary" onclick="testVoice()">🔊 Tester la voix</button>' +
        '<button class="btn btn-primary" onclick="saveVoiceSettings()">💾 Sauvegarder</button>' +
      '</div>';

    setTimeout(function() {
      var sl = document.getElementById('sSpeechRate');
      var sv = document.getElementById('sSpeechRateVal');
      if (sl && sv) sl.addEventListener('input', function(){ sv.textContent = parseFloat(this.value).toFixed(1) + 'x'; });

      window._selectTTS = function(v) {
        var hi = document.getElementById('sTTSProvider'); if(hi) hi.value = v;
        if (S.config) S.config.voiceProvider = v;
        saveCfg();
        ['edge-neural','pollinations-audio','gemini-tts','native','eva','elevenlabs','openai'].forEach(function(k) {
          var card = document.getElementById('ttscard-'+k);
          if (!card) return;
          var active = k === v;
          card.style.border = '2px solid '+(active?'var(--cyan)':'rgba(255,255,255,0.08)');
          card.style.background = active?'rgba(0,220,220,0.07)':'rgba(255,255,255,0.02)';
          var existing = card.querySelector('.tts-chk');
          if (active && !existing) {
            var chk = document.createElement('div');
            chk.className = 'tts-chk';
            chk.style.cssText = 'position:absolute;top:8px;left:8px;color:var(--cyan);font-size:0.85em;';
            chk.textContent = '✓'; card.appendChild(chk);
          } else if (!active && existing) { existing.remove(); }
        });
        renderTTSProvOpts(v);
      };

      renderTTSProvOpts(curTTSProv);
    }, 50);

  } else if (section === 'usage') {
    var _regHtml =
      '<div class="settings-section">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">' +
          '<div class="settings-section-title" style="margin:0;">Compteurs réels &amp; Régulation</div>' +
          '<button type="button" class="btn btn-secondary" style="font-size:0.72em;padding:4px 10px;" onclick="if(window.EVAProviders&&window.EVAProviders.EVAQuotas){window.EVAProviders.EVAQuotas.reset();renderSettings(\'usage\');toast(\'Compteurs remis à zéro\',\'info\');}">Réinitialiser</button>' +
        '</div>' +
        '<div style="background:var(--surface2);border:1px solid var(--border);border-radius:12px;padding:14px;margin-bottom:14px;">' +
        (function(){
          var qMod = window.EVAProviders && window.EVAProviders.EVAQuotas;
          var qs = qMod ? qMod.getAll() : [];
          var lims = qMod && qMod.getLimits ? qMod.getLimits(cfg) : {
            daily: Number(cfg.dailyQuotaLimit) || 0,
            hourly: Number(cfg.hourlyQuotaLimit) || 0,
            minute: Number(cfg.minuteQuotaLimit) || 0
          };
          var activeRows = qs.filter(function(q){ return q.used > 0 || q.key === (cfg.aiProvider || 'gemini'); });
          var rowsHtml = activeRows.length ? activeRows.slice(0, 6).map(function(q){
            var maxLbl = Number.isFinite(q.daily) ? (q.usedDay + ' / ' + q.daily + ' (24h)') : (q.usedDay + ' req (24h)');
            var subWin = q.usedHour + ' req/1h · ' + q.usedMinute + ' req/1min';
            var barColor = Number.isFinite(q.daily) && q.pct >= 85 ? '#ef4444' : 'linear-gradient(90deg,#00d4ff,#8b5cf6)';
            var wPct = Number.isFinite(q.daily) ? q.pct : Math.min(100, q.used * 4);
            return '<div style="margin-bottom:9px;">' +
              '<div style="display:flex;justify-content:space-between;font-size:0.74em;margin-bottom:3px;gap:8px;"><span>'+esc(q.label)+'</span><span style="color:var(--text-muted)">'+maxLbl+' · '+subWin+'</span></div>' +
              '<div style="height:5px;background:rgba(255,255,255,0.06);border-radius:999px;overflow:hidden;"><div style="height:100%;width:'+wPct+'%;background:'+barColor+';border-radius:999px;"></div></div>' +
            '</div>';
          }).join('') : '<div style="font-size:0.74em;color:var(--text-muted);margin-bottom:8px;">Aucune requête cloud enregistrée aujourd\'hui · Aucun blocage imposé.</div>';
          return rowsHtml +
            '<div style="border-top:1px solid var(--border);margin-top:8px;padding-top:10px;font-size:0.68em;text-transform:uppercase;letter-spacing:0.08em;color:var(--cyan);font-weight:700;">Plafonds personnels (0 = illimité)</div>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:8px 0 10px;">' +
              '<div><label class="form-label" style="font-size:0.69em;">Plafond 24 heures</label><input type="number" id="sDailyQuotaLimit" min="0" max="50000" step="1" value="'+lims.daily+'" class="form-input" style="padding:6px 10px;font-size:0.78em;"></div>' +
              '<div><label class="form-label" style="font-size:0.69em;">Plafond / heure (1h)</label><input type="number" id="sHourlyQuotaLimit" min="0" max="10000" step="1" value="'+lims.hourly+'" class="form-input" style="padding:6px 10px;font-size:0.78em;"></div>' +
              '<div><label class="form-label" style="font-size:0.69em;">Plafond / minute (1 min)</label><input type="number" id="sMinuteQuotaLimit" min="0" max="500" step="1" value="'+lims.minute+'" class="form-input" style="padding:6px 10px;font-size:0.78em;"></div>' +
            '</div>';
        })() +
        '<div class="form-field" style="padding:8px 0;border-top:1px solid var(--border);margin-bottom:6px;">' +
          '<label class="form-label">Contexte mémorisé (messages dans la fenêtre IA)</label>' +
          '<div style="display:flex;align-items:center;gap:10px"><input type="range" min="4" max="40" step="2" id="sContextLen" value="'+(cfg.contextLength||10)+'" oninput="var sv=document.getElementById(\'sContextLenVal\');if(sv)sv.textContent=this.value;" style="flex:1;accent-color:var(--cyan)">' +
          '<span id="sContextLenVal" style="font-size:0.76em;color:var(--cyan);min-width:30px;font-weight:700;">'+(cfg.contextLength||10)+'</span></div>' +
          '<div style="font-size:0.66em;color:var(--text-muted);margin-top:2px;">Plus la fenêtre est grande, plus E.V.A consomme de tokens par message.</div>' +
        '</div>' +
        '<div class="settings-row" style="padding:8px 0;border-top:1px solid var(--border);">' +
          '<div><div class="settings-row-label">Délai anti rate-limit</div><div class="settings-row-sub">Pause configurable entre requêtes cloud ('+(cfg.requestDelayMs||1500)+' ms)</div></div>' +
          '<div style="display:flex;align-items:center;gap:10px;"><input type="number" id="sRequestDelayMs" min="0" max="15000" step="250" value="'+(cfg.requestDelayMs||1500)+'" class="form-input" style="width:82px;padding:4px 8px;font-size:0.76em;"><label class="eva-switch"><input type="checkbox" id="sRequestDelayEnabled" '+(cfg.requestDelayEnabled!==false?'checked':'')+'><span class="eva-switch-track"></span></label></div>' +
        '</div>' +
        '<div class="settings-row" style="padding:8px 0;border-top:1px solid var(--border);">' +
          '<div><div class="settings-row-label">Cascade fallback automatique</div><div class="settings-row-sub">Bascule vers un autre fournisseur si le principal échoue</div></div>' +
          '<label class="eva-switch"><input type="checkbox" id="sAutoFallback" '+(cfg.autoFallback===true?'checked':'')+'><span class="eva-switch-track"></span></label>' +
        '</div>' +
        '<div style="display:flex;justify-content:flex-end;margin-top:10px;"><button type="button" class="btn btn-primary" onclick="saveUsageRegulationSettings()">Appliquer la régulation</button></div>' +
        '</div>' +
      '</div>' +
      '<div id="usageCloudStatsBody"><div class="settings-section" style="text-align:center;padding:24px;"><div class="loader" style="margin:0 auto;"></div><div style="margin-top:10px;font-size:0.78em;color:var(--text-muted);">Chargement des statistiques...</div></div></div>';
    c.innerHTML = _regHtml;

    // Provider actuel + résolution stricte du modèle associé à ce provider
    var _curProv = (S.config && S.config.aiProvider) || '?';
    var _modelKeyByProv = {
      eva: 'evaModel',
      'eva-uncensored': 'evaUncensoredModel',
      puter: 'puterModel',
      pollinations: 'pollinationsModel',
      gemini: 'geminiModel',
      openai: 'openaiModel',
      claude: 'claudeModel',
      qwen: 'qwenModel',
      lmstudio: 'customModel',
      ollama: 'ollamaModel'
    };
    var _defaultModelByProv = {
      eva: 'EVA-Vega-1',
      'eva-uncensored': 'EVA-Vega-1-Uncensored',
      puter: 'gpt-4o-mini',
      pollinations: 'openai',
      gemini: 'gemini-2.5-flash',
      openai: 'gpt-4o-mini',
      claude: 'claude-3-5-haiku-20241022',
      qwen: 'Qwen3.5-4B-q4f16_1-MLC',
      lmstudio: 'Serveur local',
      ollama: 'llama3'
    };
    var _mkCur = _modelKeyByProv[_curProv];
    var _curModel = (_mkCur && S.config && S.config[_mkCur]) || _defaultModelByProv[_curProv] || '—';
    var _provLabel = { pollinations:'Pollinations', gemini:'Google Gemini', puter:'Puter Cloud', openai:'OpenAI', claude:'Claude', qwen:'Local Privé', eva:'EVA IA [LOCAL]', 'eva-uncensored':'EVA IA Uncensored [LOCAL]', lmstudio:'LM Studio', ollama:'Ollama' }[_curProv] || _curProv;

    // Date d'inscription
    var _joinDate = '—';
    try {
      if (S.profile && S.profile.createdAt && S.profile.createdAt.toDate) {
        _joinDate = S.profile.createdAt.toDate().toLocaleDateString('fr-FR', { day:'2-digit', month:'long', year:'numeric' });
      } else if (S.profile && S.profile.createdAt && S.profile.createdAt.seconds) {
        _joinDate = new Date(S.profile.createdAt.seconds * 1000).toLocaleDateString('fr-FR', { day:'2-digit', month:'long', year:'numeric' });
      }
    } catch(e) {}

    var _statsTarget = document.getElementById('usageCloudStatsBody');
    // Fetch from Firestore
    if (!S.user || typeof db === 'undefined') {
      if (_statsTarget) _statsTarget.innerHTML = '<div class="settings-section" style="text-align:center;color:var(--text-muted);font-size:0.8em;">Connectez-vous pour synchroniser vos statistiques.</div>';
      return;
    }

    db.collection('users').doc(S.user.uid).collection('stats').doc('global').get().then(function(doc) {
      var _msgCount = 0, _userCount = 0, _evaCount = 0, _tokensEst = 0;
      if (doc.exists) {
        var data = doc.data();
        _msgCount = data.msgCount || 0;
        _userCount = data.userCount || 0;
        _evaCount = data.evaCount || 0;
        _tokensEst = data.tokensEst || 0;
      }
      
      var _tokensStr = _tokensEst > 1000 ? ((_tokensEst / 1000).toFixed(1) + 'K') : String(_tokensEst);

      function _statCard(icon, val, label, color) {
        return '<div style="background:var(--surface2);border:1px solid var(--border);border-radius:10px;padding:12px 10px;text-align:center;">' +
          '<div style="font-size:1.4em;margin-bottom:4px;">' + icon + '</div>' +
          '<div style="font-size:1.1em;font-weight:800;color:' + (color||'var(--cyan)') + ';font-family:Orbitron,monospace;">' + val + '</div>' +
          '<div style="font-size:0.6em;color:var(--text-muted);margin-top:2px;text-transform:uppercase;">' + label + '</div>' +
        '</div>';
      }

      var html = 
        '<div class="settings-section">' +
        '<div class="settings-section-title">Statistiques</div>' +
        
        '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:16px;">' +
          _statCard('💬', _msgCount || '0', 'Messages', 'var(--cyan)') +
          _statCard('👤', _userCount || '0', 'Vous', '#a855f7') +
          _statCard('🤖', _evaCount  || '0', 'E.V.A', '#06b6d4') +
          _statCard('🔤', _tokensStr, 'Tokens', '#10b981') +
        '</div>' +

        '<div style="background:var(--surface2);border:1px solid var(--border);border-radius:12px;padding:12px;margin-bottom:16px;position:relative;height:160px;">' +
          '<canvas id="usageChart"></canvas>' +
        '</div>' +

        /* Provider actif */
        '<div style="background:var(--surface2);border:1px solid var(--border);border-radius:12px;padding:14px 16px;margin-bottom:16px;">' +
          '<div style="font-size:0.62em;letter-spacing:2px;text-transform:uppercase;color:var(--cyan);margin-bottom:10px;font-family:Orbitron,monospace;">⚡ Session Actuelle</div>' +
          '<div style="display:flex;flex-direction:column;gap:8px;">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;">' +
              '<span style="font-size:0.75em;color:var(--text-muted);">Provider IA actif</span>' +
              '<span style="font-size:0.78em;font-weight:700;color:var(--text);">' + _provLabel + '</span>' +
            '</div>' +
            '<div style="display:flex;align-items:center;justify-content:space-between;">' +
              '<span style="font-size:0.75em;color:var(--text-muted);">Modèle utilisé</span>' +
              '<span style="font-size:0.75em;color:var(--cyan);">' + esc(_curModel) + '</span>' +
            '</div>' +
            '<div style="display:flex;align-items:center;justify-content:space-between;">' +
              '<span style="font-size:0.75em;color:var(--text-muted);">Membre depuis</span>' +
              '<span style="font-size:0.75em;color:var(--text-muted);">' + _joinDate + '</span>' +
            '</div>' +
          '</div>' +
        '</div>' +

        /* Explication */
        '<div style="background:rgba(0,212,255,0.05);border:1px solid rgba(0,212,255,0.16);border-radius:10px;padding:12px 14px;font-size:0.72em;color:var(--text-muted);line-height:1.65;">' +
          '<strong style="color:var(--cyan);">☁️ Synchronisation E.V.A active</strong><br>' +
          'Vos statistiques d\'utilisation et compteurs réels sont synchronisés de manière sécurisée avec votre compte.' +
        '</div>' +

        '</div>' +
        '<div class="settings-section" style="margin-top:20px;">' +
        '<div class="settings-section-title">Anciens Rapports</div>' +
        '<div id="usageHistoryList">' +
        '<div style="text-align:center;padding:10px;"><div class="loader" style="margin:0 auto;width:20px;height:20px;border-width:2px;"></div></div>' +
        '</div></div>' +
        '</div>';

      if (_statsTarget) _statsTarget.innerHTML = html;
      else c.innerHTML = html;

      // Draw Chart with Promise.all on direct document IDs (no composite index needed)
      if (window.Chart) {
        var ctx = document.getElementById('usageChart').getContext('2d');

        // Build the 7 day IDs and labels
        var datesMap = {};
        var dayDocIds = [];
        for (var i = 6; i >= 0; i--) {
          var _d = new Date();
          _d.setDate(_d.getDate() - i);
          var _yy = _d.getFullYear();
          var _mm = String(_d.getMonth() + 1).padStart(2, '0');
          var _dd = String(_d.getDate()).padStart(2, '0');
          var _ds = _yy + '-' + _mm + '-' + _dd;
          var _docId = 'daily_' + _yy + _mm + _dd;
          datesMap[_docId] = { label: _dd + '/' + _mm, msg: 0 };
          dayDocIds.push(_docId);
        }

        var statsRef2 = db.collection('users').doc(S.user.uid).collection('stats');
        var fetchPromises = dayDocIds.map(function(docId) {
          return statsRef2.doc(docId).get().then(function(snap) {
            if (snap.exists) {
              datesMap[docId].msg = snap.data().msgCount || 0;
            }
          }).catch(function() {});
        });

        Promise.all(fetchPromises).then(function() {
          var labels = [];
          var dataMessages = [];
          dayDocIds.forEach(function(id) {
            labels.push(datesMap[id].label);
            dataMessages.push(datesMap[id].msg);
          });

          new Chart(ctx, {
            type: 'line',
            data: {
              labels: labels,
              datasets: [{
                label: 'Messages',
                data: dataMessages,
                borderColor: '#7b8bf5',
                backgroundColor: 'rgba(123,139,245,0.12)',
                borderWidth: 2,
                fill: true,
                tension: 0.4,
                pointBackgroundColor: '#7b8bf5',
                pointBorderColor: '#1a1a2e',
                pointRadius: 4,
                pointHoverRadius: 6
              }]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: {
                legend: { display: false },
                tooltip: {
                  mode: 'index',
                  intersect: false,
                  backgroundColor: 'rgba(15,15,30,0.9)',
                  borderColor: 'rgba(123,139,245,0.3)',
                  borderWidth: 1,
                  titleColor: '#7b8bf5',
                  bodyColor: '#c4c4d4',
                  callbacks: {
                    label: function(ctx) { return ' ' + ctx.parsed.y + ' message(s)'; }
                  }
                }
              },
              scales: {
                x: {
                  grid: { color: 'rgba(255,255,255,0.04)' },
                  ticks: { color: '#88889a', font: { family: "'Inter', 'Segoe UI', system-ui, sans-serif", size: 9 } }
                },
                y: {
                  grid: { color: 'rgba(255,255,255,0.04)' },
                  ticks: { color: '#88889a', font: { family: "'Inter', 'Segoe UI', system-ui, sans-serif", size: 9 }, precision: 0 },
                  beginAtZero: true
                }
              }
            }
          });
        }).catch(function(e) {
          console.error('[EVA Stats] Chart render error:', e);
          var chartWrap = document.getElementById('usageChart');
          if (chartWrap) chartWrap.parentElement.innerHTML = '<div style="color:var(--text-muted);font-size:0.8em;text-align:center;line-height:160px;">Graphe indisponible</div>';
        });
      }

      /* FETCH ALL HISTORY FOR PREVIOUS PERIODS */
      db.collection('users').doc(S.user.uid).collection('stats').get().then(function(snap) {
        var monthMap = {};
        snap.forEach(function(doc) {
          if (doc.id === 'global') return;
          var d = doc.data();
          if (!d.date) return; // Format YYYY-MM-DD
          var parts = d.date.split('-');
          if (parts.length >= 2) {
             var mKey = parts[0] + '-' + parts[1];
             if (!monthMap[mKey]) monthMap[mKey] = { msg:0, tok:0, d: new Date(parts[0], parseInt(parts[1])-1, 1) };
             monthMap[mKey].msg += (d.msgCount || 0);
             monthMap[mKey].tok += (d.tokensEst || 0);
          }
        });
        var mKeys = Object.keys(monthMap).sort().reverse();
        var listEl = document.getElementById('usageHistoryList');
        if (!listEl) return;
        if (mKeys.length === 0) {
           listEl.innerHTML = '<div style="font-size:0.75em;color:var(--text-muted);padding:10px 0;">Aucun historique précédent trouvé.</div>';
           return;
        }
        var mNames = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
        var histHtml = '';
        mKeys.forEach(function(k) {
           var mObj = monthMap[k];
           var lbl = mNames[mObj.d.getMonth()] + ' ' + mObj.d.getFullYear();
           var tokStr = mObj.tok > 1000 ? (mObj.tok/1000).toFixed(1)+'K' : mObj.tok;
           histHtml += '<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;background:var(--surface2);border:1px solid var(--border);border-radius:10px;margin-bottom:8px;">' +
                   '<div style="font-weight:700;color:var(--text);font-size:0.85em;">' + lbl + '</div>' +
                   '<div style="display:flex;gap:15px;font-size:0.75em;color:var(--text-muted);">' +
                   '<span>💬 ' + mObj.msg + ' msg</span>' +
                   '<span style="color:var(--cyan);">🔤 ' + tokStr + ' tok</span>' +
                   '</div></div>';
        });
        listEl.innerHTML = histHtml;
      }).catch(function(e) {
        var listEl = document.getElementById('usageHistoryList');
        if (listEl) listEl.innerHTML = '<div style="font-size:0.75em;color:#ef4444;">Erreur de chargement de l\'historique.</div>';
      });

    }).catch(function(e) {
      console.error('[EVA Stats] global fetch error:', e);
      if (_statsTarget) _statsTarget.innerHTML = '<div class="settings-section" style="color:var(--text-muted);text-align:center;padding:30px;">Erreur lors de la récupération des statistiques :<br><code style="font-size:0.8em;color:#ef4444;">' + e.message + '</code></div>';
    });

} else if (section === 'brain') {
  var _tBrain = function(k, fb) { return (window.EVAI18n && window.EVAI18n.t) ? window.EVAI18n.t(k, fb) : fb; };
  var _brainCatMeta = function(nd) {
    if (!nd) return { key: 'concept', label: _tBrain('brain.other', 'Autres'), color: '#38bdf8' };
    var idLow = String(nd.id || '').toLowerCase();
    var tp = String(nd.type || '').toLowerCase();
    if (idLow === 'utilisateur' || idLow === 'user' || tp === 'user') return { key: 'user', label: _tBrain('brain.you', 'Vous'), color: '#00d4ff' };
    if (tp === 'person') return { key: 'person', label: _tBrain('brain.people', 'Proches'), color: '#f472b6' };
    if (tp === 'project') return { key: 'project', label: _tBrain('brain.projects', 'Projets'), color: '#a78bfa' };
    if (tp === 'place') return { key: 'place', label: _tBrain('brain.places', 'Lieux'), color: '#34d399' };
    if (tp === 'preference' || tp === 'interest') return { key: 'preference', label: _tBrain('brain.tastes', 'Goûts'), color: '#fbbf24' };
    return { key: 'concept', label: _tBrain('brain.other', 'Autres'), color: '#38bdf8' };
  };
  window._evaBrainCatMeta = _brainCatMeta;

  var _rawBNodes = (S.evaMemory && S.evaMemory.nodes) ? S.evaMemory.nodes : [];
    var _rawBLinks = (S.evaMemory && S.evaMemory.links) ? S.evaMemory.links : [];
    var _bNodesRawList = Array.isArray(_rawBNodes) ? _rawBNodes : Object.values(_rawBNodes || {});
    var _bLinks = Array.isArray(_rawBLinks) ? _rawBLinks : Object.values(_rawBLinks || {});
    var _brainOrderDesc = window._brainListOrder !== 'asc';
    var _brainFilterCat = window._brainFilterCat || 'all';
    var _brainSearchQ = String(window._brainSearchQ || '').trim().toLowerCase();
    var _bNodesIndexed = _bNodesRawList.map(function(nd, idx) {
      var ts = nd && nd.updatedAt ? Date.parse(nd.updatedAt) : NaN;
      return { nd: nd, idx: idx, ts: Number.isFinite(ts) ? ts : null };
    });
    _bNodesIndexed.sort(function(a, b) {
      if (a.ts !== null && b.ts !== null && a.ts !== b.ts) {
        return _brainOrderDesc ? (b.ts - a.ts) : (a.ts - b.ts);
      }
      if (a.ts !== null && b.ts === null) return _brainOrderDesc ? -1 : 1;
      if (a.ts === null && b.ts !== null) return _brainOrderDesc ? 1 : -1;
      return _brainOrderDesc ? (b.idx - a.idx) : (a.idx - b.idx);
    });
    var _bNodesAll = _bNodesIndexed.map(function(x) { return x.nd; });
    var _bNodes = _bNodesAll.filter(function(nd) {
      if (!nd) return false;
      var meta = _brainCatMeta(nd);
      if (_brainFilterCat !== 'all' && meta.key !== _brainFilterCat) return false;
      if (_brainSearchQ) {
        var hay = (String(nd.label || '') + ' ' + String(nd.details || '')).toLowerCase();
        if (hay.indexOf(_brainSearchQ) === -1) return false;
      }
      return true;
    });
    window._toggleBrainListOrder = function() {
      window._brainListOrder = (_brainOrderDesc ? 'asc' : 'desc');
      renderSettings('brain');
    };
    window._setBrainFilterCat = function(cat) {
      window._brainFilterCat = cat || 'all';
      renderSettings('brain');
    };
    window._onBrainSearch = function(val) {
      window._brainSearchQ = String(val || '');
      var listEl = document.getElementById('brainEntityQuickList');
      if (!listEl) return;
      var q = window._brainSearchQ.trim().toLowerCase();
      var cards = listEl.querySelectorAll('[data-brain-hay]');
      cards.forEach(function(el) {
        el.style.display = (!q || el.getAttribute('data-brain-hay').indexOf(q) !== -1) ? 'flex' : 'none';
      });
    };
    var _filterCats = [
      { k: 'all', l: _tBrain('brain.all', 'Tous'), c: '#94a3b8' },
      { k: 'person', l: _tBrain('brain.people', 'Proches'), c: '#f472b6' },
      { k: 'project', l: _tBrain('brain.projects', 'Projets'), c: '#a78bfa' },
      { k: 'place', l: _tBrain('brain.places', 'Lieux'), c: '#34d399' },
      { k: 'preference', l: _tBrain('brain.tastes', 'Goûts'), c: '#fbbf24' },
      { k: 'concept', l: _tBrain('brain.other', 'Autres'), c: '#38bdf8' }
    ];
    var _filterBarHtml =
      '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px;">' +
        '<input type="search" id="brainSearchInput" class="form-input" value="' + esc(window._brainSearchQ || '') + '" placeholder="' + _tBrain('brain.search', 'Rechercher un souvenir...') + '" oninput="window._onBrainSearch(this.value)" style="flex:1;min-width:160px;height:32px;font-size:0.74em;padding:0 10px;">' +
        '<button type="button" onclick="window._brainListAdd()" style="height:32px;padding:0 11px;border-radius:8px;border:1px solid rgba(0,212,255,0.4);background:rgba(0,212,255,0.1);color:var(--cyan);font-size:0.72em;font-weight:700;cursor:pointer;">' + _tBrain('brain.addMemory', '+ Ajouter un souvenir') + '</button>' +
      '</div>' +
      '<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:8px;">' +
        _filterCats.map(function(fc) {
          var act = _brainFilterCat === fc.k;
          return '<button type="button" onclick="window._setBrainFilterCat(\'' + fc.k + '\')" style="padding:3px 9px;border-radius:999px;font-size:0.67em;font-weight:600;cursor:pointer;border:1px solid ' + (act ? fc.c : 'rgba(255,255,255,0.1)') + ';background:' + (act ? fc.c + '22' : 'rgba(255,255,255,0.03)') + ';color:' + (act ? fc.c : '#94a3b8') + ';">' + esc(fc.l) + '</button>';
        }).join('') +
      '</div>';

    var _bListHtml = _bNodesAll.length
      ? _filterBarHtml +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:9px;margin-bottom:4px;">' +
          '<span style="font-size:0.71em;color:var(--text-muted);font-weight:600;">Souvenirs (' + _bNodes.length + '/' + _bNodesAll.length + ')</span>' +
          '<button type="button" onclick="window._toggleBrainListOrder()" style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.1);color:#94a3b8;border-radius:6px;padding:2px 8px;font-size:0.68em;cursor:pointer;">' +
            (_brainOrderDesc ? '↓ Plus récents' : '↑ Plus anciens') +
          '</button>' +
        '</div>' +
        '<div id="brainEntityQuickList" style="display:flex;flex-direction:column;gap:6px;max-height:220px;overflow-y:auto;margin-top:4px;padding-right:2px;">' +
        _bNodes.map(function(nd) {
          var canEdit = !!window._brainEditMode;
          var meta = _brainCatMeta(nd);
          var hay = esc((String(nd.label || '') + ' ' + String(nd.details || '')).toLowerCase());
          var dtStr = nd.updatedAt ? new Date(nd.updatedAt).toLocaleDateString('fr-FR', { day:'2-digit', month:'short' }) : '';
          return '<div data-brain-hay="' + hay + '" style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding:9px 11px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.07);border-left:3px solid ' + meta.color + ';">' +
            '<div style="min-width:0;flex:1;">' +
              '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                '<span style="width:7px;height:7px;border-radius:50%;background:' + meta.color + ';flex-shrink:0;"></span>' +
                '<span style="font-size:0.79em;font-weight:700;color:#e2e8f0;">' + esc(nd.label || nd.id) + '</span>' +
                '<span style="font-size:0.61em;padding:1px 6px;border-radius:999px;background:' + meta.color + '1c;color:' + meta.color + ';font-weight:700;">' + esc(meta.label) + '</span>' +
                (dtStr ? '<span style="font-size:0.61em;color:var(--text-dim);margin-left:auto;">' + esc(dtStr) + '</span>' : '') +
              '</div>' +
              (nd.details ? '<div style="font-size:0.71em;color:var(--text-muted);line-height:1.42;margin-top:3px;word-break:break-word;">' + esc(nd.details) + '</div>' : '') +
            '</div>' +
            (canEdit && nd.id !== 'utilisateur'
              ? '<div style="display:flex;gap:4px;flex-shrink:0;">' +
                  '<button type="button" onclick="window._brainListEdit(\'' + esc(nd.id).replace(/'/g, '') + '\')" style="background:rgba(56,189,248,0.12);border:1px solid rgba(56,189,248,0.3);color:#38bdf8;border-radius:6px;padding:3px 7px;font-size:0.68em;cursor:pointer;">Éditer</button>' +
                  '<button type="button" onclick="window._brainListDel(\'' + esc(nd.id).replace(/'/g, '') + '\')" style="background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.3);color:#fca5a5;border-radius:6px;padding:3px 7px;font-size:0.68em;cursor:pointer;">×</button>' +
                '</div>'
              : '') +
          '</div>';
        }).join('') +
        '</div>'
      : '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;flex-wrap:wrap;">' +
          '<div style="font-size:0.74em;color:var(--text-muted);font-style:italic">Le réseau neuronal est vide. Il se construira au fil de vos échanges personnels avec E.V.A.</div>' +
          '<button type="button" onclick="window._brainListAdd()" style="height:30px;padding:0 11px;border-radius:8px;border:1px solid rgba(0,212,255,0.4);background:rgba(0,212,255,0.1);color:var(--cyan);font-size:0.71em;font-weight:700;cursor:pointer;">' + _tBrain('brain.addMemory', '+ Ajouter un souvenir') + '</button>' +
        '</div>';

    c.innerHTML =
      '<div class="settings-section">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">' +
        '<div class="settings-section-title" style="margin:0;">' + _tBrain('brain.title', 'Cerveau & Mémoire Évolutive') + '</div>' +
        '<div style="display:flex;gap:6px;font-size:0.68em;">' +
          '<span style="padding:3px 9px;border-radius:999px;background:rgba(56,189,248,0.12);color:#38bdf8;border:1px solid rgba(56,189,248,0.28);">' + _bNodesAll.length + ' nœuds</span>' +
          '<span style="padding:3px 9px;border-radius:999px;background:rgba(167,139,250,0.12);color:#c4b5fd;border:1px solid rgba(167,139,250,0.28);">' + _bLinks.length + ' liens</span>' +
        '</div>' +
      '</div>' +
      '<div style="font-size:0.73em;color:var(--text-muted);margin-bottom:12px;line-height:1.5">' + _tBrain('brain.sub', 'Votre mémoire personnelle : E.V.A y retient vos proches, goûts et projets importants. Touchez un nœud pour voir ou modifier.') + '</div>' +
      '<div id="brainMapContainer" style="width:100%;height:300px;background:radial-gradient(circle at 50% 42%,rgba(22,30,52,0.96),rgba(9,12,20,0.99));border:1px solid rgba(0,212,255,0.26);border-radius:16px;position:relative;overflow:hidden;margin-bottom:14px;box-shadow:inset 0 0 36px rgba(0,0,0,0.65),0 10px 28px rgba(0,0,0,0.35);">' +
      '<canvas id="brainCanvas" style="position:absolute;top:0;left:0;width:100%;height:100%;"></canvas>' +
      '</div>' +
      '<div class="settings-row">' +
        '<div><div class="settings-row-label">Apprentissage adaptatif</div>' +
        '<div class="settings-row-sub">Enrichir automatiquement les souvenirs personnels</div></div>' +
        '<label class="eva-switch"><input type="checkbox" id="sAdaptation"' + (S.adaptationEnabled ? ' checked' : '') + ' onchange="toggleAdaptation(this.checked)"><span class="eva-switch-track"></span></label>' +
      '</div>' +
      '<div class="settings-row">' +
        '<div><div class="settings-row-label">Mode Édition</div>' +
        '<div class="settings-row-sub">Ajouter, corriger ou retirer des nœuds manuellement</div></div>' +
        '<label class="eva-switch"><input type="checkbox" id="sBrainEditMode" ' + (window._brainEditMode ? 'checked' : '') + ' onchange="toggleBrainEditMode(this.checked);renderSettings(\'brain\');"><span class="eva-switch-track"></span></label>' +
      '</div>' +
      '<div id="brainEditWarning" style="display:' + (window._brainEditMode ? 'block' : 'none') + ';background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.28);color:#bae6fd;padding:9px 11px;border-radius:10px;margin:8px 0 10px;font-size:0.74em;line-height:1.45;">' +
      '<strong>Conseil :</strong> Rédigez à la <strong>3ème personne</strong> (ex : « L\'utilisateur aime… », « Ma copine travaille dans… ») pour éviter toute confusion de rôle.</div>' +
      _bListHtml +
      (S.evaMemory && S.evaMemory.lastUpdated ? '<div style="font-size:0.68em;color:var(--text-dim);margin-top:8px;">Dernière mise à jour : ' + new Date(S.evaMemory.lastUpdated).toLocaleDateString('fr-FR') + '</div>' : '') +
      '</div>' +
      '<div class="settings-section">' +
      '<div class="settings-section-title">Sauvegarde &amp; Export</div>' +
      '<div style="display:flex;gap:10px;margin-bottom:10px">' +
      '<button class="btn btn-secondary" onclick="exportEvaMemory()" style="flex:1">💾 Exporter</button>' +
      '<button class="btn btn-secondary" onclick="document.getElementById(\'importMemoryInput\').click()" style="flex:1">📂 Importer</button>' +
      '<input type="file" id="importMemoryInput" accept=".json" style="display:none" onchange="importEvaMemory(event)">' +
      '</div>' +
      '<button class="btn btn-danger" onclick="resetEvaMemory()" style="width:100%;margin-top:5px" '+(S.evaMemory && S.evaMemory.nodes ? '':'disabled')+'>🗑️ Effacer la mémoire neuronale</button>' +
      '</div>';

      window._openBrainNodeModal = function(existingNode) {
        var oldM = document.getElementById('brainInlineEditorModal');
        if (oldM) oldM.remove();
        var isNew = !existingNode;
        var modal = document.createElement('div');
        modal.id = 'brainInlineEditorModal';
        modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.78);backdrop-filter:blur(6px);z-index:99999;display:flex;align-items:center;justify-content:center;padding:18px;';
        var curType = (existingNode && existingNode.type) || 'concept';
        modal.innerHTML =
          '<div style="background:var(--surface);border:1px solid rgba(0,212,255,0.35);border-radius:16px;padding:20px;width:100%;max-width:420px;box-shadow:0 20px 60px rgba(0,0,0,0.75);">' +
            '<div style="color:var(--cyan);font-family:Orbitron,monospace;font-size:0.95em;font-weight:700;margin-bottom:14px;">' + (isNew ? 'NOUVEAU SOUVENIR' : 'MODIFIER LE SOUVENIR') + '</div>' +
            '<div class="form-field"><label class="form-label">Nom</label><input type="text" id="bModalLbl" class="form-input" value="' + esc((existingNode && (existingNode.label || existingNode.id)) || '') + '" placeholder="Ex: Clara, Projet Web, Lyon..."></div>' +
            '<div class="form-field"><label class="form-label">Catégorie</label><select id="bModalType" class="form-select">' +
              '<option value="person"' + (curType==='person'?' selected':'') + '>Proche / Personne</option>' +
              '<option value="project"' + (curType==='project'?' selected':'') + '>Projet</option>' +
              '<option value="place"' + (curType==='place'?' selected':'') + '>Lieu</option>' +
              '<option value="preference"' + ((curType==='preference'||curType==='interest')?' selected':'') + '>Goût / Préférence</option>' +
              '<option value="concept"' + (['person','project','place','preference','interest'].indexOf(curType)===-1?' selected':'') + '>Autre concept</option>' +
            '</select></div>' +
            '<div class="form-field"><label class="form-label">Détails (3e personne)</label><textarea id="bModalDet" class="form-textarea" style="min-height:84px;" placeholder="Ex: L\'utilisateur travaille sur...">' + esc((existingNode && existingNode.details) || '') + '</textarea></div>' +
            '<div style="display:flex;gap:8px;margin-top:16px;">' +
              '<button type="button" id="bModalCancel" class="btn btn-secondary" style="flex:1;">Annuler</button>' +
              '<button type="button" id="bModalSave" class="btn btn-primary" style="flex:1;">Enregistrer</button>' +
            '</div>' +
          '</div>';
        document.body.appendChild(modal);
        modal.querySelector('#bModalCancel').onclick = function() { modal.remove(); };
        modal.onclick = function(ev) { if (ev.target === modal) modal.remove(); };
        modal.querySelector('#bModalSave').onclick = function() {
          var lbl = modal.querySelector('#bModalLbl').value.trim();
          var tp = modal.querySelector('#bModalType').value;
          var det = modal.querySelector('#bModalDet').value.trim();
          if (!lbl) return toast('Nom requis', 'warning');
          if (!S.evaMemory) S.evaMemory = { nodes: [], links: [] };
          if (!Array.isArray(S.evaMemory.nodes)) S.evaMemory.nodes = [];
          if (!Array.isArray(S.evaMemory.links)) S.evaMemory.links = [];
          var nowIso = new Date().toISOString();
          if (isNew) {
            var newId = 'node_' + Date.now();
            S.evaMemory.nodes.push({ id: newId, label: lbl, type: tp, details: det, group: 2, updatedAt: nowIso });
            if (S.evaMemory.nodes.some(function(n) { return n && n.id === 'utilisateur'; })) {
              S.evaMemory.links.push({ source: 'utilisateur', target: newId, label: tp === 'place' ? 'lieu' : (tp === 'project' ? 'travaille sur' : (tp === 'person' ? 'connaît' : 'lié à')) });
            }
          } else {
            existingNode.label = lbl;
            existingNode.type = tp;
            existingNode.details = det;
            existingNode.updatedAt = nowIso;
          }
          S.evaMemory.lastUpdated = nowIso;
          if (S.user && typeof db !== 'undefined') db.collection('users').doc(S.user.uid).set({ evaMemory: S.evaMemory }, { merge: true });
          modal.remove();
          renderSettings('brain');
        };
      };
      window._brainListAdd = function() { window._openBrainNodeModal(null); };
      window._brainListEdit = function(nid) {
        if (!S.evaMemory || !Array.isArray(S.evaMemory.nodes)) return;
        var nd = S.evaMemory.nodes.find(function(x) { return x.id === nid; });
        if (nd) window._openBrainNodeModal(nd);
      };
      window._brainListDel = function(nid) {
        if (!S.evaMemory || !Array.isArray(S.evaMemory.nodes)) return;
        if (!confirm('Supprimer ce nœud de la mémoire ?')) return;
        S.evaMemory.nodes = S.evaMemory.nodes.filter(function(x) { return x.id !== nid; });
        S.evaMemory.links = (S.evaMemory.links || []).filter(function(l) { return l.source !== nid && l.target !== nid; });
        S.evaMemory.lastUpdated = new Date().toISOString();
        if (S.user && typeof db !== 'undefined') db.collection('users').doc(S.user.uid).set({ evaMemory: S.evaMemory }, { merge: true });
        renderSettings('brain');
      };
      setTimeout(renderBrainMap, 100);

  } else if (section === 'account') {
    var isGoogleUser = S.user && S.user.providerData && S.user.providerData.some(function(p){return p.providerId==='google.com';});
    var hasPassword = S.user && S.user.providerData && S.user.providerData.some(function(p){return p.providerId==='password';});
    var isGoogleOnly = isGoogleUser && !hasPassword;
    var hasAstralConn = !!(p.astralConnect && p.astralConnect.linked);
    var hasEmpRTotp = !!(p.astralEmployee && p.astralEmployee.certified);
    var connLabel = (hasAstralConn ? '⚡ Astral Connect' + (isGoogleUser || hasPassword ? ' + ' : '') : '') +
      (isGoogleUser && hasPassword ? '🔵 Google + 🔑 Mot de passe' : isGoogleUser ? '🔵 Google' : hasPassword ? '📧 Email/Mot de passe' : (!hasAstralConn ? '🔑 Session Astral' : ''));
    c.innerHTML =
      '<form style="display:none" aria-hidden="true"><input type="text" name="fake_email_to_prevent_autofill"><input type="password" name="fake_password_to_prevent_autofill"></form>' +
      '<div class="settings-section">' +
      '<div class="settings-section-title">Mon Compte</div>' +
      '<div class="settings-row"><div class="settings-row-label">Email actuel</div><div style="font-size:0.78em;color:var(--text-muted)">'+esc((S.user&&S.user.email)||'—')+'</div></div>' +
      '<div class="settings-row"><div class="settings-row-label">Rôle</div><div style="color:var(--cyan);font-size:0.82em">'+esc({creator:'👑 Créateur',developer:'⚙️ Développeur',creator_wife:'💎 Épouse du créateur',user:'👤 Utilisateur'}[(p.role||'user').toLowerCase()]||p.role||'user') + (hasEmpRTotp ? ' · 🛡️ ' + esc(p.astralEmployee.roleTitle || 'Employé Astral') : '') + '</div></div>' +
      '<div class="settings-row"><div class="settings-row-label">Connexion</div><div style="font-size:0.76em;color:var(--text-muted)">'+connLabel+'</div></div>' +
      '</div>' +
      (!isGoogleUser ?
        '<div class="settings-section">' +
        '<div class="settings-section-title">Changer l\'adresse email</div>' +
        '<div class="form-field"><label class="form-label">Nouvel email</label><input type="email" class="form-input" id="sNewEmail" name="eva_new_email" autocomplete="off" readonly onfocus="this.removeAttribute(\'readonly\')" placeholder="nouveau@email.com"></div>' +
        '<div class="form-field"><label class="form-label">Mot de passe actuel (confirmation)</label><input type="password" class="form-input" id="sEmailPassword" name="eva_email_pwd" autocomplete="new-password" placeholder="••••••••"></div>' +
        '<button class="btn btn-secondary" onclick="changeEmail()" style="margin-top:4px">Mettre à jour l\'email</button>' +
        '</div>'
      : '') +
      '<div class="settings-section">' +
      '<div class="settings-section-title">'+(isGoogleOnly ? 'Créer un mot de passe' : 'Changer le mot de passe')+'</div>' +
      '<div style="font-size:0.74em;color:var(--text-muted);margin-bottom:10px">'+(isGoogleOnly ? 'Ajoutez un mot de passe à votre compte Google pour pouvoir vous connecter sans Google.' : '')+'</div>' +
      (isGoogleOnly ? '' : '<div class="form-field"><label class="form-label">Mot de passe actuel</label><input type="password" class="form-input" id="sCurPassword" name="eva_cur_pwd" autocomplete="new-password" placeholder="••••••••"></div>') +
      '<div class="form-field"><label class="form-label">Nouveau mot de passe</label><input type="password" class="form-input" id="sNewPassword" name="eva_new_pwd" autocomplete="new-password" placeholder="Minimum 6 caractères"></div>' +
      '<div class="form-field"><label class="form-label">Confirmer le mot de passe</label><input type="password" class="form-input" id="sConfPassword" name="eva_conf_pwd" autocomplete="new-password" placeholder="Idem ci-dessus"></div>' +
      '<button class="btn btn-secondary" onclick="changePassword()" style="margin-top:4px">'+(isGoogleOnly ? 'Créer le mot de passe' : 'Mettre à jour le mot de passe')+'</button>' +
              '</div>' +
        '<div class="settings-section">' +
        '<div class="settings-section-title">Sessions Actives</div>' +
        '<div style="font-size:0.74em;color:var(--text-muted);margin-bottom:10px">Où votre compte est actuellement connecté.</div>' +
        '<div id="accountSessionsList" style="display:flex;flex-direction:column;gap:8px;font-size:0.85em;color:var(--text-dim);">Chargement...</div>' +
        '</div>' +
        '<div class="settings-section">' +
        '<div class="settings-section-title">Danger zone</div>' +
      '<div style="display:flex;flex-direction:column;gap:8px">' +
      '<button class="btn btn-secondary" onclick="var out=(window.eva?\'/app-login.html\':\'/\');if(window.evaSignOut){window.evaSignOut(out);}else{auth.signOut().then(function(){window.location.href=out;});}">🚪 Se déconnecter</button>' +
      '<button class="btn btn-danger" onclick="if(confirm(\'Supprimer toutes les conversations ? Cette action est irréversible.\'))clearAllConvs()">🗑️ Effacer toutes les conversations</button>' +
      '<button class="btn btn-danger" onclick="deleteMyAccount()" style="margin-top:4px">⛔ Supprimer mon compte</button>' +
      '</div>' +
      '<div style="font-size:0.68em;color:var(--text-dim);margin-top:8px">La suppression du compte est irréversible. Toutes vos données seront effacées définitivement.</div>' +
      '</div>';

    setTimeout(loadSessions, 100);
      setTimeout(renderAccountDevices, 100);
  } else if (section === 'notifications') {
    var isPcApp = !!(window.eva && window.eva.app);
    var ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
    var isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    var isIos = /iPhone|iPad|iPod/i.test(ua);
    var isStandalonePwa = !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || !!(window.navigator && window.navigator.standalone);
    var notifPerm = isPcApp ? 'granted' : (('Notification' in window) ? Notification.permission : 'unavailable');
    var nPrefs = (typeof window.getNotifPrefs === 'function') ? window.getNotifPrefs() : {
      enabled: true, calendar: true, reminders: true, cloudworks: true, sound: true, dndEnabled: false, dndStart: '22:00', dndEnd: '08:00'
    };

    var envBadge = isPcApp
      ? { label: 'Application PC Windows', color: '#38bdf8', bg: 'rgba(56,189,248,0.12)', desc: 'Notifications natives Windows 10/11 et barre des tâches (aucun token Push requis).' }
      : (isMobileUa
        ? { label: isStandalonePwa ? 'Mobile (PWA installée)' : 'Navigateur Mobile', color: '#a855f7', bg: 'rgba(168,85,247,0.12)', desc: isIos && !isStandalonePwa ? 'Sur iOS Safari, ajoutez E.V.A à l\'écran d\'accueil pour recevoir les alertes Push.' : 'Notifications Service Worker Web Push optimisées mobile.' }
        : { label: 'Navigateur Web PC', color: '#10b981', bg: 'rgba(16,185,129,0.12)', desc: 'Alertes directes + Firebase Cloud Messaging lorsque votre session web est active.' });

    var permBadge = notifPerm === 'granted'
      ? '<span style="display:inline-flex;align-items:center;gap:5px;color:#4ade80;font-weight:700;font-size:0.78em;"><span style="width:7px;height:7px;border-radius:50%;background:#4ade80;box-shadow:0 0 8px #4ade80;"></span>Actives</span>'
      : notifPerm === 'denied'
        ? '<span style="display:inline-flex;align-items:center;gap:5px;color:#f87171;font-weight:700;font-size:0.78em;"><span style="width:7px;height:7px;border-radius:50%;background:#f87171;"></span>Bloquées</span>'
        : notifPerm === 'unavailable'
          ? '<span style="color:#fbbf24;font-weight:700;font-size:0.78em;">Indisponibles</span>'
          : '<span style="color:#fbbf24;font-weight:700;font-size:0.78em;">Non configurées</span>';

    var hasFcmToken = !!(typeof _fcmToken !== 'undefined' && _fcmToken);
    var _knownDevices = (S.profile && Array.isArray(S.profile.fcmDevices)) ? S.profile.fcmDevices.filter(function(d){ return d && d.token; }) : [];
    var _knownTokenSet = new Set(_knownDevices.map(function(d){ return d.token; }));
    var _legacyTokens = (S.profile && Array.isArray(S.profile.fcmTokens)) ? S.profile.fcmTokens.filter(function(t){ return t && !_knownTokenSet.has(t); }) : [];
    var _allDevices = _knownDevices.concat(_legacyTokens.map(function(t){ return { token: t, name: 'Appareil enregistré', registeredAt: null, legacy: true }; }));

    var svgBell = '<svg viewBox="0 0 24 24" width="15" height="15" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';
    var svgMobile = '<svg viewBox="0 0 24 24" width="16" height="16" stroke="var(--cyan)" fill="none" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>';
    var svgDesktop = '<svg viewBox="0 0 24 24" width="16" height="16" stroke="var(--cyan)" fill="none" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>';
    var catLabels = { calendar: 'Agenda', cloudworks: 'CloudWorks', reminders: 'Rappel Live', test: 'Test', general: 'Système' };

    var notifLog = Array.isArray(window._evaNotifLog) ? window._evaNotifLog : [];
    var logHtml = notifLog.length
      ? notifLog.slice(0, 8).map(function(entry) {
          var tStr = entry.at ? new Date(entry.at).toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit', second:'2-digit' }) : '';
          var cLabel = catLabels[entry.category] || 'Système';
          return '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);font-size:0.74em;">' +
            '<div style="min-width:0;flex:1;">' +
              '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                '<strong style="color:var(--text);">' + esc(entry.title) + '</strong>' +
                '<span style="font-size:0.84em;padding:1px 7px;border-radius:999px;background:rgba(0,212,255,0.09);border:1px solid rgba(0,212,255,0.2);color:var(--cyan);">' + esc(cLabel) + '</span>' +
              '</div>' +
              '<div style="color:var(--text-muted);margin-top:3px;">' + esc(entry.body) + '</div>' +
            '</div>' +
            '<div style="text-align:right;flex-shrink:0;">' +
              '<div style="color:' + (entry.delivered ? '#4ade80' : '#f87171') + ';font-size:0.88em;font-weight:600;">' + esc(entry.channel) + '</div>' +
              '<div style="color:var(--text-dim);margin-top:2px;">' + tStr + '</div>' +
            '</div>' +
          '</div>';
        }).join('')
      : '<div style="font-size:0.75em;color:var(--text-muted);padding:10px 0;">Aucune notification émise durant cette session.</div>';

    c.innerHTML =
      '<div class="settings-section">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:12px;">' +
        '<div class="settings-section-title" style="margin:0;display:flex;align-items:center;gap:8px;">' + svgBell + ' Centre de Notifications</div>' +
        '<span style="font-size:0.68em;font-weight:700;padding:3px 10px;border-radius:999px;background:'+envBadge.bg+';border:1px solid '+envBadge.color+'44;color:'+envBadge.color+';">' + envBadge.label + '</span>' +
      '</div>' +

      '<div style="background:linear-gradient(135deg,rgba(0,212,255,0.05),rgba(18,18,22,0.9));border:1px solid var(--border);border-radius:14px;padding:14px 16px;margin-bottom:14px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:6px;">' +
          '<div style="font-size:0.82em;font-weight:700;color:var(--text);display:flex;align-items:center;gap:8px;">Statut système : ' + permBadge + '</div>' +
          (!isPcApp
            ? '<div style="font-size:0.71em;color:var(--text-muted);padding:2px 9px;border-radius:999px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);">' + (hasFcmToken ? 'Push Cloud FCM actif' : 'Canal local navigateur') + '</div>'
            : '<div style="font-size:0.71em;color:#38bdf8;padding:2px 9px;border-radius:999px;background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.25);">Windows Native Toast API</div>') +
        '</div>' +
        '<div style="font-size:0.74em;color:var(--text-muted);line-height:1.55;margin-bottom:12px;">' + envBadge.desc + '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
          (!isPcApp && notifPerm !== 'granted' && notifPerm !== 'denied' && notifPerm !== 'unavailable'
            ? '<button class="btn btn-primary" onclick="activateNotifications()" style="flex:1;min-width:170px;">Autoriser les notifications</button>'
            : '') +
          (!isPcApp && notifPerm === 'granted' && !hasFcmToken
            ? '<button class="btn btn-primary" onclick="activateNotifications()" style="flex:1;min-width:150px;">Activer Push Cloud</button>'
            : '') +
          '<button class="btn btn-secondary" onclick="testNotification()" style="flex:1;min-width:160px;border-color:rgba(56,189,248,0.45);color:#38bdf8;">Tester une notification</button>' +
          (!isPcApp && notifPerm === 'granted' && hasFcmToken
            ? '<button class="btn btn-secondary" onclick="deactivateNotifications()">Couper Push sur cet appareil</button>'
            : '') +
        '</div>' +
        (notifPerm === 'denied'
          ? '<div style="background:rgba(248,113,113,0.1);border:1px solid rgba(248,113,113,0.3);border-radius:9px;padding:9px 12px;margin-top:10px;font-size:0.73em;color:#fca5a5;">Les notifications sont bloquées par votre navigateur. Cliquez sur le cadenas dans la barre d\'adresse (ou dans les réglages système mobile) pour autoriser E.V.A.</div>'
          : '') +
      '</div>' +

      '<div class="settings-row">' +
        '<div><div class="settings-row-label">Activer le Centre de Notifications</div><div class="settings-row-sub">Synchronisé entre Application PC Windows, Web et Mobile PWA</div></div>' +
        '<label class="eva-switch"><input type="checkbox" '+(nPrefs.enabled?'checked':'')+' onchange="window.saveNotifPref&&window.saveNotifPref({enabled:this.checked});toast(this.checked?\'Notifications activées\':\'Notifications mises en pause\',\'info\');"><span class="eva-switch-track"></span></label>' +
      '</div>' +
      '<div class="settings-row">' +
        '<div><div class="settings-row-label">Événements Agenda (15 min avant)</div><div class="settings-row-sub">Rappel automatique avant vos rendez-vous Agenda &amp; Google Agenda</div></div>' +
        '<label class="eva-switch"><input type="checkbox" '+(nPrefs.calendar?'checked':'')+' onchange="window.saveNotifPref&&window.saveNotifPref({calendar:this.checked})"><span class="eva-switch-track"></span></label>' +
      '</div>' +
      '<div class="settings-row">' +
        '<div><div class="settings-row-label">Tâches CloudWorks PC <span class="cw-nav-exp-badge" style="margin-left:4px;">EXP</span></div><div class="settings-row-sub">Notification quand une exécution distante ou locale se termine sur votre PC</div></div>' +
        '<label class="eva-switch"><input type="checkbox" '+(nPrefs.cloudworks?'checked':'')+' onchange="window.saveNotifPref&&window.saveNotifPref({cloudworks:this.checked})"><span class="eva-switch-track"></span></label>' +
      '</div>' +
      '<div class="settings-row">' +
        '<div><div class="settings-row-label">Rappels vocaux (Mode Live)</div><div class="settings-row-sub">Alerte à l\'heure prévue lorsqu\'un rappel vocal est programmé en Live</div></div>' +
        '<label class="eva-switch"><input type="checkbox" '+(nPrefs.reminders?'checked':'')+' onchange="window.saveNotifPref&&window.saveNotifPref({reminders:this.checked})"><span class="eva-switch-track"></span></label>' +
      '</div>' +
      '<div class="settings-row">' +
        '<div><div class="settings-row-label">Carillon sonore</div><div class="settings-row-sub">Joue une tonalité discrète intégrée lors d\'une alerte active</div></div>' +
        '<label class="eva-switch"><input type="checkbox" '+(nPrefs.sound?'checked':'')+' onchange="window.saveNotifPref&&window.saveNotifPref({sound:this.checked})"><span class="eva-switch-track"></span></label>' +
      '</div>' +
      '<div class="settings-row" style="flex-wrap:wrap;gap:10px;">' +
        '<div style="flex:1;min-width:180px;"><div class="settings-row-label">Heures calmes (Ne pas déranger)</div><div class="settings-row-sub">Met automatiquement les alertes en sourdine sur la plage définie</div></div>' +
        '<div style="display:flex;align-items:center;gap:8px;">' +
          '<input type="time" id="sNotifDndStart" value="'+esc(nPrefs.dndStart||'22:00')+'" class="form-input" style="width:92px;padding:4px 6px;font-size:0.75em;" onchange="window.saveNotifPref&&window.saveNotifPref({dndStart:this.value})">' +
          '<span style="font-size:0.75em;color:var(--text-muted);">→</span>' +
          '<input type="time" id="sNotifDndEnd" value="'+esc(nPrefs.dndEnd||'08:00')+'" class="form-input" style="width:92px;padding:4px 6px;font-size:0.75em;" onchange="window.saveNotifPref&&window.saveNotifPref({dndEnd:this.value})">' +
          '<label class="eva-switch"><input type="checkbox" '+(nPrefs.dndEnabled?'checked':'')+' onchange="window.saveNotifPref&&window.saveNotifPref({dndEnabled:this.checked})"><span class="eva-switch-track"></span></label>' +
        '</div>' +
      '</div>' +
      '</div>' +

      '<div class="settings-section">' +
      '<div class="settings-section-title">Appareils Web &amp; Mobile enregistrés (' + _allDevices.length + ')</div>' +
      (_allDevices.length === 0 ?
        '<div style="font-size:0.76em;color:var(--text-muted);padding:8px 0">Aucun appareil navigateur/mobile Push enregistré. Sur l\'application PC Windows, les notifications passent directement par le système Windows.</div>'
      : _allDevices.map(function(d) {
          var isCurrent = hasFcmToken && d.token === _fcmToken;
          var dateStr = d.registeredAt ? new Date(d.registeredAt).toLocaleDateString('fr-FR', {day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}) : '—';
          var devIcon = /Android|iPhone|iPad/i.test(d.name || '') ? svgMobile : svgDesktop;
          return '<div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--border)">' +
            '<div style="width:32px;height:32px;border-radius:9px;background:rgba(0,212,255,0.08);border:1px solid rgba(0,212,255,0.18);display:flex;align-items:center;justify-content:center;flex-shrink:0;">' + devIcon + '</div>' +
            '<div style="flex:1;min-width:0">' +
              '<div style="font-size:0.82em;color:var(--text);font-weight:600;">' + esc(d.name || 'Appareil') + (isCurrent ? ' <span style="color:var(--cyan);font-size:0.82em">(cet appareil)</span>' : '') + '</div>' +
              '<div style="font-size:0.71em;color:var(--text-muted);margin-top:2px">Enregistré le ' + dateStr + '</div>' +
            '</div>' +
            '<button class="btn btn-danger" style="padding:4px 10px;font-size:0.74em;flex-shrink:0" onclick="revokeDevice(this.dataset.token)" data-token="' + esc(d.token) + '">Révoquer</button>' +
          '</div>';
        }).join('')) +
      '</div>' +

      '<div class="settings-section">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">' +
        '<div class="settings-section-title" style="margin:0;">Journal des notifications (' + notifLog.length + ')</div>' +
        (notifLog.length ? '<button type="button" class="btn btn-secondary" style="padding:4px 10px;font-size:0.72em;" onclick="window.clearNotifLog&&window.clearNotifLog()">Vider</button>' : '') +
      '</div>' +
      '<div id="notifRecentLog">' + logHtml + '</div>' +
      '</div>';

  } else if (section === 'dev') {
    var devKey = (S.profile && S.profile.devKey) || '';
    var devLabel = (S.profile && S.profile.devKeyLabel) || '';
    var devRole = (S.profile && S.profile.role) || 'user';
    var roleColors = {creator:'#ffd700',developer:'var(--cyan)',creator_wife:'#ff69b4',user:'#94a3b8'};
    var roleLabels = {creator:'👑 Créateur',developer:'⚙️ Développeur',creator_wife:'💎 Épouse du créateur',user:'👤 Utilisateur'};
    var aSum = (window.EVAAstral && typeof window.EVAAstral.getAstralIdentitySummary === 'function')
      ? window.EVAAstral.getAstralIdentitySummary(S.profile)
      : { hasCertifiedEmployee: false, hasAstralConnect: false, isCertifiedPseudoLocked: false };
    var empObj = (S.profile && S.profile.astralEmployee) || {};
    var connObj = (S.profile && S.profile.astralConnect) || {};
    var acctEmail = (S.user && S.user.email) || (S.profile && S.profile.email) || connObj.email || '—';

    var expTxt = '';
    if (aSum.hasCertifiedEmployee && aSum.expiresAt) {
      try {
        expTxt = new Date(aSum.expiresAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      } catch (_) {}
    }

    var svgShield = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>';
    var svgBolt = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>';
    var svgKey = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>';
    var svgEyeOpen = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';

    var activeRoleColor = esc(roleColors[devRole.toLowerCase()] || roleColors[devRole] || '#94a3b8');
    var activeRoleName = esc(devLabel || roleLabels[devRole.toLowerCase()] || roleLabels[devRole] || devRole);

    c.innerHTML =
      '<div class="settings-section">' +
      '<div class="settings-section-title">Accès &amp; Clés Astral</div>' +
      '<div style="font-size:0.78em;color:var(--text-muted);margin-bottom:14px;line-height:1.5;">' +
      'Identité Astral Hub liée par e-mail, accréditation employé <strong>R-TOTP 60 s</strong> et clé développeur interne.' +
      '</div>' +

      /* 1. Hero Accréditation Globale (strictement aligné sur l'état réel vérifié — zéro statut contradictoire Level 0) */
      '<div style="padding:14px 16px;background:linear-gradient(145deg,rgba(15,23,42,0.88),rgba(8,14,28,0.92));border:1px solid ' + (aSum.isVerifiedInternalAstral ? 'rgba(16,185,129,0.28)' : 'rgba(255,255,255,0.12)') + ';border-radius:14px;margin-bottom:14px;box-shadow:0 8px 24px rgba(0,0,0,0.25);">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">' +
          '<div>' +
            '<div style="font-size:0.7em;text-transform:uppercase;letter-spacing:0.8px;color:var(--text-muted);">Statut du compte</div>' +
            '<div style="font-size:0.86em;font-weight:700;color:var(--text);margin-top:2px;">' + esc(acctEmail) + '</div>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
            '<span style="display:inline-flex;align-items:center;gap:5px;font-size:0.74em;font-weight:700;padding:3px 10px;border-radius:999px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.14);color:' + activeRoleColor + ';">' + (devKey ? activeRoleName : 'Compte standard') + '</span>' +
            (aSum.hasCertifiedEmployee
              ? '<span style="display:inline-flex;align-items:center;gap:5px;font-size:0.74em;font-weight:700;padding:3px 10px;border-radius:999px;background:rgba(16,185,129,0.14);border:1px solid rgba(16,185,129,0.45);color:#34d399;">' + svgShield + ' Certifié ' + esc(aSum.employeeId || '') + ' (L' + aSum.gradeLevel + ')</span>'
              : ((devKey || aSum.connectIsEmployee)
                ? '<span style="display:inline-flex;align-items:center;gap:5px;font-size:0.72em;font-weight:600;padding:3px 10px;border-radius:999px;background:rgba(245,158,11,0.1);border:1px solid rgba(245,158,11,0.3);color:#fbbf24;">R-TOTP requis</span>'
                : '')) +
          '</div>' +
        '</div>' +

        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.07);font-size:0.74em;">' +
          '<div style="padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.025);border:1px solid rgba(255,255,255,0.06);">' +
            '<div style="color:var(--text-muted);font-size:0.9em;margin-bottom:2px;">Astral Connect (E-mail)</div>' +
            '<div style="color:' + (aSum.isEmployee ? '#38bdf8' : '#cbd5e1') + ';font-weight:600;display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
              '<span>' + (aSum.isEmployee ? esc(aSum.roleTitle || 'Employé vérifié') : (aSum.hasAstralConnect ? 'Lié (standard)' : 'Non lié')) + '</span>' +
              '<button type="button" onclick="_linkAstralConnect()" style="background:rgba(0,212,255,0.12);border:1px solid rgba(0,212,255,0.3);color:var(--cyan);border-radius:6px;padding:2px 7px;font-size:0.86em;font-weight:600;cursor:pointer;white-space:nowrap;">' + (aSum.hasAstralConnect ? 'Actualiser' : 'Sync') + '</button>' +
            '</div>' +
          '</div>' +
          '<div style="padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.025);border:1px solid rgba(255,255,255,0.06);">' +
            '<div style="color:var(--text-muted);font-size:0.9em;margin-bottom:2px;">Employé R-TOTP</div>' +
            '<div style="color:' + (aSum.hasCertifiedEmployee ? '#34d399' : '#94a3b8') + ';font-weight:600;">' +
              (aSum.hasCertifiedEmployee
                ? esc(aSum.certifiedDisplayName || aSum.roleTitle) + ' · Certifié'
                : ((devKey || aSum.connectIsEmployee) ? 'En attente de code' : 'Non applicable')) +
            '</div>' +
          '</div>' +
          '<div style="padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.025);border:1px solid rgba(255,255,255,0.06);">' +
            '<div style="color:var(--text-muted);font-size:0.9em;margin-bottom:2px;">Clé Dev Firebase</div>' +
            '<div style="color:' + (devKey ? 'var(--cyan)' : '#94a3b8') + ';font-weight:600;">' +
              (devKey ? 'Active ✓ · ••••••••' : 'Aucune clé') +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      /* 2. Carte Vérification Employé Astral (R-TOTP 60s) */
      '<div style="padding:16px;background:rgba(0,212,255,0.035);border:1px solid rgba(0,212,255,0.24);border-radius:14px;margin-bottom:14px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap;">' +
          '<div style="display:flex;align-items:center;gap:7px;font-size:0.86em;font-weight:700;color:var(--cyan);">' + svgShield + ' <span>Vérification Employé Astral (R-TOTP)</span></div>' +
          (aSum.hasCertifiedEmployee
            ? '<span style="font-size:0.68em;font-weight:700;letter-spacing:0.5px;padding:2px 8px;border-radius:999px;background:rgba(16,185,129,0.14);border:1px solid rgba(16,185,129,0.4);color:#34d399;">CERTIFIÉ PERMANENT</span>'
            : '<span style="font-size:0.68em;font-weight:700;letter-spacing:0.5px;padding:2px 8px;border-radius:999px;background:rgba(0,212,255,0.1);border:1px solid rgba(0,212,255,0.28);color:#7dd3fc;">ÉQUIPE ASTRAL (L1+)</span>') +
        '</div>' +
        '<div style="font-size:0.73em;color:var(--text-muted);margin-bottom:12px;line-height:1.45;">' +
          'Réservé aux membres de l\'équipe Astral disposant d\'un grade supérieur à Level 0. Une rétrogradation en Level 0 révoque automatiquement cet accès.' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:10px;">' +
          '<div class="form-field" style="margin:0;">' +
            '<label class="form-label" style="font-size:0.72em;">Identifiant employé</label>' +
            '<input type="text" class="form-input" id="sAstralEmployeeId" placeholder="AAAA-0000" maxlength="9" value="' + esc(aSum.isEmployee ? (aSum.employeeId || '') : '') + '" autocomplete="off" spellcheck="false" style="text-transform:uppercase;font-family:monospace;letter-spacing:1.5px;font-weight:600;" oninput="_onAstralEmpIdInput(this)">' +
          '</div>' +
          '<div class="form-field" style="margin:0;">' +
            '<label class="form-label" style="font-size:0.72em;">Code rotatif 6 chiffres</label>' +
            '<input type="text" class="form-input" id="sAstralTotpCode" placeholder="000000" maxlength="6" inputmode="numeric" autocomplete="one-time-code" style="font-family:monospace;letter-spacing:4px;font-weight:700;" oninput="_onAstralTotpInput(this)" onkeydown="if(event.key===\'Enter\')_submitAstralRTotp()">' +
          '</div>' +
        '</div>' +
        '<div id="sAstralTotpStatus" style="display:none;margin:8px 0 10px;padding:8px 11px;border-radius:9px;font-size:0.77em;line-height:1.4;"></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
          '<button type="button" class="btn btn-primary" id="btnVerifyAstralTotp" onclick="_submitAstralRTotp()">' + svgShield + (aSum.hasCertifiedEmployee ? ' Re-vérifier' : ' Vérifier R-TOTP') + '</button>' +
          (aSum.hasCertifiedEmployee ? '<button type="button" class="btn btn-secondary" onclick="_unlinkAstralTarget(\'employee\')">Dissocier</button>' : '') +
        '</div>' +
      '</div>' +

      /* 3. Carte Astral Mail — visible UNIQUEMENT si grade Level 4+ vérifié ou adresse @astraltechnologie.fr attribuée */
      (aSum.hasAstralMailbox
        ? '<div style="padding:16px;background:rgba(167,139,250,0.04);border:1px solid rgba(167,139,250,0.24);border-radius:14px;margin-bottom:14px;">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap;">' +
              '<div style="display:flex;align-items:center;gap:7px;font-size:0.86em;font-weight:700;color:#c4b5fd;">' +
                '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><polyline points="22,6 12,13 2,6"/></svg>' +
                '<span>Astral Mail &amp; Charte Commune</span>' +
              '</div>' +
              '<span style="font-size:0.68em;font-weight:700;letter-spacing:0.4px;padding:2px 8px;border-radius:999px;background:rgba(167,139,250,0.14);border:1px solid rgba(167,139,250,0.38);color:#c4b5fd;">ASTRAL HUB</span>' +
            '</div>' +
            '<div style="font-size:0.73em;color:var(--text-muted);margin-bottom:10px;line-height:1.45;">' +
              'Messagerie officielle <strong>' + esc(aSum.assignedAstralMail || '@astraltechnologie.fr') + '</strong>, templates brandés et logos communs reliés à Astral Hub.' +
            '</div>' +
            '<div id="sAstralMailStatusLine" style="font-size:0.74em;color:#cbd5e1;margin-bottom:10px;">Boîte intégrée active dans l\'onglet <strong>Mails</strong>' + (aSum.gradeLevel >= 4 ? ' (accès Level 4+)' : '') + '.</div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
              '<button type="button" class="btn btn-primary" onclick="if(typeof closeSettingsModal===\'function\')closeSettingsModal();if(typeof setView===\'function\')setView(\'mail\');if(window.EVAMail&&window.EVAMail.setProvider)window.EVAMail.setProvider(\'astral\');">Ouvrir Astral Mail</button>' +
              '<button type="button" class="btn btn-secondary" onclick="_linkAstralConnect()">Synchroniser session mail</button>' +
            '</div>' +
          '</div>'
        : '') +

      /* 4. Carte Clé Développeur Firebase (toujours masquée par défaut + bouton œil) */
      '<div style="padding:16px;background:var(--surface2);border:1px solid var(--border);border-radius:14px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap;">' +
          '<div style="display:flex;align-items:center;gap:7px;font-size:0.86em;font-weight:700;color:var(--text);">' + svgKey + ' <span>Clé Développeur (Firebase)</span></div>' +
          '<span style="font-size:0.68em;color:var(--text-muted);padding:2px 8px;border-radius:999px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);">Masquée par défaut</span>' +
        '</div>' +
        '<div class="form-field" style="margin:0;">' +
          '<label class="form-label" style="font-size:0.72em;">Clé d\'accès interne</label>' +
          '<div style="position:relative;display:flex;align-items:center;">' +
            '<input type="password" class="form-input" id="sDevKey" placeholder="ASTRAL-XXXXX-XXXXX" value="' + esc(devKey) + '" autocomplete="new-password" spellcheck="false" style="padding-right:42px;font-family:monospace;letter-spacing:0.6px;width:100%;">' +
            '<button type="button" id="btnToggleDevKey" onclick="_toggleDevKeyVisibility()" aria-label="Afficher ou masquer la clé développeur" title="Afficher / masquer" style="position:absolute;right:6px;top:50%;transform:translateY(-50%);width:30px;height:30px;display:flex;align-items:center;justify-content:center;background:transparent;border:none;color:var(--text-muted);cursor:pointer;border-radius:8px;transition:color 0.2s,background 0.2s;" onmouseover="this.style.color=\'var(--cyan)\';this.style.background=\'rgba(255,255,255,0.06)\'" onmouseout="this.style.color=\'var(--text-muted)\';this.style.background=\'transparent\'">' + svgEyeOpen + '</button>' +
          '</div>' +
          '<div class="settings-row-sub" style="margin-top:5px;">Active les rôles internes Firebase (<code>dev_keys_valid</code>) en complément d\'Astral Hub.</div>' +
        '</div>' +
        '<div id="sDevKeyStatus" style="margin:6px 0;font-size:0.78em;min-height:16px"></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">' +
          '<button type="button" class="btn btn-primary" onclick="activateDevKeyDirect()">' + svgKey + ' Activer la clé</button>' +
          (devKey ? '<button type="button" class="btn btn-secondary" onclick="deactivateDevKeyDirect()">Désactiver</button>' : '') +
        '</div>' +
      '</div>' +
      '</div>';
  }
}

/* ── Photo de profil — état temporaire dans les paramètres ── */
var _sNewPhotoDataURL = null; // null = pas de changement, '' = suppression, string = nouvelle photo

function _compressImage(file, maxSize, quality, callback) {
  var reader = new FileReader();
  reader.onload = function(e) {
    var img = new Image();
    img.onload = function() {
      var w = img.width, h = img.height;
      if (w > maxSize || h > maxSize) {
        if (w > h) { h = Math.round(h * maxSize / w); w = maxSize; }
        else       { w = Math.round(w * maxSize / h); h = maxSize; }
      }
      var canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      callback(canvas.toDataURL('image/jpeg', quality));
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function _settingsHandleAvaFile(event) {
  var file = event.target.files[0];
  if (!file) return;
  _compressImage(file, 260, 0.80, function(dataURL) {
    _sNewPhotoDataURL = dataURL;
    var preview = document.getElementById('sAvaPreview');
    if (!preview) return;
    preview.innerHTML = '<img src="'+dataURL+'" alt="Photo de profil"><div class="settings-ava-overlay">CHANGER</div>';
    /* Afficher bouton Supprimer si pas déjà là */
    var actions = preview.parentElement.querySelector('.settings-ava-actions');
    if (actions && !actions.querySelector('[data-del]')) {
      var delBtn = document.createElement('button');
      delBtn.className = 'btn btn-secondary';
      delBtn.setAttribute('data-del','1');
      delBtn.style.cssText = 'font-size:0.73em;padding:4px 12px;border-color:rgba(239,68,68,0.4);color:#ef4444;';
      delBtn.textContent = 'Supprimer';
      delBtn.onclick = _settingsRemovePhoto;
      actions.appendChild(delBtn);
    }
    toast('Photo prête — cliquez sur Sauvegarder', 'info');
  });
}

function _settingsRemovePhoto() {
  _sNewPhotoDataURL = '';
  var preview = document.getElementById('sAvaPreview');
  if (!preview) return;
  var name = (document.getElementById('sDisplayName')||{}).value || (S.profile && S.profile.displayName) || '?';
  var initials = name.split(' ').map(function(n){return n[0]||'';}).join('').toUpperCase().slice(0,2) || '?';
  preview.innerHTML = '<span id="sAvaInitials">'+initials+'</span><div class="settings-ava-overlay">CHANGER</div>';
  var delBtn = preview.parentElement && preview.parentElement.querySelector('[data-del]');
  if (delBtn) delBtn.remove();
  toast('Photo supprimée — cliquez sur Sauvegarder', 'info');
}

function _settingsUpdateInitials() {
  if (_sNewPhotoDataURL !== null) return; /* photo déjà sélectionnée */
  var iniEl = document.getElementById('sAvaInitials');
  if (!iniEl) return;
  var name = (document.getElementById('sDisplayName')||{}).value || '?';
  iniEl.textContent = name.split(' ').map(function(n){return n[0]||'';}).join('').toUpperCase().slice(0,2) || '?';
}
window._settingsHandleAvaFile = _settingsHandleAvaFile;
window._settingsRemovePhoto   = _settingsRemovePhoto;
window._settingsUpdateInitials = _settingsUpdateInitials;

async function saveProfileSettings() {
  var name = document.getElementById('sDisplayName').value.trim();
  var astralSum = (window.EVAAstral && typeof window.EVAAstral.getAstralIdentitySummary === 'function')
    ? window.EVAAstral.getAstralIdentitySummary(S.profile)
    : null;
  if (astralSum && astralSum.isCertifiedPseudoLocked && astralSum.certifiedDisplayName) {
    name = astralSum.certifiedDisplayName;
    var dispEl = document.getElementById('sDisplayName');
    if (dispEl) dispEl.value = name;
  }
  var nick = document.getElementById('sNickname').value.trim();
  var bio = (document.getElementById('sBio') || {}).value || '';
  var lang = (document.getElementById('sLang') || {}).value || 'fr';
  var uiLangEl = document.getElementById('sUiLang');
  var uiLang = uiLangEl ? (uiLangEl.value || 'fr') : ((S.profile && S.profile.uiLang) || 'fr');
  var homeEl = document.getElementById('sHomeCity');
  var workEl = document.getElementById('sWorkCity');
  var hasLocFields = !!(homeEl || workEl);
  var homeCity = homeEl ? homeEl.value.trim() : '';
  var workCity = workEl ? workEl.value.trim() : '';
  var savedLocs = [];
  if (hasLocFields) {
    if (homeCity) savedLocs.push({ id: 'home', label: 'Domicile', city: homeCity });
    if (workCity) savedLocs.push({ id: 'work', label: 'Travail', city: workCity });
    (Array.isArray(window._profileExtraLocs) ? window._profileExtraLocs : []).forEach(function(item, i) {
      if (item && item.city && String(item.city).trim()) {
        savedLocs.push({
          id: String(item.id || ('loc_' + i)),
          label: String(item.label || 'Lieu').trim().slice(0, 32),
          city: String(item.city).trim().slice(0, 64)
        });
      }
    });
  }
  if (!S.user) return;
  try {
    var upd = { displayName: name, nickname: nick, bio: bio.trim(), lang: lang, uiLang: uiLang };
    if (!S.config) S.config = {};
    S.config.uiLang = uiLang;
    if (hasLocFields) {
      S.config.savedLocations = savedLocs;
      if (homeCity) S.config.manualCity = homeCity;
      else delete S.config.manualCity;
      upd.city = homeCity || null;
      upd.preferences = Object.assign({}, (S.profile && S.profile.preferences) || {}, S.config, { savedLocations: savedLocs, manualCity: homeCity || '', uiLang: uiLang });
      if (typeof saveCfg === 'function') saveCfg();
    } else {
      upd.preferences = Object.assign({}, (S.profile && S.profile.preferences) || {}, { uiLang: uiLang });
    }
    /* Photo : null = pas changée, '' = supprimée, string = nouvelle */
    if (_sNewPhotoDataURL !== null) {
      upd.photoURL = _sNewPhotoDataURL || null;
    }
    await db.collection('users').doc(S.user.uid).set(upd, {merge:true});
    S.profile = Object.assign(S.profile||{}, upd);
    _sNewPhotoDataURL = null; /* réinitialiser l'état */
    if (window.EVAI18n && typeof window.EVAI18n.setLang === 'function') {
      window.EVAI18n.setLang(uiLang, { silent: true });
    }
    renderUserUI(S.profile);
    if (bio.trim()) { window._userBio = bio.trim(); }
    if (hasLocFields && window.EVALocation && typeof window.EVALocation.setSavedLocations === 'function') {
      await window.EVALocation.setSavedLocations(savedLocs);
      var stEl = document.getElementById('sGeoStatusLabel');
      if (stEl && S.config && S.config.geolocationEnabled) {
        stEl.textContent = (S.userLocation && S.userLocation.city)
          ? ('Position active : ' + S.userLocation.city + (S.userLocation.countryCode ? ' (' + S.userLocation.countryCode + ')' : ''))
          : 'Activée';
      }
    }
    toast(window.EVAI18n && window.EVAI18n.getLang() === 'en' ? 'Profile saved ✓' : 'Profil mis à jour ✓', 'success');
  } catch(e) { toast('Erreur sauvegarde','error'); }
}

/* ── Handlers Astral Connect & Employé R-TOTP (Accès & Clés Astral) ── */
var _prevAstralEmpId = '';
function _onAstralEmpIdInput(inp) {
  if (!inp) return;
  if (window.EVAAstral && typeof window.EVAAstral.formatEmployeeIdInput === 'function') {
    var formatted = window.EVAAstral.formatEmployeeIdInput(inp.value, _prevAstralEmpId);
    inp.value = formatted;
    _prevAstralEmpId = formatted;
  }
}
function _onAstralTotpInput(inp) {
  if (!inp) return;
  if (window.EVAAstral && typeof window.EVAAstral.formatTotpCodeInput === 'function') {
    inp.value = window.EVAAstral.formatTotpCodeInput(inp.value);
  }
}
async function _submitAstralRTotp() {
  var idEl = document.getElementById('sAstralEmployeeId');
  var codeEl = document.getElementById('sAstralTotpCode');
  var statusEl = document.getElementById('sAstralTotpStatus');
  var btn = document.getElementById('btnVerifyAstralTotp');
  if (!idEl || !codeEl || !window.EVAAstral) return;
  if (btn) { btn.disabled = true; btn.textContent = 'Vérification…'; }
  if (statusEl) {
    statusEl.style.display = 'block';
    statusEl.style.background = 'rgba(0,212,255,0.08)';
    statusEl.style.border = '1px solid rgba(0,212,255,0.22)';
    statusEl.style.color = 'var(--text-muted)';
    statusEl.textContent = 'Vérification auprès d\'Astral Hub en cours…';
  }
  try {
    var res = await window.EVAAstral.verifyEmployeeRTotp(idEl.value, codeEl.value);
    var emp = res.astralEmployee || {};
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.style.background = 'rgba(16,185,129,0.12)';
      statusEl.style.border = '1px solid rgba(16,185,129,0.35)';
      statusEl.style.color = '#34d399';
      statusEl.textContent = '✅ Accès employé certifié : ' + (emp.displayName || emp.employeeId) + ' · ' + (emp.roleTitle || '');
    }
    toast('Identité employé Astral certifiée ✓', 'success');
    renderSettings('dev');
  } catch (err) {
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.style.background = 'rgba(255,77,109,0.1)';
      statusEl.style.border = '1px solid rgba(255,77,109,0.32)';
      statusEl.style.color = '#ff6b81';
      statusEl.textContent = '❌ ' + ((err && err.message) || 'Échec de vérification');
    }
    toast((err && err.message) || 'Code R-TOTP invalide', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Vérifier R-TOTP'; }
  }
}
function _toggleDevKeyVisibility() {
  var inp = document.getElementById('sDevKey');
  var btn = document.getElementById('btnToggleDevKey');
  if (!inp || !btn) return;
  var reveal = inp.type === 'password';
  inp.type = reveal ? 'text' : 'password';
  btn.innerHTML = reveal
    ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>'
    : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
  btn.title = reveal ? 'Masquer la clé' : 'Afficher la clé';
}
async function _checkAstralSession() {
  if (!window.EVAAstral) return;
  var statusEl = document.getElementById('sAstralTotpStatus');
  if (statusEl) {
    statusEl.style.display = 'block';
    statusEl.style.background = 'rgba(0,212,255,0.08)';
    statusEl.style.border = '1px solid rgba(0,212,255,0.22)';
    statusEl.style.color = 'var(--text-muted)';
    statusEl.textContent = 'Contrôle de la session sur Astral Hub…';
  }
  try {
    var res = await window.EVAAstral.checkEmployeeSession();
    if (res && res.valid) {
      toast('Session employé Astral toujours active ✓', 'success');
    } else {
      toast('Session expirée — veuillez entrer un nouveau code R-TOTP', 'warning');
    }
    renderSettings('dev');
  } catch (err) {
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.style.background = 'rgba(255,77,109,0.1)';
      statusEl.style.border = '1px solid rgba(255,77,109,0.32)';
      statusEl.style.color = '#ff6b81';
      statusEl.textContent = '❌ ' + (err.message || 'Erreur réseau');
    }
    toast('Impossible de vérifier la session', 'error');
  }
}
function _linkAstralConnect() {
  if (!window.EVAAstral) return;
  var res = window.EVAAstral.loginWithAstralConnect({ mode: 'link' });
  if (res && res.openedExternal) {
    toast('Page Astral Connect ouverte dans votre navigateur.', 'info');
  }
}
async function _unlinkAstralTarget(target) {
  if (!window.EVAAstral) return;
  var label = target === 'connect' ? 'Astral Connect' : 'la certification Employé R-TOTP';
  if (!confirm('Dissocier ' + label + ' de ce compte E.V.A ?')) return;
  try {
    await window.EVAAstral.unlinkAstralAccess(target);
    toast('Association supprimée', 'info');
    renderSettings('dev');
  } catch (err) {
    toast((err && err.message) || 'Erreur lors de la dissociation', 'error');
  }
}
window._onAstralEmpIdInput = _onAstralEmpIdInput;
window._onAstralTotpInput = _onAstralTotpInput;
window._submitAstralRTotp = _submitAstralRTotp;
window._toggleDevKeyVisibility = _toggleDevKeyVisibility;
window._checkAstralSession = _checkAstralSession;
window._linkAstralConnect = _linkAstralConnect;
window._unlinkAstralTarget = _unlinkAstralTarget;

async function saveUsageRegulationSettings() {
  var qMod = window.EVAProviders && window.EVAProviders.EVAQuotas;
  var dailyEl = document.getElementById('sDailyQuotaLimit');
  var hourlyEl = document.getElementById('sHourlyQuotaLimit');
  var minEl = document.getElementById('sMinuteQuotaLimit');
  var qlDay = dailyEl ? Math.max(0, parseInt(dailyEl.value, 10) || 0) : (Number(S.config.dailyQuotaLimit) || 0);
  var qlHour = hourlyEl ? Math.max(0, parseInt(hourlyEl.value, 10) || 0) : (Number(S.config.hourlyQuotaLimit) || 0);
  var qlMin = minEl ? Math.max(0, parseInt(minEl.value, 10) || 0) : (Number(S.config.minuteQuotaLimit) || 0);
  S.config.dailyQuotaLimit = qlDay;
  S.config.hourlyQuotaLimit = qlHour;
  S.config.minuteQuotaLimit = qlMin;
  if (qMod) {
    if (qMod.setLimits) qMod.setLimits({ daily: qlDay, hourly: qlHour, minute: qlMin });
    else if (qMod.setUserLimit) qMod.setUserLimit(qlDay);
  }
  var k = document.getElementById('sContextLen');
  if (k) S.config.contextLength = Math.max(4, Math.min(40, parseInt(k.value, 10) || 10));
  k = document.getElementById('sRequestDelayEnabled'); if (k) S.config.requestDelayEnabled = !!k.checked;
  k = document.getElementById('sRequestDelayMs'); if (k) S.config.requestDelayMs = Math.max(0, parseInt(k.value, 10) || 1500);
  k = document.getElementById('sAutoFallback'); if (k) S.config.autoFallback = !!k.checked;
  if (S.profile) {
    S.profile.preferences = Object.assign({}, S.profile.preferences || {}, S.config);
  }
  saveCfg();
  if (window.EVAChatHandler && window.EVAChatHandler.initChatHandler) {
    try { await window.EVAChatHandler.initChatHandler(S.config); } catch(_) {}
  }
  if (S.user && S.user.uid && typeof db !== 'undefined') {
    try { await db.collection('users').doc(S.user.uid).set({ preferences: S.config }, { merge: true }); } catch(e) {}
  }
  toast('Paramètres de régulation enregistrés', 'success');
}
window.saveUsageRegulationSettings = saveUsageRegulationSettings;

async function saveAISettings() {
  /* Feedback immédiat sur le bouton */
  var applyBtn = document.getElementById('applyAIBtn');
  if (applyBtn) {
    applyBtn.textContent = '⏳ Application...';
    applyBtn.disabled = true;
    applyBtn.style.opacity = '0.8';
  }

  var prov = document.getElementById('sProvider').value;
  S.config.aiProvider = prov;
  var k;
  /* Modèle sélectionné pour ce provider */
  var modelSel = document.getElementById('sModel');
  if (modelSel && modelSel.value) {
    var mk = {eva:'evaModel','eva-uncensored':'evaUncensoredModel',puter:'puterModel',pollinations:'pollinationsModel',gemini:'geminiModel',openai:'openaiModel',claude:'claudeModel',qwen:'qwenModel'}[prov];
    if (mk) S.config[mk] = modelSel.value;
  }
  k = document.getElementById('sApiKeyGemini'); if(k) S.config.geminiApiKey = k.value.trim();
  k = document.getElementById('sDailyQuotaLimit'); if(k) {
    var ql = Math.max(0, parseInt(k.value, 10) || 0);
    S.config.dailyQuotaLimit = ql;
    if (window.EVAProviders && window.EVAProviders.EVAQuotas && window.EVAProviders.EVAQuotas.setUserLimit) {
      window.EVAProviders.EVAQuotas.setUserLimit(ql);
    }
  }
  k = document.getElementById('sRequestDelayEnabled'); if(k) S.config.requestDelayEnabled = !!k.checked;
  k = document.getElementById('sRequestDelayMs'); if(k) S.config.requestDelayMs = Math.max(0, parseInt(k.value, 10) || 1500);
  k = document.getElementById('sAutoFallback'); if(k) S.config.autoFallback = !!k.checked;
  k = document.getElementById('sMediaImageEnabled'); if(k) S.config.mediaImageEnabled = !!k.checked;
  k = document.getElementById('sMediaImageProvider'); if(k) S.config.mediaImageProvider = k.value;
  k = document.getElementById('sMediaAudioEnabled'); if(k) S.config.mediaAudioEnabled = !!k.checked;
  k = document.getElementById('sMediaAudioProvider'); if(k) S.config.mediaAudioProvider = k.value;
  k = document.getElementById('sMediaVideoEnabled'); if(k) S.config.mediaVideoEnabled = !!k.checked;
  k = document.getElementById('sMediaVideoProvider'); if(k) S.config.mediaVideoProvider = k.value;
  if (document.getElementById('sMediaImageEnabled') || document.getElementById('sMediaAudioEnabled') || document.getElementById('sMediaVideoEnabled')) {
    S.config.mediaEnabled = !!(S.config.mediaImageEnabled || S.config.mediaAudioEnabled || S.config.mediaVideoEnabled);
  } else {
    k = document.getElementById('sMediaEnabled'); if(k) S.config.mediaEnabled = !!k.checked;
  }
  k = document.getElementById('sApiKeyHf'); if(k) S.config.hfApiKey = k.value.trim();
  k = document.getElementById('sApiKeyPollinations'); if(k) S.config.pollinationsApiKey = k.value.trim();
  k = document.getElementById('sApiKeyOpenAI'); if(k) S.config.openaiApiKey = k.value.trim();
  k = document.getElementById('sApiKeyClaude'); if(k) S.config.claudeApiKey = k.value.trim();
  k = document.getElementById('sLMStudioURL'); if(k && k.value.trim()) S.config.lmstudioUrl = k.value.trim();
  k = document.getElementById('sOllamaURL'); if(k && k.value.trim()) S.config.ollamaUrl = k.value.trim();
  k = document.getElementById('sOllamaModel'); if(k && k.value.trim()) S.config.ollamaModel = k.value.trim();
  k = document.getElementById('sReasoningEnabled'); if(k && !k.disabled) S.config.reasoningEnabled = !!k.checked;
  k = document.getElementById('sReasoningEffort'); if(k && ['low','medium','high'].indexOf(k.value) !== -1) S.config.reasoningEffort = k.value;
  k = document.getElementById('sContextLen'); if(k) S.config.contextLength = parseInt(k.value, 10) || 10;

  /* Sauvegarde locale + profil en memoire */
  if (S.profile) {
    S.profile.preferences = Object.assign({}, S.profile.preferences || {}, S.config);
  }
  saveCfg();

  /* Sauvegarde Firebase — sync cross-appareils */
  if (S.user && S.user.uid) {
    try {
      await db.collection('users').doc(S.user.uid).set(
        { preferences: S.config },
        { merge: true }
      );
    } catch(e) { console.warn('[EVA] Firebase AI prefs save:', e); }
  }

  /* Reinitialiser le conv state pour appliquer immediatement le nouveau provider */
  S.conv = {};

  if (window.EVAChatHandler) {
    await window.EVAChatHandler.initChatHandler(S.config);
  }

  updateProviderLabel(prov);
  updateModelSelectUI();
  if (typeof updateReasoningBarUI === 'function') updateReasoningBarUI();

  /* Feedback bouton — Appliqué */
  if (applyBtn) {
    applyBtn.textContent = '✓ Appliqué';
    applyBtn.disabled = false;
    applyBtn.style.opacity = '1';
    applyBtn.style.background = '#00c853';
    applyBtn.style.borderColor = '#00c853';
  }

  /* Noms lisibles */
  var provNames = {eva:'E.V.A Local',pollinations:'Pollinations',gemini:'Google Gemini',puter:'Puter Cloud',openai:'OpenAI',claude:'Claude (Anthropic)',qwen:'Local Privé',lmstudio:'LM Studio',ollama:'Ollama'};
  var provLabel = provNames[prov] || prov;
  toast('✓ Fournisseur IA appliqué : ' + provLabel, 'success');

  /* Fermer après 1.5s */
  setTimeout(closeSettings, 1500);
}

/* ─── Render TTS provider sub-options ─────────────────────── */
function renderTTSProvOpts(provider) {
  var el = document.getElementById('sTTSProvOpts');
  if (!el) return;
  var c = S.config;

  var keyInputStyle = 'font-family:monospace;font-size:0.78em;letter-spacing:0.05em;';
  var hintStyle = 'font-size:0.67em;color:var(--text-muted);margin-top:3px;line-height:1.4;';

  if (provider === 'edge-neural') {
    var edgeVoice = c.edgeVoice || 'fr-FR-DeniseNeural';
    var edgeVoices = [
      { id: 'fr-FR-DeniseNeural', label: 'Denise (FR féminine naturelle)' },
      { id: 'fr-FR-VivienneMultilingualNeural', label: 'Vivienne (FR féminine chaleureuse)' },
      { id: 'fr-FR-EloiseNeural', label: 'Éloïse (FR féminine douce)' },
      { id: 'fr-FR-CoralieNeural', label: 'Coralie (FR expressive)' },
      { id: 'fr-BE-CharlineNeural', label: 'Charline (FR Belgique féminine)' },
      { id: 'fr-CA-SylvieNeural', label: 'Sylvie (FR Québec féminine)' }
    ];
    el.innerHTML =
      '<div style="background:rgba(14,165,233,0.08);border:1px solid rgba(14,165,233,0.3);border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:0.69em;color:rgba(125,211,252,0.95);line-height:1.5;">' +
      '<strong>Edge Neural TTS</strong> — Synthèse vocale Microsoft Edge Read Aloud, <strong>100% gratuite, sans clé ni quota</strong>, basse latence et voix humaine féminine identique sur PC et Web.' +
      '</div>' +
      '<div class="form-field"><label class="form-label">Voix féminine Edge Neural</label>' +
      '<select class="form-select" id="sEdgeVoice">' +
      edgeVoices.map(function(v){
        return '<option value="'+v.id+'"'+(edgeVoice===v.id?' selected':'')+'>'+v.label+'</option>';
      }).join('') +
      '</select></div>';

  } else if (provider === 'pollinations-audio') {
    var paVoice = c.pollinationsAudioVoice || 'nova';
    var paKey = c.pollinationsApiKey || '';
    var paVoices = [
      { id: 'nova', label: 'Nova (Féminine naturelle)' },
      { id: 'shimmer', label: 'Shimmer (Féminine douce)' },
      { id: 'coral', label: 'Coral (Féminine expressive)' },
      { id: 'sage', label: 'Sage (Calme & posée)' },
      { id: 'alloy', label: 'Alloy (Équilibrée)' }
    ];
    el.innerHTML =
      '<div style="background:rgba(6,182,212,0.08);border:1px solid rgba(6,182,212,0.28);border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:0.69em;color:rgba(165,243,252,0.95);line-height:1.5;">' +
      '<strong>Pollinations Audio (OpenAI TTS-1)</strong> — Requiert désormais une <strong>clé Pollinations</strong> (<a href="https://enter.pollinations.ai/keys" target="_blank" rel="noopener" style="color:#67e8f9;text-decoration:underline;">enter.pollinations.ai</a>). Sans clé, la lecture bascule automatiquement sur <strong>Edge Neural</strong>.' +
      '</div>' +
      '<div class="form-field">' +
      '<label class="form-label">Clé API Pollinations <span style="color:var(--cyan);font-size:0.8em">'+(paKey?'✓ configurée':'✗ sans clé → Edge Neural')+'</span></label>' +
      '<input type="text" class="form-input" id="sPollinationsTtsKey" style="'+keyInputStyle+'" value="'+esc(paKey)+'" placeholder="pk_... ou sk_... (optionnel)" autocomplete="off" spellcheck="false">' +
      '</div>' +
      '<div class="form-field"><label class="form-label">Voix Pollinations Audio</label>' +
      '<select class="form-select" id="sPollinationsAudioVoice">' +
      paVoices.map(function(v){
        return '<option value="'+v.id+'"'+(paVoice===v.id?' selected':'')+'>'+v.label+'</option>';
      }).join('') +
      '</select></div>';

  } else if (provider === 'eva') {
    el.innerHTML =
      '<div style="background:rgba(168,85,247,0.07);border:1px solid rgba(168,85,247,0.25);border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:0.69em;color:rgba(192,132,252,0.9);line-height:1.5;">' +
      '<strong>Kokoro Neural (Kokoro-82M)</strong> — Synthèse neuronale 100% locale dans le navigateur (~80 Mo au 1er usage, phonémiseur FR intégré) avec bascule automatique vers Edge Neural si votre appareil ne supporte pas WebAssembly/ONNX.' +
      '</div>';

  } else if (provider === 'native') {
    var curNativeURI = c.nativeVoiceURI || '';
    var hasWinSapi = !!(window.eva && window.eva.speech);
    el.innerHTML =
      '<div style="background:rgba(100,116,139,0.1);border:1px solid rgba(148,163,184,0.28);border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:0.69em;color:rgba(203,213,225,0.9);line-height:1.5;">' +
      '<strong>Navigateur / Système</strong> — Voix standard du navigateur ou du système. Les voix marquées <em>[Naturelle / Online]</em> (Edge / Google) sont nettement plus humaines que les voix SAPI classiques.' +
      '</div>' +
      '<div class="form-field"><label class="form-label">Langue préférée</label>' +
      '<select class="form-select" id="sTTSLang">' +
      '<option value="fr-FR"'+((c.voiceLang||'fr-FR')==='fr-FR'?' selected':'')+'>🇫🇷 Français (France)</option>' +
      '<option value="fr-BE"'+(c.voiceLang==='fr-BE'?' selected':'')+'>🇧🇪 Français (Belgique)</option>' +
      '<option value="fr-CA"'+(c.voiceLang==='fr-CA'?' selected':'')+'>🇨🇦 Français (Canada)</option>' +
      '<option value="en-US"'+(c.voiceLang==='en-US'?' selected':'')+'>🇺🇸 English (US)</option>' +
      '<option value="en-GB"'+(c.voiceLang==='en-GB'?' selected':'')+'>🇬🇧 English (UK)</option>' +
      '</select></div>' +
      '<div class="form-field"><label class="form-label">Voix navigateur / OS spécifique</label>' +
      '<select class="form-select" id="sNativeVoiceURI">' +
      '<option value="">Automatique (meilleure voix disponible)</option>' +
      (hasWinSapi ? '<option value="__sapi__"'+(curNativeURI==='__sapi__'?' selected':'')+'>🖥️ Windows SAPI natif (Electron hors-ligne)</option>' : '') +
      '</select></div>';
    setTimeout(function() {
      var sel = document.getElementById('sNativeVoiceURI');
      if (!sel || !('speechSynthesis' in window)) return;
      var populate = function() {
        var vs = window.speechSynthesis.getVoices() || [];
        if (!vs.length) return;
        var baseOpts = '<option value="">Automatique (meilleure voix disponible)</option>' +
          (hasWinSapi ? '<option value="__sapi__"'+(curNativeURI==='__sapi__'?' selected':'')+'>🖥️ Windows SAPI natif (Electron hors-ligne)</option>' : '');
        var sorted = vs.slice().sort(function(a, b) {
          var aFr = (a.lang || '').toLowerCase().indexOf('fr') === 0 ? 0 : 1;
          var bFr = (b.lang || '').toLowerCase().indexOf('fr') === 0 ? 0 : 1;
          if (aFr !== bFr) return aFr - bFr;
          var aNat = /natural|neural|online|google/i.test(a.name) ? 0 : 1;
          var bNat = /natural|neural|online|google/i.test(b.name) ? 0 : 1;
          if (aNat !== bNat) return aNat - bNat;
          return (a.name || '').localeCompare(b.name || '');
        });
        sel.innerHTML = baseOpts + sorted.map(function(v) {
          var isNat = /natural|neural|online|google/i.test(v.name || '');
          var tag = isNat ? '✨ Naturelle' : '🤖 Système';
          var val = v.voiceURI || v.name;
          return '<option value="' + esc(val) + '"' + (curNativeURI === val ? ' selected' : '') + '>' +
            tag + ' · ' + esc(v.name) + ' (' + esc(v.lang || '?') + ')</option>';
        }).join('');
      };
      populate();
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', populate, { once: true });
      }
    }, 30);

  } else if (provider === 'elevenlabs') {
    /* IMPORTANT: type="text" pas "password" — les champs password peuvent être vidés par le navigateur avant lecture */
    var maskedKey = c.elevenLabsApiKey ? c.elevenLabsApiKey : '';
    var savedVoiceId = c.elevenLabsVoiceId || '';
    el.innerHTML =
      '<div class="form-field">' +
      '<label class="form-label">Clé API ElevenLabs <span style="color:var(--cyan);font-size:0.8em">'+(maskedKey?'✓ configurée':'✗ manquante')+'</span></label>' +
      '<input type="text" class="form-input" id="sElevenLabsKey" style="'+keyInputStyle+'" value="'+esc(maskedKey)+'" placeholder="sk_... (votre clé ElevenLabs)" autocomplete="off" spellcheck="false">' +
      '<div style="'+hintStyle+'">Disponible sur <em>elevenlabs.io</em> → Profil → API Keys</div></div>' +
      '<div class="form-field">' +
      '<label class="form-label">ID de voix <span style="color:var(--text-muted);font-size:0.8em">optionnel</span></label>' +
      '<input type="text" class="form-input" id="sElevenLabsVoiceId" style="'+keyInputStyle+'" value="'+esc(savedVoiceId)+'" placeholder="ex: 21m00Tcm4TlvDq8ikWAM  (laisser vide = voix Rachel par défaut)" autocomplete="off" spellcheck="false">' +
      '<div style="'+hintStyle+'">Sur <em>elevenlabs.io</em> → Mes Voix → cliquer sur ta voix → l\'ID est dans l\'URL ou dans l\'onglet ID</div></div>';

  } else if (provider === 'gemini-tts') {
    var gemKey = c.geminiTtsApiKey || c.geminiApiKey || '';
    var gemVoice = c.geminiTtsVoice || 'Aoede';
    var gemVoices = [
      { id: 'Aoede', label: 'Aoede (Féminine expressive)' },
      { id: 'Kore', label: 'Kore (Féminine douce & posée)' },
      { id: 'Leda', label: 'Leda (Féminine chaleureuse)' },
      { id: 'Zephyr', label: 'Zephyr (Féminine claire)' },
      { id: 'Puck', label: 'Puck (Dynamique)' },
      { id: 'Charon', label: 'Charon (Grave & posée)' },
      { id: 'Fenrir', label: 'Fenrir (Énergique)' },
      { id: 'Orus', label: 'Orus (Calme)' }
    ];
    el.innerHTML =
      '<div style="background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.28);border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:0.69em;color:rgba(186,230,253,0.95);line-height:1.5;">' +
      '<strong>Google Gemini Voice (gemini-2.5-flash-preview-tts)</strong> — Synthèse vocale HD multilingue. Utilise automatiquement votre clé API Google Gemini si déjà configurée dans Paramètres → IA.' +
      '</div>' +
      '<div class="form-field">' +
      '<label class="form-label">Clé API Gemini (optionnel si déjà saisie dans IA) <span style="color:var(--cyan);font-size:0.8em">'+(gemKey?'✓ configurée':'✗ manquante')+'</span></label>' +
      '<input type="text" class="form-input" id="sGeminiTtsKey" style="'+keyInputStyle+'" value="'+esc(c.geminiTtsApiKey || '')+'" placeholder="Laisser vide pour réutiliser la clé Gemini IA" autocomplete="off" spellcheck="false">' +
      '</div>' +
      '<div class="form-field"><label class="form-label">Voix Google Gemini</label>' +
      '<select class="form-select" id="sGeminiTtsVoice">' +
      gemVoices.map(function(v){
        return '<option value="'+v.id+'"'+(gemVoice===v.id?' selected':'')+'>'+v.label+'</option>';
      }).join('') +
      '</select></div>';

  } else if (provider === 'openai') {
    var oaiKey = c.openAITTSApiKey || c.openaiApiKey || '';
    el.innerHTML =
      '<div class="form-field">' +
      '<label class="form-label">Clé API OpenAI <span style="color:var(--cyan);font-size:0.8em">'+(oaiKey?'✓ configurée':'✗ manquante')+'</span></label>' +
      '<input type="text" class="form-input" id="sOpenAITTSKey" style="'+keyInputStyle+'" value="'+esc(oaiKey)+'" placeholder="sk-... (votre clé OpenAI)" autocomplete="off" spellcheck="false">' +
      '<div style="'+hintStyle+'">Même clé que votre provider IA si vous utilisez OpenAI.</div></div>' +
      '<div class="form-field"><label class="form-label">Voix</label>' +
      '<select class="form-select" id="sOpenAITTSVoice">' +
      ['nova','alloy','shimmer','echo','onyx','fable'].map(function(v){
        return '<option value="'+v+'"'+((c.openAITTSVoice||'nova')===v?' selected':'')+'>'+v+'</option>';
      }).join('') +
      '</select></div>';

  } else {
    el.innerHTML = '';
  }
}
window.renderTTSProvOpts = renderTTSProvOpts;

async function saveVoiceSettings() {
  /* TTS on/off */
  var ttsCb = document.getElementById('sTTS');
  if (ttsCb) { S.ttsOn = ttsCb.checked; S.config.ttsOn = S.ttsOn; }

  /* Vitesse */
  var srEl = document.getElementById('sSpeechRate');
  if (srEl) S.config.speechRate = parseFloat(srEl.value) || 1.0;

  /* Provider — lecture directe du select */
  var provSel = document.getElementById('sTTSProvider');
  if (provSel) {
    S.config.voiceProvider = provSel.value;
    console.log('[VOICE] saveVoiceSettings — provider sélectionné:', provSel.value);
  } else {
    console.warn('[VOICE] saveVoiceSettings — #sTTSProvider introuvable');
  }

  /* Sous-options — lire systématiquement (sans condition sur valeur vide) */
  var k;
  k = document.getElementById('sTTSLang');
  if (k) S.config.voiceLang = k.value;

  /* Clé ElevenLabs — lire sans condition ; vide = effacer la clé */
  k = document.getElementById('sElevenLabsKey');
  if (k) {
    var elKey = k.value.trim();
    S.config.elevenLabsApiKey = elKey;
    console.log('[VOICE] elevenLabsApiKey:', elKey ? '✓ présente ('+elKey.length+' car.)' : '✗ vide');
  }
  /* Voice ID ElevenLabs */
  k = document.getElementById('sElevenLabsVoiceId');
  if (k) {
    var elVoiceId = k.value.trim();
    S.config.elevenLabsVoiceId = elVoiceId;
    console.log('[VOICE] elevenLabsVoiceId:', elVoiceId || '(défaut Rachel)');
  }

  /* Clé OpenAI TTS */
  k = document.getElementById('sOpenAITTSKey');
  if (k) {
    var oaiKey = k.value.trim();
    if (oaiKey) S.config.openAITTSApiKey = oaiKey;
  }

  k = document.getElementById('sOpenAITTSVoice');
  if (k) S.config.openAITTSVoice = k.value;

  k = document.getElementById('sNativeVoiceURI');
  if (k) S.config.nativeVoiceURI = k.value;

  k = document.getElementById('sEdgeVoice');
  if (k && k.value) S.config.edgeVoice = k.value;

  k = document.getElementById('sPollinationsAudioVoice');
  if (k && k.value) S.config.pollinationsAudioVoice = k.value;
  k = document.getElementById('sPollinationsTtsKey');
  if (k) S.config.pollinationsApiKey = k.value.trim();

  /* Google Gemini Voice (TTS) */
  k = document.getElementById('sGeminiTtsKey');
  if (k) S.config.geminiTtsApiKey = k.value.trim();
  k = document.getElementById('sGeminiTtsVoice');
  if (k && k.value) S.config.geminiTtsVoice = k.value;

  /* EVA Voice */
  k = document.getElementById('sEvaVoice');
  if (k) S.config.evaVoice = k.value;

  /* Wake word */
  var ww = document.getElementById('sWakeWord');
  if (ww) {
    S.wakeWordOn = ww.checked;
    S.config.wakeWordOn = S.wakeWordOn;
    var wwBtn = document.getElementById('wakeWordBtn');
    if (wwBtn) wwBtn.classList.toggle('active', S.wakeWordOn);
    if (S.wakeWordOn) { if (window.EVAWakeWord) window.EVAWakeWord.start(); }
    else              { if (window.EVAWakeWord) window.EVAWakeWord.stop();  }
  }

  /* Sauvegarde locale */
  saveCfg();
  if (window.updateTtsBtn) window.updateTtsBtn();

  /* Mise à jour du badge provider dans l'UI */
  updateProviderBadge();

  /* Sauvegarde Firebase — sync cross-appareils (clés incluses) */
  if (S.user && S.user.uid) {
    try {
      await db.collection('users').doc(S.user.uid).set(
        { preferences: S.config },
        { merge: true }
      );
    } catch(e) { console.warn('[EVA] Firebase voice prefs save:', e); }
  }

  var provLabel = {'edge-neural':'Edge Neural (Denise)','pollinations-audio':'Pollinations Audio','gemini-tts':'Google Gemini Voice','native':'Navigateur / Système','eva':'Kokoro 82M Local','elevenlabs':'ElevenLabs','openai':'OpenAI TTS'}[S.config.voiceProvider||'edge-neural'] || S.config.voiceProvider;
  toast('✓ Paramètres audio sauvegardés — provider : ' + provLabel, 'success');

  /* Re-render les options pour afficher l'état mis à jour des clés */
  if (provSel) setTimeout(function(){ renderTTSProvOpts(provSel.value); }, 100);
}
window.saveVoiceSettings = saveVoiceSettings;

/* Badge compact sous le bouton TTS indiquant le provider actif */
function updateProviderBadge() { /* badge supprimé */ }
window.updateProviderBadge = updateProviderBadge;

/* ══════════════════ EXPORT CONVERSATIONS ══════════════════ */
function toggleExportMenu() {
  var m = document.getElementById('exportMenu');
  if (m) m.classList.toggle('open');
}
document.addEventListener('click', function(e) {
  var wrap = document.getElementById('hdrExportWrap');
  if (wrap && !wrap.contains(e.target)) {
    var m = document.getElementById('exportMenu');
    if (m) m.classList.remove('open');
  }
});

async function exportCurrentConv(fmt) {
  document.getElementById('exportMenu').classList.remove('open');
  if (!S.convId || !S.user) { toast('Aucune conversation active','error'); return; }
  try {
    var convRef = db.collection('users').doc(S.user.uid).collection('conversations').doc(S.convId);
    var convDoc = await convRef.get();
    var msgsSnap = await convRef.collection('messages').orderBy('timestamp').get();
    var msgs = msgsSnap.docs.map(function(d){ return d.data(); });
    var convData = convDoc.data() || {};
    var title = (convData.title || 'Conversation').replace(/[^a-zA-Z0-9\u00C0-\u024F\s_-]/g,'').trim();
    var date = new Date().toLocaleDateString('fr-FR').replace(/\//g,'-');
    var filename = 'EVA_' + title.slice(0,30) + '_' + date;
    var content, type, ext;
    if (fmt === 'json') {
      content = JSON.stringify({ conversation: convData, messages: msgs }, null, 2);
      type = 'application/json'; ext = '.json';
    } else {
      content = '=== CONVERSATION E.V.A ===\n';
      content += 'Titre : ' + (convData.title || 'Sans titre') + '\n';
      content += 'Exportée le : ' + new Date().toLocaleString('fr-FR') + '\n';
      content += '═'.repeat(50) + '\n\n';
      msgs.forEach(function(m) {
        var who = m.role === 'user' ? 'Vous' : 'EVA';
        var ts = m.createdAt && m.createdAt.toDate ? m.createdAt.toDate().toLocaleTimeString('fr-FR') : '';
        content += '[' + ts + '] ' + who + ' :\n' + (m.content || '') + '\n\n';
      });
      type = 'text/plain'; ext = '.txt';
    }
    var blob = new Blob([content], {type: type});
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename + ext;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
    toast('Conversation exportée ✓', 'success');
  } catch(e) { console.error(e); toast('Erreur export','error'); }
}

/* ══════════════════ PUTER AUTH ══════════════════ */
async function getPuterStatus() {
  if (!window.puter && window.ensurePuterSDK) {
    try { await window.ensurePuterSDK(); } catch(_) {}
  }
  if (!window.puter) return null;
  try { return await puter.auth.getUser(); } catch(e) { return null; }
}
async function connectPuter() {
  if (!window.puter && window.ensurePuterSDK) {
    try { await window.ensurePuterSDK(); } catch(_) {}
  }
  if (!window.puter) { toast('Puter non disponible','error'); return; }
  
  // Appel 100% synchrone pour contourner les bloqueurs de pop-up d'Edge
  var authPromise;
  try {
    authPromise = puter.auth.signIn();
  } catch(err) {
    console.error('[EVA] puter.auth.signIn() error immédiate:', err);
    toast("Impossible d'ouvrir la fenêtre Puter", "error");
    return;
  }

  // On gère la suite de manière asynchrone
  authPromise.then(function() {
    return puter.auth.getUser();
  }).then(function(user) {
    if (user && user.username) {
      S.config.puterUsername = user.username;
      saveCfg();
      if (S.user) {
        db.collection('users').doc(S.user.uid).set({puterUsername: user.username}, {merge:true}).catch(function(){});
      }
      toast('Puter connecté : ' + user.username, 'success');
      renderSettings('ai');
    } else {
      toast('Connexion Puter annulée','error');
    }
  }).catch(function(err) {
    console.error('[EVA] Erreur détaillée connexion Puter:', err); 
    var msg = (err && err.message) ? err.message : (err && err.error) ? err.error : 'inconnue';
    toast('Connexion Puter échouée (' + msg + ')','error'); 
  });
}
async function refreshPuterStatusUI() {
  var statusEl = document.getElementById('puterConnectStatus');
  var btnsEl = document.getElementById('puterConnectButtons');
  if (!statusEl || !btnsEl) return;
  statusEl.textContent = 'Vérification...';
  var user = await getPuterStatus();
  if (user && user.username) {
    statusEl.innerHTML = '<span class="puter-connected">✓ Connecté en tant que <strong>'+esc(user.username)+'</strong></span>';
    btnsEl.innerHTML = '<button class="btn btn-secondary" style="margin-top:6px;font-size:0.78em" onclick="disconnectPuter()">🔌 Déconnecter Puter</button>';
  } else {
    statusEl.innerHTML = '<span class="puter-disconnected">⚠️ Non connecté à Puter. La connexion est requise pour utiliser ce provider.</span>';
    btnsEl.innerHTML = '<button class="btn btn-primary" style="margin-top:6px;font-size:0.78em" onclick="connectPuter()">🔗 Se connecter à Puter</button>';
  }
}

async function disconnectPuter() {
  if (!window.puter) return;
  try {
    await puter.auth.signOut();
    S.config.puterUsername = null;
    saveCfg();
    if (S.user) {
      await db.collection('users').doc(S.user.uid).set({puterUsername: null}, {merge:true});
    }
    toast('Puter déconnecté','info');
    renderSettings('ai');
  } catch(e) {}
}

/* ══════════════════ ACCOUNT — CHANGE EMAIL / PASSWORD ══════════════════ */

  window.renderAccountDevices = function() {
    var c = document.getElementById('account-devices-list');
    if (!c) return;
    var devices = (S.profile && Array.isArray(S.profile.fcmDevices)) ? S.profile.fcmDevices : [];
    if (devices.length === 0) {
      c.innerHTML = '<div style="font-size:0.8em;color:var(--text-muted)">Aucun appareil connecté.</div>';
      return;
    }
    var html = '';
    devices.forEach(function(d) {
      var dateStr = d.registeredAt ? new Date(d.registeredAt).toLocaleString() : 'Inconnu';
      var isCurrent = d.token === window._fcmToken;
      html += '<div style="background:var(--surface2);padding:10px;border-radius:8px;border:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;">';
      html += '<div>';
      html += '<div style="font-weight:bold;font-size:0.85em;color:var(--text)">' + esc(d.name || 'Appareil inconnu') + (isCurrent ? ' <span style="color:var(--cyan);font-size:0.8em">(Actuel)</span>' : '') + '</div>';
      html += '<div style="font-size:0.7em;color:var(--text-muted)">IP: ' + esc(d.ip || '?') + ' | Inscrit le: ' + dateStr + '</div>';
      html += '</div>';
      if (!isCurrent) {
        html += '<button class="btn btn-secondary" style="color:#ef4444;border-color:rgba(239,68,68,0.4);padding:4px 8px;font-size:0.75em" onclick="revokeDeviceToken(\'' + esc(d.token) + '\')">Déconnecter</button>';
      }
      html += '</div>';
    });
    c.innerHTML = html;
  };
  
  window.revokeDeviceToken = async function(token) {
    if (!confirm('Voulez-vous vraiment déconnecter cet appareil ? (Double validation : OK pour confirmer)')) return;
    if (!confirm('Êtes-vous absolument sûr de vouloir le déconnecter ?')) return;
    try {
      if (S.profile && Array.isArray(S.profile.fcmDevices)) {
        var updated = S.profile.fcmDevices.filter(function(d){ return d.token !== token; });
        await db.collection('users').doc(S.user.uid).update({ fcmDevices: updated });
        S.profile.fcmDevices = updated;
        toast('Appareil déconnecté avec succès', 'success');
        renderAccountDevices();
      }
    } catch(e) {
      toast('Erreur: ' + e.message, 'error');
    }
  };

  async function changeEmail() {
  var newEmail = (document.getElementById('sNewEmail') || {}).value.trim();
  var pass = (document.getElementById('sEmailPassword') || {}).value;
  if (!newEmail || !pass) { toast('Renseignez l\'email et votre mot de passe','error'); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) { toast('Adresse email invalide','error'); return; }
  if (!auth.currentUser) return;
  try {
    var cred = firebase.auth.EmailAuthProvider.credential(auth.currentUser.email, pass);
    await auth.currentUser.reauthenticateWithCredential(cred);
    await auth.currentUser.updateEmail(newEmail);
    // Sync email in Firestore user document
    if (S.user && S.user.uid) {
      await db.collection('users').doc(S.user.uid).update({ email: newEmail });
    }
    if (S.profile) S.profile.email = newEmail;
    toast('Email mis à jour ✓','success');
    document.getElementById('sNewEmail').value = '';
    document.getElementById('sEmailPassword').value = '';
    renderSettings('account');
  } catch(e) {
    var msg = e.code === 'auth/wrong-password' ? 'Mot de passe incorrect'
      : e.code === 'auth/email-already-in-use' ? 'Email déjà utilisé'
      : e.code === 'auth/invalid-email' ? 'Format d\'email invalide'
      : e.code === 'auth/requires-recent-login' ? 'Session expirée, reconnectez-vous'
      : 'Erreur : ' + e.message;
    toast(msg,'error');
  }
}
async function changePassword() {
  var newPass = (document.getElementById('sNewPassword') || {}).value;
  var confPass = (document.getElementById('sConfPassword') || {}).value;
  if (!newPass || !confPass) { toast('Renseignez les champs mot de passe','error'); return; }
  if (newPass !== confPass) { toast('Les mots de passe ne correspondent pas','error'); return; }
  if (newPass.length < 6) { toast('Minimum 6 caractères requis','error'); return; }
  if (!auth.currentUser) return;

  var isGoogleOnly = auth.currentUser.providerData &&
    auth.currentUser.providerData.some(function(p){return p.providerId==='google.com';}) &&
    !auth.currentUser.providerData.some(function(p){return p.providerId==='password';});

  if (isGoogleOnly) {
    try {
      var cred = firebase.auth.EmailAuthProvider.credential(auth.currentUser.email, newPass);
      await auth.currentUser.linkWithCredential(cred);
      toast('Mot de passe créé avec succès ✓','success');
      document.getElementById('sNewPassword').value = '';
      document.getElementById('sConfPassword').value = '';
      renderSettings('account');
    } catch(e) {
      var msg = e.code === 'auth/provider-already-linked' ? 'Un mot de passe existe déjà — rechargez la page'
        : e.code === 'auth/weak-password' ? 'Mot de passe trop faible (minimum 6 caractères)'
        : 'Erreur : ' + e.message;
      toast(msg,'error');
    }
  } else {
    var curPass = (document.getElementById('sCurPassword') || {}).value;
    if (!curPass) { toast('Renseignez le mot de passe actuel','error'); return; }
    if (newPass === curPass) { toast('Le nouveau mot de passe doit être différent','error'); return; }
    try {
      var cred2 = firebase.auth.EmailAuthProvider.credential(auth.currentUser.email, curPass);
      await auth.currentUser.reauthenticateWithCredential(cred2);
      await auth.currentUser.updatePassword(newPass);
      toast('Mot de passe mis à jour ✓','success');
      document.getElementById('sCurPassword').value = '';
      document.getElementById('sNewPassword').value = '';
      document.getElementById('sConfPassword').value = '';
    } catch(e) {
      var msg = e.code === 'auth/wrong-password' ? 'Mot de passe actuel incorrect'
        : e.code === 'auth/weak-password' ? 'Mot de passe trop faible (minimum 6 caractères)'
        : e.code === 'auth/requires-recent-login' ? 'Session expirée — reconnectez-vous'
        : 'Erreur : ' + e.message;
      toast(msg,'error');
    }
  }
}

window._brainEditMode = false;
window.toggleBrainEditMode = function(checked) {
  window._brainEditMode = checked;
  var warn = document.getElementById('brainEditWarning');
  if(warn) warn.style.display = checked ? 'block' : 'none';
  var tb = document.getElementById('brainToolbar');
  if(tb) tb.style.display = checked ? 'flex' : 'none';
};

/* ── Mémoire Évolutive : toggle & reset ── */
async function toggleAdaptation(enabled) {
  if (!S.user) return;
  S.adaptationEnabled = enabled;
  if (S.profile) S.profile.adaptationEnabled = enabled;
  try {
    await db.collection('users').doc(S.user.uid).set({ adaptationEnabled: enabled }, { merge: true });
    toast(enabled ? '🧠 Mémoire Évolutive activée' : 'Mémoire Évolutive désactivée', 'success');
  } catch(e) { toast('Erreur sauvegarde', 'error'); }
}
window.toggleAdaptation = toggleAdaptation;

async function resetEvaMemory() {
  if (!S.user) return;
  if (!confirm('EFFACEMENT NEURONAL : Effacer toute la mémoire qu\'EVA a apprise sur vous ? Cette action est irréversible.')) return;
  try {
    var resetTs = Date.now();
    await db.collection('users').doc(S.user.uid).set({ evaMemory: null, memoryResetAt: resetTs }, { merge: true });
    S.evaMemory = null;
    if (S.profile) {
      S.profile.evaMemory = null;
      S.profile.memoryResetAt = resetTs;
    }
    S._msgSinceExtract = 0;
    toast('Mémoire effacée', 'success');
    renderSettings('brain');
  } catch(e) { toast('Erreur', 'error'); }
}
window.resetEvaMemory = resetEvaMemory;


window.exportEvaMemory = function() {
  if (!S.evaMemory) return toast('Aucune mémoire à exporter', 'warning');
  var dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(S.evaMemory, null, 2));
  var downloadAnchorNode = document.createElement('a');
  downloadAnchorNode.setAttribute("href", dataStr);
  downloadAnchorNode.setAttribute("download", "eva_cerveau_" + Date.now() + ".json");
  document.body.appendChild(downloadAnchorNode);
  downloadAnchorNode.click();
  downloadAnchorNode.remove();
  toast('🧠 Cerveau exporté avec succès', 'success');
};

window.importEvaMemory = function(event) {
  var file = event.target.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function(e) {
    try {
      var data = JSON.parse(e.target.result);
      if (!data || !data.nodes || !Array.isArray(data.nodes)) throw new Error("Fichier invalide");
      if (confirm('Voulez-vous remplacer la mémoire actuelle par celle de ce fichier ?')) {
        S.evaMemory = data;
        if (S.user && typeof db !== 'undefined') {
          db.collection('users').doc(S.user.uid).set({ evaMemory: data }, { merge: true });
        }
        toast('🧠 Cerveau importé et fusionné !', 'success');
        renderSettings('brain');
      }
    } catch(err) {
      toast("Erreur d'importation : fichier invalide", 'error');
    }
    event.target.value = '';
  };
  reader.readAsText(file);
};

function renderBrainMap() {
  var canvas = document.getElementById('brainCanvas');
  var container = document.getElementById('brainMapContainer');
  if (!canvas || !container) return;
  var ctx = canvas.getContext('2d');
  var dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
  var w = Math.max(240, canvas.offsetWidth || container.clientWidth || 520);
  var h = Math.max(220, canvas.offsetHeight || container.clientHeight || 300);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  if (ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  var _getNodeColor = function(data) {
    if (window._evaBrainCatMeta) return window._evaBrainCatMeta(data).color;
    var tp = String((data && data.type) || '').toLowerCase();
    var id = String((data && data.id) || '').toLowerCase();
    if (id === 'utilisateur' || id === 'user' || tp === 'user') return '#00d4ff';
    if (tp === 'person') return '#f472b6';
    if (tp === 'project') return '#a78bfa';
    if (tp === 'place') return '#34d399';
    if (tp === 'preference' || tp === 'interest') return '#fbbf24';
    return '#38bdf8';
  };

  var rawN = S.evaMemory && S.evaMemory.nodes;
  var rawL = S.evaMemory && S.evaMemory.links;
  var nodesData = Array.isArray(rawN) ? rawN.filter(Boolean) : (rawN && typeof rawN === 'object' ? Object.values(rawN).filter(Boolean) : []);
  var linksData = Array.isArray(rawL) ? rawL.filter(Boolean) : (rawL && typeof rawL === 'object' ? Object.values(rawL).filter(Boolean) : []);
  if (!S.evaMemory) S.evaMemory = {nodes:[], links:[]};
  S.evaMemory.nodes = nodesData;
  S.evaMemory.links = linksData;

  // Ajout d'une toolbar (UI) superposée
  var oldToolbar = document.getElementById('brainToolbar');
  if (oldToolbar) oldToolbar.remove();
  var toolbar = document.createElement('div');
  toolbar.id = 'brainToolbar';
  toolbar.style.cssText = 'position:absolute;bottom:10px;left:50%;transform:translateX(-50%);display:flex;gap:8px;z-index:5;user-select:none;';
  
  var btnAddNode = document.createElement('button');
  btnAddNode.innerHTML = '➕ Nœud';
  btnAddNode.style.cssText = 'background:rgba(10,15,30,0.9);color:var(--text);border:1px solid var(--border);padding:6px 12px;border-radius:20px;cursor:pointer;font-size:0.8em;font-family:\'Inter\';backdrop-filter:blur(5px);transition:0.2s;';
  
  var btnAddLink = document.createElement('button');
  btnAddLink.innerHTML = '🔗 Lien';
  btnAddLink.style.cssText = 'background:rgba(10,15,30,0.9);color:var(--text);border:1px solid var(--border);padding:6px 12px;border-radius:20px;cursor:pointer;font-size:0.8em;font-family:\'Inter\';backdrop-filter:blur(5px);transition:0.2s;';
  
  toolbar.appendChild(btnAddNode);
  toolbar.appendChild(btnAddLink);
  toolbar.style.display = window._brainEditMode ? 'flex' : 'none';
  container.appendChild(toolbar);

  // HUD Zoom + Légende discrète
  var oldHud = document.getElementById('brainZoomHud');
  if (oldHud) oldHud.remove();
  var hud = document.createElement('div');
  hud.id = 'brainZoomHud';
  hud.style.cssText = 'position:absolute;top:10px;right:10px;display:flex;flex-direction:column;gap:5px;z-index:6;user-select:none;';
  var _mkHudBtn = function(txt, title, fn) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = txt;
    b.title = title;
    b.style.cssText = 'width:28px;height:28px;border-radius:8px;border:1px solid rgba(255,255,255,0.14);background:rgba(10,14,24,0.82);color:#e2e8f0;font-size:0.9em;font-weight:700;cursor:pointer;backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;';
    b.onclick = function(ev) { ev.stopPropagation(); fn(); };
    return b;
  };
  hud.appendChild(_mkHudBtn('+', 'Zoom avant', function() { scale = Math.min(3.5, scale * 1.2); }));
  hud.appendChild(_mkHudBtn('−', 'Zoom arrière', function() { scale = Math.max(0.25, scale / 1.2); }));
  hud.appendChild(_mkHudBtn('◎', 'Recentrer', function() { scale = 1; offsetX = 0; offsetY = 0; }));
  container.appendChild(hud);

  var oldLegend = document.getElementById('brainLegend');
  if (oldLegend) oldLegend.remove();
  var legend = document.createElement('div');
  legend.id = 'brainLegend';
  legend.style.cssText = 'position:absolute;bottom:10px;left:10px;display:flex;gap:8px;flex-wrap:wrap;padding:4px 9px;border-radius:999px;background:rgba(9,12,20,0.72);border:1px solid rgba(255,255,255,0.08);font-size:0.62em;color:#cbd5e1;z-index:4;pointer-events:none;backdrop-filter:blur(6px);';
  legend.innerHTML = [
    ['#00d4ff', (window.EVAI18n ? window.EVAI18n.t('brain.you', 'Vous') : 'Vous')],
    ['#f472b6', (window.EVAI18n ? window.EVAI18n.t('brain.people', 'Proches') : 'Proches')],
    ['#a78bfa', (window.EVAI18n ? window.EVAI18n.t('brain.projects', 'Projets') : 'Projets')],
    ['#34d399', (window.EVAI18n ? window.EVAI18n.t('brain.places', 'Lieux') : 'Lieux')],
    ['#fbbf24', (window.EVAI18n ? window.EVAI18n.t('brain.tastes', 'Goûts') : 'Goûts')]
  ].map(function(p) {
    return '<span style="display:inline-flex;align-items:center;gap:4px;"><span style="width:6px;height:6px;border-radius:50%;background:' + p[0] + ';"></span>' + p[1] + '</span>';
  }).join('');
  container.appendChild(legend);

  // Popup edition contextuelle
  var oldPopup = document.getElementById('brainPopup');
  if(oldPopup) oldPopup.remove();
  var popup = document.createElement('div');
  popup.id = 'brainPopup';
  popup.style.cssText = 'position:absolute;top:10px;left:10px;right:10px;background:rgba(10,15,30,0.95);border:1px solid var(--cyan);border-radius:10px;padding:15px;display:none;flex-direction:column;backdrop-filter:blur(5px);z-index:10;animation:fadeUp 0.3s;box-shadow:0 10px 30px rgba(0,0,0,0.8);';
  
  popup.innerHTML = 
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-bottom:1px solid rgba(123,139,245,0.2);padding-bottom:5px;">' +
      '<strong style="color:var(--cyan);font-family:\'Orbitron\',monospace;font-size:1.1em;" id="bpTitle">Titre</strong>' +
      '<button id="bpClose" style="background:none;border:none;color:var(--text-muted);font-size:1.2em;cursor:pointer;">✕</button>' +
    '</div>' +
    '<div id="bpDesc" style="font-size:0.82em;color:var(--text);line-height:1.6;margin-bottom:15px;max-height:80px;overflow-y:auto;"></div>' +
    '<div style="display:flex;gap:10px;margin-top:auto;" id="bpActions">' +
      '<button id="bpEdit" style="flex:1;background:rgba(255,255,255,0.1);border:1px solid var(--border);color:var(--text);padding:6px;border-radius:6px;cursor:pointer;">✏️ Éditer</button>' +
      '<button id="bpDel" style="flex:1;background:rgba(255,77,109,0.1);border:1px solid #ff4d6d;color:#ff4d6d;padding:6px;border-radius:6px;cursor:pointer;">🗑️ Suppr</button>' +
    '</div>';
  container.appendChild(popup);

  var oldBanner = document.getElementById('linkModeBanner');
  if(oldBanner) oldBanner.remove();
  var linkModeBanner = document.createElement('div');
  linkModeBanner.id = 'linkModeBanner';
  linkModeBanner.style.cssText = 'position:absolute;top:10px;left:10px;right:10px;background:var(--cyan);color:#000;padding:10px;border-radius:8px;text-align:center;font-weight:bold;display:none;z-index:20;cursor:pointer;animation:fadeDown 0.3s;font-size:0.8em;';
  linkModeBanner.innerHTML = 'Cliquez sur le premier nœud... (Cliquez ici pour annuler)';
  container.appendChild(linkModeBanner);

  // Custom Prompt Modal
  var oldCModal = document.getElementById('brainCustomModal');
  if(oldCModal) oldCModal.remove();
  var customModal = document.createElement('div');
  customModal.id = 'brainCustomModal';
  customModal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.8);backdrop-filter:blur(5px);z-index:9999;display:none;align-items:center;justify-content:center;padding:20px;';
  customModal.innerHTML = 
    '<div style="background:var(--surface);border:1px solid var(--border);border-radius:15px;padding:20px;width:100%;max-width:400px;box-shadow:0 10px 40px rgba(0,0,0,0.8);">' +
      '<div id="bcmTitle" style="color:var(--cyan);font-family:\'Orbitron\',monospace;font-size:1.1em;margin-bottom:15px;font-weight:bold;">Titre</div>' +
      '<div id="bcmFields"></div>' +
      '<div style="display:flex;gap:10px;margin-top:20px;">' +
        '<button id="bcmCancel" style="flex:1;padding:10px;border-radius:8px;background:transparent;border:1px solid var(--border);color:var(--text-muted);cursor:pointer;">Annuler</button>' +
        '<button id="bcmConfirm" style="flex:1;padding:10px;border-radius:8px;background:var(--cyan);border:none;color:#000;font-weight:bold;cursor:pointer;">Valider</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(customModal);

  function openModal(title, fields, onConfirm) {
    document.getElementById('bcmTitle').innerText = title;
    var fieldsContainer = document.getElementById('bcmFields');
    fieldsContainer.innerHTML = '';
    
    var inputs = [];
    fields.forEach(function(f, i) {
      var wrapper = document.createElement('div');
      wrapper.style.marginBottom = '10px';
      var label = document.createElement('div');
      label.innerText = f.label;
      label.style.cssText = 'font-size:0.8em;color:var(--text-muted);margin-bottom:5px;';
      wrapper.appendChild(label);
      
      var input = document.createElement(f.type === 'textarea' ? 'textarea' : 'input');
      if (f.type !== 'textarea') input.type = 'text';
      input.value = f.value || '';
      input.placeholder = f.placeholder || '';
      input.style.cssText = 'width:100%;padding:10px;background:var(--surface2);border:1px solid var(--border);border-radius:8px;color:var(--text);font-family:inherit;outline:none;';
      if (f.type === 'textarea') {
          input.style.resize = 'vertical';
          input.style.minHeight = '80px';
      }
      inputs.push(input);
      wrapper.appendChild(input);
      fieldsContainer.appendChild(wrapper);
    });

    customModal.style.display = 'flex';
    if(inputs[0]) inputs[0].focus();

    document.getElementById('bcmCancel').onclick = function() {
      customModal.style.display = 'none';
    };
    document.getElementById('bcmConfirm').onclick = function() {
      customModal.style.display = 'none';
      var results = inputs.map(function(inp) { return inp.value.trim(); });
      onConfirm(results);
    };
  }

  var simNodes = [];
  var nodeMap = {};
  
  function initSimulation() {
    simNodes = [];
    nodeMap = {};
    
    // Nœud central "utilisateur" pour l'affichage du graphe (sans écraser Firestore si la mémoire réelle est en cours de récupération)
    if (!nodesData.some(function(n) { return n.id === 'utilisateur' || n.id === 'user'; })) {
        var uName = (S.profile && (S.profile.nickname || S.profile.displayName || S.profile.name)) || (S.user && S.user.displayName) || 'Utilisateur';
        var uBio = (S.profile && S.profile.bio) ? String(S.profile.bio).trim() : '';
        nodesData.push({id: 'utilisateur', label: uName, details: uBio || 'Profil principal.', x: w/2, y: h/2, group: 1, type: 'user'});
    }

    nodesData.forEach(function(n) {
      var sn = {
        data: n,
        id: n.id,
        label: n.label,
        x: n.x !== undefined ? n.x : Math.random() * w,
        y: n.y !== undefined ? n.y : Math.random() * h,
        vx: 0, vy: 0,
        r: (n.id && (n.id.toLowerCase()==='utilisateur' || n.id.toLowerCase()==='user')) ? 16 : 10,
        phase: Math.random() * Math.PI * 2,
        fixed: false
      };
      simNodes.push(sn);
      nodeMap[n.id] = sn;
    });
  }
  initSimulation();

  function saveChanges() {
    simNodes.forEach(function(sn) {
      sn.data.x = sn.x;
      sn.data.y = sn.y;
    });
    S.evaMemory.nodes = nodesData;
    S.evaMemory.links = linksData;
    S.evaMemory.lastUpdated = Date.now();
    try {
      db.collection('users').doc(S.user.uid).collection('brain').doc('map').set({
        nodes: S.evaMemory.nodes,
        links: S.evaMemory.links,
        last_update: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      db.collection('users').doc(S.user.uid).set({ evaMemory: S.evaMemory }, { merge: true });
    } catch(e) { console.error("Erreur sauvegarde cerveau:", e); }
  }
  
  var draggedNode = null;
  var selectedNode = null;
  var selectedLink = null;
  
  var interactionMode = 'default'; // 'default', 'add_node', 'add_link'
  var linkModeStep = 0; // 0 = wait source, 1 = wait target
  var linkModeSource = null;
  
  var offsetX = 0, offsetY = 0;
  var scale = 1;
  var isPanning = false, hasMoved = false;
  var lastX = 0, lastY = 0;
  var mouseX = 0, mouseY = 0;
  var initialPinchDistance = null;
  var initialScale = 1;

  function resetMode() {
    interactionMode = 'default';
    linkModeStep = 0;
    linkModeSource = null;
    linkModeBanner.style.display = 'none';
    btnAddNode.style.background = 'rgba(10,15,30,0.9)';
    btnAddNode.style.color = 'var(--text)';
    btnAddLink.style.background = 'rgba(10,15,30,0.9)';
    btnAddLink.style.color = 'var(--text)';
  }

  function showPopupForNode(node) {
      selectedNode = node;
      selectedLink = null;
      document.getElementById('bpTitle').innerText = node.label || node.id;
      document.getElementById('bpDesc').innerText = node.data.details || 'Aucune information.';
      document.getElementById('bpActions').style.display = window._brainEditMode ? 'flex' : 'none';
      popup.style.display = 'flex';
  }

  function showPopupForLink(linkData) {
      selectedNode = null;
      selectedLink = linkData;
      var src = nodeMap[linkData.source];
      var tgt = nodeMap[linkData.target];
      if(!src || !tgt) return;
      document.getElementById('bpTitle').innerText = 'Connexion : ' + src.label + ' ➔ ' + tgt.label;
      document.getElementById('bpDesc').innerText = 'Label actuel : ' + linkData.label;
      document.getElementById('bpActions').style.display = window._brainEditMode ? 'flex' : 'none';
      popup.style.display = 'flex';
  }

  btnAddNode.onclick = function() {
    if(interactionMode === 'add_node') return resetMode();
    resetMode();
    interactionMode = 'add_node';
    btnAddNode.style.background = 'var(--cyan)';
    btnAddNode.style.color = '#000';
    linkModeBanner.innerHTML = '📍 Cliquez n\'importe où pour placer le nœud (ou annuler)';
    linkModeBanner.style.display = 'block';
    popup.style.display = 'none';
  };

  btnAddLink.onclick = function() {
    if(interactionMode === 'add_link') return resetMode();
    resetMode();
    interactionMode = 'add_link';
    btnAddLink.style.background = 'var(--cyan)';
    btnAddLink.style.color = '#000';
    linkModeBanner.innerHTML = '🔗 Cliquez sur le 1er nœud à relier (ou annuler)';
    linkModeBanner.style.display = 'block';
    popup.style.display = 'none';
  };

  linkModeBanner.onclick = resetMode;
  document.getElementById('bpClose').onclick = function() { popup.style.display = 'none'; selectedNode = null; selectedLink = null; };
  
  document.getElementById('bpDel').onclick = function() {
    if (selectedNode) {
        if (selectedNode.id.toLowerCase() === 'utilisateur' || selectedNode.id.toLowerCase() === 'user') {
            return alert("Vous ne pouvez pas supprimer le nœud central utilisateur.");
        }
        if(confirm('Supprimer ce nœud et ses connexions ?')) {
          nodesData = nodesData.filter(function(n) { return n.id !== selectedNode.id; });
          linksData = linksData.filter(function(l) { return l.source !== selectedNode.id && l.target !== selectedNode.id; });
          saveChanges();
          popup.style.display = 'none';
          selectedNode = null;
          initSimulation();
        }
    } else if (selectedLink) {
        if(confirm('Supprimer ce lien ?')) {
            linksData = linksData.filter(function(l) { return l !== selectedLink; });
            saveChanges();
            popup.style.display = 'none';
            selectedLink = null;
        }
    }
  };

  document.getElementById('bpEdit').onclick = function() {
    popup.style.display = 'none';
    if (selectedNode) {
        openModal("Éditer le nœud", [
          {label: "Nom du nœud", value: selectedNode.data.label, placeholder: "Ex: Maison de vacances"},
          {label: "Description (3ème personne)", type: "textarea", value: selectedNode.data.details, placeholder: "Ex: L'utilisateur possède une..."}
        ], function(res) {
          if(!res[0]) return toast('Le titre est requis', 'warning');
          selectedNode.data.label = res[0];
          selectedNode.label = res[0];
          selectedNode.data.details = res[1] || '';
          saveChanges();
          showPopupForNode(selectedNode);
        });
    } else if (selectedLink) {
        openModal("Éditer la connexion", [
          {label: "Nouveau label du lien", value: selectedLink.label, placeholder: "Ex: possède, ami avec"}
        ], function(res) {
          if(!res[0]) return toast('Le label est requis', 'warning');
          selectedLink.label = res[0];
          saveChanges();
          showPopupForLink(selectedLink);
        });
    }
  };

  // --- EVENTS MOUSE & TOUCH ---
  function getPos(e) {
    var rect = canvas.getBoundingClientRect();
    var cx = e.touches ? e.touches[0].clientX : e.clientX;
    var cy = e.touches ? e.touches[0].clientY : e.clientY;
    return { x: cx - rect.left, y: cy - rect.top };
  }

  function handleDown(e) {
    if(e.touches && e.touches.length === 2) {
      // Pinch to zoom init
      var t1 = e.touches[0], t2 = e.touches[1];
      initialPinchDistance = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
      initialScale = scale;
      return;
    }
    if(e.touches && e.touches.length > 1) return;
    var p = getPos(e);
    lastX = p.x;
    lastY = p.y;
    var mx = p.x - offsetX;
    var my = p.y - offsetY;
    
    if (interactionMode === 'add_node') {
        resetMode();
        openModal("Nouveau Nœud", [
            {label: "Nom du nœud", placeholder: "Ex: Ma Voiture"},
            {label: "Description (3ème personne)", type: "textarea", placeholder: "Ex: L'utilisateur possède une Tesla..."}
        ], function(res) {
            if(!res[0]) return;
            var id = 'node_' + Date.now();
            nodesData.push({id: id, label: res[0], details: res[1]||'', x: mx / scale, y: my / scale, group:2, type:'concept'});
            saveChanges();
            initSimulation();
        });
        return;
    }

    // Test node collision
    var hitNode = null;
    for(var i=simNodes.length-1; i>=0; i--) {
      var n = simNodes[i];
      if(Math.hypot(n.x * scale - mx, n.y * scale - my) <= n.r + 20) { // Tolérance tactile
        hitNode = n; break;
      }
    }

    // Test link collision if no node hit
    var hitLink = null;
    if(!hitNode && interactionMode === 'default') {
        for(var j=0; j<linksData.length; j++) {
            var l = linksData[j];
            if (l._lx && l._ly) {
                var distSq = Math.pow(mx - l._lx, 2) + Math.pow(my - l._ly, 2);
                if (distSq < 250) { // Rayon de tolérance pour le clic (label)
                    hitLink = l;
                    break;
                }
            } else {
                // Fallback (si la boucle de rendu n'a pas encore tourné)
                var s = nodeMap[l.source], t = nodeMap[l.target];
                if(s && t) {
                    var sx = s.x * scale, sy = s.y * scale;
                    var tx = t.x * scale, ty = t.y * scale;
                    var l2 = Math.pow(tx - sx, 2) + Math.pow(ty - sy, 2);
                    var tt = l2 === 0 ? 0 : ((mx - sx) * (tx - sx) + (my - sy) * (ty - sy)) / l2;
                    tt = Math.max(0, Math.min(1, tt));
                    var projX = sx + tt * (tx - sx);
                    var projY = sy + tt * (ty - sy);
                    var dSq = Math.pow(mx - projX, 2) + Math.pow(my - projY, 2);
                    if (dSq < 100) { hitLink = l; break; }
                }
            }
        }
    }

    if (interactionMode === 'add_link') {
        if(hitNode) {
            if(linkModeStep === 0) {
                linkModeSource = hitNode;
                linkModeStep = 1;
                linkModeBanner.innerHTML = '🔗 Cliquez sur le 2ème nœud pour finaliser la connexion';
            } else if (linkModeStep === 1) {
                if(hitNode.id !== linkModeSource.id) {
                    var srcNode = linkModeSource;
                    resetMode();
                    openModal("Nouvelle connexion", [
                        {label: "Lien entre '" + srcNode.label + "' et '" + hitNode.label + "'", placeholder: "Ex: possède, est ami avec..."}
                    ], function(res) {
                        if(res[0]) {
                            linksData.push({source: srcNode.id, target: hitNode.id, label: res[0]});
                            saveChanges();
                            initSimulation();
                        }
                    });
                } else {
                    resetMode();
                }
            }
        }
        return;
    }
    
    if(hitNode) {
        if(window._brainEditMode) {
            draggedNode = hitNode;
            hitNode.fixed = true;
        } else {
            selectedNode = hitNode;
            hasMoved = false;
        }
        hasMoved = false;
        return;
    }
    
    if(hitLink) {
        showPopupForLink(hitLink);
        return;
    }

    // Pan
    isPanning = true;
    hasMoved = false;
  }

  function handleMove(e) {
    if(e.touches && e.touches.length === 2 && initialPinchDistance) {
      e.preventDefault();
      var t1 = e.touches[0], t2 = e.touches[1];
      var currentDist = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
      var rect = canvas.getBoundingClientRect();
      var pX = (t1.clientX + t2.clientX)/2 - rect.left;
      var pY = (t1.clientY + t2.clientY)/2 - rect.top;
      
      var worldX = (pX - offsetX) / scale;
      var worldY = (pY - offsetY) / scale;
      
      scale = initialScale * (currentDist / initialPinchDistance);
      scale = Math.min(Math.max(0.1, scale), 4);
      
      offsetX = pX - worldX * scale;
      offsetY = pY - worldY * scale;
      return;
    }
    if(e.touches && e.touches.length > 1) return;
    if(isPanning || draggedNode) e.preventDefault(); // prevent scrolling
    var p = getPos(e);
    mouseX = p.x;
    mouseY = p.y;

    if(draggedNode) {
      draggedNode.x = (mouseX - offsetX) / scale;
      draggedNode.y = (mouseY - offsetY) / scale;
      hasMoved = true;
      canvas.style.cursor = 'grabbing';
      return;
    }
    
    if(isPanning) {
      var dx = mouseX - lastX;
      var dy = mouseY - lastY;
      if(Math.abs(dx)>2 || Math.abs(dy)>2) hasMoved = true;
      offsetX += dx;
      offsetY += dy;
      lastX = mouseX;
      lastY = mouseY;
      canvas.style.cursor = 'grabbing';
      return;
    }

    if(!e.touches) {
        var hovering = false;
        var smx = mouseX - offsetX;
        var smy = mouseY - offsetY;
        for(var i=0; i<simNodes.length; i++) {
          if(Math.hypot(simNodes[i].x * scale - smx, simNodes[i].y * scale - smy) <= simNodes[i].r + 15) {
            hovering = true; break;
          }
        }
        if (interactionMode === 'add_link') canvas.style.cursor = hovering ? 'crosshair' : 'default';
        else if (interactionMode === 'add_node') canvas.style.cursor = 'crosshair';
        else canvas.style.cursor = hovering ? 'pointer' : 'grab';
    }
  }

  function handleUp(e) {
    if(draggedNode) {
      draggedNode.fixed = false;
      if(!hasMoved) {
        showPopupForNode(draggedNode);
      } else {
        saveChanges();
      }
      draggedNode = null;
    } else if (selectedNode && !isPanning && !hasMoved && !window._brainEditMode) {
      // Pour le mode lecture seule
      showPopupForNode(selectedNode);
      selectedNode = null;
    }
    isPanning = false;
    initialPinchDistance = null;
    if(interactionMode === 'default') canvas.style.cursor = 'grab';
  }

  canvas.addEventListener('mousedown', handleDown, {passive: false});
  canvas.addEventListener('mousemove', handleMove, {passive: false});
  canvas.addEventListener('mouseup', handleUp);
  canvas.addEventListener('mouseleave', function() {
    if(draggedNode) { draggedNode.fixed = false; draggedNode = null; }
    isPanning = false;
    initialPinchDistance = null;
    if(interactionMode === 'default') canvas.style.cursor = 'grab';
  });

  canvas.addEventListener('wheel', function(e) {
    e.preventDefault();
    var p = getPos(e);
    var zoomIntensity = 0.001;
    var delta = e.deltaY;
    var worldX = (p.x - offsetX) / scale;
    var worldY = (p.y - offsetY) / scale;
    scale += delta * -zoomIntensity;
    scale = Math.min(Math.max(0.1, scale), 4);
    offsetX = p.x - worldX * scale;
    offsetY = p.y - worldY * scale;
  }, {passive: false});

  canvas.addEventListener('touchstart', handleDown, {passive: false});
  canvas.addEventListener('touchmove', handleMove, {passive: false});
  canvas.addEventListener('touchend', handleUp, {passive: false});
  canvas.addEventListener('touchcancel', function() {
    if(draggedNode) { draggedNode.fixed = false; draggedNode = null; }
    isPanning = false;
    initialPinchDistance = null;
  }, {passive: false});

  // PHYSICS LOOP variables
  var kSpring = 0.01;
  var kRepel = 1200;
  var damping = 0.85;
  var time = 0;
  var animId;

  function draw() {
    if (!document.getElementById('brainCanvas')) {
      if(animId) cancelAnimationFrame(animId);
      return;
    }
    time += 0.05;

    // PHYSICS ENGINE
    for(var i=0; i<simNodes.length; i++) {
      for(var j=i+1; j<simNodes.length; j++) {
        var ni = simNodes[i], nj = simNodes[j];
        var dx = nj.x - ni.x;
        var dy = nj.y - ni.y;
        var dist = Math.sqrt(dx*dx + dy*dy) || 1;
        if(dist < 300) {
           var force = kRepel / (dist * dist);
           var fx = (dx / dist) * force;
           var fy = (dy / dist) * force;
           if(!ni.fixed) { ni.vx -= fx; ni.vy -= fy; }
           if(!nj.fixed) { nj.vx += fx; nj.vy += fy; }
        }
      }
    }
    
    linksData.forEach(function(l) {
      var s = nodeMap[l.source], t = nodeMap[l.target];
      if(s && t) {
        var dx = t.x - s.x;
        var dy = t.y - s.y;
        var dist = Math.sqrt(dx*dx + dy*dy) || 1;
        var diff = dist - 120; // rest length
        var force = diff * kSpring;
        var fx = (dx / dist) * force;
        var fy = (dy / dist) * force;
        if(!s.fixed) { s.vx += fx; s.vy += fy; }
        if(!t.fixed) { t.vx -= fx; t.vy -= fy; }
      }
    });
    
    simNodes.forEach(function(n) {
      if(!n.fixed) {
        n.vx += (w/2 - n.x) * 0.0002;
        n.vy += (h/2 - n.y) * 0.0002;
        n.vx *= damping;
        n.vy *= damping;
        n.x += n.vx;
        n.y += n.vy;
      }
    });

    // RENDER (HiDPI neural grid + halos + readable pills)
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    // Grille neurale discrète en arrière-plan
    ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
    for (var gx = 20; gx < w; gx += 28) {
      for (var gy = 20; gy < h; gy += 28) {
        ctx.fillRect(gx, gy, 1.2, 1.2);
      }
    }
    ctx.translate(offsetX, offsetY);
    
    // Draw Links
    ctx.lineWidth = 2;
    
    // Groupement des liens pour Bézier
    var linkGroups = {};
    linksData.forEach(function(l) {
      var s = l.source, t = l.target;
      var isCanonical = s < t;
      var key = isCanonical ? (s + '_' + t) : (t + '_' + s);
      if(!linkGroups[key]) linkGroups[key] = [];
      l._groupIndex = linkGroups[key].length;
      l._isCanonical = isCanonical;
      linkGroups[key].push(l);
    });
    linksData.forEach(function(l) {
      var key = l._isCanonical ? (l.source + '_' + l.target) : (l.target + '_' + l.source);
      l._groupTotal = linkGroups[key].length;
    });

    linksData.forEach(function(l) {
      var s = nodeMap[l.source], t = nodeMap[l.target];
      if(s && t) {
        var sx = s.x * scale, sy = s.y * scale;
        var tx = t.x * scale, ty = t.y * scale;
        
        // Calcul du vecteur normal orthogonal
        var cx_s = l._isCanonical ? s : t;
        var cx_t = l._isCanonical ? t : s;
        var cdx = (cx_t.x - cx_s.x) * scale;
        var cdy = (cx_t.y - cx_s.y) * scale;
        var cdist = Math.sqrt(cdx*cdx + cdy*cdy) || 1;
        var nx = -cdy / cdist;
        var ny = cdx / cdist;
        
        var step = 40;
        var offset = (l._groupIndex - (l._groupTotal - 1) / 2) * step;
        
        var midX = (sx + tx) / 2;
        var midY = (sy + ty) / 2;
        
        var cpX = midX + nx * offset;
        var cpY = midY + ny * offset;

        // Mode édition de lien : si on clique, on modifie le label
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(cpX, cpY, tx, ty);
        var pulse = (Math.sin(time + s.phase) + 1) / 2;
        ctx.strokeStyle = 'rgba(123, 139, 245, ' + (0.3 + pulse * 0.4) + ')';
        ctx.stroke();

        var tanX = tx - cpX;
        var tanY = ty - cpY;
        var tanDist = Math.sqrt(tanX*tanX + tanY*tanY) || 1;
        var angle = Math.atan2(tanY, tanX);
        var targetR = t.r * scale + 6;
        var arrowX = tx - (tanX / tanDist) * targetR;
        var arrowY = ty - (tanY / tanDist) * targetR;
        
        ctx.beginPath();
        ctx.moveTo(arrowX, arrowY);
        ctx.lineTo(arrowX - 8 * Math.cos(angle - Math.PI/7), arrowY - 8 * Math.sin(angle - Math.PI/7));
        ctx.lineTo(arrowX - 8 * Math.cos(angle + Math.PI/7), arrowY - 8 * Math.sin(angle + Math.PI/7));
        ctx.fillStyle = ctx.strokeStyle;
        ctx.fill();

        // Label au centre de la courbe (t=0.5)
        var lx = (midX + cpX) / 2;
        var ly = (midY + cpY) / 2;
        l._lx = lx; // Sauvegarde pour le hit detection
        l._ly = ly;

        if (l.label) {
          ctx.font = '10px sans-serif';
          var textW = ctx.measureText(l.label).width;
          ctx.fillStyle = 'rgba(10, 15, 30, 0.85)';
          ctx.beginPath();
          if(ctx.roundRect) ctx.roundRect(lx - textW/2 - 6, ly - 8, textW + 12, 16, 8);
          else ctx.fillRect(lx - textW/2 - 6, ly - 8, textW + 12, 16);
          ctx.fill();
          ctx.strokeStyle = 'rgba(123, 139, 245, 0.4)';
          ctx.lineWidth = 1; ctx.stroke();
          ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
          ctx.textAlign = 'center';
          ctx.fillText(l.label, lx, ly + 3);
        }
      }
    });

    if(linkModeSource) {
      ctx.beginPath();
      ctx.moveTo(linkModeSource.x * scale, linkModeSource.y * scale);
      ctx.lineTo(mouseX - offsetX, mouseY - offsetY);
      ctx.strokeStyle = 'rgba(6, 182, 212, 0.8)';
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Draw Nodes (category palette + radial halo + readable label pill)
    simNodes.forEach(function(n) {
      var nx = n.x * scale, ny = n.y * scale;
      var isCenter = (n.id && (n.id.toLowerCase() === 'utilisateur' || n.id.toLowerCase() === 'user'));
      var col = _getNodeColor(n.data || n);
      var rPulse = (isCenter ? 15 : 9) + Math.sin(time * 1.4 + n.phase) * (isCenter ? 1.2 : 0.6);

      // Halo radial doux
      var haloR = rPulse * (isCenter ? 2.8 : 2.3);
      var grad = ctx.createRadialGradient(nx, ny, rPulse * 0.3, nx, ny, haloR);
      grad.addColorStop(0, col + '55');
      grad.addColorStop(1, col + '00');
      ctx.beginPath();
      ctx.arc(nx, ny, haloR, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      if (isCenter) {
        ctx.beginPath();
        ctx.arc(nx, ny, rPulse + 5 + Math.sin(time) * 1.5, 0, Math.PI * 2);
        ctx.strokeStyle = col + '55';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(nx, ny, Math.max(2, rPulse), 0, Math.PI * 2);
      ctx.fillStyle = (n === selectedNode || n === linkModeSource) ? '#ffffff' : col;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = (n === selectedNode || n === linkModeSource) ? 2.2 : 1;
      ctx.stroke();

      if (n.label) {
        var lblTxt = String(n.label).length > 22 ? String(n.label).slice(0, 21) + '…' : String(n.label);
        ctx.font = isCenter ? '700 11.5px Inter, sans-serif' : '600 10.5px Inter, sans-serif';
        var lw = ctx.measureText(lblTxt).width;
        var lyPill = ny - rPulse - 20;
        ctx.fillStyle = 'rgba(9, 12, 22, 0.8)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(nx - lw/2 - 6, lyPill, lw + 12, 16, 8);
        else ctx.fillRect(nx - lw/2 - 6, lyPill, lw + 12, 16);
        ctx.fill();
        ctx.strokeStyle = col + '55';
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.fillStyle = '#f1f5f9';
        ctx.textAlign = 'center';
        ctx.fillText(lblTxt, nx, lyPill + 11.5);
      }
    });

    ctx.restore();

    if (!S.adaptationEnabled) {
      ctx.fillStyle = 'rgba(10, 15, 30, 0.7)';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ef4444';
      ctx.font = '14px Orbitron';
      ctx.textAlign = 'center';
      ctx.fillText('APPRENTISSAGE DÉSACTIVÉ', w/2, h/2);
    }

    animId = requestAnimationFrame(draw);
  }
  
  if(window._brainAnimId) cancelAnimationFrame(window._brainAnimId);
  draw();
  window._brainAnimId = animId;
}
window.renderBrainMap = renderBrainMap;
function testVoice() {
  if (!window.EVATTS) return;
  /* Débloquer AudioContext immédiatement pendant le geste utilisateur (avant tout await) */
  try {
    if (!window._evaAudioCtx || window._evaAudioCtx.state === 'closed') {
      window._evaAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (window._evaAudioCtx.state === 'suspended') window._evaAudioCtx.resume().catch(function(){});
    /* Transmettre le contexte débloqué à Kokoro si disponible */
    if (window.KokoroTTS && window.KokoroTTS._setCtx) window.KokoroTTS._setCtx(window._evaAudioCtx);
  } catch(e) {}
  var rate    = parseFloat((document.getElementById('sSpeechRate')||{}).value) || 1;
  var provSel = document.getElementById('sTTSProvider');
  var testCfg = Object.assign({}, S.config, {
    voiceProvider: provSel ? provSel.value : (S.config.voiceProvider || 'edge-neural'),
    speechRate: rate
  });
  /* Lire les champs de la section ouverte */
  var k;
  k = document.getElementById('sTTSLang');       if(k) testCfg.voiceLang = k.value;
  k = document.getElementById('sNativeVoiceURI'); if(k) testCfg.nativeVoiceURI = k.value;
  k = document.getElementById('sElevenLabsKey'); if(k) testCfg.elevenLabsApiKey = k.value.trim();
  k = document.getElementById('sElevenLabsVoiceId'); if(k) testCfg.elevenLabsVoiceId = k.value.trim();
  k = document.getElementById('sOpenAITTSKey');  if(k) testCfg.openAITTSApiKey  = k.value.trim();
  k = document.getElementById('sOpenAITTSVoice'); if(k) testCfg.openAITTSVoice = k.value;
  k = document.getElementById('sEdgeVoice');      if(k) testCfg.edgeVoice = k.value;
  k = document.getElementById('sPollinationsAudioVoice'); if(k) testCfg.pollinationsAudioVoice = k.value;
  k = document.getElementById('sPollinationsTtsKey'); if(k) testCfg.pollinationsApiKey = k.value.trim();
  k = document.getElementById('sGeminiTtsKey');   if(k) testCfg.geminiTtsApiKey = k.value.trim();
  k = document.getElementById('sGeminiTtsVoice'); if(k) testCfg.geminiTtsVoice = k.value;
  k = document.getElementById('sEvaVoice');      if(k) testCfg.evaVoice = k.value;
  console.log('[testVoice] provider:', testCfg.voiceProvider, '| elevenKey:', testCfg.elevenLabsApiKey ? '✓' : '✗');
  window.EVATTS.speakText("Bonjour ! Je suis E.V.A, votre assistante virtuelle. Ravie de vous parler !", testCfg);
}
window.testVoice = testVoice;

async function clearAllConvs() {
  if (!S.user) return;
  try {
    var snap = await db.collection('users').doc(S.user.uid).collection('conversations').get();
    var batch = db.batch();
    snap.forEach(function(d){ batch.delete(d.ref); });
    await batch.commit();
    S.convs = []; S.convId = null; S.messages = [];
    renderConvs();
    document.getElementById('messagesList').innerHTML = '';
    document.getElementById('chatWelcome').style.display = '';
    toast('Conversations effacées','success');
    closeSettings();
  } catch(e) { toast('Erreur','error'); }
}
window.clearAllConvs = clearAllConvs;
window.saveProfileSettings = saveProfileSettings;
window.saveAISettings = saveAISettings;
window.saveVoiceSettings = saveVoiceSettings;




/* ═══════════════════════════════════════════════════
   UNIFIED SESSIONS & CLOUDWORKS BIDIRECTIONAL SYNC (D2)
   ═══════════════════════════════════════════════════ */
var _sessionsUnsub = null;
var _cwDevicesSessUnsub = null;


/* ═══════════════════════════════════════════════════
   UNIFIED SESSIONS & CLOUDWORKS BIDIRECTIONAL SYNC (D2)
   ═══════════════════════════════════════════════════ */
var _sessionsUnsub = null;
var _cwDevicesSessUnsub = null;

window.loadSessions = function() {
  var c = document.getElementById('accountSessionsList') || document.getElementById('sessionsListContainer');
  if (!c) return;
  if (!S.user || !window.db) {
    c.innerHTML = '<div style="color:var(--text-muted);font-size:0.8em;">Connectez-vous pour voir vos sessions.</div>';
    return;
  }
  if (_sessionsUnsub) { try { _sessionsUnsub(); } catch(_) {} _sessionsUnsub = null; }
  c.innerHTML = '<div style="color:var(--text-muted);font-size:0.8em;">Chargement des sessions...</div>';

  _sessionsUnsub = db.collection('users').doc(S.user.uid).collection('sessions')
    .orderBy('lastSeen', 'desc')
    .onSnapshot(function(snap) {
      var target = document.getElementById('accountSessionsList') || document.getElementById('sessionsListContainer');
      if (!target) return;
      var items = [];
      snap.forEach(function(doc) {
        var d = doc.data() || {};
        if (d.revoke === true) return;
        items.push({ id: doc.id, data: d });
      });
      if (!items.length) {
        target.innerHTML = '<div style="color:var(--text-muted);font-size:0.8em;">Aucune session active.</div>';
        return;
      }
      target.innerHTML = items.map(function(entry) {
        var d = entry.data;
        var isCurrent = (entry.id === S.sessionId);
        var lastMs = d.lastSeen && d.lastSeen.toDate ? d.lastSeen.toDate().getTime() : 0;
        var diffMins = lastMs ? Math.max(0, Math.floor((Date.now() - lastMs) / 60000)) : 0;
        var isOnline = isCurrent || d.online === true || diffMins < 6;
        var seenStr = lastMs ? new Date(lastMs).toLocaleString('fr-FR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }) : 'Récente';
        var devIcon = d.device === 'Application PC' ? '💻' : (d.device === 'Mobile' ? '📱' : '🌐');
        var modeBadge = d.appMode === 'dev'
          ? '<span style="font-size:0.65em;padding:1px 6px;border-radius:999px;background:rgba(245,158,11,0.16);color:#fbbf24;border:1px solid rgba(245,158,11,0.35);">DEV</span>'
          : (d.appMode === 'app'
            ? '<span style="font-size:0.65em;padding:1px 6px;border-radius:999px;background:rgba(139,92,246,0.18);color:#c4b5fd;border:1px solid rgba(139,92,246,0.35);">APP INSTALLÉE</span>'
            : '<span style="font-size:0.65em;padding:1px 6px;border-radius:999px;background:rgba(0,212,255,0.12);color:#38bdf8;border:1px solid rgba(0,212,255,0.3);">WEB</span>');
        var curBadge = isCurrent ? '<span style="font-size:0.65em;padding:1px 7px;border-radius:999px;background:linear-gradient(135deg,#00d4ff,#8b5cf6);color:#070912;font-weight:800;">Cette session</span>' : '';
        var fpLabel = d.fingerprint ? (' · ID ' + esc(String(d.fingerprint).slice(0, 14))) : '';

        return '<div style="background:var(--surface2);border:1px solid ' + (isCurrent ? 'rgba(0,212,255,0.45)' : 'var(--border)') + ';border-radius:11px;padding:11px 14px;display:flex;justify-content:space-between;align-items:center;gap:10px;">' +
          '<div style="min-width:0;flex:1;">' +
            '<div style="font-weight:700;color:var(--text);font-size:0.84em;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
              '<span>' + devIcon + ' ' + esc(d.browser || 'Navigateur') + ' · ' + esc(d.os || 'OS') + '</span>' +
              modeBadge + curBadge +
            '</div>' +
            '<div style="font-size:0.7em;color:' + (isOnline ? '#4ade80' : 'var(--text-muted)') + ';margin-top:4px;">' +
              (isOnline ? '● En ligne' : '○ Hors ligne') + ' · Dernière activité : ' + seenStr + fpLabel +
            '</div>' +
          '</div>' +
          (isCurrent ? '' : '<button class="btn btn-danger" style="padding:5px 11px;font-size:0.74em;flex-shrink:0;" data-sid="' + esc(entry.id) + '" data-dev="' + esc(d.linkedDeviceId || '') + '" onclick="revokeSession(this.dataset.sid, this.dataset.dev)">Révoquer</button>') +
        '</div>';
      }).join('');
    }, function(err) {
      var target = document.getElementById('accountSessionsList') || document.getElementById('sessionsListContainer');
      if (target) target.innerHTML = '<div style="color:#f87171;font-size:0.8em;">Erreur chargement sessions : ' + esc(err.message || '') + '</div>';
    });
};

window.revokeSession = async function(sid, linkedDeviceId) {
  if (!S.user || !window.db) return;
  if (!confirm('Révoquer immédiatement cette session ? L’appareil sera déconnecté en direct.')) return;
  try {
    var uid = S.user.uid;
    var sesRef = db.collection('users').doc(uid).collection('sessions').doc(sid);
    var sesSnap = await sesRef.get();
    var devId = linkedDeviceId || (sesSnap.exists ? sesSnap.data().linkedDeviceId : null);
    await sesRef.set({ revoke: true, online: false, revokedAt: window.timestamp ? window.timestamp() : new Date() }, { merge: true });
    if (devId) {
      await db.collection('cloudworks').doc(uid).collection('devices').doc(devId).set({
        forceLogout: true, online: false, updatedAt: window.timestamp ? window.timestamp() : new Date()
      }, { merge: true }).catch(function(){});
    }
    if (typeof toast === 'function') toast('Session révoquée et déconnectée ✓', 'success');
  } catch (e) {
    if (typeof toast === 'function') toast('Erreur révocation : ' + e.message, 'error');
  }
};

window.loadActiveSessions = window.loadSessions;
window.loadConnectedSessions = window.loadSessions;
