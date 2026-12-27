/* ═══════════════════════════════════════════════════════════════════════
   EVA — CONNECTORS.JS + EVAMail (V4.1)
   Dual Architecture : Agent Natif vs Codemod vs MCP JSON-RPC 2.0
   1 seule source de vérité par service + Google Workspace (Agenda/Gmail/Drive)
   + Catalogue élargi (GitHub, Notion, Slack, Discord, Linear, Spotify)
   + Serveurs MCP personnalisés + Vue Mails dédiée (#viewMail)
   ═══════════════════════════════════════════════════════════════════════ */
(function(w) {
  'use strict';

  var _lastSyncUid = null;
  var _serverAccounts = [];
  var _serverAccountsLoaded = false;
  var _serverAccountsUnsub = null;
  var _serverAccountsUid = null;
  var _pendingOAuthWaiters = [];

  function _getGwsApiBase() {
    if (w.__EVA_GWS_API_BASE__) return String(w.__EVA_GWS_API_BASE__).replace(/\/+$/, '');
    if (w.eva || (w.location && w.location.protocol === 'file:')) {
      return 'https://eva.astraltechnologie.fr';
    }
    return '';
  }

  async function _callGwsApi(routePath, payload) {
    var u = (w.auth && w.auth.currentUser) || (w.S && w.S.user);
    if (!u || typeof u.getIdToken !== 'function') {
      throw new Error('Authentification Firebase requise.');
    }
    var idToken = await u.getIdToken();
    var resp = await fetch(_getGwsApiBase() + routePath, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + idToken
      },
      body: JSON.stringify(payload || {})
    });
    var body = await resp.json().catch(function() { return {}; });
    if (!resp.ok || body.error || body.ok === false) {
      var be = body.error || body || {};
      var ce = new Error(be.message || ('HTTP ' + resp.status));
      ce.code = (be.details && be.details.code) || be.code || be.status || ('HTTP_' + resp.status);
      ce.status = resp.status;
      ce.details = be.details || { accountId: be.accountId, email: be.email };
      throw ce;
    }
    return body.result !== undefined ? body.result : (body.data !== undefined ? body.data : body);
  }

  function _resolvePendingOAuthWaiters(result) {
    if (!_pendingOAuthWaiters.length) return;
    var waiters = _pendingOAuthResolveSnapshot(result);
    var resolvedPayload = result || { ok: true };
    waiters.forEach(function(fn) { try { fn(resolvedPayload); } catch(_) {} });
  }

  function _pendingOAuthResolveSnapshot(result) {
    if (result && result.ok === false) {
      return _pendingOAuthWaiters.splice(0);
    }
    var matched = [];
    var keep = [];
    _pendingOAuthWaiters.forEach(function(item) {
      var targetHint = item.loginHint ? String(item.loginHint).toLowerCase() : '';
      var hasActiveMatch = _serverAccounts.some(function(acc) {
        if (acc.status !== 'active') return false;
        var ts = (acc.lastRefreshAt && acc.lastRefreshAt.toMillis ? acc.lastRefreshAt.toMillis() : 0) ||
                 (acc.updatedAt && acc.updatedAt.toMillis ? acc.updatedAt.toMillis() : 0) ||
                 Date.now();
        if (targetHint && String(acc.email || '').toLowerCase() === targetHint) {
          return ts >= item.startedAt - 2000;
        }
        return !targetHint && ts >= item.startedAt - 2000;
      });
      if ((result && result.ok === true) || hasActiveMatch) {
        matched.push(item.resolve);
      } else {
        keep.push(item);
      }
    });
    _pendingOAuthWaiters = keep;
    return matched;
  }

  function _attachServerAccountsListener(uid) {
    if (!uid || !w.db) return;
    if (_serverAccountsUnsub && _serverAccountsUid === uid) return;
    if (_serverAccountsUnsub) {
      try { _serverAccountsUnsub(); } catch(_) {}
      _serverAccountsUnsub = null;
    }
    _serverAccountsUid = uid;
    try {
      _serverAccountsUnsub = w.db.collection('users').doc(uid).collection('googleAccounts')
        .onSnapshot(function(snap) {
          var list = [];
          snap.forEach(function(doc) {
            list.push(Object.assign({ id: doc.id, serverMigrated: true }, doc.data() || {}));
          });
          list.sort(function(a, b) {
            if (a.isPrimary && !b.isPrimary) return -1;
            if (!a.isPrimary && b.isPrimary) return 1;
            return String(a.email || '').localeCompare(String(b.email || ''));
          });
          _serverAccounts = list;
          _serverAccountsLoaded = true;
          _resolvePendingOAuthWaiters(null);
          if (typeof w._updateCalGoogleBtn === 'function') w._updateCalGoogleBtn();
          if (document.getElementById('viewCalendar')?.classList.contains('active') && typeof w.loadEvents === 'function') {
            w.loadEvents();
          }
          var sc = document.getElementById('settingsContent');
          var connTab = document.querySelector('#settingsModal [data-tab="connectors"].active');
          if (sc && connTab) renderSettingsSection(sc);
        }, function(err) {
          console.warn('[Connectors] googleAccounts snapshot:', err && err.message);
        });
    } catch(e) {
      console.warn('[Connectors] attach listener:', e && e.message);
    }
  }

  async function refreshServerAccounts() {
    var uid = w.S && w.S.user && w.S.user.uid;
    if (!uid || !w.db) return [];
    try {
      var snap = await w.db.collection('users').doc(uid).collection('googleAccounts').get();
      var list = [];
      snap.forEach(function(doc) {
        list.push(Object.assign({ id: doc.id, serverMigrated: true }, doc.data() || {}));
      });
      _serverAccounts = list;
      _serverAccountsLoaded = true;
      _resolvePendingOAuthWaiters(null);
      return list;
    } catch(e) {
      console.warn('[Connectors] refreshServerAccounts:', e && e.message);
      return _serverAccounts;
    }
  }

  if (typeof w.addEventListener === 'function') {
    w.addEventListener('message', function(ev) {
      try {
        var d = ev && ev.data;
        if (!d || d.type !== 'eva-gws-oauth-result') return;
        refreshServerAccounts().finally(function() {
          _resolvePendingOAuthWaiters({ ok: !!d.ok, email: d.email || '', error: d.error || '' });
          if (d.ok && w.toast) w.toast('Google Agenda connecté (' + (d.email || 'OAuth') + ')', 'success');
          else if (!d.ok && d.error && w.toast) w.toast('Connexion Google : ' + d.error, 'warning');
        });
      } catch(_) {}
    });

    w.addEventListener('focus', function() {
      if (_pendingOAuthWaiters.length && w.S && w.S.user) {
        refreshServerAccounts();
      }
    });
  }

  var DEFAULT_STATE = {
    calendar:          { mode: 'native', mcpUrl: '', mcpAuth: '', mcpTool: '', codemodEndpoint: '', codemodCode: '' },
    gmail:             { mode: 'native', mcpUrl: '', mcpAuth: '', mcpTool: '', codemodEndpoint: '', codemodCode: '' },
    gdrive:            { mode: 'native', mcpUrl: '', mcpAuth: '', mcpTool: '', codemodEndpoint: '', codemodCode: '' },
    github:            { mode: 'off',    token: '', mcpUrl: '', mcpAuth: '', mcpTool: '', codemodEndpoint: '', codemodCode: '' },
    notion:            { mode: 'off',    token: '', mcpUrl: '', mcpAuth: '', mcpTool: '', codemodEndpoint: '', codemodCode: '' },
    slack:             { mode: 'off',    webhook: '', mcpUrl: '', mcpAuth: '', mcpTool: '', codemodEndpoint: '', codemodCode: '' },
    discord:           { mode: 'off',    webhook: '', mcpUrl: '', mcpAuth: '', mcpTool: '', codemodEndpoint: '', codemodCode: '' },
    linear:            { mode: 'off',    token: '', mcpUrl: '', mcpAuth: '', mcpTool: '', codemodEndpoint: '', codemodCode: '' },
    spotify:           { mode: 'off',    mcpUrl: '', mcpAuth: '', mcpTool: '', codemodEndpoint: '', codemodCode: '' },
    userDisabledGdrive: false,
    onboardingDismissed: false,
    googleAccounts:    [], // [{ email, isPrimary, accessToken, expiresAt, scopes }]
    enabledAccounts:   { calendar: {}, gmail: {}, gdrive: {} },
    activeGoogleEmail: '',
    customMcps:        []  // [{ id, name, url, auth, tools: [] }]
  };

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _mergeAccounts(aList, bList) {
    var byEmail = {};
    function ingest(arr) {
      if (!Array.isArray(arr)) return;
      arr.forEach(function(acc) {
        if (!acc || !acc.email) return;
        var k = String(acc.email).toLowerCase();
        var cur = byEmail[k];
        if (!cur || (acc.expiresAt || 0) >= (cur.expiresAt || 0)) {
          byEmail[k] = Object.assign({}, cur || {}, acc);
        }
      });
    }
    ingest(bList);
    ingest(aList);
    return Object.keys(byEmail).map(function(k) { return byEmail[k]; });
  }

  function loadState() {
    var prof = (w.S && w.S.user && w.S.profile && w.S.profile.connectors) || {};
    var out = {};
    Object.keys(DEFAULT_STATE).forEach(function(k) {
      if (k === 'customMcps') {
        var rawCustom = Array.isArray(prof.customMcps) ? prof.customMcps : [];
        out.customMcps = rawCustom.map(function(m) {
          return Object.assign({ type: 'mcp', enabled: true, auth: '', tool: '', code: '' }, m || {});
        });
      } else if (k === 'googleAccounts') {
        out.googleAccounts = _mergeAccounts([], prof.googleAccounts);
      } else if (k === 'enabledAccounts') {
        var pe = prof.enabledAccounts || {};
        out.enabledAccounts = {
          calendar: Object.assign({}, pe.calendar || {}),
          gmail: Object.assign({}, pe.gmail || {}),
          gdrive: Object.assign({}, pe.gdrive || {})
        };
      } else if (k === 'activeGoogleEmail') {
        out.activeGoogleEmail = prof.activeGoogleEmail || '';
      } else if (typeof DEFAULT_STATE[k] === 'boolean') {
        out[k] = (typeof prof[k] === 'boolean') ? prof[k] : DEFAULT_STATE[k];
      } else {
        out[k] = Object.assign({}, DEFAULT_STATE[k], prof[k] || {});
      }
    });
    if (!out.activeGoogleEmail && out.googleAccounts.length) {
      var prim = out.googleAccounts.find(function(a) { return a.isPrimary; });
      out.activeGoogleEmail = (prim || out.googleAccounts[0]).email || '';
    }
    return out;
  }

  async function saveState(st) {
    if (w.S && w.S.user) {
      if (!w.S.profile) w.S.profile = {};
      w.S.profile.connectors = st;
      if (w.db) {
        try {
          await w.db.collection('users').doc(w.S.user.uid).set({ connectors: st }, { merge: true });
        } catch(e) { console.warn('[Connectors] Firestore save:', e.message); }
      }
    }
  }

  function getGoogleToken(email, section) {
    var st = loadState();
    var validAccs = getActiveTokensForSection(section || 'calendar');
    if (!validAccs.length) return null;
    var target = email || st.activeGoogleEmail;
    if (target) {
      var exact = validAccs.find(function(a) { return String(a.email || '').toLowerCase() === String(target).toLowerCase(); });
      if (exact) return exact;
    }
    return validAccs.find(function(a) { return a.isPrimary; }) || validAccs[0] || null;
  }

  async function connectGoogleWorkspace(opts) {
    opts = opts || {};
    var uid = (w.S && w.S.user && w.S.user.uid) || (w.auth && w.auth.currentUser && w.auth.currentUser.uid);
    if (!uid) {
      if (w.toast) w.toast('Connectez-vous à E.V.A avant de lier un compte Google.', 'error');
      return false;
    }
    _attachServerAccountsListener(uid);

    try {
      var platform = (w.eva && typeof w.eva.openExternal === 'function') ? 'desktop' : 'web';
      var res = await _callGwsApi('/api/gws/auth', {
        action: 'auth-url',
        platform: platform,
        isPrimary: typeof opts.isPrimary === 'boolean' ? opts.isPrimary : !opts.secondary,
        secondary: !!opts.secondary,
        loginHint: opts.loginHint || '',
        accountId: opts.accountId || '',
        forceConsent: !!opts.forceConsent,
        returnPath: (w.location && w.location.pathname) || '/chat',
        originUrl: (w.location && w.location.origin) || ''
      });
      if (!res || !res.authUrl) throw new Error('URL d\'autorisation Google introuvable');

      var startedAt = Date.now();
      var waitPromise = new Promise(function(resolve) {
        var settled = false;
        var finish = function(out) {
          if (settled) return;
          settled = true;
          clearTimeout(timeoutId);
          clearInterval(pollId);
          resolve(!!(out && out.ok !== false && out !== false));
        };
        var waiterObj = {
          startedAt: startedAt,
          loginHint: opts.loginHint || '',
          resolve: finish
        };
        _pendingOAuthWaiters.push(waiterObj);
        var timeoutId = setTimeout(function() {
          _pendingOAuthWaiters = _pendingOAuthWaiters.filter(function(x) { return x !== waiterObj; });
          finish(false);
        }, 180000);
        var pollId = setInterval(function() {
          if (settled) return;
          refreshServerAccounts();
        }, 3000);
      });

      if (platform === 'desktop') {
        await w.eva.openExternal(res.authUrl);
        if (w.toast) w.toast('Autorisez Google dans votre navigateur puis revenez dans E.V.A.', 'info');
      } else {
        var popup = w.open(res.authUrl, 'eva_google_oauth_popup', 'width=520,height=660,menubar=no,toolbar=no');
        if (!popup) {
          w.location.href = res.authUrl;
          return true;
        }
        var closedCheck = setInterval(function() {
          if (popup.closed) {
            clearInterval(closedCheck);
            setTimeout(function() { refreshServerAccounts(); }, 700);
          }
        }, 600);
      }

      var ok = await waitPromise;
      if (ok) {
        _mailLastError = null;
        _driveError = null;
        if (typeof w._updateCalGoogleBtn === 'function') w._updateCalGoogleBtn();
        if (document.getElementById('viewCalendar')?.classList.contains('active') && typeof w.loadEvents === 'function') {
          w.loadEvents();
        }
        if (document.getElementById('viewMail')?.classList.contains('active') && w.EVAMail && w.EVAMail.load) {
          w.EVAMail.load();
        }
        if (document.getElementById('viewDrive')?.classList.contains('active') && w.EVADrive && w.EVADrive.load) {
          w.EVADrive.load();
        }
      }
      return ok;
    } catch(e) {
      console.warn('[GWS OAuth]', e);
      if (w.toast) w.toast('Connexion Google : ' + (e.message || 'erreur'), 'warning');
      return false;
    }
  }

  async function disconnectGoogleWorkspace(email, accountId) {
    try {
      await _callGwsApi('/api/gws/auth', {
        action: 'disconnect',
        accountId: accountId || '',
        email: email || ''
      });
    } catch(e) {
      console.warn('[Connectors] disconnectGoogleAccount:', e && e.message);
    }
    var st = loadState();
    if (email) {
      var low = String(email).toLowerCase();
      st.googleAccounts = (st.googleAccounts || []).filter(function(a) { return String(a.email || '').toLowerCase() !== low; });
      if (String(st.activeGoogleEmail || '').toLowerCase() === low) {
        var nextSrv = _serverAccounts.find(function(a) { return String(a.email || '').toLowerCase() !== low; });
        st.activeGoogleEmail = (nextSrv && nextSrv.email) || (st.googleAccounts[0] ? st.googleAccounts[0].email : '');
      }
    } else {
      st.googleAccounts = [];
      st.activeGoogleEmail = '';
      st.calendar.mode = 'off';
      st.gmail.mode = 'off';
      st.gdrive.mode = 'off';
    }
    await saveState(st);
    await refreshServerAccounts();
    if (w.toast) w.toast(email ? ('Compte retiré : ' + email) : 'Google Workspace déconnecté', 'info');
  }

  async function markGoogleAccountExpired(email) {
    if (!email) return;
    var st = loadState();
    var touched = false;
    (st.googleAccounts || []).forEach(function(acc) {
      if (String(acc.email || '').toLowerCase() === String(email).toLowerCase()) {
        acc.expired = true;
        acc.expiresAt = Math.min(acc.expiresAt || 0, Date.now() - 1000);
        touched = true;
      }
    });
    if (touched) {
      await saveState(st);
    }
  }

  function syncNavVisibility() {
    try {
      var st = loadState();
      var map = [
        { id: 'navCalendar', svc: 'calendar', view: 'calendar' },
        { id: 'navMail', svc: 'gmail', view: 'mail' },
        { id: 'navDrive', svc: 'gdrive', view: 'drive' }
      ];
      map.forEach(function(item) {
        var isOff = !!(st[item.svc] && st[item.svc].mode === 'off');
        var el = document.getElementById(item.id) || document.querySelector('.nav-item[data-view="' + item.view + '"]');
        if (el) el.style.display = isOff ? 'none' : '';
        if (isOff && w._currentView === item.view && typeof w.setView === 'function') {
          w.setView('chat');
        }
      });
    } catch(_) {}
  }

  function getAllAccountsForSection(section) {
    var st = loadState();
    var map = (st.enabledAccounts && st.enabledAccounts[section]) || {};
    var seenEmails = {};
    var combined = [];
    var userPhoto = (w.S && w.S.user && w.S.user.photoURL) || '';
    var userMailLow = String((w.S && w.S.user && w.S.user.email) || '').toLowerCase();
    _serverAccounts.forEach(function(acc) {
      var emailKey = String(acc.email || '').toLowerCase();
      seenEmails[emailKey] = true;
      var stStatus = acc.status || 'active';
      var valid = stStatus === 'active';
      combined.push({
        accountId: acc.id,
        email: acc.email,
        displayName: acc.displayName || '',
        picture: acc.picture || (emailKey && emailKey === userMailLow ? userPhoto : ''),
        isPrimary: !!acc.isPrimary,
        enabled: map[emailKey] !== false,
        status: stStatus,
        valid: valid,
        reauthRequired: stStatus === 'reauth_required',
        serverMigrated: true,
        expired: !valid
      });
    });
    // Anciennes liaisons client non encore migrées vers le serveur : jamais prétendues migrées
    (st.googleAccounts || []).forEach(function(leg) {
      if (!leg || !leg.email) return;
      var emailKey = String(leg.email).toLowerCase();
      if (seenEmails[emailKey]) return;
      seenEmails[emailKey] = true;
      combined.push({
        accountId: '',
        email: leg.email,
        isPrimary: !!leg.isPrimary,
        enabled: map[emailKey] !== false,
        status: 'migration_required',
        valid: false,
        reauthRequired: true,
        legacyOnly: true,
        serverMigrated: false,
        expired: true
      });
    });
    return combined.sort(function(a, b) {
      if (a.isPrimary && !b.isPrimary) return -1;
      if (!a.isPrimary && b.isPrimary) return 1;
      return String(a.email || '').localeCompare(String(b.email || ''));
    });
  }

  function getActiveTokensForSection(section) {
    return getAllAccountsForSection(section).filter(function(a) {
      return a.enabled && a.valid && a.serverMigrated;
    });
  }

  async function toggleAccountInSection(section, email, enabled) {
    var st = loadState();
    if (!st.enabledAccounts) st.enabledAccounts = { calendar: {}, gmail: {}, gdrive: {} };
    if (!st.enabledAccounts[section]) st.enabledAccounts[section] = {};
    st.enabledAccounts[section][String(email || '').toLowerCase()] = !!enabled;
    await saveState(st);
    if (section === 'calendar' && typeof w.loadEvents === 'function') w.loadEvents();
    else if (section === 'gmail' && w.EVAMail && w.EVAMail.load) w.EVAMail.load();
    else if (section === 'gdrive' && w.EVADrive && w.EVADrive.load) w.EVADrive.load();
  }

  function _avatarColor(seed) {
    var palette = ['#0ea5e9', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899', '#6366f1'];
    var s = String(seed || 'eva');
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return palette[h % palette.length];
  }

  function _avatarCircleHtml(acc, cls) {
    var label = (acc && (acc.displayName || acc.name || acc.email)) || 'G';
    var ini = String(label).trim().charAt(0).toUpperCase() || 'G';
    var bg = _avatarColor(acc && acc.email ? acc.email : label);
    var pic = (acc && acc.picture) ? String(acc.picture) : '';
    var dot = acc && typeof acc.valid === 'boolean'
      ? '<span class="gws-ava-badge ' + (acc.valid ? 'ok' : 'exp') + '"></span>'
      : '';
    var inner = pic
      ? '<img src="' + _esc(pic) + '" alt="' + _esc(ini) + '" referrerpolicy="no-referrer" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'inline\';"><span style="display:none;">' + _esc(ini) + '</span>'
      : '<span>' + _esc(ini) + '</span>';
    return '<span class="gws-ava-circle ' + (cls || '') + '" style="background:' + bg + ';">' + inner + dot + '</span>';
  }

  function renderAccountAvatarSwitcherHtml(section, reloadExpr) {
    var items = getAllAccountsForSection(section);
    var svcFlag = section === 'calendar' ? 'calendar' : (section === 'gdrive' ? 'gdrive' : 'gmail');
    var st = loadState();
    var activeMailLow = String(st.activeGoogleEmail || '').toLowerCase();
    var lead = items.find(function(a) { return String(a.email || '').toLowerCase() === activeMailLow; }) ||
               items.find(function(a) { return a.isPrimary; }) ||
               items[0] || null;
    if (!lead) {
      return '<button type="button" class="btn btn-secondary" style="font-size:0.78em;padding:6px 12px;" onclick="EVAConnectors.connectGoogleWorkspace({isPrimary:true,forceConsent:true}).then(function(ok){if(ok){' + reloadExpr + ';}})">Connecter Google</button>';
    }
    var extraCount = items.length > 1 ? ('<span class="gws-ava-more">+' + (items.length - 1) + '</span>') : '';
    var rowsHtml = items.map(function(it) {
      var safeEmail = _esc(it.email);
      var jsEmail = safeEmail.replace(/'/g, "\\'");
      var jsAccId = _esc(it.accountId || '').replace(/'/g, "\\'");
      var isCurrent = String(it.email || '').toLowerCase() === String(lead.email || '').toLowerCase();
      var stLbl = it.valid ? 'Connecté · auto' : (it.legacyOnly ? 'Mise à jour requise' : 'Reconnexion requise');
      var reauthBtn = (it.reauthRequired || !it.valid)
        ? '<button type="button" class="btn btn-primary" style="font-size:0.7em;padding:3px 8px;" onclick="event.stopPropagation();EVAConnectors.connectGoogleWorkspace({accountId:\'' + jsAccId + '\',loginHint:\'' + jsEmail + '\',isPrimary:' + (!!it.isPrimary) + ',secondary:' + (!it.isPrimary) + ',forceConsent:true}).then(function(ok){if(ok){' + reloadExpr + ';}})">Reconnecter</button>'
        : '';
      var prioBtn = (it.serverMigrated && !it.isPrimary && it.valid)
        ? '<button type="button" class="btn btn-secondary" style="font-size:0.68em;padding:2px 7px;" onclick="event.stopPropagation();EVAConnectors.uiSetPrimaryGoogle(\'' + jsAccId + '\').then(function(){' + reloadExpr + ';})">Définir principal</button>'
        : '';
      var useBtn = (!isCurrent && it.valid)
        ? '<button type="button" class="btn btn-secondary" style="font-size:0.68em;padding:2px 7px;" onclick="event.stopPropagation();EVAConnectors.setActiveGoogleAccount(\'' + jsEmail + '\').then(function(){' + reloadExpr + ';})">Actif</button>'
        : '';
      return '<div class="gws-avatar-item' + (it.isPrimary ? ' is-primary' : '') + '">' +
        _avatarCircleHtml(it, 'sm') +
        '<div class="gws-avatar-info">' +
          '<div class="gws-avatar-name">' + _esc(it.displayName || it.email) + '</div>' +
          (it.displayName ? '<div class="gws-avatar-email" title="' + safeEmail + '">' + safeEmail + '</div>' : '<div class="gws-avatar-email">' + _esc(stLbl) + '</div>') +
          '<div class="gws-avatar-tags">' +
            (it.isPrimary ? '<span class="gws-acc-prio">Principal</span>' : '') +
            useBtn + prioBtn + reauthBtn +
          '</div>' +
        '</div>' +
        '<label class="eva-switch gws-acc-sw" title="' + (it.enabled ? 'Désactiver pour cette section' : 'Activer pour cette section') + '" onclick="event.stopPropagation()">' +
          '<input type="checkbox"' + (it.enabled ? ' checked' : '') + ' onchange="EVAConnectors.toggleAccountInSection(\'' + svcFlag + '\',\'' + jsEmail + '\',this.checked)">' +
          '<span class="eva-slider"></span>' +
        '</label>' +
      '</div>';
    }).join('');

    return '<div class="gws-avatar-wrap" id="gwsSwitcherWrap_' + section + '">' +
      '<button type="button" class="gws-avatar-btn" title="Comptes Google (' + _esc(lead.email) + ')" onclick="event.stopPropagation();EVAConnectors.toggleAvatarMenu(\'' + section + '\')">' +
        _avatarCircleHtml(lead, '') +
        extraCount +
        '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>' +
      '</button>' +
      '<div class="gws-avatar-menu" onclick="event.stopPropagation()">' +
        '<div class="gws-avatar-menu-head">Comptes Google Workspace</div>' +
        rowsHtml +
        '<div class="gws-avatar-menu-foot">' +
          '<button type="button" class="btn btn-secondary" style="flex:1;font-size:0.73em;padding:6px 10px;" onclick="EVAConnectors.connectGoogleWorkspace({secondary:true,forceConsent:true}).then(function(ok){if(ok){' + reloadExpr + ';}})">+ Ajouter un compte</button>' +
          '<button type="button" class="btn btn-secondary" style="font-size:0.73em;padding:6px 10px;" onclick="if(window.openSettings)openSettings(\'connectors\')">Paramètres</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function mountHeaderAvatarSwitcher(section, viewId, reloadExpr) {
    try {
      var view = document.getElementById(viewId);
      if (!view) return;
      var actionsBar = view.querySelector('.view-header > div:last-child');
      if (!actionsBar) return;
      var mountId = 'gwsAvatarMount_' + section;
      var mount = document.getElementById(mountId);
      if (!mount) {
        mount = document.createElement('span');
        mount.id = mountId;
        mount.style.display = 'inline-flex';
        actionsBar.appendChild(mount);
      }
      var st = loadState();
      var svcMode = (st[section] && st[section].mode) || 'native';
      if (svcMode !== 'native') {
        mount.innerHTML = '';
        return;
      }
      mount.innerHTML = renderAccountAvatarSwitcherHtml(section, reloadExpr);
    } catch (_) {}
  }

  function toggleAvatarMenu(section) {
    var wrap = document.getElementById('gwsSwitcherWrap_' + section);
    if (!wrap) return;
    var wasOpen = wrap.classList.contains('open');
    document.querySelectorAll('.gws-avatar-wrap.open').forEach(function(el) { el.classList.remove('open'); });
    if (!wasOpen) wrap.classList.add('open');
  }

  if (typeof document !== 'undefined' && !w._evaAvatarCloseBound) {
    w._evaAvatarCloseBound = true;
    document.addEventListener('click', function() {
      document.querySelectorAll('.gws-avatar-wrap.open').forEach(function(el) { el.classList.remove('open'); });
    });
  }

  /* ── Carnet de Contacts (100% Firebase par UID — users/{uid}.contacts) ── */
  function _normStr(s) {
    return String(s || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  function getContacts() {
    var list = (w.S && w.S.profile && Array.isArray(w.S.profile.contacts)) ? w.S.profile.contacts : [];
    return list.slice().sort(function(a, b) {
      return String((a && a.name) || '').localeCompare(String((b && b.name) || ''));
    });
  }

  async function saveContacts(list) {
    var clean = Array.isArray(list) ? list : [];
    if (w.S && w.S.user) {
      if (!w.S.profile) w.S.profile = {};
      w.S.profile.contacts = clean;
      if (w.db) {
        await w.db.collection('users').doc(w.S.user.uid).set({ contacts: clean }, { merge: true });
      }
    }
    return clean;
  }

  async function upsertContact(entry) {
    if (!entry) throw new Error('Contact invalide');
    var name = String(entry.name || '').trim();
    var email = String(entry.email || '').trim();
    if (!name || !email || email.indexOf('@') === -1) {
      throw new Error('Nom et adresse e-mail valide requis');
    }
    var list = getContacts();
    var id = entry.id ? String(entry.id) : '';
    var nameKey = _normStr(name);
    var emailKey = email.toLowerCase();
    var idx = list.findIndex(function(c) {
      return (id && c.id === id) ||
             (String(c.email || '').toLowerCase() === emailKey) ||
             (_normStr(c.name) === nameKey);
    });
    var item = {
      id: (idx !== -1 && list[idx].id) ? list[idx].id : (id || ('ct_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6))),
      name: name,
      email: email,
      phone: String(entry.phone || (idx !== -1 ? list[idx].phone : '') || '').trim(),
      notes: String(entry.notes || (idx !== -1 ? list[idx].notes : '') || '').trim(),
      updatedAt: Date.now()
    };
    if (idx !== -1) list[idx] = item;
    else list.push(item);
    await saveContacts(list);
    return item;
  }

  async function deleteContact(idOrName) {
    var needle = _normStr(idOrName);
    if (!needle) return false;
    var list = getContacts();
    var next = list.filter(function(c) {
      return c.id !== idOrName &&
             _normStr(c.name) !== needle &&
             String(c.email || '').toLowerCase() !== needle;
    });
    if (next.length === list.length) return false;
    await saveContacts(next);
    return true;
  }

  function resolveContactRecipient(raw) {
    var val = String(raw || '').trim();
    if (!val) return null;
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
      var byMail = getContacts().find(function(c) { return String(c.email || '').toLowerCase() === val.toLowerCase(); });
      return { email: val, contact: byMail || null };
    }
    var needle = _normStr(val);
    var contacts = getContacts();
    var exact = contacts.find(function(c) { return _normStr(c.name) === needle; });
    if (exact) return { email: exact.email, contact: exact };
    var partial = contacts.find(function(c) {
      var cn = _normStr(c.name);
      return cn && (cn.indexOf(needle) !== -1 || needle.indexOf(cn) !== -1);
    });
    if (partial) return { email: partial.email, contact: partial };
    return null;
  }

  function renderAccountsStripHtml(section, reloadExpr) {
    // Rétrocompatibilité si appelé ailleurs : délègue au switcher avatar Google
    return renderAccountAvatarSwitcherHtml(section, reloadExpr);
  }

  function resetMemoryCache() {
    _mailItems = [];
    _mailSelected = null;
    _mailLastError = null;
    _driveFiles = [];
    _driveError = null;
    _lastSyncUid = null;
    _serverAccounts = [];
    _serverAccountsLoaded = false;
    _serverAccountsUid = null;
    _pendingOAuthWaiters = [];
    if (_serverAccountsUnsub) {
      try { _serverAccountsUnsub(); } catch(_) {}
      _serverAccountsUnsub = null;
    }
  }

  function syncViewsAfterProfile() {
    try {
      var curUid = (w.S && w.S.user && w.S.user.uid) || null;
      if (_lastSyncUid && _lastSyncUid !== curUid) {
        resetMemoryCache();
      }
      _lastSyncUid = curUid;
      if (curUid) _attachServerAccountsListener(curUid);
      syncNavVisibility();
      if (typeof w._updateCalGoogleBtn === 'function') w._updateCalGoogleBtn();
      if (document.getElementById('viewCalendar')?.classList.contains('active') && typeof w.loadEvents === 'function') {
        w.loadEvents();
      }
      if (document.getElementById('viewMail')?.classList.contains('active') && w.EVAMail && w.EVAMail.load) {
        w.EVAMail.load();
      }
      if (document.getElementById('viewDrive')?.classList.contains('active') && w.EVADrive && w.EVADrive.load) {
        w.EVADrive.load();
      }
      var sc = document.getElementById('settingsContent');
      var connTab = document.querySelector('#settingsModal [data-tab="connectors"].active');
      if (sc && connTab) renderSettingsSection(sc);
    } catch(e) {
      console.warn('[Connectors] syncViewsAfterProfile:', e);
    }
  }

  async function setActiveGoogleAccount(email) {
    var st = loadState();
    st.activeGoogleEmail = email || '';
    await saveState(st);
  }

  /* ── Anti-conflit : 1 seule source de vérité par service ── */
  async function setServiceMode(serviceKey, mode, extras) {
    var st = loadState();
    if (!st[serviceKey] || Array.isArray(st[serviceKey])) return st;
    var nativeSvcs = ['calendar', 'gmail', 'gdrive'];
    var allowed = nativeSvcs.indexOf(serviceKey) !== -1
      ? ['off', 'native', 'codemod', 'mcp']
      : ['off', 'codemod', 'mcp'];
    st[serviceKey].mode = allowed.indexOf(mode) !== -1 ? mode : 'off';
    if (serviceKey === 'gdrive') st.userDisabledGdrive = (st[serviceKey].mode === 'off');
    if (extras && typeof extras === 'object') Object.assign(st[serviceKey], extras);
    await saveState(st);
    syncNavVisibility();
    return st;
  }

  /* ── Client MCP HTTP JSON-RPC 2.0 (tools/list + tools/call) ── */
  async function mcpRpcCall(url, method, params, authHeader) {
    var cleanUrl = String(url || '').trim();
    if (!cleanUrl) throw new Error('URL MCP manquante');
    var headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
    var auth = String(authHeader || '').trim();
    if (auth) {
      headers['Authorization'] = /^(Bearer|Basic|ApiKey|Token)\s+/i.test(auth) ? auth : ('Bearer ' + auth);
    }
    var res = await fetch(cleanUrl, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method: method, params: params || {} })
    });
    if (!res.ok) throw new Error('MCP HTTP ' + res.status);
    var data = await res.json();
    if (data && data.error) throw new Error(data.error.message || 'Erreur MCP');
    return data ? data.result : null;
  }

  async function testServiceMcp(svc) {
    var st = loadState();
    var item = st[svc];
    if (!item || !item.mcpUrl) throw new Error('Entrez d\'abord l\'URL du serveur MCP.');
    try {
      var res = await mcpRpcCall(item.mcpUrl, 'tools/list', {}, item.mcpAuth);
      item.mcpTools = (res && Array.isArray(res.tools)) ? res.tools.map(function(t) { return { name: t.name, description: t.description || '' }; }) : [];
      item.mcpStatus = 'ok';
      item.mcpError = '';
    } catch(e) {
      item.mcpStatus = 'unreachable';
      item.mcpError = e.message || 'Injoignable';
    }
    await saveState(st);
    return item;
  }

  async function addCustomMcp(nameOrOpts, urlArg) {
    var st = loadState();
    var opts = (nameOrOpts && typeof nameOrOpts === 'object')
      ? nameOrOpts
      : { type: 'mcp', name: nameOrOpts, url: urlArg };
    var cType = opts.type === 'codemod' ? 'codemod' : 'mcp';
    var item = {
      id: (cType === 'codemod' ? 'cm_' : 'mcp_') + Date.now().toString(36),
      type: cType,
      enabled: opts.enabled !== false,
      name: String(opts.name || '').trim() || (cType === 'codemod' ? 'Codemod perso' : 'Serveur MCP'),
      url: String(opts.url || '').trim(),
      auth: String(opts.auth || '').trim(),
      tool: String(opts.tool || '').trim(),
      code: String(opts.code || '').trim(),
      tools: [],
      status: 'pending'
    };
    if (cType === 'mcp') {
      if (!item.url) throw new Error('URL du serveur MCP requise');
      try {
        var res = await mcpRpcCall(item.url, 'tools/list', {}, item.auth);
        item.tools = (res && Array.isArray(res.tools)) ? res.tools.map(function(t) { return { name: t.name, description: t.description || '' }; }) : [];
        item.status = 'ok';
      } catch(e) {
        item.status = 'unreachable';
      }
    } else {
      if (!item.url && !item.code) throw new Error('Indiquez une URL endpoint ou un script Code Mode');
      if (item.code) {
        try {
          new Function('args', 'return (async function(){ ' + item.code + ' })()');
          item.status = 'ok';
        } catch(syntaxErr) {
          throw new Error('Erreur syntaxe Code Mode : ' + syntaxErr.message);
        }
      } else {
        item.status = 'ok';
      }
    }
    st.customMcps.push(item);
    await saveState(st);
    return item;
  }

  async function testCustomMcp(id) {
    var st = loadState();
    var m = st.customMcps.find(function(x) { return x.id === id; });
    if (!m) return null;
    if (m.type === 'codemod') {
      try {
        if (m.code) {
          new Function('args', 'return (async function(){ ' + m.code + ' })()');
        }
        if (m.url) {
          var h = { 'Accept': 'application/json' };
          if (m.auth) h['Authorization'] = /^(Bearer|Basic|ApiKey|Token)\s+/i.test(m.auth) ? m.auth : ('Bearer ' + m.auth);
          var r = await fetch(m.url, { method: 'GET', headers: h }).catch(function() { return null; });
          m.status = (r && r.status < 500) ? 'ok' : (m.code ? 'ok' : 'unreachable');
        } else {
          m.status = m.code ? 'ok' : 'unreachable';
        }
      } catch(_) {
        m.status = 'unreachable';
      }
    } else {
      try {
        var res = await mcpRpcCall(m.url, 'tools/list', {}, m.auth);
        m.tools = (res && Array.isArray(res.tools)) ? res.tools.map(function(t) { return { name: t.name, description: t.description || '' }; }) : [];
        m.status = 'ok';
      } catch(e) {
        m.status = 'unreachable';
      }
    }
    await saveState(st);
    return m;
  }

  async function toggleCustomMcp(id, enabled) {
    var st = loadState();
    var m = st.customMcps.find(function(x) { return x.id === id; });
    if (!m) return null;
    m.enabled = !!enabled;
    await saveState(st);
    return m;
  }

  async function updateCustomMcp(id, fields) {
    var st = loadState();
    var idx = st.customMcps.findIndex(function(x) { return x.id === id; });
    if (idx === -1) return null;
    var cur = st.customMcps[idx];
    var next = Object.assign({}, cur, fields || {});
    if (next.type === 'codemod' && next.code) {
      new Function('args', 'return (async function(){ ' + next.code + ' })()');
    }
    st.customMcps[idx] = next;
    await saveState(st);
    return next;
  }

  async function removeCustomMcp(id) {
    var st = loadState();
    st.customMcps = st.customMcps.filter(function(x) { return x.id !== id; });
    await saveState(st);
  }

  /* ── Prompt dynamique injecté dans getDynamicSysPrompt() ── */
  function _describeSectionAccounts(section) {
    var active = getActiveTokensForSection(section);
    var all = getAllAccountsForSection(section);
    if (active.length) {
      var pri = active.find(function(a) { return a.isPrimary; });
      var secs = active.filter(function(a) { return !a.isPrimary; }).map(function(a) { return a.email; });
      var desc = active.length + ' actif(s)';
      if (pri) desc += ' | Principal : ' + pri.email;
      if (secs.length) desc += ' | Autre(s) : ' + secs.join(', ');
      return desc;
    }
    if (all.length) {
      return 'aucun compte actif (reconnexion requise pour ' + all.map(function(a) { return a.email; }).join(', ') + ')';
    }
    return 'aucun compte lié';
  }

  function _resolveTargetAccounts(section, action) {
    var accs = getActiveTokensForSection(section);
    if (!accs.length) return [];
    action = action || {};
    var requestedList = [];
    if (Array.isArray(action.accountEmails)) {
      action.accountEmails.forEach(function(e) {
        if (e && String(e).trim()) requestedList.push(String(e).trim().toLowerCase());
      });
    }
    var rawSingle = String(action.accountEmail || '').trim().toLowerCase();
    if (rawSingle === 'primary' || rawSingle === 'principal' || action.primaryOnly === true) {
      var pri = accs.find(function(a) { return a.isPrimary; }) || accs[0];
      return pri ? [pri] : [];
    }
    if (rawSingle === 'secondary' || rawSingle === 'secondaire') {
      var secs = accs.filter(function(a) { return !a.isPrimary; });
      return secs.length ? secs : accs;
    }
    if (rawSingle && rawSingle !== 'all' && rawSingle !== 'tous' && rawSingle !== 'toutes') {
      rawSingle.split(/[,;]+/).forEach(function(part) {
        var clean = part.trim();
        if (clean) requestedList.push(clean);
      });
    }
    if (action.accountId) {
      var byId = accs.filter(function(a) { return a.accountId === action.accountId; });
      if (byId.length) return byId;
    }
    if (requestedList.length) {
      var matched = accs.filter(function(a) {
        var eLow = String(a.email || '').toLowerCase();
        return requestedList.some(function(req) {
          return eLow === req || (req.indexOf('@') === -1 && eLow.indexOf(req) !== -1);
        });
      });
      if (matched.length) return matched;
    }
    return accs;
  }

  function buildSystemPromptAddendum(opts) {
    opts = opts || {};
    var noFilter = (opts.query === undefined);
    var q = String(opts.query || '').trim();
    var needCal = noFilter || /\b(agenda|calendrier|rdv|rendez[-\s]?vous|[eé]v[eé]nements?|planning|demain|semaine|planifi\w*|programme\w*)\b/i.test(q);
    var needMail = noFilter || /\b(mails?|e-?mails?|gmail|astral\s*mail|courriels?|bo[iî]te|message\s+[àa]|envoi\w*|r[eé]pond\w*|contacts?)\b/i.test(q);
    var needDrive = noFilter || /\b(drive|google\s+drive|fichiers?|documents?|partag\w*)\b/i.test(q);
    var needGithub = noFilter || /\b(github|repo|d[eé]p[oô]ts?|issue\w*|commit\w*|pull\s*request)\b/i.test(q);
    var needSocial = noFilter || /\b(slack|discord|webhook|salon|canal)\b/i.test(q);
    var needCustom = noFilter || /\b(mcp|codemod|connecteur\w*|outil\w*|notion|linear|spotify)\b/i.test(q);

    var st = loadState();
    var parts = [];
    var compactActive = [];
    var disabled = [];

    if (st.calendar.mode !== 'off') {
      if (needCal) {
        parts.push('• Agenda [' + st.calendar.mode.toUpperCase() + ' · ' + _describeSectionAccounts('calendar') + ']: [ACTION:{"type":"gws_calendar","op":"list|create|update|delete","query":"...","range":"2weeks|month|year|all","accountEmail":"opt","title":"...","start":"ISO","end":"ISO","id":"..."}] (écriture soumise à confirmation).');
      } else {
        compactActive.push('Agenda');
      }
    } else if (needCal) disabled.push('Google Agenda');

    if (st.gmail.mode !== 'off') {
      if (needMail) {
        parts.push('• Gmail [' + st.gmail.mode.toUpperCase() + ' · ' + _describeSectionAccounts('gmail') + ']: [ACTION:{"type":"gws_gmail","op":"list|read|draft|send|delete","query":"is:unread|newer_than:7d","accountEmail":"opt","to":"nom/email","subject":"...","body":"...","id":"..."}] (jamais list si seulement envoi ; confirmation humaine obligatoire).');
      } else {
        compactActive.push('Gmail');
      }
    } else if (needMail) disabled.push('Gmail');

    var astralMailSum = (w.EVAAstral && typeof w.EVAAstral.getAstralIdentitySummary === 'function')
      ? w.EVAAstral.getAstralIdentitySummary() : null;
    if (astralMailSum && (astralMailSum.hasAstralConnect || astralMailSum.hasCertifiedEmployee) && w.EVAAstralMail) {
      if (needMail) {
        parts.push('• Astral Mail (@astraltechnologie.fr): [ACTION:{"type":"astral_mail","op":"list|send","folder":"inbox|clients|sent|spam","template":"custom|support_reply|project_update|invitation|newsletter|security_alert|maintenance","identityId":"opt:eva","to":"email","subject":"...","body":"..."}] (confirmation humaine obligatoire).');
      } else {
        compactActive.push('Astral Mail');
      }
    }

    if (st.gdrive.mode !== 'off') {
      if (needDrive) {
        parts.push('• Drive [' + st.gdrive.mode.toUpperCase() + ' · ' + _describeSectionAccounts('gdrive') + ']: [ACTION:{"type":"gdrive_query","query":"..."}] ou [ACTION:{"type":"gdrive_send","query":"...","to":"nom/email","subject":"...","message":"..."}].');
      } else {
        compactActive.push('Drive');
      }
    } else if (needDrive) disabled.push('Google Drive');

    if (needMail) {
      parts.push('• Contacts: [ACTION:{"type":"eva_contact","op":"upsert|delete|list","name":"...","email":"...","phone":"opt","notes":"opt"}].');
    }
    if (st.spotify && st.spotify.mode !== 'off') compactActive.push('Spotify');
    if (st.notion && st.notion.mode !== 'off') compactActive.push('Notion');
    if (st.github.mode !== 'off') {
      if (needGithub) parts.push('• GitHub: [ACTION:{"type":"github_query","op":"repos|issues|search","repo":"owner/repo","query":"..."}].');
      else compactActive.push('GitHub');
    }
    if (st.slack.mode !== 'off' || st.discord.mode !== 'off') {
      if (needSocial) parts.push('• Slack/Discord: [ACTION:{"type":"slack_query","service":"slack|discord","message":"..."}] (validation requise).');
      else compactActive.push('Slack/Discord');
    }
    if (st.customMcps && st.customMcps.length) {
      st.customMcps.forEach(function(m) {
        if (m.enabled === false) { if (needCustom) disabled.push(m.name); return; }
        if (needCustom) {
          if (m.type === 'codemod') {
            parts.push('• CodeMode « ' + m.name + ' »: [ACTION:{"type":"codemod_call","connector":"' + m.name + '","args":{...}}]');
          } else {
            var tList = (m.tools || []).map(function(t) { return t.name; }).slice(0, 6).join(', ');
            parts.push('• MCP « ' + m.name + ' »: [ACTION:{"type":"mcp_call","server":"' + m.name + '","tool":"<nom>","args":{...}}]' + (tList ? (' (' + tList + ')') : ''));
          }
        } else {
          compactActive.push(m.name);
        }
      });
    }

    var out = '';
    if (parts.length) {
      out += '[CONNECTEURS]\n' + parts.join('\n');
    }
    if (compactActive.length) {
      out += (out ? '\n' : '') + 'Connecteurs disponibles: ' + compactActive.join(', ') + '.';
    }
    if (needMail) {
      var contacts = getContacts();
      if (contacts.length) {
        out += '\nContacts: ' + contacts.slice(0, 25).map(function(c) {
          return c.name + ' <' + c.email + '>';
        }).join(', ');
      }
    }
    if (disabled.length) {
      out += '\nDésactivés (Paramètres → Connecteurs): ' + disabled.join(', ') + '.';
    }
    return out;
  }

  function _formatEventTime(ev) {
    var raw = (ev.start && (ev.start.dateTime || ev.start.date)) || ev.date || '';
    if (!raw) return '';
    try {
      var d = new Date(raw);
      if (isNaN(d.getTime())) return String(raw);
      var diffYear = d.getFullYear() !== new Date().getFullYear();
      var dateOpts = diffYear
        ? { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }
        : { weekday: 'short', day: 'numeric', month: 'short' };
      if (raw.length <= 10) {
        return d.toLocaleDateString('fr-FR', dateOpts) + ' · Journée';
      }
      return d.toLocaleDateString('fr-FR', dateOpts) + ' · ' +
             d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    } catch(_) { return String(raw); }
  }

  async function callCalendarBackend(params) {
    return await _callGwsApi('/api/gws/workspace', Object.assign({ service: 'calendar' }, params || {}));
  }

  async function callGmailBackend(params) {
    return await _callGwsApi('/api/gws/workspace', Object.assign({ service: 'gmail' }, params || {}));
  }

  async function callDriveBackend(params) {
    return await _callGwsApi('/api/gws/workspace', Object.assign({ service: 'drive' }, params || {}));
  }

  /* ── Agent Google Agenda (via backend sécurisé — renouvellement automatique serveur) ── */
  async function handleCalendarAction(action) {
    var st = loadState();
    if (st.calendar && st.calendar.mode === 'off') {
      return { disabled: true, service: 'Google Agenda', note: 'Google Agenda est désactivé dans Paramètres → Connecteurs.' };
    }
    var op = (action.op || 'list').toLowerCase();
    if (st.calendar && st.calendar.mode === 'mcp' && st.calendar.mcpUrl) {
      var mcpRes = await mcpRpcCall(st.calendar.mcpUrl, 'tools/call', {
        name: st.calendar.mcpTool || 'calendar_' + op,
        arguments: action
      }, st.calendar.mcpAuth);
      return { mode: 'mcp', events: (mcpRes && mcpRes.events) || [], raw: mcpRes };
    }
    if (st.calendar && st.calendar.mode === 'codemod' && (st.calendar.codemodEndpoint || st.calendar.codemodId)) {
      var cmCalRes = await handleConnectorAction({ type: 'codemod_call', connector: st.calendar.codemodId || 'calendar', args: action });
      var cmCalEvs = (cmCalRes && cmCalRes.output && (cmCalRes.output.events || cmCalRes.output.items)) || [];
      return { mode: 'codemod', events: cmCalEvs, raw: cmCalRes };
    }

    var calAccs = getAllAccountsForSection('calendar').filter(function(a) {
      return a.enabled && a.valid && a.serverMigrated;
    });
    var activeAcc = calAccs.find(function(a) { return String(a.email || '').toLowerCase() === String(st.activeGoogleEmail || '').toLowerCase(); }) ||
                    calAccs.find(function(a) { return a.isPrimary; }) ||
                    calAccs[0] || null;

    if (op === 'list' || op === 'search') {
      var localEvs = (w.S && Array.isArray(w.S.events)) ? w.S.events : [];
      if (!calAccs.length) {
        var hasReauth = getAllAccountsForSection('calendar').some(function(a) { return a.reauthRequired; });
        var mappedLocal = localEvs.slice(0, 10).map(function(ev) {
          return {
            title: ev.title || ev.summary || 'Événement',
            when: _formatEventTime(ev),
            location: ev.location || '',
            source: 'local'
          };
        });
        return {
          mode: 'local-fallback',
          needsAuth: hasReauth,
          events: mappedLocal,
          note: hasReauth
            ? 'Un compte Google Agenda nécessite une reconnexion unique dans Agenda ou Paramètres → Connecteurs.'
            : 'Connectez Google Workspace dans Paramètres → Connecteurs pour synchroniser Google Agenda.'
        };
      }
      var rawHint = String((action.query || '') + ' ' + (action.range || '') + ' ' + (action.userText || ''));
      var daysBack = /recen|récen|hier|dernier|pass|semaine/i.test(rawHint) ? 7 : 1;
      var minDate = new Date(Date.now() - daysBack * 86400000);
      minDate.setHours(0, 0, 0, 0);

      var targetCalAccs = _resolveTargetAccounts('calendar', action);
      if (!targetCalAccs.length) targetCalAccs = calAccs;

      var rangeVal = String(action.range || '').toLowerCase();
      var wantsBroadRange = rangeVal === 'year' || rangeVal === 'all' ||
        /\b(année|annee|tous\s+les\s+[ée]v[ée]nements|202\d|janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre|anniversaire)\b/i.test(rawHint) ||
        !!(action.query && String(action.query).trim());
      var wantsMonth = rangeVal === 'month' || /\b(ce\s+mois|mois\s+(?:en\s+cours|prochain)|30\s*jours)\b/i.test(rawHint);
      var daysAhead = wantsBroadRange ? 366 : (wantsMonth ? 35 : 14);
      var maxDate = action.timeMax ? new Date(action.timeMax) : new Date(Date.now() + daysAhead * 86400000);

      var merged = [];
      var reauthEmails = [];
      var firstTransientErr = null;
      await Promise.all(targetCalAccs.map(async function(acc) {
        try {
          var r = await callCalendarBackend({
            op: 'list',
            accountId: acc.accountId,
            accountEmail: acc.email,
            timeMin: action.timeMin || minDate.toISOString(),
            ...(rangeVal !== 'all' ? { timeMax: maxDate.toISOString() } : {}),
            maxResults: targetCalAccs.length > 1 ? 12 : 20,
            q: action.query || ''
          });
          var seenSeries = {};
          (r.items || []).forEach(function(ev) {
            // Éviter d'afficher 10 ans d'occurrences d'un même événement annuel/récurrent sans borne
            if (ev.recurringEventId && seenSeries[ev.recurringEventId]) return;
            if (ev.recurringEventId) seenSeries[ev.recurringEventId] = true;
            merged.push({
              id: ev.id || '',
              accountId: acc.accountId,
              accountEmail: acc.email,
              title: ev.summary || '(Sans titre)',
              when: _formatEventTime(ev),
              start: (ev.start && (ev.start.dateTime || ev.start.date)) || '',
              end: (ev.end && (ev.end.dateTime || ev.end.date)) || '',
              location: ev.location || '',
              link: ev.htmlLink || '',
              source: 'google'
            });
          });
        } catch (err) {
          if (err && err.code === 'GOOGLE_REAUTH_REQUIRED') {
            reauthEmails.push(acc.email);
          } else if (!firstTransientErr) {
            firstTransientErr = err;
          }
        }
      }));
      if (!merged.length && reauthEmails.length && !firstTransientErr) {
        return { needsAuth: true, service: 'Google Agenda', accounts: reauthEmails };
      }
      if (!merged.length && firstTransientErr) {
        throw firstTransientErr;
      }
      merged.sort(function(a, b) {
        return String(a.start || '').localeCompare(String(b.start || ''));
      });
      var nextUpcomingEvent = null;
      if (!merged.length && daysAhead === 14 && !action.timeMax && !action.query && rangeVal !== 'all') {
        try {
          var extMaxDate = new Date(Date.now() + 90 * 86400000);
          var peekList = [];
          await Promise.all(targetCalAccs.map(async function(acc) {
            try {
              var pr = await callCalendarBackend({
                op: 'list',
                accountId: acc.accountId,
                accountEmail: acc.email,
                timeMin: maxDate.toISOString(),
                timeMax: extMaxDate.toISOString(),
                maxResults: 2
              });
              (pr.items || []).forEach(function(ev) {
                peekList.push({
                  id: ev.id || '',
                  title: ev.summary || '(Sans titre)',
                  when: _formatEventTime(ev),
                  start: (ev.start && (ev.start.dateTime || ev.start.date)) || '',
                  location: ev.location || '',
                  link: ev.htmlLink || '',
                  accountEmail: acc.email
                });
              });
            } catch (_) {}
          }));
          if (peekList.length) {
            peekList.sort(function(a, b) { return String(a.start || '').localeCompare(String(b.start || '')); });
            nextUpcomingEvent = peekList[0];
          }
        } catch (_) {}
      }
      return {
        mode: 'google',
        account: targetCalAccs.map(function(a) { return a.email; }).join(', '),
        windowDays: rangeVal === 'all' ? null : daysAhead,
        nextUpcomingEvent: nextUpcomingEvent,
        events: merged,
        ...(reauthEmails.length ? { partialReauthAccounts: reauthEmails } : {})
      };
    }

    var calTz = 'Europe/Paris';
    try { calTz = Intl.DateTimeFormat().resolvedOptions().timeZone || calTz; } catch(_) {}
    var rawCalStart = action.start || (action.date ? (action.date + 'T' + (action.time || '09:00') + ':00') : '');
    var rawCalEnd = action.end || '';
    function _toGCalIso(v, fallbackMs) {
      if (!v) return new Date(fallbackMs).toISOString();
      var s = String(v).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += 'T09:00:00';
      var d = new Date(s);
      return isNaN(d.getTime()) ? new Date(fallbackMs).toISOString() : d.toISOString();
    }
    var calConfirmOpts = {
      service: 'calendar',
      badge: '📅 Agent Agenda',
      badgeCls: 'agent-calendar',
      summary: (op === 'delete' ? 'Supprimer l\'événement : ' : (op === 'update' ? 'Modifier l\'événement : ' : 'Créer un événement : ')) + (action.title || 'Sans titre'),
      details: [
        rawCalStart ? ('Début : ' + rawCalStart) : '',
        rawCalEnd ? ('Fin : ' + rawCalEnd) : '',
        action.description ? ('Détails : ' + action.description) : ''
      ].filter(Boolean).join(' · '),
      confirmLabel: op === 'delete' ? '🗑️ Confirmer la suppression' : '✓ Confirmer dans Agenda',
      onConfirm: async function() {
        if (!activeAcc) {
          if (w.db && w.S && w.S.user && op === 'create') {
            var localDtFallback = (typeof w.evaLocalDateStr === 'function') ? w.evaLocalDateStr() : (new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0') + '-' + String(new Date().getDate()).padStart(2, '0'));
            await w.db.collection('users').doc(w.S.user.uid).collection('events').add({
              title: action.title || 'Événement EVA',
              date: action.date || (rawCalStart ? rawCalStart.slice(0, 10) : localDtFallback),
              time: action.time || ((rawCalStart && rawCalStart.includes('T')) ? rawCalStart.split('T')[1].slice(0, 5) : ''),
              description: action.description || '',
              createdAt: w.timestamp ? w.timestamp() : new Date()
            });
            return 'Événement enregistré dans votre Agenda E.V.A ✓';
          }
          throw new Error('Compte Google Agenda actif requis pour cette opération');
        }
        if (op === 'create') {
          var startIso = _toGCalIso(rawCalStart, Date.now() + 3600000);
          var endIso = rawCalEnd ? _toGCalIso(rawCalEnd, new Date(startIso).getTime() + 3600000) : new Date(new Date(startIso).getTime() + 3600000).toISOString();
          await callCalendarBackend({
            op: 'create',
            accountId: activeAcc.accountId,
            accountEmail: activeAcc.email,
            event: {
              summary: action.title || 'Événement EVA',
              description: action.description || '',
              start: { dateTime: startIso, timeZone: calTz },
              end:   { dateTime: endIso, timeZone: calTz }
            }
          });
          return 'Événement ajouté à Google Agenda ✓';
        }
        if (op === 'delete' && action.id) {
          await callCalendarBackend({
            op: 'delete',
            accountId: action.accountId || activeAcc.accountId,
            accountEmail: action.accountEmail || activeAcc.email,
            eventId: action.id
          });
          return 'Événement supprimé de Google Agenda ✓';
        }
        if (op === 'update' && action.id) {
          await callCalendarBackend({
            op: 'update',
            accountId: action.accountId || activeAcc.accountId,
            accountEmail: action.accountEmail || activeAcc.email,
            eventId: action.id,
            event: {
              summary: action.title,
              description: action.description,
              start: rawCalStart ? { dateTime: _toGCalIso(rawCalStart, Date.now()), timeZone: calTz } : undefined,
              end: rawCalEnd ? { dateTime: _toGCalIso(rawCalEnd, Date.now() + 3600000), timeZone: calTz } : undefined
            }
          });
          return 'Événement modifié dans Google Agenda ✓';
        }
        return 'Opération exécutée ✓';
      }
    };
    if (!action._structured) renderConfirmationCard(calConfirmOpts);
    return { pendingConfirmation: true, cardConfig: calConfirmOpts };
  }

  /* ── Agent Gmail ── */
  async function handleGmailAction(action) {
    var st = loadState();
    if (st.gmail && st.gmail.mode === 'off') {
      return { disabled: true, service: 'Gmail', note: 'Gmail est désactivé dans Paramètres → Connecteurs.' };
    }
    var op = (action.op || 'list').toLowerCase();
    if (st.gmail && st.gmail.mode === 'mcp' && st.gmail.mcpUrl) {
      var mcpMail = await mcpRpcCall(st.gmail.mcpUrl, 'tools/call', {
        name: st.gmail.mcpTool || 'gmail_' + op,
        arguments: action
      }, st.gmail.mcpAuth);
      return { mode: 'mcp', emails: (mcpMail && mcpMail.emails) || [], raw: mcpMail };
    }
    if (st.gmail && st.gmail.mode === 'codemod' && (st.gmail.codemodEndpoint || st.gmail.codemodId)) {
      var cmMailRes = await handleConnectorAction({ type: 'codemod_call', connector: st.gmail.codemodId || 'gmail', args: action });
      var cmEmails = (cmMailRes && cmMailRes.output && (cmMailRes.output.emails || cmMailRes.output.messages)) || [];
      return { mode: 'codemod', emails: cmEmails, raw: cmMailRes };
    }
    var mailAccs = getActiveTokensForSection('gmail');
    var activeAcc = mailAccs.find(function(a) { return String(a.email || '').toLowerCase() === String(st.activeGoogleEmail || '').toLowerCase(); }) ||
                    mailAccs.find(function(a) { return a.isPrimary; }) ||
                    mailAccs[0] || null;
    if (!activeAcc) {
      var hasReauthMail = getAllAccountsForSection('gmail').some(function(a) { return a.reauthRequired; });
      if (!action._structured && w.appendMsg) {
        w.appendMsg('eva', hasReauthMail
          ? 'Votre session **Gmail** nécessite une reconnexion. Cliquez sur **Reconnecter** dans **Mails** ou **Paramètres → Connecteurs**.'
          : 'Connectez **Google Workspace** dans **Paramètres → Connecteurs** ou l\'onglet **Mails** pour accéder à Gmail.');
      }
      return { needsAuth: true, service: 'Gmail' };
    }
    if (op === 'list' || op === 'read') {
      var q = action.query || 'newer_than:7d';
      var targetAccs = _resolveTargetAccounts('gmail', action);
      if (!targetAccs.length) targetAccs = [activeAcc];
      var perLimit = targetAccs.length > 1 ? 5 : 6;
      var merged = [];
      var reauthEmails = [];
      var firstTransientErr = null;
      await Promise.all(targetAccs.map(async function(acc) {
        try {
          var gRes = await callGmailBackend({
            op: 'list',
            accountId: acc.accountId,
            accountEmail: acc.email,
            maxResults: perLimit,
            q: q
          });
          var items = Array.isArray(gRes && gRes.messages) ? gRes.messages : [];
          items.forEach(function(m) {
            merged.push(Object.assign({}, m, {
              accountId: acc.accountId,
              accountEmail: m.accountEmail || acc.email,
              isPrimary: !!acc.isPrimary
            }));
          });
        } catch (err) {
          if (err && err.code === 'GOOGLE_REAUTH_REQUIRED') {
            reauthEmails.push(acc.email);
          } else if (!firstTransientErr) {
            firstTransientErr = err;
          }
        }
      }));
      if (!merged.length && reauthEmails.length && !firstTransientErr) {
        return { needsAuth: true, service: 'Gmail', accounts: reauthEmails };
      }
      if (!merged.length && firstTransientErr) {
        throw firstTransientErr;
      }
      merged.sort(function(a, b) {
        if ((b.dateTs || 0) !== (a.dateTs || 0)) return (b.dateTs || 0) - (a.dateTs || 0);
        return (b.isPrimary ? 1 : 0) - (a.isPrimary ? 1 : 0);
      });
      var details = merged.slice(0, 8);
      if (!action._structured) renderGmailListCard(details);
      return {
        account: targetAccs.map(function(a) { return a.email; }).join(', '),
        query: q,
        emails: details,
        ...(reauthEmails.length ? { partialReauthAccounts: reauthEmails } : {})
      };
    }

    var explicitWriteTargets = (action.accountEmail || action.accountEmails || action.accountId)
      ? _resolveTargetAccounts('gmail', action)
      : [];
    var writeAcc = explicitWriteTargets[0] || activeAcc;
    var resolvedTo = resolveContactRecipient(action.to || '');
    var finalTo = (resolvedTo && resolvedTo.email) || (action.to || '');
    var toLabel = (resolvedTo && resolvedTo.contact)
      ? (resolvedTo.contact.name + ' <' + resolvedTo.email + '>')
      : (finalTo || '(destinataire à confirmer)');
    var isDelete = op === 'delete';
    var senderChoices = (!isDelete && mailAccs.length >= 1)
      ? mailAccs.map(function(a) { return { email: a.email, accountId: a.accountId, isPrimary: !!a.isPrimary }; })
      : null;
    var rawBody = applyUserMailSignature(action.body || '');
    var mailConfirmOpts = {
      service: 'gmail',
      cardKind: isDelete ? 'mail_delete' : 'mail_send',
      badge: '✉️ Agent Gmail',
      badgeCls: 'agent-gmail',
      senderChoices: senderChoices,
      selectedSender: writeAcc.email || '',
      to: finalTo,
      toLabel: toLabel,
      subject: action.subject || 'Message',
      body: rawBody,
      accountId: action.accountId || writeAcc.accountId || '',
      accountEmail: action.accountEmail || writeAcc.email || '',
      messageId: action.id || '',
      summary: isDelete ? ('Supprimer cet e-mail (' + (action.id || '?') + ')') : ('E-mail prêt vers ' + (toLabel || '(destinataire à confirmer)') + (mailAccs.length <= 1 && writeAcc.email ? (' (via ' + writeAcc.email + ')') : '')),
      details: isDelete ? 'Suppression définitive — confirmation humaine requise.' : '',
      confirmLabel: isDelete ? '🗑️ Confirmer la suppression' : '✉️ Envoyer cet e-mail',
      onConfirm: async function(cardRef) {
        var curTo = (cardRef && cardRef.to !== undefined ? String(cardRef.to).trim() : finalTo);
        var curSubj = (cardRef && cardRef.subject !== undefined ? String(cardRef.subject).trim() : (action.subject || 'Message'));
        var curBody = (cardRef && cardRef.body !== undefined ? String(cardRef.body) : rawBody);
        var resolvedEdited = resolveContactRecipient(curTo || '');
        var sendTo = (resolvedEdited && resolvedEdited.email) || curTo;
        var chosenEmail = (cardRef && cardRef.selectedSender) || (mailConfirmOpts && mailConfirmOpts.selectedSender) || writeAcc.email;
        var chosenAcc = mailAccs.find(function(a) { return String(a.email || '').toLowerCase() === String(chosenEmail || '').toLowerCase(); }) || writeAcc;
        if (isDelete && action.id) {
          if (!confirm('DOUBLE CONFIRMATION : Déplacer ce message Gmail vers la corbeille ?')) throw new Error('Annulé par l\'utilisateur');
          await callGmailBackend({
            op: 'trash',
            accountId: action.accountId || chosenAcc.accountId,
            accountEmail: action.accountEmail || chosenAcc.email,
            messageId: action.id
          });
          return 'E-mail mis à la corbeille ✓';
        }
        if (!sendTo || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(sendTo)) {
          throw new Error('Adresse e-mail invalide ou introuvable pour « ' + (curTo || '') + ' ».');
        }
        var sendRes = await callGmailBackend({
          op: 'send',
          accountId: chosenAcc.accountId,
          accountEmail: chosenAcc.email,
          to: sendTo,
          subject: curSubj || 'Message',
          body: curBody || ''
        });
        if (!sendRes || !sendRes.sent || !sendRes.id) {
          throw new Error('Gmail n\'a pas confirmé l\'envoi du message.');
        }
        var selfSendNote = (chosenAcc.email && sendTo.toLowerCase() === chosenAcc.email.toLowerCase())
          ? ' (tu te l\'es envoyé à toi-même : vérifie aussi le dossier Envoyés)'
          : '';
        return {
          statusMsg: 'E-mail envoyé à ' + sendTo + (chosenAcc.email ? (' (depuis ' + chosenAcc.email + ')') : '') + ' ✓',
          followUp: 'Ton e-mail **« ' + (curSubj || 'Message') + ' »** a bien été envoyé à **' + sendTo + '**' + (chosenAcc.email ? (' depuis `' + chosenAcc.email + '`') : '') + selfSendNote + '.',
          messageId: sendRes.id
        };
      }
    };
    if (!action._structured) renderConfirmationCard(mailConfirmOpts);
    return { pendingConfirmation: true, cardConfig: mailConfirmOpts };
  }

  /* ── Astral Mail (@astraltechnologie.fr — Astral Hub API + templates officiels) ── */
  async function handleAstralMailAction(action) {
    action = action || {};
    if (!w.EVAAstralMail) {
      return { disabled: true, service: 'Astral Mail', note: 'Module Astral Mail indisponible.' };
    }
    var op = String(action.op || 'list').toLowerCase();
    if (op === 'list' || op === 'read' || op === 'inbox') {
      try {
        var folder = String(action.folder || 'inbox');
        var res = folder === 'sent'
          ? await w.EVAAstralMail.getOutbox(8)
          : await w.EVAAstralMail.getInbox(folder, 8);
        var rawList = Array.isArray(res && res.items) ? res.items : (Array.isArray(res && res.messages) ? res.messages : []);
        var mapped = rawList.slice(0, 8).map(function(m) {
          return {
            id: m.id,
            provider: 'astral',
            from: m.from || m.fromEmail || (m.senderName || 'Astral Mail'),
            subject: m.subject || '(Sans objet)',
            snippet: String(m.text || m.snippet || '').slice(0, 160),
            date: m.receivedAt || m.sentAt || m.createdAt || '',
            accountEmail: 'Astral Mail'
          };
        });
        if (!action._structured) renderGmailListCard(mapped);
        return { account: 'Astral Mail (@astraltechnologie.fr)', folder: folder, emails: mapped };
      } catch (err) {
        if (err && err.needsAstralAuth) {
          return { needsAuth: true, service: 'Astral Mail', note: err.message };
        }
        throw err;
      }
    }

    var resolvedTo = resolveContactRecipient(action.to || '');
    var finalTo = (resolvedTo && resolvedTo.email) || (action.to || '');
    var toLabel = (resolvedTo && resolvedTo.contact)
      ? (resolvedTo.contact.name + ' <' + resolvedTo.email + '>')
      : (finalTo || '(destinataire à confirmer)');
    var tpl = String(action.template || 'custom');
    var astralBody = applyUserMailSignature(action.body || action.text || '');
    var mailConfirmOpts = {
      service: 'astral_mail',
      cardKind: 'mail_send',
      badge: 'Astral Mail',
      badgeCls: 'agent-gmail',
      to: finalTo,
      toLabel: toLabel,
      subject: action.subject || 'Message E.V.A',
      body: astralBody,
      template: tpl,
      priority: action.priority || 'normal',
      identityId: action.identityId || '',
      ctaLabel: action.ctaLabel || '',
      ctaUrl: action.ctaUrl || '',
      summary: 'E-mail Astral Mail prêt vers ' + toLabel + ' (modèle : ' + tpl + ')',
      details: action.identityId ? ('Identité : ' + action.identityId) : '',
      confirmLabel: 'Envoyer via Astral Mail',
      onConfirm: async function(cardRef) {
        var curTo = (cardRef && cardRef.to !== undefined ? String(cardRef.to).trim() : finalTo);
        var curSubj = (cardRef && cardRef.subject !== undefined ? String(cardRef.subject).trim() : (action.subject || 'Message E.V.A'));
        var curBody = (cardRef && cardRef.body !== undefined ? String(cardRef.body) : astralBody);
        var resolvedEdited = resolveContactRecipient(curTo || '');
        var sendTo = (resolvedEdited && resolvedEdited.email) || curTo;
        if (!sendTo || sendTo.indexOf('@') === -1) {
          throw new Error('Adresse e-mail introuvable pour « ' + (curTo || '') + ' ».');
        }
        await w.EVAAstralMail.send({
          to: sendTo,
          subject: curSubj || 'Message E.V.A',
          text: curBody || '',
          template: tpl,
          priority: action.priority || 'normal',
          identityId: action.identityId || undefined,
          ctaLabel: action.ctaLabel || undefined,
          ctaUrl: action.ctaUrl || undefined
        });
        return 'E-mail Astral Mail envoyé à ' + sendTo + ' ✓';
      }
    };
    if (!action._structured) renderConfirmationCard(mailConfirmOpts);
    return { pendingConfirmation: true, cardConfig: mailConfirmOpts };
  }

  /* ── GitHub, Drive, Slack/Discord & MCP Custom Dispatcher ── */
  async function handleGithubQuery(action) {
    var st = loadState();
    var headers = { 'Accept': 'application/vnd.github+json' };
    if (st.github.token) headers['Authorization'] = 'Bearer ' + st.github.token;
    var url = action.repo
      ? 'https://api.github.com/repos/' + action.repo + (action.op === 'issues' ? '/issues?per_page=5' : '')
      : 'https://api.github.com/user/repos?sort=updated&per_page=6';
    var r = await fetch(url, { headers: headers });
    if (!r.ok) throw new Error('GitHub HTTP ' + r.status);
    return await r.json();
  }

  async function handleConnectorAction(action) {
    var st = loadState();
    if (action.type === 'gdrive_query') {
      if (st.gdrive && st.gdrive.mode === 'off') {
        return { disabled: true, service: 'Google Drive', note: 'Google Drive est désactivé dans Paramètres → Connecteurs.' };
      }
      if (st.gdrive && st.gdrive.mode === 'mcp' && st.gdrive.mcpUrl) {
        var mcpDrv = await mcpRpcCall(st.gdrive.mcpUrl, 'tools/call', {
          name: st.gdrive.mcpTool || 'gdrive_search',
          arguments: { query: action.query || '' }
        }, st.gdrive.mcpAuth);
        return { mode: 'mcp', files: (mcpDrv && mcpDrv.files) || [], raw: mcpDrv };
      }
      if (st.gdrive && st.gdrive.mode === 'codemod' && (st.gdrive.codemodEndpoint || st.gdrive.codemodId)) {
        var cmDrvRes = await handleConnectorAction({ type: 'codemod_call', connector: st.gdrive.codemodId || 'gdrive', args: action });
        var cmFiles = (cmDrvRes && cmDrvRes.output && (cmDrvRes.output.files || cmDrvRes.output.items)) || [];
        return { mode: 'codemod', files: cmFiles, raw: cmDrvRes };
      }
      var drvAccs = getActiveTokensForSection('gdrive');
      var drvAcc = drvAccs.find(function(a) { return String(a.email || '').toLowerCase() === String(st.activeGoogleEmail || '').toLowerCase(); }) ||
                   drvAccs.find(function(a) { return a.isPrimary; }) ||
                   drvAccs[0] || null;
      if (!drvAcc) {
        if (!action._structured && w.appendMsg) w.appendMsg('eva', 'Connectez Google Workspace dans Paramètres → Connecteurs pour rechercher dans Google Drive.');
        return { needsAuth: true, service: 'Google Drive' };
      }
      var rawQ = String(action.query || '').trim();
      var driveQ = rawQ
        ? ("name contains '" + rawQ.replace(/'/g, "\\'") + "' and trashed = false")
        : 'trashed = false';
      var targetDrvAccs = _resolveTargetAccounts('gdrive', action);
      if (!targetDrvAccs.length) targetDrvAccs = [drvAcc];
      var drvLimit = targetDrvAccs.length > 1 ? 6 : 10;
      var mergedFiles = [];
      var drvReauthEmails = [];
      var drvFirstErr = null;
      await Promise.all(targetDrvAccs.map(async function(acc) {
        try {
          var dRes = await callDriveBackend({
            op: 'search',
            accountId: acc.accountId,
            accountEmail: acc.email,
            q: driveQ,
            pageSize: drvLimit
          });
          var items = Array.isArray(dRes && dRes.files) ? dRes.files : [];
          items.forEach(function(f) {
            mergedFiles.push(Object.assign({}, f, {
              accountId: acc.accountId,
              accountEmail: acc.email
            }));
          });
        } catch (err) {
          if (err && err.code === 'GOOGLE_REAUTH_REQUIRED') {
            drvReauthEmails.push(acc.email);
          } else if (!drvFirstErr) {
            drvFirstErr = err;
          }
        }
      }));
      if (!mergedFiles.length && drvReauthEmails.length && !drvFirstErr) {
        return { needsAuth: true, service: 'Google Drive', accounts: drvReauthEmails };
      }
      if (!mergedFiles.length && drvFirstErr) {
        throw drvFirstErr;
      }
      mergedFiles.sort(function(a, b) {
        return String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || ''));
      });
      var files = mergedFiles.slice(0, 12);
      if (!action._structured && w.appendMsg) {
        var lines = files.map(function(f) { return '- [' + f.name + '](' + (f.webViewLink || '#') + ')'; }).join('\n') || 'Aucun fichier trouvé.';
        w.appendMsg('eva', '**Google Drive** :\n' + lines);
      }
      return {
        account: targetDrvAccs.map(function(a) { return a.email; }).join(', '),
        query: rawQ,
        files: files,
        ...(drvReauthEmails.length ? { partialReauthAccounts: drvReauthEmails } : {})
      };
    }
    if (action.type === 'slack_query') {
      var svc = action.service === 'discord' ? 'discord' : 'slack';
      if (st[svc] && st[svc].mode === 'off') {
        return { disabled: true, service: svc, note: svc + ' est désactivé dans Paramètres → Connecteurs.' };
      }
      var hook = (st[svc] && (st[svc].webhook || st[svc].codemodEndpoint)) || '';
      if (!hook) { if (!action._structured && w.appendMsg) w.appendMsg('eva', 'Webhook ' + svc + ' non configuré dans Paramètres → Connecteurs.'); return { needsConfig: true, service: svc }; }
      renderConfirmationCard({
        service: svc,
        badge: (svc === 'discord' ? 'Discord' : 'Slack'),
        summary: 'Envoyer un message sur ' + svc,
        details: action.message || '',
        confirmLabel: 'Envoyer',
        onConfirm: async function() {
          var payload = svc === 'discord' ? { content: action.message } : { text: action.message };
          var res = await fetch(hook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
          if (!res.ok) throw new Error('Webhook HTTP ' + res.status);
          return 'Message envoyé sur ' + svc + ' ✓';
        }
      });
      return { pendingConfirmation: true };
    }
    if (action.type === 'codemod_call') {
      var cmName = String(action.connector || action.server || action.name || '').toLowerCase();
      var cm = (st.customMcps || []).find(function(m) {
        return m.type === 'codemod' && (m.name.toLowerCase() === cmName || m.id === action.connector || m.id === action.id);
      });
      if (!cm) cm = (st.customMcps || []).find(function(m) { return m.type === 'codemod'; });
      if (!cm) throw new Error('Connecteur Code Mode introuvable : ' + (action.connector || ''));
      if (cm.enabled === false) return { disabled: true, service: cm.name, note: cm.name + ' est désactivé dans Paramètres → Connecteurs.' };
      var cmOut = null;
      if (cm.code) {
        var fn = new Function('args', 'return (async function(){ ' + cm.code + ' })()');
        cmOut = await fn(action.args || {});
      } else if (cm.url) {
        var cmHeaders = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
        if (cm.auth) cmHeaders['Authorization'] = /^(Bearer|Basic|ApiKey|Token)\s+/i.test(cm.auth) ? cm.auth : ('Bearer ' + cm.auth);
        var cmRes = await fetch(cm.url, {
          method: 'POST',
          headers: cmHeaders,
          body: JSON.stringify({ connector: cm.name, tool: cm.tool || action.tool || '', args: action.args || {} })
        });
        if (!cmRes.ok) throw new Error('Codemod HTTP ' + cmRes.status);
        cmOut = await cmRes.json().catch(function() { return cmRes.text(); });
      }
      return { connector: cm.name, type: 'codemod', output: cmOut };
    }
    if (action.type === 'mcp_call') {
      var targetName = String(action.server || '').toLowerCase();
      var srv = (st.customMcps || []).find(function(m) {
        return m.type !== 'codemod' && (m.name.toLowerCase() === targetName || m.id === action.server);
      });
      var svcMatch = null;
      if (!srv) {
        ['calendar','gmail','gdrive','spotify','github','notion','slack','discord','linear'].some(function(k) {
          if (st[k] && st[k].mode === 'mcp' && st[k].mcpUrl && (!targetName || targetName === k)) {
            svcMatch = { name: k, url: st[k].mcpUrl, auth: st[k].mcpAuth || '', tool: st[k].mcpTool || '', enabled: true };
            return true;
          }
          return false;
        });
      }
      if (!srv && !svcMatch && st.customMcps && st.customMcps.length) {
        srv = st.customMcps.find(function(m) { return m.type !== 'codemod' && m.enabled !== false; }) || st.customMcps[0];
      }
      var targetSrv = srv || svcMatch;
      if (!targetSrv) throw new Error('Serveur MCP introuvable : ' + (action.server || ''));
      if (targetSrv.enabled === false) return { disabled: true, service: targetSrv.name, note: targetSrv.name + ' est désactivé dans Paramètres → Connecteurs.' };
      var out = await mcpRpcCall(targetSrv.url, 'tools/call', { name: action.tool || targetSrv.tool, arguments: action.args || {} }, targetSrv.auth);
      if (!action._structured && w.appendMsg) w.appendMsg('eva', '**MCP (' + targetSrv.name + ' → ' + (action.tool || targetSrv.tool) + ')** :\n```json\n' + JSON.stringify(out, null, 2).slice(0, 2000) + '\n```');
      return { server: targetSrv.name, tool: action.tool || targetSrv.tool, output: out };
    }
    return null;
  }

  async function handleContactAction(action) {
    var op = String(action.op || 'list').toLowerCase();
    if (op === 'delete') {
      var deleted = await deleteContact(action.id || action.name || action.email || '');
      return {
        ok: deleted,
        op: 'delete',
        contacts: getContacts(),
        note: deleted ? 'Contact supprimé ✓' : 'Contact introuvable.'
      };
    }
    if (op === 'upsert' || op === 'add' || op === 'update') {
      var saved = await upsertContact({
        id: action.id,
        name: action.name,
        email: action.email,
        phone: action.phone,
        notes: action.notes || action.relation || ''
      });
      return { ok: true, op: 'upsert', contact: saved, contacts: getContacts() };
    }
    return { ok: true, op: 'list', contacts: getContacts() };
  }

  async function handleDriveSendAction(action) {
    var qRaw = String(action.query || action.fileName || '').trim();
    var dRes = await handleConnectorAction({
      type: 'gdrive_query',
      query: qRaw,
      accountEmail: action.accountEmail,
      accountEmails: action.accountEmails,
      _structured: true
    }).catch(function(e) { return { error: (e && e.message) || 'Erreur Drive' }; });

    var files = (dRes && Array.isArray(dRes.files)) ? dRes.files : [];
    // Si la recherche exacte "RECOVERY.yoti" ne trouve rien, réessayer sans extension ("RECOVERY")
    if (!files.length && qRaw && qRaw.indexOf('.') > 0 && !(dRes && (dRes.disabled || dRes.needsAuth))) {
      var stem = qRaw.replace(/\.[A-Za-z0-9]{1,8}$/, '').trim();
      if (stem.length >= 2) {
        var dRes2 = await handleConnectorAction({
          type: 'gdrive_query',
          query: stem,
          accountEmail: action.accountEmail,
          accountEmails: action.accountEmails,
          _structured: true
        }).catch(function() { return null; });
        if (dRes2 && Array.isArray(dRes2.files) && dRes2.files.length) {
          dRes = dRes2;
          files = dRes2.files;
        }
      }
    }

    var driveNote = '';
    var picked = files.length ? files[0] : null;
    var msgBody = applyUserMailSignature(action.message || action.body || '');
    if (picked) {
      var fileLine = picked.name + (picked.webViewLink ? ('\nLien Google Drive : ' + picked.webViewLink) : '');
      if (!msgBody) msgBody = 'Bonjour,\n\nVoici le fichier demandé depuis Google Drive :\n' + fileLine;
      else if (picked.webViewLink && msgBody.indexOf(picked.webViewLink) === -1) {
        msgBody += '\n\nDocument Google Drive : ' + picked.name + '\n' + picked.webViewLink;
      }
      driveNote = '📎 Fichier Google Drive joint : ' + picked.name + (picked.webViewLink ? ('\n' + picked.webViewLink) : '');
    } else if (dRes && dRes.needsAuth) {
      driveNote = '⚠ Google Drive n\'est pas connecté — reconnectez-le dans Paramètres → Connecteurs pour joindre « ' + (qRaw || 'le fichier') + ' ».';
    } else if (dRes && dRes.disabled) {
      driveNote = '⚠ Google Drive est désactivé dans Paramètres → Connecteurs.';
    } else if (dRes && dRes.error) {
      driveNote = '⚠ Erreur d\'accès Google Drive (' + dRes.error + ') pour « ' + (qRaw || 'le fichier') + ' ».';
    } else if (qRaw) {
      driveNote = '⚠ Fichier « ' + qRaw + ' » introuvable dans Google Drive — s\'il s\'agit d\'un fichier local sur ton appareil, tu peux le joindre ou coller son lien.';
    }

    var mailRes = await handleGmailAction({
      type: 'gws_gmail',
      op: 'send',
      to: action.to || '',
      subject: action.subject || (picked ? ('Transmission : ' + picked.name) : (qRaw ? ('Transmission : ' + qRaw) : 'Message')),
      body: msgBody,
      accountEmail: action.senderAccountEmail || '',
      _structured: true
    });
    if (mailRes && mailRes.cardConfig) {
      if (qRaw) mailRes.cardConfig.driveRequestedFile = qRaw;
      if (driveNote) {
        mailRes.cardConfig.details = mailRes.cardConfig.details ? (driveNote + '\n' + mailRes.cardConfig.details) : driveNote;
      }
      if (picked && picked.webViewLink) {
        mailRes.cardConfig.driveFile = { name: picked.name, url: picked.webViewLink, id: picked.id || '' };
      } else if (driveNote) {
        mailRes.cardConfig.driveWarning = driveNote.replace(/^⚠\s*/, '');
      }
    }
    return mailRes;
  }

  function _safeCardJson(obj) {
    return JSON.stringify(obj).replace(/`/g, '\\u0060');
  }

  async function runActionStructured(action) {
    if (!action || !action.type) return null;
    var act = Object.assign({}, action, { _structured: true });
    if (act.type === 'eva_contact') {
      var ctRes = await handleContactAction(act);
      return { kind: 'contact', data: ctRes };
    }
    if (act.type === 'gdrive_send') {
      return await handleDriveSendAction(act);
    }
    if (act.type === 'gws_calendar') {
      var cRes = await handleCalendarAction(act);
      if (!cRes) return null;
      if (cRes.disabled || cRes.needsAuth || cRes.pendingConfirmation) return cRes;
      var cItems = (cRes.events || []).slice();
      var calTitle = 'Agenda ' + (cRes.mode === 'google' ? 'Google' : 'E.V.A') + (cRes.windowDays ? (' · ' + cRes.windowDays + ' prochains jours') : '');
      var emptyMsg = '';
      var cardNotice = '';
      if (!cItems.length && cRes.nextUpcomingEvent) {
        cardNotice = cRes.windowDays
          ? ('Aucun événement dans les ' + cRes.windowDays + ' prochains jours — prochain événement trouvé :')
          : 'Prochain événement à venir :';
        cItems = [Object.assign({}, cRes.nextUpcomingEvent, {
          when: String(cRes.nextUpcomingEvent.when || '') + ' · Au-delà des ' + (cRes.windowDays || 14) + ' jours'
        })];
      } else if (!cItems.length && cRes.windowDays) {
        emptyMsg = 'Aucun événement prévu dans les ' + cRes.windowDays + ' prochains jours.';
      }
      return {
        kind: 'agenda',
        data: cRes,
        cardBlock: '```eva-agenda\n' + _safeCardJson({
          title: calTitle,
          account: cRes.account || '',
          mode: cRes.mode || 'google',
          windowDays: cRes.windowDays || null,
          notice: cardNotice,
          emptyMessage: emptyMsg,
          events: cItems.slice(0, 10)
        }) + '\n```'
      };
    }
    if (act.type === 'astral_mail') {
      var amRes = await handleAstralMailAction(act);
      if (!amRes) return null;
      if (amRes.disabled || amRes.needsAuth || amRes.pendingConfirmation) return amRes;
      var amItems = amRes.emails || [];
      return {
        kind: 'mail',
        data: amRes,
        cardBlock: '```eva-mail\n' + _safeCardJson({
          title: 'Astral Mail (@astraltechnologie.fr)',
          account: 'Astral Mail',
          query: amRes.folder || 'inbox',
          emails: amItems.slice(0, 8)
        }) + '\n```'
      };
    }
    if (act.type === 'gws_gmail') {
      var mRes = await handleGmailAction(act);
      if (!mRes) return null;
      if (mRes.disabled || mRes.needsAuth || mRes.pendingConfirmation) return mRes;
      var mItems = mRes.emails || [];
      return {
        kind: 'mail',
        data: mRes,
        cardBlock: '```eva-mail\n' + _safeCardJson({
          title: 'Boîte Gmail',
          account: mRes.account || '',
          query: mRes.query || '',
          emails: mItems.slice(0, 8)
        }) + '\n```'
      };
    }
    if (act.type === 'gdrive_query') {
      var dRes = await handleConnectorAction(act);
      if (!dRes) return null;
      if (dRes.disabled || dRes.needsAuth) return dRes;
      var dItems = dRes.files || [];
      return {
        kind: 'drive',
        data: dRes,
        cardBlock: '```eva-drive\n' + _safeCardJson({
          title: 'Google Drive',
          account: dRes.account || '',
          query: dRes.query || '',
          files: dItems.slice(0, 8)
        }) + '\n```'
      };
    }
    if (act.type === 'github_query') {
      var gRes = await handleGithubQuery(act);
      return { kind: 'github', data: gRes };
    }
    if (act.type === 'mcp_call' || act.type === 'codemod_call' || act.type === 'slack_query') {
      var xRes = await handleConnectorAction(act);
      if (xRes && xRes.disabled) return xRes;
      return { kind: act.type, data: xRes };
    }
    return null;
  }

  /* ── Signature utilisateur (jamais E.V.A / Astral Technologie par défaut) ── */
  function getUserMailSignature() {
    var prof = (w.S && w.S.profile) || {};
    var usr = (w.S && w.S.user) || {};
    var raw = String(prof.mailSignature || prof.certifiedDisplayName || prof.displayName || prof.nickname || usr.displayName || '').trim();
    if (!raw || /^(e\.?v\.?a|eva\s*astral)/i.test(raw)) return '';
    return raw;
  }

  function applyUserMailSignature(body) {
    var txt = String(body || '');
    var sig = getUserMailSignature();
    if (!txt) return sig ? ('Bonjour,\n\n\n\nCordialement,\n' + sig) : '';
    var evaSigRe = /((?:cordialement|bien\s+cordialement|salutations|sinc[eè]rement|merci|best\s+regards|regards|a\s+bient[oô]t|à\s+bient[oô]t)[,\s]*\n+)\s*(?:e\.?v\.?a(?:\s*[—\-·,]?\s*astral\s+technologie)?|astral\s+technologie)\s*\.?\s*$/i;
    if (evaSigRe.test(txt)) {
      return txt.replace(evaSigRe, function(_, lead) {
        return lead + (sig || '[Votre nom]');
      });
    }
    return txt;
  }

  function _serializeCard(opts, cardId) {
    return {
      id: cardId,
      type: opts.type || 'confirm',
      service: opts.service || '',
      cardKind: opts.cardKind || '',
      badge: opts.badge || 'Connecteur',
      badgeCls: opts.badgeCls || '',
      summary: opts.summary || '',
      details: opts.details || '',
      to: opts.to || '',
      subject: opts.subject || '',
      body: opts.body || '',
      template: opts.template || '',
      priority: opts.priority || '',
      identityId: opts.identityId || '',
      accountId: opts.accountId || '',
      accountEmail: opts.accountEmail || '',
      messageId: opts.messageId || '',
      senderChoices: Array.isArray(opts.senderChoices) ? opts.senderChoices : null,
      selectedSender: opts.selectedSender || '',
      driveFile: opts.driveFile || null,
      driveWarning: opts.driveWarning || '',
      driveRequestedFile: opts.driveRequestedFile || '',
      confirmLabel: opts.confirmLabel || '✓ Confirmer',
      status: opts.status || 'pending',
      statusMsg: opts.statusMsg || '',
      emails: Array.isArray(opts.emails) ? opts.emails : null,
      createdAt: opts.createdAt || Date.now()
    };
  }

  function _resolveCardMount(persistCtx) {
    if (persistCtx && persistCtx.slot) return { target: persistCtx.slot, embedded: true };
    if (persistCtx && persistCtx.container) {
      var cEl = persistCtx.container;
      var cls = String(cEl.className || '');
      if (cls.indexOf('eva-msg-cards') !== -1) return { target: cEl, embedded: true };
      return { target: cEl, embedded: false };
    }
    var list = document.getElementById('messagesList');
    if (list && typeof list.querySelectorAll === 'function') {
      var slots = list.querySelectorAll('.message.eva .eva-msg-cards');
      if (slots && slots.length) return { target: slots[slots.length - 1], embedded: true };
    }
    return { target: list, embedded: false };
  }

  function _svgCheckIcon() {
    return '<svg class="eva-check-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
  }

  function _svgSpinnerIcon() {
    return '<svg class="eva-btn-spin" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>';
  }

  /* ── UI Cards (Confirmation / Gmail List / Info / Onboarding / Persistence) ── */
  function renderConfirmationCard(opts, persistCtx) {
    opts = opts || {};
    var mount = _resolveCardMount(persistCtx);
    var list = mount.target;
    if (!list) return null;

    var isEmbedded = mount.embedded;
    var isHistory = !!(persistCtx && persistCtx.isHistory);
    var isLiveNew = !persistCtx || !!persistCtx.isLive;
    var cardId = opts.id || ('card_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7));
    opts.id = cardId;
    var convIdRef = (persistCtx && persistCtx.convId) || (w.S && w.S.convId) || '';
    var msgIdRef = (persistCtx && persistCtx.msgId) || '';
    var serial = _serializeCard(opts, cardId);
    if (isLiveNew && !opts._alreadyQueued) {
      if (!Array.isArray(w._evaPendingActionCards)) w._evaPendingActionCards = [];
      w._evaPendingActionCards.push(serial);
    }

    var isMailEditable = opts.cardKind === 'mail_send';
    var st = opts.status || 'pending';
    var div = document.createElement('div');
    div.className = isEmbedded
      ? ('eva-card-item' + (isHistory ? ' no-anim' : ''))
      : ('message eva eva-action-card-wrap' + (isHistory ? ' no-anim' : ''));
    div.dataset.cardId = cardId;

    var _svgMail = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>';
    var _svgSend = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>';
    var _svgFile = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>';
    var _svgExt  = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>';
    var _svgWarn = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';

    var statusPillHtml = st === 'cancelled'
      ? '<span class="gws-status-pill is-cancelled">Annulé</span>'
      : (st === 'sent'
        ? '<span class="gws-status-pill is-sent">Envoyé</span>'
        : (isMailEditable ? '<span class="gws-status-pill is-draft">Brouillon</span>' : ''));

    if (isMailEditable) {
      var roAttr = st !== 'pending' ? ' disabled' : '';
      var hasDest = !!(opts.to && String(opts.to).trim());
      var displayTitle = st === 'cancelled'
        ? 'Envoi annulé'
        : (st === 'sent' ? 'E-mail envoyé' : (hasDest ? ('Brouillon vers ' + opts.to) : 'Nouveau brouillon e-mail'));
      var stateCls = st === 'cancelled' ? ' is-cancelled' : (st === 'sent' ? ' is-sent' : '');

      var fromRowHtml = '';
      if (Array.isArray(opts.senderChoices) && opts.senderChoices.length > 0 && st === 'pending') {
        if (opts.senderChoices.length > 1) {
          fromRowHtml =
            '<div class="eva-mail-row">' +
              '<span class="eva-mail-lbl">De</span>' +
              '<select class="gws-sender-select eva-mail-select">' +
                opts.senderChoices.map(function(ch) {
                  var sel = String(ch.email || '').toLowerCase() === String(opts.selectedSender || '').toLowerCase() ? ' selected' : '';
                  return '<option value="' + _esc(ch.email) + '"' + sel + '>' + _esc(ch.email) + (ch.isPrimary ? ' (principal)' : '') + '</option>';
                }).join('') +
              '</select>' +
            '</div>';
        } else {
          fromRowHtml =
            '<div class="eva-mail-row is-static">' +
              '<span class="eva-mail-lbl">De</span>' +
              '<span class="eva-mail-from-val">' + _esc(opts.senderChoices[0].email) + '</span>' +
            '</div>';
        }
      }

      var attachHtml = '';
      if (opts.driveFile && opts.driveFile.name) {
        var dfUrl = opts.driveFile.url ? String(opts.driveFile.url) : '';
        attachHtml =
          '<div class="gws-drive-chip">' +
            '<div class="gws-drive-chip-ic">' + _svgFile + '</div>' +
            '<div class="gws-drive-chip-info">' +
              '<div class="gws-drive-chip-name">' + _esc(opts.driveFile.name) + '</div>' +
              '<div class="gws-drive-chip-sub">Google Drive · Lien inclus dans le message</div>' +
            '</div>' +
            (dfUrl ? '<a class="gws-drive-chip-open" href="' + _esc(dfUrl) + '" target="_blank" rel="noopener noreferrer" title="Ouvrir dans Google Drive">' + _svgExt + '<span>Ouvrir</span></a>' : '') +
            (st === 'pending' ? '<button type="button" class="gws-drive-chip-rm" title="Retirer la pièce jointe">×</button>' : '') +
          '</div>';
      } else if (opts.driveWarning) {
        attachHtml =
          '<div class="gws-drive-warn">' + _svgWarn + '<span>' + _esc(opts.driveWarning) + '</span></div>';
      }

      var extraDetails = (!opts.driveFile && !opts.driveWarning && opts.details)
        ? '<div class="eva-mail-note">' + _esc(opts.details) + '</div>' : '';

      var mailActionsHtml = st === 'pending'
        ? '<button type="button" class="eva-mail-send-btn gws-yes">' + _svgSend + '<span>Envoyer</span></button>' +
          '<button type="button" class="eva-mail-cancel-btn gws-no">Annuler</button>'
        : (st === 'cancelled'
          ? '<span class="eva-mail-status-txt is-cancelled">' + _esc(opts.statusMsg || 'Brouillon refusé — aucun e-mail envoyé.') + '</span>'
          : '<span class="eva-mail-status-txt is-sent">' + _esc(opts.statusMsg || 'E-mail envoyé avec succès ✓') + '</span>');

      var innerMailCard =
        '<div class="eva-mail-card' + (isEmbedded ? '' : ' msg-bubble') + stateCls + '">' +
          '<div class="eva-mail-hdr gws-card-title-row">' +
            '<div class="eva-mail-hdr-l">' +
              '<span class="eva-mail-icon">' + _svgMail + '</span>' +
              '<span class="gws-card-title">' + _esc(displayTitle) + '</span>' +
            '</div>' +
            statusPillHtml +
          '</div>' +
          '<div class="eva-mail-fields">' +
            fromRowHtml +
            '<div class="eva-mail-row gws-to-row">' +
              '<label class="eva-mail-lbl" for="to_' + _esc(cardId) + '">À</label>' +
              '<input id="to_' + _esc(cardId) + '" type="email" class="gws-mail-to eva-mail-inp" value="' + _esc(opts.to || '') + '" placeholder="destinataire@domaine.fr"' + roAttr + '>' +
            '</div>' +
            '<div class="eva-mail-row">' +
              '<label class="eva-mail-lbl" for="sb_' + _esc(cardId) + '">Objet</label>' +
              '<input id="sb_' + _esc(cardId) + '" type="text" class="gws-mail-subject eva-mail-inp is-subject" value="' + _esc(opts.subject || '') + '" placeholder="Objet du message"' + roAttr + '>' +
            '</div>' +
          '</div>' +
          '<div class="eva-mail-body-wrap">' +
            '<textarea class="gws-mail-body eva-mail-textarea" rows="6" placeholder="Rédigez votre message..."' + roAttr + '>' + _esc(opts.body || '') + '</textarea>' +
          '</div>' +
          attachHtml +
          extraDetails +
          '<div class="eva-mail-footer gws-confirm-actions">' + mailActionsHtml + '</div>' +
        '</div>';
      div.innerHTML = isEmbedded ? innerMailCard : ('<div class="msg-content eva-mail-wrap">' + innerMailCard + '</div>');
    } else {
      var genericStateCls = st === 'cancelled' ? ' is-cancelled' : (st === 'sent' ? ' is-sent' : '');
      var genericTitle = st === 'cancelled'
        ? 'Action annulée'
        : (st === 'sent' ? 'Action effectuée' : (opts.summary || 'Confirmation requise'));
      var genericActions = st === 'pending'
        ? '<button type="button" class="eva-mail-send-btn gws-yes"><span>' + _esc(opts.confirmLabel || '✓ Confirmer') + '</span></button>' +
          '<button type="button" class="eva-mail-cancel-btn gws-no">Annuler</button>'
        : (st === 'cancelled'
          ? '<span class="eva-mail-status-txt is-cancelled">' + _esc(opts.statusMsg || 'Action annulée par l\'utilisateur.') + '</span>'
          : '<span class="eva-mail-status-txt is-sent">' + _svgCheckIcon() + '<span>' + _esc(opts.statusMsg || 'Action validée ✓') + '</span></span>');
      var innerGeneric =
        '<div class="eva-confirm-card' + (isEmbedded ? '' : ' msg-bubble') + genericStateCls + '">' +
          '<div class="eva-mail-hdr gws-card-title-row">' +
            '<div class="eva-mail-hdr-l">' +
              '<span class="eva-agent-badge ' + _esc(opts.badgeCls || '') + '" style="margin:0;">' + _esc(opts.badge || 'Connecteur') + '</span>' +
              '<span class="gws-card-title">' + _esc(genericTitle) + '</span>' +
            '</div>' +
            statusPillHtml +
          '</div>' +
          (opts.details ? '<div class="eva-confirm-details">' + _esc(opts.details) + '</div>' : '') +
          '<div class="eva-mail-footer gws-confirm-actions">' + genericActions + '</div>' +
        '</div>';
      div.innerHTML = isEmbedded ? innerGeneric : ('<div class="msg-content" style="max-width:600px;width:100%;">' + innerGeneric + '</div>');
    }
    list.appendChild(div);
    if (isLiveNew && !isEmbedded && list.scrollHeight !== undefined) list.scrollTop = list.scrollHeight;
    if (isLiveNew && isMailEditable && st === 'pending' && !opts.to) {
      var _focusTo = div.querySelector('.gws-mail-to');
      if (_focusTo && typeof _focusTo.focus === 'function') {
        try { setTimeout(function() { try { _focusTo.focus({ preventScroll: true }); } catch(_) { _focusTo.focus(); } }, 280); } catch(_) {}
      }
    }

    var _savePatch = function(patch) {
      Object.assign(serial, patch);
      var targetMsgId = msgIdRef || (isLiveNew && w._lastSavedEvaMsgId) || '';
      var targetConvId = convIdRef || (w.S && w.S.convId) || '';
      if (targetConvId && targetMsgId && typeof w.updateConvActionCardState === 'function') {
        w.updateConvActionCardState(targetConvId, targetMsgId, cardId, patch);
      }
    };

    var senderSel = div.querySelector('.gws-sender-select');
    if (senderSel) {
      senderSel.onchange = function() { opts.selectedSender = senderSel.value; serial.selectedSender = senderSel.value; };
    }
    var toInp = div.querySelector('.gws-mail-to');
    var subjInp = div.querySelector('.gws-mail-subject');
    var bodyInp = div.querySelector('.gws-mail-body');
    var rmChip = div.querySelector('.gws-drive-chip-rm');
    if (bodyInp && bodyInp.style && typeof bodyInp.scrollHeight === 'number') {
      var _autoFit = function() {
        bodyInp.style.height = 'auto';
        bodyInp.style.height = Math.max(140, Math.min(420, (bodyInp.scrollHeight || 160) + 4)) + 'px';
      };
      try { setTimeout(_autoFit, 0); } catch(_) {}
      bodyInp.oninput = _autoFit;
    }
    if (rmChip && opts.driveFile) {
      rmChip.onclick = function() {
        var chipEl = div.querySelector('.gws-drive-chip');
        if (chipEl) chipEl.remove();
        if (bodyInp && opts.driveFile.url) {
          bodyInp.value = bodyInp.value.replace(new RegExp('\\n*Document Google Drive\\s*:\\s*[^\\n]*\\n*' + opts.driveFile.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '').trim();
        }
        opts.driveFile = null;
        _savePatch({ driveFile: null, body: bodyInp ? bodyInp.value : opts.body });
      };
    }
    var yesBtn = div.querySelector('.gws-yes');
    var noBtn = div.querySelector('.gws-no');
    var box = div.querySelector('.gws-confirm-actions');
    var titleEl = div.querySelector('.gws-card-title');
    var titleRow = div.querySelector('.gws-card-title-row');
    var bubbleEl = div.querySelector('.eva-mail-card') || div.querySelector('.eva-confirm-card') || div.querySelector('.msg-bubble');
    var toRowEl = div.querySelector('.gws-to-row');
    if (toInp && toRowEl) {
      toInp.oninput = function() { if (toRowEl.classList) toRowEl.classList.remove('is-error'); };
    }

    var _setBadge = function(kind, text) {
      if (!titleRow) return;
      var old = titleRow.querySelector('.gws-status-pill');
      if (old) old.remove();
      var sp = document.createElement('span');
      sp.className = 'gws-status-pill ' + (kind === 'sent' ? 'is-sent' : 'is-cancelled');
      sp.textContent = text;
      titleRow.appendChild(sp);
    };

    var _showInlineErr = function(txt) {
      if (!box) return;
      var errEl = box.querySelector('.gws-err-inline');
      if (!errEl) {
        errEl = document.createElement('div');
        errEl.className = 'gws-err-inline';
        box.appendChild(errEl);
      }
      errEl.textContent = txt;
    };

    if (yesBtn && noBtn && box) {
      yesBtn.onclick = async function() {
        var curTo = toInp ? toInp.value.trim() : opts.to;
        var curSubj = subjInp ? subjInp.value.trim() : opts.subject;
        var curBody = bodyInp ? bodyInp.value : opts.body;
        if (isMailEditable) {
          var _resolvedCheck = resolveContactRecipient(curTo || '');
          var _checkEmail = (_resolvedCheck && _resolvedCheck.email) || curTo || '';
          if (!_checkEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(_checkEmail)) {
            if (toRowEl && toRowEl.classList) toRowEl.classList.add('is-error');
            if (toInp && typeof toInp.focus === 'function') toInp.focus();
            _showInlineErr('Indique une adresse e-mail valide pour envoyer ce brouillon.');
            return;
          }
          if (toRowEl && toRowEl.classList) toRowEl.classList.remove('is-error');
        }
        var oldErr = box.querySelector('.gws-err-inline');
        if (oldErr && typeof oldErr.remove === 'function') oldErr.remove();

        opts.to = curTo; opts.subject = curSubj; opts.body = curBody;
        yesBtn.disabled = true; noBtn.disabled = true;
        yesBtn.innerHTML = _svgSpinnerIcon() + '<span>' + (isMailEditable ? 'Envoi…' : 'Exécution…') + '</span>';
        if (bubbleEl && bubbleEl.classList) bubbleEl.classList.add('is-sending');
        try {
          var resVal = await opts.onConfirm({ to: curTo, subject: curSubj, body: curBody, selectedSender: opts.selectedSender });
          var statusText = (resVal && typeof resVal === 'object') ? (resVal.statusMsg || 'Action validée ✓') : (resVal || 'Action validée ✓');
          var followUpText = (resVal && typeof resVal === 'object') ? (resVal.followUp || '') : '';
          var doneTitle = isMailEditable ? 'E-mail envoyé' : 'Action effectuée';
          if (titleEl) titleEl.textContent = doneTitle;
          _setBadge('sent', 'Envoyé');
          if (bubbleEl && bubbleEl.classList) {
            bubbleEl.classList.remove('is-sending');
            bubbleEl.classList.remove('is-cancelled');
            bubbleEl.classList.add('is-sent');
            bubbleEl.classList.add('just-completed');
          }
          if (toInp) toInp.disabled = true;
          if (subjInp) subjInp.disabled = true;
          if (bodyInp) bodyInp.disabled = true;
          if (senderSel) senderSel.disabled = true;
          var rmNow = div.querySelector('.gws-drive-chip-rm');
          if (rmNow) rmNow.remove();
          box.innerHTML = '<span class="eva-mail-status-txt is-sent">' + _svgCheckIcon() + '<span>' + _esc(statusText) + '</span></span>';
          _savePatch({ status: 'sent', statusMsg: statusText, summary: doneTitle, to: curTo, subject: curSubj, body: curBody, selectedSender: opts.selectedSender || '' });
          if (followUpText && typeof w.evaAppendActionFollowUp === 'function') {
            try { setTimeout(function() { w.evaAppendActionFollowUp(followUpText); }, 260); } catch(_) { w.evaAppendActionFollowUp(followUpText); }
          }
        } catch(e) {
          if (bubbleEl && bubbleEl.classList) bubbleEl.classList.remove('is-sending');
          yesBtn.disabled = false; noBtn.disabled = false;
          yesBtn.innerHTML = isMailEditable ? (_svgSend + '<span>Envoyer</span>') : _esc(opts.confirmLabel || '✓ Confirmer');
          _showInlineErr('Erreur : ' + (e.message || e));
        }
      };
      noBtn.onclick = function() {
        var cancelTitle = isMailEditable ? 'Envoi annulé' : 'Action annulée';
        var cancelMsg = isMailEditable ? 'Brouillon refusé — aucun e-mail envoyé.' : 'Action annulée par l\'utilisateur.';
        if (titleEl) titleEl.textContent = cancelTitle;
        _setBadge('cancelled', 'Annulé');
        if (bubbleEl && bubbleEl.classList) { bubbleEl.classList.remove('is-sending'); bubbleEl.classList.remove('is-sent'); bubbleEl.classList.add('is-cancelled'); }
        if (toInp) toInp.disabled = true;
        if (subjInp) subjInp.disabled = true;
        if (bodyInp) bodyInp.disabled = true;
        if (senderSel) senderSel.disabled = true;
        var rmNow = div.querySelector('.gws-drive-chip-rm');
        if (rmNow) rmNow.remove();
        box.innerHTML = '<span class="eva-mail-status-txt is-cancelled">' + _esc(cancelMsg) + '</span>';
        _savePatch({
          status: 'cancelled',
          statusMsg: cancelMsg,
          summary: cancelTitle,
          to: toInp ? toInp.value.trim() : (opts.to || ''),
          subject: subjInp ? subjInp.value.trim() : (opts.subject || ''),
          body: bodyInp ? bodyInp.value : (opts.body || '')
        });
      };
    }
    return div;
  }

  function renderInfoCard(card, persistCtx) {
    if (!card) return null;
    var mount = _resolveCardMount(persistCtx);
    var target = mount.target;
    if (!target) return null;
    var isEmbedded = mount.embedded;
    var isHistory = !!(persistCtx && persistCtx.isHistory);
    var infoDiv = document.createElement('div');
    infoDiv.className = isEmbedded
      ? ('eva-card-item' + (isHistory ? ' no-anim' : ''))
      : ('message eva eva-action-card-wrap' + (isHistory ? ' no-anim' : ''));
    var inner =
      '<div class="eva-info-card is-sent">' +
        '<div class="eva-mail-hdr">' +
          '<div class="eva-mail-hdr-l">' +
            '<span class="eva-agent-badge ' + _esc(card.badgeCls || '') + '" style="margin:0;">' + _esc(card.badge || 'Action') + '</span>' +
            '<span class="gws-card-title">' + _esc(card.summary || '') + '</span>' +
          '</div>' +
          '<span class="gws-status-pill is-sent">Enregistré</span>' +
        '</div>' +
        (card.details ? '<div class="eva-info-details">' + _esc(card.details) + '</div>' : '') +
        '<div class="eva-info-status">' + _svgCheckIcon() + '<span>' + _esc(card.statusMsg || 'Enregistré ✓') + '</span></div>' +
      '</div>';
    infoDiv.innerHTML = isEmbedded ? inner : ('<div class="msg-content" style="max-width:560px;width:100%;">' + inner + '</div>');
    target.appendChild(infoDiv);
    return infoDiv;
  }

  function renderGmailListCard(emails, persistCtx) {
    var mount = _resolveCardMount(persistCtx);
    var list = mount.target;
    if (!list) return null;
    var isEmbedded = mount.embedded;
    var isHistory = !!(persistCtx && persistCtx.isHistory);
    emails = Array.isArray(emails) ? emails : [];
    if (!persistCtx) {
      if (!Array.isArray(w._evaPendingActionCards)) w._evaPendingActionCards = [];
      w._evaPendingActionCards.push({
        id: 'glist_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        type: 'gmail_list',
        service: 'gmail',
        badge: 'Gmail · ' + emails.length + ' message(s)',
        badgeCls: 'agent-gmail',
        emails: emails.slice(0, 12).map(function(m) {
          return { subject: String(m.subject || ''), from: String(m.from || ''), snippet: String(m.snippet || '').slice(0, 220) };
        }),
        createdAt: Date.now()
      });
    }
    var div = document.createElement('div');
    div.className = isEmbedded
      ? ('eva-card-item' + (isHistory ? ' no-anim' : ''))
      : ('message eva eva-action-card-wrap' + (isHistory ? ' no-anim' : ''));
    var itemsHtml = emails.length
      ? emails.map(function(m) {
          return '<div class="eva-gmail-list-row">' +
            '<div class="eva-gmail-list-subj">' + _esc(m.subject) + '</div>' +
            '<div class="eva-gmail-list-from">' + _esc(m.from) + '</div>' +
            '<div class="eva-gmail-list-snip">' + _esc(m.snippet) + '</div>' +
          '</div>';
        }).join('')
      : '<div style="padding:12px 14px;font-size:0.8em;color:#9a9aa8;">Aucun message trouvé pour cette requête.</div>';
    var innerList =
      '<div class="eva-gmail-list-card">' +
        '<div class="eva-mail-hdr"><div class="eva-mail-hdr-l"><span class="eva-agent-badge agent-gmail" style="margin:0;">Gmail · ' + emails.length + ' message(s)</span></div></div>' +
        itemsHtml +
      '</div>';
    div.innerHTML = isEmbedded ? innerList : ('<div class="msg-content" style="max-width:600px;width:100%;">' + innerList + '</div>');
    list.appendChild(div);
    if (!persistCtx && !isEmbedded && list.scrollHeight !== undefined) list.scrollTop = list.scrollHeight;
    return div;
  }

  function renderPersistedCard(card, ctx) {
    if (!card || !ctx || !ctx.container) return null;
    if (card.type === 'gmail_list') {
      return renderGmailListCard(card.emails || [], ctx);
    }
    if (card.type === 'info_card') {
      return renderInfoCard(card, ctx);
    }
    var onConfirmFn = async function(edited) {
      if (card.service === 'gmail') {
        var mailAccs = getActiveTokensForSection('gmail');
        var chosenAcc = mailAccs.find(function(a) {
          return String(a.email || '').toLowerCase() === String((edited && edited.selectedSender) || card.selectedSender || card.accountEmail || '').toLowerCase();
        }) || mailAccs[0];
        if (!chosenAcc) throw new Error('Compte Gmail non connecté.');
        if (card.cardKind === 'mail_delete' && card.messageId) {
          if (!confirm('DOUBLE CONFIRMATION : Déplacer ce message Gmail vers la corbeille ?')) throw new Error('Annulé par l\'utilisateur');
          await callGmailBackend({ op: 'trash', accountId: chosenAcc.accountId, accountEmail: chosenAcc.email, messageId: card.messageId });
          return 'E-mail mis à la corbeille ✓';
        }
        var resTo = resolveContactRecipient((edited && edited.to) || card.to || '');
        var finalTo = (resTo && resTo.email) || (edited && edited.to) || card.to || '';
        if (!finalTo || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(finalTo)) throw new Error('Adresse e-mail invalide.');
        var sendSubj = (edited && edited.subject) || card.subject || 'Message';
        var sendRes = await callGmailBackend({
          op: 'send',
          accountId: chosenAcc.accountId,
          accountEmail: chosenAcc.email,
          to: finalTo,
          subject: sendSubj,
          body: (edited && edited.body) || card.body || ''
        });
        if (!sendRes || !sendRes.sent || !sendRes.id) {
          throw new Error('Gmail n\'a pas confirmé l\'envoi du message.');
        }
        var selfNote = (chosenAcc.email && finalTo.toLowerCase() === chosenAcc.email.toLowerCase())
          ? ' (tu te l\'es envoyé à toi-même : vérifie aussi le dossier Envoyés)'
          : '';
        return {
          statusMsg: 'E-mail envoyé à ' + finalTo + (chosenAcc.email ? (' (depuis ' + chosenAcc.email + ')') : '') + ' ✓',
          followUp: 'Ton e-mail **« ' + sendSubj + ' »** a bien été envoyé à **' + finalTo + '**' + (chosenAcc.email ? (' depuis `' + chosenAcc.email + '`') : '') + selfNote + '.',
          messageId: sendRes.id
        };
      }
      if (card.service === 'astral_mail') {
        if (!w.EVAAstralMail) throw new Error('Module Astral Mail indisponible.');
        var resA = resolveContactRecipient((edited && edited.to) || card.to || '');
        var toA = (resA && resA.email) || (edited && edited.to) || card.to || '';
        if (!toA || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(toA)) throw new Error('Adresse e-mail invalide.');
        var subjA = (edited && edited.subject) || card.subject || 'Message E.V.A';
        await w.EVAAstralMail.send({
          to: toA,
          subject: subjA,
          text: (edited && edited.body) || card.body || '',
          template: card.template || 'custom',
          priority: card.priority || 'normal',
          identityId: card.identityId || undefined
        });
        return {
          statusMsg: 'E-mail Astral Mail envoyé à ' + toA + ' ✓',
          followUp: 'Ton e-mail **« ' + subjA + ' »** a bien été envoyé via Astral Mail à **' + toA + '**.'
        };
      }
      throw new Error('Reconnectez ou relancez l\'action pour exécuter ce connecteur.');
    };
    return renderConfirmationCard(Object.assign({}, card, { onConfirm: onConfirmFn }), ctx);
  }

  function showOnboardingModal() {
    if (document.getElementById('gwsOnboardingModal')) return;
    if (getGoogleToken()) return;
    var wrap = document.createElement('div');
    wrap.id = 'gwsOnboardingModal';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:999950;background:rgba(0,0,0,0.72);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:18px;';
    wrap.innerHTML =
      '<div style="background:#18181c;border:1px solid rgba(0,212,255,0.34);border-radius:18px;max-width:450px;width:100%;padding:24px;box-shadow:0 24px 60px rgba(0,0,0,0.65);color:#ededf2;">' +
        '<div style="font-family:\'Orbitron\',sans-serif;font-size:1em;font-weight:800;color:#00d4ff;margin-bottom:8px;">🔗 Connecter Google Workspace</div>' +
        '<p style="font-size:0.8em;color:#9a9aa8;line-height:1.6;margin-bottom:12px;">Activez <strong>Google Agenda</strong>, <strong>Gmail</strong> et <strong>Drive</strong> en 1 clic pour consulter vos e-mails, synchroniser votre agenda et rédiger des brouillons (avec validation manuelle obligatoire avant envoi).</p>' +
        '<div class="gws-unverified-tip" style="margin-top:0;margin-bottom:14px;">💡 Si Google affiche <em>« Google n\'a pas pu vérifier cette application »</em>, cliquez sur <strong>Paramètres avancés → Accéder à eva... (non sécurisé)</strong>.</div>' +
        '<div style="display:flex;gap:10px;">' +
          '<button type="button" id="gwsOnbConnect" style="flex:1;padding:10px 14px;border:none;border-radius:10px;background:linear-gradient(135deg,#00d4ff,#6366f1);color:#061018;font-weight:800;font-size:0.82em;cursor:pointer;">Connecter en 1 clic</button>' +
          '<button type="button" id="gwsOnbLater" style="padding:10px 14px;border:1px solid rgba(255,255,255,0.14);border-radius:10px;background:transparent;color:#9a9aa8;font-size:0.82em;cursor:pointer;">Plus tard</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(wrap);
    wrap.querySelector('#gwsOnbConnect').onclick = async function() {
      this.disabled = true; this.textContent = 'Connexion...';
      await connectGoogleWorkspace();
      wrap.remove();
    };
    wrap.querySelector('#gwsOnbLater').onclick = function() {
      var st = loadState();
      st.onboardingDismissed = true;
      saveState(st);
      wrap.remove();
    };
  }

  var _CONN_SVG = {
    calendar: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
    gmail: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
    gdrive: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
    spotify: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/></svg>',
    github: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22"/></svg>',
    notion: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>',
    slack: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    discord: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>',
    linear: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>'
  };

  /* ── Rendu Paramètres → Connecteurs (Multi-comptes Google + MCP/Codemod inline + Zéro Autofill) ── */
  function renderSettingsSection(container) {
    var st = loadState();
    var tok = getGoogleToken();
    var accs = getAllAccountsForSection('calendar');
    function modePills(svc, current, allowNative) {
      var opts = allowNative
        ? [{k:'off',l:'Off'},{k:'native',l:'Natif'},{k:'codemod',l:'Codemod'},{k:'mcp',l:'MCP'}]
        : [{k:'off',l:'Off'},{k:'codemod',l:'Codemod'},{k:'mcp',l:'MCP'}];
      return '<div style="display:inline-flex;align-items:center;gap:2px;background:#111114;border:1px solid rgba(255,255,255,0.08);border-radius:9px;padding:2px;flex-shrink:0;">' + opts.map(function(o) {
        var act = current === o.k;
        var bg = act ? (o.k === 'off' ? 'rgba(248,113,113,0.16)' : 'rgba(255,255,255,0.13)') : 'transparent';
        var col = act ? (o.k === 'off' ? '#fca5a5' : '#f4f4f8') : '#7f818d';
        return '<button type="button" onclick="window.EVAConnectors.uiSetMode(\'' + svc + '\',\'' + o.k + '\')" style="padding:4px 9px;border-radius:7px;font-size:0.72em;font-weight:600;cursor:pointer;border:none;transition:all 0.15s;background:' + bg + ';color:' + col + ';">' + o.l + '</button>';
      }).join('') + '</div>';
    }

    function secretInputHtml(id, placeholder, val) {
      return '<input id="' + id + '" name="eva_nofill_' + id + '" type="text" autocomplete="off" data-lpignore="true" data-1p-ignore="true" spellcheck="false" readonly onfocus="this.removeAttribute(\'readonly\')" class="form-input" style="font-size:0.76em;padding:7px 10px;-webkit-text-security:disc;" placeholder="' + placeholder + '" value="' + _esc(val || '') + '">';
    }

    function modeConfigHtml(svc, credHtml) {
      var s = st[svc] || {};
      var mode = s.mode || 'off';
      if (mode === 'off') {
        return '<div style="font-size:0.72em;color:#f87171;background:rgba(248,113,113,0.07);border:1px solid rgba(248,113,113,0.18);border-radius:8px;padding:6px 10px;">Désactivé — E.V.A n\'accède pas à ce service. Activez un mode pour le configurer.</div>';
      }
      if (mode === 'mcp') {
        var toolsCount = Array.isArray(s.mcpTools) ? s.mcpTools.length : 0;
        var mcpBadge = s.mcpStatus === 'ok'
          ? '<span style="font-size:0.7em;color:#4ade80;font-weight:600;">● Connecté (' + toolsCount + ' outil(s))</span>'
          : (s.mcpStatus === 'unreachable'
              ? '<span style="font-size:0.7em;color:#f87171;font-weight:600;">● Erreur : ' + _esc(s.mcpError || 'Injoignable') + '</span>'
              : '<span style="font-size:0.7em;color:var(--text-muted);">Non testé</span>');
        return '<div class="conn-subpanel">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:7px;flex-wrap:wrap;">' +
            '<span style="font-size:0.72em;font-weight:700;color:#e2e8f0;letter-spacing:0.3px;">Configuration MCP (JSON-RPC 2.0)</span>' +
            mcpBadge +
          '</div>' +
          '<div style="display:grid;gap:7px;">' +
            '<input id="connMcpUrl_' + svc + '" name="eva_mcp_url_' + svc + '" type="url" autocomplete="off" data-lpignore="true" class="form-input" style="font-size:0.76em;padding:7px 10px;" placeholder="URL du serveur MCP (ex: https://mon-serveur-mcp/rpc)" value="' + _esc(s.mcpUrl || '') + '">' +
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;">' +
              '<input id="connMcpAuth_' + svc + '" name="eva_mcp_auth_' + svc + '" type="text" autocomplete="off" data-lpignore="true" readonly onfocus="this.removeAttribute(\'readonly\')" class="form-input" style="font-size:0.76em;padding:7px 10px;-webkit-text-security:disc;" placeholder="Token Bearer / API Key (optionnel)" value="' + _esc(s.mcpAuth || '') + '">' +
              '<input id="connMcpTool_' + svc + '" name="eva_mcp_tool_' + svc + '" type="text" autocomplete="off" data-lpignore="true" class="form-input" style="font-size:0.76em;padding:7px 10px;" placeholder="Nom outil par défaut (optionnel)" value="' + _esc(s.mcpTool || '') + '">' +
            '</div>' +
            (credHtml || '') +
            '<div style="display:flex;gap:7px;justify-content:flex-end;flex-wrap:wrap;margin-top:2px;">' +
              '<button type="button" class="btn btn-secondary" style="font-size:0.72em;padding:5px 11px;" onclick="window.EVAConnectors.uiTestServiceMcp(\'' + svc + '\')">Tester MCP</button>' +
              '<button type="button" class="btn btn-primary" style="font-size:0.72em;padding:5px 12px;" onclick="window.EVAConnectors.uiSaveServiceConfig(\'' + svc + '\')">Enregistrer</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      }
      if (mode === 'codemod') {
        return '<div class="conn-subpanel">' +
          '<div style="font-size:0.72em;font-weight:700;color:#e2e8f0;letter-spacing:0.3px;margin-bottom:7px;">Configuration Codemod &amp; Paramètres</div>' +
          '<div style="display:grid;gap:7px;">' +
            (credHtml || '') +
            '<input id="connCodemodEndpoint_' + svc + '" name="eva_cm_ep_' + svc + '" type="url" autocomplete="off" data-lpignore="true" class="form-input" style="font-size:0.76em;padding:7px 10px;" placeholder="Endpoint Webhook / API Codemod (optionnel)" value="' + _esc(s.codemodEndpoint || '') + '">' +
            '<textarea id="connCodemodCode_' + svc + '" rows="3" autocomplete="off" spellcheck="false" class="form-input" style="font-size:0.74em;padding:7px 10px;font-family:monospace;resize:vertical;" placeholder="Collez ici votre script Codemod, mapping JSON ou en-têtes personnalisés...">' + _esc(s.codemodCode || '') + '</textarea>' +
            '<div style="display:flex;justify-content:flex-end;">' +
              '<button type="button" class="btn btn-primary" style="font-size:0.72em;padding:5px 12px;" onclick="window.EVAConnectors.uiSaveServiceConfig(\'' + svc + '\')">Enregistrer Codemod</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      }
      return credHtml || '';
    }

    function rowHtml(svgKey, name, sub, svc, allowNative, credHtml) {
      var mode = (st[svc] && st[svc].mode) || 'off';
      var isOff = mode === 'off';
      var statusBadge = isOff
        ? '<span style="font-size:0.72em;padding:1px 7px;border-radius:999px;background:rgba(248,113,113,0.12);color:#fca5a5;border:1px solid rgba(248,113,113,0.22);margin-left:6px;">Désactivé</span>'
        : '<span style="font-size:0.72em;padding:1px 7px;border-radius:999px;background:rgba(74,222,128,0.12);color:#4ade80;border:1px solid rgba(74,222,128,0.22);margin-left:6px;">' + (mode === 'native' ? 'Natif' : mode.toUpperCase()) + '</span>';
      var body = modeConfigHtml(svc, credHtml);
      return '<div style="padding:12px 14px;border-bottom:1px solid rgba(255,255,255,0.06);">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">' +
          '<div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">' +
            '<span style="width:30px;height:30px;border-radius:8px;background:rgba(255,255,255,0.05);color:' + (isOff ? '#6b7280' : '#cbd5e1') + ';display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">' + (_CONN_SVG[svgKey] || '') + '</span>' +
            '<div style="min-width:0;">' +
              '<div style="font-weight:600;font-size:0.84em;color:#f3f4f8;display:flex;align-items:center;flex-wrap:wrap;">' + name + statusBadge + '</div>' +
              (sub ? '<div style="font-size:0.72em;color:var(--text-muted);margin-top:1px;">' + sub + '</div>' : '') +
            '</div>' +
          '</div>' +
          modePills(svc, mode, allowNative) +
        '</div>' +
        (body ? '<div style="margin-top:9px;padding-left:40px;">' + body + '</div>' : '') +
      '</div>';
    }

    var accsHtml = accs.map(function(acc) {
      var isActive = acc.email === (st.activeGoogleEmail || (tok && tok.email));
      var valid = !!acc.valid;
      var statusLabel = acc.serverMigrated
        ? (valid ? (isActive ? 'Connecté · renouvellement automatique actif' : 'Connecté en arrière-plan (renouvellement auto)') : 'Reconnexion requise — cliquez sur Reconnecter')
        : 'Ancienne liaison — reconnexion unique requise pour Gmail, Agenda & Drive';
      var jsAccId = _esc(acc.accountId || '').replace(/'/g, "\\'");
      var jsMail = _esc(acc.email).replace(/'/g, "\\'");
      return '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;border-radius:9px;background:#131317;border:1px solid ' + (isActive ? 'rgba(0,212,255,0.35)' : 'rgba(255,255,255,0.07)') + ';flex-wrap:wrap;">' +
        '<div style="min-width:0;flex:1;">' +
          '<div style="display:flex;align-items:center;gap:7px;font-size:0.8em;font-weight:600;color:#f4f4f8;">' +
            '<span style="width:7px;height:7px;border-radius:50%;background:' + (valid ? '#4ade80' : '#f59e0b') + ';flex-shrink:0;"></span>' +
            '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _esc(acc.email) + '</span>' +
            '<span style="font-size:0.82em;padding:1px 7px;border-radius:999px;background:rgba(255,255,255,0.06);color:#9ca3af;">' + (acc.isPrimary ? 'Principal' : 'Secondaire') + '</span>' +
          '</div>' +
          '<div style="font-size:0.7em;color:var(--text-muted);margin-top:2px;">' + statusLabel + '</div>' +
        '</div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
          (acc.serverMigrated && !acc.isPrimary && valid ? '<button type="button" class="btn btn-secondary" style="font-size:0.72em;padding:4px 9px;" onclick="window.EVAConnectors.uiSetPrimaryGoogle(\'' + jsAccId + '\')">Principal</button>' : '') +
          (!isActive && valid ? '<button type="button" class="btn btn-secondary" style="font-size:0.72em;padding:4px 9px;" onclick="window.EVAConnectors.uiSwitchGoogle(\'' + jsMail + '\')">Utiliser</button>' : '') +
          (!valid ? '<button type="button" class="btn btn-primary" style="font-size:0.72em;padding:4px 9px;" onclick="window.EVAConnectors.connectGoogleWorkspace({accountId:\'' + jsAccId + '\',loginHint:\'' + jsMail + '\',isPrimary:' + (!!acc.isPrimary) + ',secondary:' + (!acc.isPrimary) + ',forceConsent:true}).then(function(){renderSettings(\'connectors\')})">Reconnecter</button>' : '') +
          '<button type="button" class="btn btn-secondary" style="font-size:0.72em;padding:4px 9px;color:#f87171;" onclick="window.EVAConnectors.uiRemoveGoogle(\'' + jsMail + '\',\'' + jsAccId + '\')">Retirer</button>' +
        '</div>' +
      '</div>';
    }).join('');

    var editingId = w._evaEditingCustomConnId || '';
    var mcpsHtml = (st.customMcps || []).map(function(m) {
      var isCm = m.type === 'codemod';
      var enabled = m.enabled !== false;
      var ok = m.status === 'ok';
      var typePill = isCm
        ? '<span style="font-size:0.72em;padding:1px 7px;border-radius:999px;background:rgba(167,139,250,0.14);color:#c4b5fd;border:1px solid rgba(167,139,250,0.28);">Code Mode</span>'
        : '<span style="font-size:0.72em;padding:1px 7px;border-radius:999px;background:rgba(0,212,255,0.12);color:#67e8f9;border:1px solid rgba(0,212,255,0.24);">MCP</span>';
      var statusTxt = !enabled
        ? '<span style="color:#9ca3af;">Désactivé</span>'
        : isCm
          ? (ok ? 'Prêt' : 'Configuré')
          : (ok ? ((m.tools ? m.tools.length : 0) + ' outil(s)') : 'Hors ligne');

      var editFormHtml = (editingId === m.id) ? (
        '<div style="width:100%;margin-top:10px;padding:10px;border-radius:10px;background:#121216;border:1px solid rgba(255,255,255,0.08);display:flex;flex-direction:column;gap:8px;">' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
            '<select id="editConnType_' + _esc(m.id) + '" class="form-select" style="width:130px;font-size:0.76em;padding:6px 8px;">' +
              '<option value="mcp"' + (!isCm ? ' selected' : '') + '>MCP</option>' +
              '<option value="codemod"' + (isCm ? ' selected' : '') + '>Code Mode</option>' +
            '</select>' +
            '<input id="editConnName_' + _esc(m.id) + '" type="text" class="form-input" style="flex:1 1 130px;font-size:0.76em;padding:6px 9px;" value="' + _esc(m.name) + '" placeholder="Nom du connecteur">' +
          '</div>' +
          '<input id="editConnUrl_' + _esc(m.id) + '" type="url" class="form-input" style="font-size:0.76em;padding:6px 9px;" value="' + _esc(m.url) + '" placeholder="URL RPC / Webhook / API">' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
            '<input id="editConnAuth_' + _esc(m.id) + '" type="password" autocomplete="new-password" class="form-input" style="flex:1 1 140px;font-size:0.76em;padding:6px 9px;" value="' + _esc(m.auth || '') + '" placeholder="Authorization / Bearer (optionnel)">' +
            '<input id="editConnTool_' + _esc(m.id) + '" type="text" class="form-input" style="flex:1 1 120px;font-size:0.76em;padding:6px 9px;" value="' + _esc(m.tool || '') + '" placeholder="Outil / Action par défaut">' +
          '</div>' +
          '<textarea id="editConnCode_' + _esc(m.id) + '" class="form-input" rows="3" style="font-family:monospace;font-size:0.74em;padding:7px 9px;resize:vertical;" placeholder="// Script JS Code Mode (optionnel, ex: return await fetch(...).then(r=>r.json()))">' + _esc(m.code || '') + '</textarea>' +
          '<div style="display:flex;gap:6px;justify-content:flex-end;">' +
            '<button type="button" class="btn btn-secondary" style="font-size:0.72em;padding:5px 11px;" onclick="window.EVAConnectors.uiCancelEditMcp()">Annuler</button>' +
            '<button type="button" class="btn btn-primary" style="font-size:0.72em;padding:5px 12px;" onclick="window.EVAConnectors.uiSaveEditMcp(\'' + _esc(m.id) + '\')">Enregistrer</button>' +
          '</div>' +
        '</div>'
      ) : '';

      return '<div style="padding:11px 14px;border-bottom:1px solid rgba(255,255,255,0.06);opacity:' + (enabled ? '1' : '0.68') + ';">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">' +
          '<div style="min-width:0;flex:1;">' +
            '<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-weight:600;font-size:0.82em;color:#f3f4f8;">' +
              '<span style="width:7px;height:7px;border-radius:50%;background:' + (!enabled ? '#6b7280' : ok ? '#4ade80' : '#f59e0b') + ';flex-shrink:0;"></span>' +
              '<span>' + _esc(m.name) + '</span>' +
              typePill +
              '<span style="font-size:0.84em;font-weight:500;color:var(--text-muted);">' + statusTxt + '</span>' +
            '</div>' +
            '<div style="font-size:0.71em;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px;">' + _esc(m.url || (m.code ? 'Script Code Mode local' : '')) + '</div>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
            '<label class="eva-switch" title="' + (enabled ? 'Désactiver' : 'Activer') + '" style="margin-right:2px;"><input type="checkbox"' + (enabled ? ' checked' : '') + ' onchange="window.EVAConnectors.uiToggleMcp(\'' + _esc(m.id) + '\', this.checked)"><span class="eva-slider"></span></label>' +
            '<button type="button" class="btn btn-secondary" style="font-size:0.72em;padding:4px 9px;" onclick="window.EVAConnectors.uiEditMcp(\'' + _esc(m.id) + '\')">Modifier</button>' +
            '<button type="button" class="btn btn-secondary" style="font-size:0.72em;padding:4px 10px;" onclick="window.EVAConnectors.uiTestMcp(\'' + _esc(m.id) + '\')">Tester</button>' +
            '<button type="button" class="btn btn-secondary" style="font-size:0.72em;padding:4px 9px;color:#f87171;" onclick="window.EVAConnectors.uiRemoveMcp(\'' + _esc(m.id) + '\')">✕</button>' +
          '</div>' +
        '</div>' +
        editFormHtml +
      '</div>';
    }).join('');

    container.innerHTML =
      '<div class="settings-section">' +
        '<div class="settings-section-title">Connecteurs &amp; Outils</div>' +
        '<div style="font-size:0.75em;color:var(--text-muted);line-height:1.5;margin-bottom:14px;">' +
          '<strong style="color:#d4d4dc;">Natif</strong> (API directe OAuth) · ' +
          '<strong style="color:#d4d4dc;">Codemod</strong> (scripts compacts) · ' +
          '<strong style="color:#d4d4dc;">MCP</strong> (Model Context Protocol)' +
        '</div>' +

        '<div style="background:#18181c;border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:14px;margin-bottom:14px;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:10px;">' +
            '<div>' +
              '<div style="font-weight:600;font-size:0.86em;color:#f3f4f8;">Comptes Google Workspace (Gmail, Agenda &amp; Drive)</div>' +
              '<div style="font-size:0.73em;color:var(--text-muted);margin-top:2px;">Une seule connexion synchronise Gmail, Google Agenda et Google Drive — multi-comptes avec priorité au compte principal.</div>' +
            '</div>' +
            '<div style="display:flex;gap:7px;flex-wrap:wrap;">' +
              (!accs.length ? '<button type="button" class="btn btn-primary" style="font-size:0.75em;padding:6px 13px;" onclick="window.EVAConnectors.connectGoogleWorkspace({isPrimary:true,forceConsent:true}).then(function(){renderSettings(\'connectors\')})">Connecter Google (Principal)</button>' : '') +
              '<button type="button" class="btn btn-secondary" style="font-size:0.75em;padding:6px 12px;" onclick="window.EVAConnectors.connectGoogleWorkspace({secondary:true,forceConsent:true}).then(function(){renderSettings(\'connectors\')})">+ Compte secondaire</button>' +
            '</div>' +
          '</div>' +
          (accsHtml ? '<div style="display:flex;flex-direction:column;gap:7px;margin-bottom:10px;">' + accsHtml + '</div>' : '') +
          '<details style="font-size:0.71em;color:var(--text-dim);line-height:1.5;background:#131317;padding:8px 11px;border-radius:8px;border:1px solid rgba(255,255,255,0.06);">' +
            '<summary style="cursor:pointer;color:#cbd5e1;font-weight:600;">Comment valider l\'écran Google (« application non vérifiée ») ?</summary>' +
            '<div style="margin-top:6px;">Dans <strong>Google Cloud Console → APIs &amp; Services</strong> : (1) Activez <strong>Gmail API</strong> &amp; <strong>Google Calendar API</strong>, (2) Dans <strong>Écran de consentement OAuth</strong> ajoutez les scopes <code>gmail.modify</code> et <code>calendar.events</code> puis publiez en <strong>Production</strong> et lancez la vérification Google (ou ajoutez vos adresses en Utilisateurs tests). En attendant la validation, cliquez sur <em>Paramètres avancés → Accéder</em> et cochez toutes les cases.</div>' +
          '</details>' +
        '</div>' +

        '<div style="background:#18181c;border:1px solid rgba(255,255,255,0.08);border-radius:12px;overflow:hidden;margin-bottom:14px;">' +
          rowHtml('calendar', 'Google Agenda', 'Synchronisé avec votre vue Agenda', 'calendar', true) +
          rowHtml('gmail', 'Gmail', 'Lecture HTML et rédaction assistée dans Mails', 'gmail', true) +
          rowHtml('gdrive', 'Google Drive', 'Natif par défaut — accès aux fichiers dans Drive & Chat', 'gdrive', true) +
          '<div style="border-bottom:none;">' + rowHtml('spotify', 'Spotify &amp; Médias', 'Lecture et contrôle de playlists', 'spotify', false) + '</div>' +
        '</div>' +

        '<div class="settings-section-title" style="margin-top:10px;">Développement &amp; Équipe</div>' +
        '<div style="background:#18181c;border:1px solid rgba(255,255,255,0.08);border-radius:12px;overflow:hidden;margin-bottom:12px;">' +
          rowHtml('github', 'GitHub', 'Dépôts, issues et pull requests', 'github', false,
            secretInputHtml('connGithubToken', 'Token GitHub PAT (ghp_...)', st.github.token)) +
          rowHtml('notion', 'Notion', 'Bases de connaissances et pages', 'notion', false,
            secretInputHtml('connNotionToken', 'Clé d\'intégration Notion (secret_...)', st.notion.token)) +
          rowHtml('slack', 'Slack', 'Notifications et canaux d\'équipe', 'slack', false,
            secretInputHtml('connSlackWebhook', 'Webhook Slack (https://hooks.slack.com/...)', st.slack.webhook)) +
          rowHtml('discord', 'Discord', 'Webhooks serveurs Discord', 'discord', false,
            secretInputHtml('connDiscordWebhook', 'Webhook Discord (https://discord.com/api/webhooks/...)', st.discord.webhook)) +
          rowHtml('linear', 'Linear / Trello', 'Suivi de tâches et sprints', 'linear', false,
            secretInputHtml('connLinearToken', 'Clé API Linear / Trello', st.linear.token)) +
          '<div style="padding:11px 14px;background:rgba(255,255,255,0.02);display:flex;justify-content:flex-end;">' +
            '<button type="button" class="btn btn-primary" style="font-size:0.78em;padding:7px 16px;" onclick="window.EVAConnectors.saveTokensFromUI()">Sauvegarder les clés</button>' +
          '</div>' +
        '</div>' +

        '<div class="settings-section-title" style="margin-top:16px;">Connecteurs personnalisés (MCP &amp; Code Mode)</div>' +
        '<div style="background:#18181c;border:1px solid rgba(255,255,255,0.08);border-radius:12px;overflow:hidden;">' +
          (mcpsHtml || '<div style="padding:12px 14px;font-size:0.76em;color:var(--text-muted);border-bottom:1px solid rgba(255,255,255,0.06);">Aucun connecteur personnalisé configuré.</div>') +
          '<div style="padding:12px 14px;display:flex;flex-direction:column;gap:8px;">' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
              '<select id="newConnType" class="form-select" style="flex:0 0 135px;font-size:0.78em;padding:7px 10px;" onchange="var cWrap=document.getElementById(\'newConnCodeWrap\');if(cWrap)cWrap.style.display=(this.value===\'codemod\'?\'block\':\'none\');">' +
                '<option value="mcp">MCP Server</option>' +
                '<option value="codemod">Code Mode</option>' +
              '</select>' +
              '<input id="newMcpName" type="text" autocomplete="off" data-lpignore="true" class="form-input" style="flex:1 1 130px;font-size:0.78em;padding:7px 10px;" placeholder="Nom (ex: Postgres, CRM)">' +
              '<input id="newMcpUrl" type="url" autocomplete="off" data-lpignore="true" class="form-input" style="flex:2 1 190px;font-size:0.78em;padding:7px 10px;" placeholder="https://mon-serveur/rpc ou webhook">' +
            '</div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
              '<input id="newConnAuth" type="password" autocomplete="new-password" data-lpignore="true" class="form-input" style="flex:1 1 150px;font-size:0.78em;padding:7px 10px;" placeholder="Bearer / Clé Auth (optionnel)">' +
              '<input id="newConnTool" type="text" autocomplete="off" data-lpignore="true" class="form-input" style="flex:1 1 130px;font-size:0.78em;padding:7px 10px;" placeholder="Outil ou action (optionnel)">' +
              '<button type="button" class="btn btn-primary" style="font-size:0.76em;padding:7px 15px;" onclick="window.EVAConnectors.uiAddMcp()">+ Créer</button>' +
            '</div>' +
            '<div id="newConnCodeWrap" style="display:none;">' +
              '<textarea id="newConnCode" class="form-input" rows="3" style="width:100%;font-family:monospace;font-size:0.75em;padding:8px 10px;resize:vertical;" placeholder="// Code JS exécuté lors d\'un appel Code Mode (variable disponible : args)\n// ex: const r = await fetch(\'https://api.exemple.com?q=\' + encodeURIComponent(args.q || \'\')); return await r.json();"></textarea>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  document.addEventListener('DOMContentLoaded', function() {
    syncNavVisibility();
  });

  document.addEventListener('eva:authReady', function() {
    syncNavVisibility();
    setTimeout(function() {
      try {
        if (!w.S || !w.S.user) return;
        if (getAllAccountsForSection('calendar').some(function(a) { return a.valid; })) return;
        if (loadState().onboardingDismissed) return;
        var created = w.S.profile && w.S.profile.createdAt && w.S.profile.createdAt.toMillis ? w.S.profile.createdAt.toMillis() : 0;
        if (created && (Date.now() - created) < 10 * 60 * 1000) {
          showOnboardingModal();
        }
      } catch(_) {}
    }, 2200);
  });

  w.EVAConnectors = {
    loadState: loadState,
    saveState: saveState,
    getGoogleToken: getGoogleToken,
    setActiveGoogleAccount: setActiveGoogleAccount,
    connectGoogleWorkspace: connectGoogleWorkspace,
    disconnectGoogleWorkspace: disconnectGoogleWorkspace,
    markGoogleAccountExpired: markGoogleAccountExpired,
    resetMemoryCache: resetMemoryCache,
    refreshServerAccounts: refreshServerAccounts,
    callCalendarBackend: callCalendarBackend,
    callGmailBackend: callGmailBackend,
    callDriveBackend: callDriveBackend,
    syncViewsAfterProfile: syncViewsAfterProfile,
    syncNavVisibility: syncNavVisibility,
    getAllAccountsForSection: getAllAccountsForSection,
    getActiveTokensForSection: getActiveTokensForSection,
    toggleAccountInSection: toggleAccountInSection,
    renderAccountsStripHtml: renderAccountsStripHtml,
    renderAccountAvatarSwitcherHtml: renderAccountAvatarSwitcherHtml,
    mountHeaderAvatarSwitcher: mountHeaderAvatarSwitcher,
    toggleAvatarMenu: toggleAvatarMenu,
    getContacts: getContacts,
    saveContacts: saveContacts,
    upsertContact: upsertContact,
    deleteContact: deleteContact,
    resolveContactRecipient: resolveContactRecipient,
    setServiceMode: setServiceMode,
    buildSystemPromptAddendum: buildSystemPromptAddendum,
    handleCalendarAction: handleCalendarAction,
    handleGmailAction: handleGmailAction,
    handleAstralMailAction: handleAstralMailAction,
    handleGithubQuery: handleGithubQuery,
    handleConnectorAction: handleConnectorAction,
    runActionStructured: runActionStructured,
    getUserMailSignature: getUserMailSignature,
    applyUserMailSignature: applyUserMailSignature,
    renderConfirmationCard: renderConfirmationCard,
    renderPersistedCard: renderPersistedCard,
    renderInfoCard: renderInfoCard,
    renderConfirmationCard: renderConfirmationCard,
    addCustomMcp: addCustomMcp,
    testCustomMcp: testCustomMcp,
    toggleCustomMcp: toggleCustomMcp,
    updateCustomMcp: updateCustomMcp,
    removeCustomMcp: removeCustomMcp,
    testServiceMcp: testServiceMcp,
    showOnboardingModal: showOnboardingModal,
    renderSettingsSection: renderSettingsSection,
    uiSwitchGoogle: async function(email) {
      await setActiveGoogleAccount(email);
      var c = document.getElementById('settingsContent');
      if (c) renderSettingsSection(c);
      if (w.EVAMail && w.EVAMail.load) w.EVAMail.load();
      if (w.EVADrive && w.EVADrive.load) w.EVADrive.load();
      if (w.toast) w.toast('Compte Google actif : ' + email, 'success');
    },
    uiRemoveGoogle: async function(email, accountId) {
      await disconnectGoogleWorkspace(email, accountId);
      var c = document.getElementById('settingsContent');
      if (c) renderSettingsSection(c);
    },
    uiSetPrimaryGoogle: async function(accountId) {
      try {
        await _callGwsApi('/api/gws/auth', { action: 'set-primary', accountId: accountId });
        await refreshServerAccounts();
        var c = document.getElementById('settingsContent');
        if (c) renderSettingsSection(c);
        if (w.toast) w.toast('Compte principal mis à jour ✓', 'success');
      } catch(e) {
        if (w.toast) w.toast('Erreur : ' + (e.message || e), 'error');
      }
    },
    uiSetMode: async function(svc, mode) {
      await setServiceMode(svc, mode);
      var c = document.getElementById('settingsContent');
      if (c) renderSettingsSection(c);
      if (w.toast) w.toast(svc + ' → ' + (mode === 'off' ? 'Désactivé' : mode), 'success');
    },
    uiSaveServiceConfig: async function(svc) {
      var st = loadState();
      if (!st[svc]) return;
      var uEl = document.getElementById('connMcpUrl_' + svc);
      var aEl = document.getElementById('connMcpAuth_' + svc);
      var tEl = document.getElementById('connMcpTool_' + svc);
      var ceEl = document.getElementById('connCodemodEndpoint_' + svc);
      var ccEl = document.getElementById('connCodemodCode_' + svc);
      if (uEl) st[svc].mcpUrl = uEl.value.trim();
      if (aEl) st[svc].mcpAuth = aEl.value.trim();
      if (tEl) st[svc].mcpTool = tEl.value.trim();
      if (ceEl) st[svc].codemodEndpoint = ceEl.value.trim();
      if (ccEl) st[svc].codemodCode = ccEl.value;
      var tokenMap = {
        github: ['connGithubToken', 'token'],
        notion: ['connNotionToken', 'token'],
        slack: ['connSlackWebhook', 'webhook'],
        discord: ['connDiscordWebhook', 'webhook'],
        linear: ['connLinearToken', 'token']
      };
      if (tokenMap[svc]) {
        var kEl = document.getElementById(tokenMap[svc][0]);
        if (kEl) st[svc][tokenMap[svc][1]] = kEl.value.trim();
      }
      await saveState(st);
      if (w.toast) w.toast('Configuration ' + svc + ' enregistrée ✓', 'success');
    },
    uiTestServiceMcp: async function(svc) {
      await this.uiSaveServiceConfig(svc);
      try {
        var res = await testServiceMcp(svc);
        if (w.toast) {
          w.toast(res.mcpStatus === 'ok'
            ? (svc + ' MCP connecté (' + (res.mcpTools ? res.mcpTools.length : 0) + ' outils) ✓')
            : (svc + ' MCP : ' + (res.mcpError || 'injoignable')), res.mcpStatus === 'ok' ? 'success' : 'warning');
        }
      } catch(e) {
        if (w.toast) w.toast(e.message, 'warning');
      }
      var c = document.getElementById('settingsContent');
      if (c) renderSettingsSection(c);
    },
    saveTokensFromUI: async function() {
      var st = loadState();
      var gh = document.getElementById('connGithubToken');
      var nt = document.getElementById('connNotionToken');
      var sl = document.getElementById('connSlackWebhook');
      var dc = document.getElementById('connDiscordWebhook');
      var ln = document.getElementById('connLinearToken');
      if (gh) st.github.token = gh.value.trim();
      if (nt) st.notion.token = nt.value.trim();
      if (sl) st.slack.webhook = sl.value.trim();
      if (dc) st.discord.webhook = dc.value.trim();
      if (ln) st.linear.token = ln.value.trim();
      await saveState(st);
      if (w.toast) w.toast('Connecteurs sauvegardés ✓', 'success');
    },
    uiAddMcp: async function() {
      var tEl = document.getElementById('newConnType');
      var nEl = document.getElementById('newMcpName');
      var uEl = document.getElementById('newMcpUrl');
      var aEl = document.getElementById('newConnAuth');
      var tlEl = document.getElementById('newConnTool');
      var cdEl = document.getElementById('newConnCode');
      var cType = tEl ? tEl.value : 'mcp';
      var urlVal = uEl ? uEl.value.trim() : '';
      var codeVal = cdEl ? cdEl.value.trim() : '';
      if (cType === 'mcp' && !urlVal) { if (w.toast) w.toast('Entrez l\'URL du serveur MCP', 'warning'); return; }
      if (cType === 'codemod' && !urlVal && !codeVal) { if (w.toast) w.toast('Entrez une URL ou un script Code Mode', 'warning'); return; }
      try {
        var added = await addCustomMcp({
          type: cType,
          name: nEl ? nEl.value : '',
          url: urlVal,
          auth: aEl ? aEl.value : '',
          tool: tlEl ? tlEl.value : '',
          code: codeVal
        });
        if (w.toast) {
          var okMsg = added.type === 'codemod'
            ? ('Connecteur Code Mode « ' + added.name + ' » créé ✓')
            : (added.status === 'ok' ? ('Serveur MCP connecté (' + added.tools.length + ' outils) ✓') : 'Serveur MCP enregistré (hors ligne pour le moment)');
          w.toast(okMsg, added.status === 'ok' ? 'success' : 'info');
        }
        var c = document.getElementById('settingsContent');
        if (c) renderSettingsSection(c);
      } catch(e) { if (w.toast) w.toast(e.message, 'error'); }
    },
    uiToggleMcp: async function(id, enabled) {
      var m = await toggleCustomMcp(id, enabled);
      if (w.toast && m) w.toast(m.name + (enabled ? ' activé ✓' : ' désactivé'), 'info');
      var c = document.getElementById('settingsContent');
      if (c) renderSettingsSection(c);
    },
    uiEditMcp: function(id) {
      w._evaEditingCustomConnId = (w._evaEditingCustomConnId === id) ? '' : id;
      var c = document.getElementById('settingsContent');
      if (c) renderSettingsSection(c);
    },
    uiCancelEditMcp: function() {
      w._evaEditingCustomConnId = '';
      var c = document.getElementById('settingsContent');
      if (c) renderSettingsSection(c);
    },
    uiSaveEditMcp: async function(id) {
      var tEl = document.getElementById('editConnType_' + id);
      var nEl = document.getElementById('editConnName_' + id);
      var uEl = document.getElementById('editConnUrl_' + id);
      var aEl = document.getElementById('editConnAuth_' + id);
      var tlEl = document.getElementById('editConnTool_' + id);
      var cdEl = document.getElementById('editConnCode_' + id);
      try {
        await updateCustomMcp(id, {
          type: tEl ? tEl.value : 'mcp',
          name: nEl ? nEl.value.trim() : 'Connecteur',
          url: uEl ? uEl.value.trim() : '',
          auth: aEl ? aEl.value.trim() : '',
          tool: tlEl ? tlEl.value.trim() : '',
          code: cdEl ? cdEl.value.trim() : ''
        });
        w._evaEditingCustomConnId = '';
        if (w.toast) w.toast('Connecteur mis à jour ✓', 'success');
        var c = document.getElementById('settingsContent');
        if (c) renderSettingsSection(c);
      } catch(e) { if (w.toast) w.toast(e.message, 'error'); }
    },
    uiTestMcp: async function(id) {
      var m = await testCustomMcp(id);
      if (w.toast && m) {
        var msg = m.type === 'codemod'
          ? (m.name + (m.status === 'ok' ? ' : opérationnel ✓' : ' : injoignable'))
          : (m.status === 'ok' ? (m.name + ' : ' + m.tools.length + ' outil(s) actifs') : (m.name + ' injoignable'));
        w.toast(msg, m.status === 'ok' ? 'success' : 'warning');
      }
      var c = document.getElementById('settingsContent');
      if (c) renderSettingsSection(c);
    },
    uiRemoveMcp: async function(id) {
      if (w._evaEditingCustomConnId === id) w._evaEditingCustomConnId = '';
      await removeCustomMcp(id);
      var c = document.getElementById('settingsContent');
      if (c) renderSettingsSection(c);
    }
  };

  /* ═══════════════════════════════════════════════════════════════════════
     VUE MAILS DÉDIÉE (#viewMail) — Lecture, Résumé EVA, Réponse & Rédaction
     ═══════════════════════════════════════════════════════════════════════ */
  var _mailFilter = 'inbox';
  var _mailProvider = 'gmail'; // 'gmail' | 'astral'
  var _mailAccountFilter = 'all';
  var _mailQuery = '';
  var _mailItems = [];
  var _mailSelected = null;
  var _mailLastError = null;
  var _mailEditingContactId = '';
  var _mailSelectedIds = new Set();
  var _mailCache = {};
  var _mailBodyCache = {};
  var _mailSyncing = false;
  var _mailCacheTtlMs = 45000;
  var _GENERIC_MAIL_DOMAINS = {
    'gmail.com': 1, 'googlemail.com': 1, 'outlook.com': 1, 'outlook.fr': 1,
    'hotmail.com': 1, 'hotmail.fr': 1, 'live.com': 1, 'live.fr': 1,
    'yahoo.com': 1, 'yahoo.fr': 1, 'icloud.com': 1, 'me.com': 1,
    'orange.fr': 1, 'wanadoo.fr': 1, 'free.fr': 1, 'laposte.net': 1,
    'sfr.fr': 1, 'bbox.fr': 1, 'proton.me': 1, 'protonmail.com': 1
  };
  var _AVA_COLORS = [
    '#0284c7',
    '#7c3aed',
    '#059669',
    '#d97706',
    '#e11d48',
    '#0891b2',
    '#4f46e5',
    '#be185d'
  ];

  function _mailCacheKey() {
    var f = _mailProvider === 'astral' ? _astralMailFilter : _mailFilter;
    return _mailProvider + ':' + f + ':' + _mailAccountFilter + ':' + _mailQuery;
  }

  function _senderAvatarHtml(fromStr, isUnread, isAstral) {
    var raw = String(fromStr || '?');
    var cleanName = raw.replace(/<[^>]+>/g, '').replace(/"/g, '').trim() || raw;
    var parts = cleanName.split(/[\s.@_-]+/).filter(Boolean);
    var ini = parts.length >= 2
      ? (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase()
      : (cleanName.charAt(0) || '?').toUpperCase();
    var hash = 0;
    for (var i = 0; i < cleanName.length; i++) hash = ((hash << 5) - hash) + cleanName.charCodeAt(i);
    var bg = isAstral ? '#7c3aed' : _AVA_COLORS[Math.abs(hash) % _AVA_COLORS.length];
    return '<span class="mail-row-ava" style="background:' + bg + ';">' + _esc(ini) + (isUnread ? '<span class="mail-unread-dot" title="Non lu"></span>' : '') + '</span>';
  }

  function _fmtMailDate(raw) {
    if (!raw) return '';
    var d = new Date(raw);
    if (isNaN(d.getTime())) return String(raw).slice(0, 12);
    var now = new Date();
    var sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    if (sameDay) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
  }

  function _isPriorityMail(m) {
    if (!m) return false;
    if (m.priority === 'urgent') return true;
    return /\b(?:urgent|urgente|action requise|alerte|prioritaire)\b/i.test(String(m.subject || ''));
  }

  function _mailEmptyReaderHtml() {
    return '<div class="mail-empty-reader">' +
      '<svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.45;"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>' +
      '<div>Sélectionnez un message</div>' +
    '</div>';
  }

  function _mailSelectBarHtml(shownItems) {
    if (!shownItems || !shownItems.length) return '';
    var allSel = shownItems.every(function(m) { return _mailSelectedIds.has(m.id); });
    var count = _mailSelectedIds.size;
    return '<div class="mail-select-bar">' +
      '<label class="mail-select-all">' +
        '<input type="checkbox" class="mail-row-check"' + (allSel ? ' checked' : '') + ' onchange="EVAMail.toggleSelectAll()">' +
        '<span>' + (count ? (count + ' sélectionné(s)') : 'Tout sélectionner') + '</span>' +
      '</label>' +
      (count
        ? '<div class="mail-bulk-btns">' +
            (_mailProvider !== 'astral' ? '<button type="button" class="mail-bulk-btn" onclick="EVAMail.bulkAction(\'read\')">Lu</button>' : '') +
            (_mailProvider !== 'astral' ? '<button type="button" class="mail-bulk-btn" onclick="EVAMail.bulkAction(\'unread\')">Non lu</button>' : '') +
            (_astralMailFilter !== 'sent' || _mailProvider !== 'astral' ? '<button type="button" class="mail-bulk-btn" onclick="EVAMail.bulkAction(\'star\')">Suivre</button>' : '') +
            '<button type="button" class="mail-bulk-btn danger" onclick="EVAMail.bulkAction(\'trash\')">Corbeille</button>' +
          '</div>'
        : '') +
    '</div>';
  }

  function _prefetchTopGmailBodies(items) {
    if (!Array.isArray(items) || !items.length) return;
    var targets = items.filter(function(m) { return m && m.provider !== 'astral' && !_mailBodyCache['gmail:' + m.id]; }).slice(0, 3);
    targets.forEach(function(item) {
      var tok = (item.accountEmail ? getGoogleToken(item.accountEmail, 'gmail') : null) || getGoogleToken(null, 'gmail');
      if (!tok) return;
      _mailBodyCache['gmail:' + item.id] = { pending: true };
      callGmailBackend({
        op: 'get',
        accountId: item.accountId || tok.accountId,
        accountEmail: item.accountEmail || tok.email,
        messageId: item.id,
        format: 'full'
      }).then(function(res) {
        var full = res && res.message;
        if (!full) { delete _mailBodyCache['gmail:' + item.id]; return; }
        var content = _extractMessageContent(full.payload);
        var html = content.html || '';
        _mailBodyCache['gmail:' + item.id] = {
          html: html,
          body: content.text || _stripHtml(html) || item.snippet || '',
          inlineParts: content.inlineParts || []
        };
      }).catch(function() { delete _mailBodyCache['gmail:' + item.id]; });
    });
  }
  var _astralMailIdentities = [];
  var _astralMailContacts = [];
  var _astralMailMeta = null;
  var _astralMailError = null;
  var _astralMailFilter = 'inbox';
  var _astralMailLoadedOnce = false;

  async function _saveContactFromUi() {
    var nameEl = document.getElementById('ctNameInput');
    var emailEl = document.getElementById('ctEmailInput');
    var phoneEl = document.getElementById('ctPhoneInput');
    var notesEl = document.getElementById('ctNotesInput');
    var name = nameEl ? nameEl.value.trim() : '';
    var email = emailEl ? emailEl.value.trim() : '';
    if (!name || !email || email.indexOf('@') === -1) {
      if (w.toast) w.toast('Nom et adresse e-mail valide requis', 'warning');
      return;
    }
    try {
      await upsertContact({
        id: _mailEditingContactId || '',
        name: name,
        email: email,
        phone: phoneEl ? phoneEl.value.trim() : '',
        notes: notesEl ? notesEl.value.trim() : ''
      });
      _mailEditingContactId = '';
      if (w.toast) w.toast('Contact enregistré sur votre profil Firebase ✓', 'success');
      _renderMailView();
    } catch(e) {
      if (w.toast) w.toast('Erreur contact : ' + (e.message || e), 'error');
    }
  }

  function _editContactFromUi(id) {
    _mailEditingContactId = (_mailEditingContactId === id) ? '' : String(id || '');
    _renderMailView();
  }

  function _cancelEditContactFromUi() {
    _mailEditingContactId = '';
    _renderMailView();
  }

  async function _deleteContactFromUi(id) {
    if (!confirm('Supprimer ce contact de votre carnet ?')) return;
    try {
      await deleteContact(id);
      if (_mailEditingContactId === id) _mailEditingContactId = '';
      if (w.toast) w.toast('Contact supprimé', 'info');
      _renderMailView();
    } catch(e) {
      if (w.toast) w.toast('Erreur suppression : ' + (e.message || e), 'error');
    }
  }

  function _renderContactsPanelHtml() {
    var contacts = getContacts();
    var editing = _mailEditingContactId ? contacts.find(function(c) { return c.id === _mailEditingContactId; }) : null;
    var q = _normStr(_mailQuery);
    var filtered = q
      ? contacts.filter(function(c) {
          return _normStr(c.name).indexOf(q) !== -1 ||
                 String(c.email || '').toLowerCase().indexOf(q) !== -1 ||
                 _normStr(c.notes || '').indexOf(q) !== -1;
        })
      : contacts;

    var cardsHtml = filtered.length
      ? filtered.map(function(c) {
          var jsId = _esc(c.id || '').replace(/'/g, "\\'");
          var jsEmail = _esc(c.email || '').replace(/'/g, "\\'");
          return '<div class="mail-contact-card">' +
            '<div class="mail-contact-top">' +
              _avatarCircleHtml({ name: c.name, email: c.email }, 'sm') +
              '<div style="min-width:0;flex:1;">' +
                '<div class="gws-avatar-name">' + _esc(c.name) + '</div>' +
                '<div class="gws-avatar-email">' + _esc(c.email) + '</div>' +
              '</div>' +
            '</div>' +
            (c.phone ? '<div style="font-size:0.75em;color:#cbd5e1;">Tél : ' + _esc(c.phone) + '</div>' : '') +
            (c.notes ? '<div style="font-size:0.74em;color:#94a3b8;line-height:1.4;">' + _esc(c.notes) + '</div>' : '') +
            '<div class="mail-contact-actions">' +
              '<button type="button" class="btn btn-primary" style="font-size:0.73em;padding:5px 10px;" onclick="EVAMail.openCompose({to:\'' + jsEmail + '\'})">Écrire un mail</button>' +
              '<button type="button" class="btn btn-secondary" style="font-size:0.73em;padding:5px 9px;" onclick="EVAMail.editContact(\'' + jsId + '\')">Modifier</button>' +
              '<button type="button" class="btn btn-secondary" style="font-size:0.73em;padding:5px 9px;color:#f87171;" onclick="EVAMail.removeContact(\'' + jsId + '\')">Supprimer</button>' +
            '</div>' +
          '</div>';
        }).join('')
      : '<div style="padding:26px;text-align:center;color:#9a9aa8;font-size:0.84em;grid-column:1/-1;background:#16161c;border:1px solid rgba(255,255,255,0.07);border-radius:12px;">' +
          (q ? 'Aucun contact ne correspond à cette recherche.' : 'Aucun contact préconfiguré. Ajoutez vos destinataires fréquents (ex : Michel) ou demandez directement à E.V.A dans le chat.') +
        '</div>';

    return '<div class="mail-contacts-panel">' +
      '<div class="mail-contact-form">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
          '<div style="font-weight:700;font-size:0.88em;color:#f3f4f8;">' + (editing ? 'Modifier le contact : ' + _esc(editing.name) : 'Ajouter un contact (Mail &amp; Drive)') + '</div>' +
          '<span style="font-size:0.72em;color:#94a3b8;">Dites par ex. à E.V.A : « Envoie un mail à Michel... »</span>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:8px;">' +
          '<input id="ctNameInput" type="text" class="form-input" placeholder="Nom * (ex: Michel)" value="' + _esc(editing ? editing.name : '') + '">' +
          '<input id="ctEmailInput" type="email" class="form-input" placeholder="E-mail * (ex: michel@exemple.com)" value="' + _esc(editing ? editing.email : '') + '">' +
          '<input id="ctPhoneInput" type="tel" class="form-input" placeholder="Téléphone (optionnel)" value="' + _esc(editing ? editing.phone : '') + '">' +
          '<input id="ctNotesInput" type="text" class="form-input" placeholder="Rôle / relation (ex: Collègue, École...)" value="' + _esc(editing ? editing.notes : '') + '">' +
        '</div>' +
        '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">' +
          (editing ? '<button type="button" class="btn btn-secondary" style="font-size:0.76em;padding:6px 12px;" onclick="EVAMail.cancelEditContact()">Annuler</button>' : '') +
          '<button type="button" class="btn btn-primary" style="font-size:0.78em;padding:7px 14px;" onclick="EVAMail.saveContact()">' + (editing ? 'Enregistrer les modifications' : '+ Enregistrer le contact') + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="mail-contact-grid">' + cardsHtml + '</div>' +
    '</div>';
  }

  function _decodeB64Url(str) {
    try {
      var s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
      while (s.length % 4) s += '=';
      var bin = atob(s);
      if (typeof TextDecoder !== 'undefined') {
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      }
      return decodeURIComponent(escape(bin));
    } catch(_) {
      try { return atob(String(str || '').replace(/-/g, '+').replace(/_/g, '/')); } catch(__) { return ''; }
    }
  }

  function _stripHtml(html) {
    return String(html || '')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function _extractMessageContent(payload) {
    var out = { html: '', text: '', inlineParts: [] };
    function walk(part) {
      if (!part) return;
      var mime = String(part.mimeType || '').toLowerCase();
      var hdrs = {};
      (part.headers || []).forEach(function(h) { hdrs[String(h.name || '').toLowerCase()] = h.value || ''; });
      var cid = (hdrs['content-id'] || '').replace(/[<>]/g, '').trim();
      if (cid && part.body && (part.body.attachmentId || part.body.data)) {
        out.inlineParts.push({
          cid: cid,
          mimeType: mime || 'image/png',
          attachmentId: part.body.attachmentId || '',
          data: part.body.data || ''
        });
      }
      if (mime === 'text/html' && part.body && part.body.data) {
        out.html += (out.html ? '\n' : '') + _decodeB64Url(part.body.data);
      } else if (mime === 'text/plain' && part.body && part.body.data) {
        out.text += (out.text ? '\n' : '') + _decodeB64Url(part.body.data);
      } else if (!mime && part.body && part.body.data && !part.parts) {
        out.text += _decodeB64Url(part.body.data);
      }
      if (Array.isArray(part.parts)) part.parts.forEach(walk);
    }
    walk(payload);
    return out;
  }

  function _sanitizeEmailHtml(rawHtml) {
    var html = String(rawHtml || '')
      .replace(/<script\b[\s\S]*?<\/script>/gi, '')
      .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, '')
      .replace(/<(iframe|object|embed|form|meta)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<(iframe|object|embed|meta)\b[^>]*\/?>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(href|src)\s*=\s*(['"])\s*javascript:[^'"]*\2/gi, '$1=$2#$2');
    /* Forcer target="_blank" et rel="noopener noreferrer" sur tous les liens */
    html = html.replace(/<a\b([^>]*)>/gi, function(m, attrs) {
      var cleaned = attrs.replace(/\btarget\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
      return '<a' + cleaned + ' target="_blank" rel="noopener noreferrer">';
    });
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank">' +
      '<style>' +
        'html,body{margin:0;padding:16px 18px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:14px;line-height:1.6;background:#ffffff;color:#18181b;word-break:break-word;overflow-wrap:anywhere;}' +
        'img{max-width:100%!important;height:auto!important;border-radius:6px;}' +
        'table{max-width:100%!important;border-collapse:collapse;}' +
        'a{color:#0284c7;text-decoration:underline;text-underline-offset:2px;}' +
        'pre,code{white-space:pre-wrap;word-break:break-all;background:#f4f4f5;padding:2px 5px;border-radius:4px;}' +
        'blockquote{margin:10px 0;padding-left:12px;border-left:3px solid #cbd5e1;color:#52525b;}' +
      '</style></head><body>' + html + '</body></html>';
  }

  function _mountMailIframe(item) {
    var frame = document.getElementById('mailHtmlFrame');
    if (!frame || !item || !item.html) return;
    frame.setAttribute('scrolling', 'no');
    frame.srcdoc = _sanitizeEmailHtml(item.html);
    var resizeFrame = function() {
      try {
        var f = document.getElementById('mailHtmlFrame');
        if (!f || f !== frame) return;
        var doc = f.contentDocument || (f.contentWindow && f.contentWindow.document);
        if (doc && doc.documentElement) {
          var h = Math.max(doc.documentElement.scrollHeight || 0, doc.body ? doc.body.scrollHeight : 0);
          f.style.height = Math.max(300, h + 32) + 'px';
        }
      } catch(_) {
        frame.style.height = '560px';
      }
    };
    frame.onload = function() {
      resizeFrame();
      setTimeout(resizeFrame, 350);
      setTimeout(resizeFrame, 1200);
    };
  }

  function _linkifyEscapedText(text) {
    return _esc(text || '').replace(/(https?:\/\/[^\s<>"']+)/g, function(url) {
      return '<a href="' + url + '" target="_blank" rel="noopener noreferrer" class="mail-text-link">' + url + '</a>';
    });
  }

  var _customMailItems = [];
  var _customDriveItems = [];
  var _customModeError = {};

  function _renderCustomConnectorView(svc, title, kind) {
    var root = document.getElementById(kind === 'mail' ? 'mailViewBody' : 'driveViewBody');
    if (!root) return;
    var st = loadState();
    var conf = st[svc] || {};
    var mode = conf.mode || 'mcp';
    var isMcp = mode === 'mcp';
    var endpoint = isMcp ? (conf.mcpUrl || '') : (conf.codemodEndpoint || '');
    var hasConfig = isMcp ? !!endpoint : !!(endpoint || conf.codemodCode);
    var items = kind === 'mail' ? _customMailItems : _customDriveItems;
    var err = _customModeError[svc] || '';

    var listHtml = '';
    if (!hasConfig) {
      listHtml = '<div class="mail-onboard-card" style="margin-top:8px;">' +
        '<div style="font-size:1em;font-weight:700;color:#f4f4f8;margin-bottom:6px;">Configurez votre connecteur ' + (isMcp ? 'MCP' : 'Code Mode') + '</div>' +
        '<p style="font-size:0.84em;color:#9a9aa8;line-height:1.6;margin-bottom:14px;">' + _esc(title) + ' est réglé sur <strong>' + (isMcp ? 'MCP' : 'Code Mode') + '</strong>. Ajoutez l\'URL du serveur' + (isMcp ? ' MCP JSON-RPC et l\'outil par défaut' : ' ou le script Code Mode') + ' dans vos paramètres connecteurs.</p>' +
        '<button type="button" class="btn btn-primary" onclick="openSettings(\'connectors\')">Configurer ' + (isMcp ? 'MCP' : 'Code Mode') + '</button>' +
      '</div>';
    } else if (err) {
      listHtml = '<div class="mail-onboard-card" style="margin-top:8px;">' +
        '<div style="font-size:0.95em;font-weight:700;color:#f87171;margin-bottom:6px;">Erreur connecteur : ' + _esc(err) + '</div>' +
        '<button type="button" class="btn btn-secondary" onclick="openSettings(\'connectors\')">Vérifier la configuration</button>' +
      '</div>';
    } else if (items.length) {
      listHtml = '<div class="drive-grid">' + items.map(function(it) {
        return '<div class="drive-file-card">' +
          '<div class="drive-file-badge">' + _esc(it.tag || (isMcp ? 'MCP' : 'Code')) + '</div>' +
          '<div style="min-width:0;flex:1;">' +
            '<div class="drive-file-name">' + _esc(it.title || 'Résultat') + '</div>' +
            '<div class="drive-file-meta">' + _esc(it.sub || '') + '</div>' +
          '</div>' +
        '</div>';
      }).join('') + '</div>';
    } else {
      listHtml = '<div style="padding:28px;text-align:center;color:#9a9aa8;font-size:0.84em;background:#18181c;border:1px solid rgba(255,255,255,0.08);border-radius:14px;">Connecteur prêt — cliquez sur <strong>Exécuter / Synchroniser</strong> ou tapez une requête ci-dessus.</div>';
    }

    root.innerHTML =
      '<div class="mail-shell">' +
        '<div class="gws-mode-banner">' +
          '<span class="gws-mode-pill ' + (isMcp ? 'mcp' : 'codemod') + '">' + (isMcp ? 'MCP' : 'Code Mode') + '</span>' +
          '<div style="min-width:0;flex:1;">' +
            '<div style="font-weight:600;font-size:0.85em;color:#f3f4f8;">' + _esc(title) + ' — Mode ' + (isMcp ? 'MCP' : 'Code Mode') + '</div>' +
            '<div style="font-size:0.74em;color:#9a9aa8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _esc(endpoint || (conf.codemodCode ? 'Script Code Mode local' : 'Non configuré')) + '</div>' +
          '</div>' +
          '<button type="button" class="btn btn-secondary" style="font-size:0.76em;padding:6px 12px;" onclick="openSettings(\'connectors\')">Configurer</button>' +
        '</div>' +
        (hasConfig ? (
          '<div class="mail-toolbar">' +
            '<input type="search" id="customQueryInput_' + kind + '" class="mail-search" placeholder="Requête ' + (isMcp ? 'MCP' : 'Code Mode') + '..." onkeydown="if(event.key===\'Enter\')EVAConnectors.runCustomSectionQuery(\'' + svc + '\',\'' + kind + '\',this.value)">' +
            '<button type="button" class="btn btn-primary" style="font-size:0.78em;padding:7px 14px;" onclick="EVAConnectors.runCustomSectionQuery(\'' + svc + '\',\'' + kind + '\',(document.getElementById(\'customQueryInput_' + kind + '\')||{}).value||\'\')">Exécuter</button>' +
          '</div>'
        ) : '') +
        listHtml +
      '</div>';
  }

  async function runCustomSectionQuery(svc, kind, queryText) {
    var st = loadState();
    var conf = st[svc] || {};
    _customModeError[svc] = '';
    try {
      var raw = null;
      if (conf.mode === 'mcp') {
        raw = await mcpRpcCall(conf.mcpUrl, 'tools/call', { name: conf.mcpTool || (svc + '_list'), arguments: { query: queryText || '' } }, conf.mcpAuth);
      } else {
        if (conf.codemodCode) {
          var fn = new Function('args', 'return (async function(){ ' + conf.codemodCode + ' })()');
          raw = await fn({ query: queryText || '' });
        } else if (conf.codemodEndpoint) {
          var r = await fetch(conf.codemodEndpoint, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ service: svc, query: queryText || '' })
          });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          raw = await r.json().catch(function() { return r.text(); });
        }
      }
      var list = Array.isArray(raw) ? raw : (raw && (raw.items || raw.emails || raw.files || raw.events || raw.results)) || (raw ? [raw] : []);
      var normalized = list.slice(0, 20).map(function(x) {
        if (typeof x === 'string') return { title: x, sub: '' };
        return {
          tag: conf.mode === 'mcp' ? 'MCP' : 'Code',
          title: x.subject || x.title || x.name || JSON.stringify(x).slice(0, 80),
          sub: x.from || x.modifiedTime || x.date || x.snippet || ''
        };
      });
      if (kind === 'mail') { _customMailItems = normalized; _renderCustomConnectorView('gmail', 'Mails', 'mail'); }
      else { _customDriveItems = normalized; _renderCustomConnectorView('gdrive', 'Drive', 'drive'); }
    } catch(e) {
      _customModeError[svc] = e.message || 'Erreur';
      _renderCustomConnectorView(svc, kind === 'mail' ? 'Mails' : 'Drive', kind);
    }
  }

  function _mailProviderBarHtml() {
    var activeToks = getActiveTokensForSection('gmail');
    if (_mailAccountFilter !== 'all' && !activeToks.some(function(t) { return String(t.email || '').toLowerCase() === String(_mailAccountFilter).toLowerCase(); })) {
      _mailAccountFilter = 'all';
    }
    var gmailActive = _mailProvider !== 'astral';
    var aSum = (w.EVAAstral && typeof w.EVAAstral.getAstralIdentitySummary === 'function')
      ? w.EVAAstral.getAstralIdentitySummary() : null;
    var aBadge = (aSum && aSum.gradeLevel >= 4) ? ' · L' + aSum.gradeLevel : '';
    var html = '<div class="mail-switcher-group">';
    html += '<button type="button" class="mail-acc-pill' + (gmailActive && _mailAccountFilter === 'all' ? ' active' : '') + '" onclick="EVAMail.selectUnifiedAccount(\'gmail\',\'all\')"><span class="mail-acc-dot"></span>Toutes les boîtes' + (activeToks.length > 1 ? ' (' + activeToks.length + ')' : '') + '</button>';
    activeToks.forEach(function(t) {
      var isAct = gmailActive && String(_mailAccountFilter).toLowerCase() === String(t.email || '').toLowerCase();
      html += '<button type="button" class="mail-acc-pill' + (isAct ? ' active' : '') + '" onclick="EVAMail.selectUnifiedAccount(\'gmail\',\'' + _esc(t.email).replace(/'/g, "\\'") + '\')"><span class="mail-acc-dot"></span>' + _esc(t.email) + '</button>';
    });
    html += '<button type="button" class="mail-acc-pill is-astral' + (!gmailActive ? ' active' : '') + '" onclick="EVAMail.setProvider(\'astral\')"><span class="mail-acc-dot astral"></span>Astral Mail' + _esc(aBadge) + '</button>';
    if (_mailSyncing) html += '<span class="mail-sync-chip">Sync…</span>';
    html += '</div>';
    return html;
  }

  var _GM_ICONS = {
    compose: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    inbox: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>',
    unread: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
    starred: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
    sent: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>',
    drafts: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>',
    spam: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>',
    clients: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    contacts: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    search: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>',
    back: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
    reply: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/></svg>',
    spark: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>',
    readOpen: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21.2 8.4c.5.38.8.97.8 1.6v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 .8-1.6l8-6a2 2 0 0 1 2.4 0l8 6Z"/><path d="m22 10-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 10"/></svg>'
  };

  function _gmSidebarHtml(isAstral) {
    var contactsCount = isAstral ? _astralMailContacts.length : getContacts().length;
    var activeFilter = isAstral ? _astralMailFilter : _mailFilter;
    var unreadCount = 0;
    if (Array.isArray(_mailItems)) {
      unreadCount = _mailItems.filter(function(m) {
        return m && (m.isUnread === true || (Array.isArray(m.labelIds) && m.labelIds.indexOf('UNREAD') !== -1));
      }).length;
    }
    var folders = isAstral
      ? [
          ['inbox', 'Boîte de réception', _GM_ICONS.inbox, unreadCount],
          ['clients', 'Clients', _GM_ICONS.clients, 0],
          ['sent', 'Envoyés', _GM_ICONS.sent, 0],
          ['spam', 'Spam', _GM_ICONS.spam, 0],
          ['trash', 'Corbeille', _GM_ICONS.trash, 0]
        ]
      : [
          ['inbox', 'Boîte de réception', _GM_ICONS.inbox, activeFilter === 'inbox' ? unreadCount : 0],
          ['unread', 'Non lus', _GM_ICONS.unread, activeFilter === 'unread' ? unreadCount : 0],
          ['starred', 'Messages suivis', _GM_ICONS.starred, 0],
          ['sent', 'Envoyés', _GM_ICONS.sent, 0],
          ['drafts', 'Brouillons', _GM_ICONS.drafts, 0],
          ['spam', 'Spam', _GM_ICONS.spam, 0],
          ['trash', 'Corbeille', _GM_ICONS.trash, 0]
        ];
    var composeArg = isAstral ? '{provider:\'astral\'}' : '';
    return '<aside class="gm-sidebar' + (isAstral ? ' is-astral' : '') + '">' +
      '<button type="button" class="gm-compose-btn" onclick="EVAMail.openCompose(' + composeArg + ')">' +
        _GM_ICONS.compose + '<span>Nouveau message</span>' +
      '</button>' +
      '<nav class="gm-nav">' +
        folders.map(function(f) {
          var isAct = activeFilter === f[0] ? ' active' : '';
          var badge = f[3] > 0 ? '<span class="gm-nav-count">' + f[3] + '</span>' : '';
          return '<button type="button" class="gm-nav-item' + isAct + '" onclick="EVAMail.setFilter(\'' + f[0] + '\')">' +
            '<span class="gm-nav-ic">' + f[2] + '</span>' +
            '<span class="gm-nav-lbl">' + _esc(f[1]) + '</span>' + badge +
          '</button>';
        }).join('') +
        '<div class="gm-nav-sep"></div>' +
        '<button type="button" class="gm-nav-item' + (activeFilter === 'contacts' ? ' active' : '') + '" onclick="EVAMail.setFilter(\'contacts\')">' +
          '<span class="gm-nav-ic">' + _GM_ICONS.contacts + '</span>' +
          '<span class="gm-nav-lbl">Contacts</span>' +
          (contactsCount > 0 ? '<span class="gm-nav-count">' + contactsCount + '</span>' : '') +
        '</button>' +
      '</nav>' +
    '</aside>';
  }

  function _gmTopBarHtml(isAstral) {
    var activeFilter = isAstral ? _astralMailFilter : _mailFilter;
    var ph = activeFilter === 'contacts' ? 'Rechercher un contact...' : 'Rechercher dans les messages...';
    return '<div class="mail-top-bar gm-topbar">' +
      '<div class="gm-search-wrap">' +
        '<span class="gm-search-ic">' + _GM_ICONS.search + '</span>' +
        '<input type="search" id="mailSearchInput" class="gm-search-input" placeholder="' + ph + '" value="' + _esc(_mailQuery) + '" onkeydown="if(event.key===\'Enter\')EVAMail.search(this.value)">' +
        (_mailQuery ? '<button type="button" class="gm-search-clear" title="Effacer" onclick="EVAMail.search(\'\')">✕</button>' : '') +
      '</div>' +
      _mailProviderBarHtml() +
    '</div>';
  }

  function _gmListBarHtml(shownItems, isAstral) {
    var list = Array.isArray(shownItems) ? shownItems : [];
    var allSel = list.length > 0 && list.every(function(m) { return _mailSelectedIds.has(m.id); });
    var count = _mailSelectedIds.size;
    return '<div class="gm-list-bar">' +
      '<div class="gm-list-bar-left">' +
        '<label class="gm-check-wrap" title="Tout sélectionner">' +
          '<input type="checkbox" class="mail-row-check"' + (allSel ? ' checked' : '') + ' onchange="EVAMail.toggleSelectAll()">' +
        '</label>' +
        '<button type="button" class="gm-icon-btn" title="Actualiser" onclick="EVAMail.load(true)">' + _GM_ICONS.refresh + '</button>' +
        (count
          ? '<span class="gm-sel-count">' + count + ' sélectionné' + (count > 1 ? 's' : '') + '</span>' +
            '<div class="mail-bulk-btns">' +
              (!isAstral ? '<button type="button" class="mail-bulk-btn" onclick="EVAMail.bulkAction(\'read\')">Lu</button>' : '') +
              (!isAstral ? '<button type="button" class="mail-bulk-btn" onclick="EVAMail.bulkAction(\'unread\')">Non lu</button>' : '') +
              ((!isAstral || _astralMailFilter !== 'sent') ? '<button type="button" class="mail-bulk-btn" onclick="EVAMail.bulkAction(\'star\')">Suivre</button>' : '') +
              '<button type="button" class="mail-bulk-btn danger" onclick="EVAMail.bulkAction(\'trash\')">Corbeille</button>' +
            '</div>'
          : '') +
      '</div>' +
      '<div class="gm-list-bar-right">' +
        (list.length ? '<span>1–' + list.length + ' sur ' + list.length + '</span>' : '<span>0 message</span>') +
      '</div>' +
    '</div>';
  }

  function _gmRowHtml(m, isAstral) {
    var labels = Array.isArray(m.labelIds) ? m.labelIds : [];
    var isUnread = isAstral ? (m.isUnread === true) : ((m.isUnread === true) || (labels.indexOf('UNREAD') !== -1));
    var isStarred = isAstral ? (m.isStarred === true) : ((m.isStarred === true) || (labels.indexOf('STARRED') !== -1));
    var isUrgent = _isPriorityMail(m);
    var isSel = _mailSelectedIds.has(m.id);
    var rowCls = 'gm-row' + (isUnread ? ' is-unread' : ' is-read') + (isSel ? ' is-selected' : '');
    var whoRaw = (isAstral && _astralMailFilter === 'sent') ? (m.to || '?') : (m.from || '?');
    var senderClean = String(whoRaw).replace(/<[^>]+>/g, '').replace(/"/g, '').trim() || whoRaw;
    var mid = _esc(m.id);
    var showStar = !isAstral || _astralMailFilter !== 'sent';
    return '<div class="' + rowCls + '" onclick="EVAMail.openMsg(\'' + mid + '\')">' +
      '<div class="gm-row-ctrl" onclick="event.stopPropagation()">' +
        '<input type="checkbox" class="mail-row-check"' + (isSel ? ' checked' : '') + ' onchange="EVAMail.toggleSelect(\'' + mid + '\')">' +
        (showStar
          ? '<button type="button" class="gm-star-btn' + (isStarred ? ' starred' : '') + '" title="' + (isStarred ? 'Retirer le suivi' : 'Suivre') + '" onclick="EVAMail.toggleStar(\'' + mid + '\')">' + (isStarred ? '★' : '☆') + '</button>'
          : '<span class="gm-star-spacer"></span>') +
      '</div>' +
      _senderAvatarHtml(whoRaw, isUnread, isAstral) +
      '<div class="gm-row-sender">' +
        _esc(senderClean) +
      '</div>' +
      '<div class="gm-row-content">' +
        (isUrgent ? '<span class="mail-prio-pill">Prioritaire</span>' : '') +
        '<span class="gm-row-subj">' + _esc(m.subject || '(Sans objet)') + '</span>' +
        (m.snippet ? '<span class="gm-row-dash"> — </span><span class="gm-row-snip">' + _esc(m.snippet) + '</span>' : '') +
      '</div>' +
      '<div class="gm-row-tail">' +
        '<span class="gm-row-date">' + _esc(_fmtMailDate(m.date)) + '</span>' +
        '<div class="gm-row-actions" onclick="event.stopPropagation()">' +
          (!isAstral ? '<button type="button" class="gm-icon-btn sm" title="' + (isUnread ? 'Marquer lu' : 'Marquer non lu') + '" onclick="EVAMail.toggleRead(\'' + mid + '\',' + (!isUnread) + ')">' + _GM_ICONS.readOpen + '</button>' : '') +
          '<button type="button" class="gm-icon-btn sm danger" title="Mettre à la corbeille" onclick="EVAMail.trashMsg(\'' + mid + '\')">' + _GM_ICONS.trash + '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function _astralMailToolbarHtml() {
    return _gmTopBarHtml(true);
  }

  function _renderAstralMailView(root) {
    if (_astralMailError) {
      var ae = _astralMailError;
      var needsSync = ae.needsAstralAuth || ae.code === 'ASTRAL_MAIL_REAUTH_REQUIRED';
      root.innerHTML =
        '<div class="mail-shell">' +
          _astralMailToolbarHtml() +
          '<div class="mail-onboard-card" style="border-color:rgba(167,139,250,0.3);">' +
            '<div style="font-size:1.02em;font-weight:700;color:#ddd6fe;margin-bottom:6px;">' + (needsSync ? 'Synchronisation Astral Connect requise' : 'Accès Astral Mail indisponible') + '</div>' +
            '<p style="font-size:0.84em;color:#b4b4c6;line-height:1.6;margin-bottom:14px;">' + _esc(ae.message || 'Impossible de joindre Astral Mail.') + '</p>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
              (needsSync && w.EVAAstral
                ? '<button type="button" class="btn btn-primary" onclick="EVAAstral.loginWithAstralConnect({mode:\'link\'})">Synchroniser Astral Connect</button>'
                : '') +
              '<button type="button" class="btn btn-secondary" onclick="EVAMail.load()">Réessayer</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      return;
    }

    var hasEvaId = _astralMailIdentities.some(function(x) {
      return String(x.id || '').toLowerCase() === 'eva' || String(x.email || '').toLowerCase() === 'eva@astraltechnologie.fr';
    });
    var aSum = (w.EVAAstral && typeof w.EVAAstral.getAstralIdentitySummary === 'function')
      ? w.EVAAstral.getAstralIdentitySummary() : null;
    var setupBanner = (!hasEvaId && aSum && aSum.gradeLevel >= 5)
      ? '<div style="margin-bottom:10px;padding:10px 14px;border-radius:12px;background:rgba(167,139,250,0.08);border:1px solid rgba(167,139,250,0.28);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">' +
          '<span style="font-size:0.8em;color:#ddd6fe;">L\'expéditeur officiel <strong>E.V.A (eva@astraltechnologie.fr)</strong> n\'est pas encore enregistré sur Astral Hub.</span>' +
          '<button type="button" class="btn btn-primary" style="font-size:0.74em;padding:5px 11px;" onclick="EVAMail.setupEvaIdentity()">Configurer eva@astraltechnologie.fr</button>' +
        '</div>'
      : '';

    if (_astralMailFilter === 'contacts') {
      var qC = _normStr(_mailQuery);
      var filteredC = qC
        ? _astralMailContacts.filter(function(c) {
            return _normStr(c.name || '').indexOf(qC) !== -1 || String(c.email || '').toLowerCase().indexOf(qC) !== -1;
          })
        : _astralMailContacts;
      var ctHtml = filteredC.length
        ? filteredC.map(function(c) {
            var je = _esc(c.email || '').replace(/'/g, "\\'");
            var ji = _esc(c.id || '').replace(/'/g, "\\'");
            return '<div class="mail-contact-card">' +
              '<div class="mail-contact-top">' +
                _avatarCircleHtml({ name: c.name, email: c.email }, 'sm') +
                '<div style="min-width:0;flex:1;"><div class="gws-avatar-name">' + _esc(c.name) + '</div><div class="gws-avatar-email">' + _esc(c.email) + '</div></div>' +
                (c.tag ? '<span style="font-size:0.65em;padding:2px 7px;border-radius:999px;background:rgba(167,139,250,0.14);color:#c4b5fd;">' + _esc(c.tag) + '</span>' : '') +
              '</div>' +
              (c.note ? '<div style="font-size:0.74em;color:#94a3b8;">' + _esc(c.note) + '</div>' : '') +
              '<div class="mail-contact-actions">' +
                '<button type="button" class="btn btn-primary" style="font-size:0.73em;padding:5px 10px;" onclick="EVAMail.openCompose({provider:\'astral\',to:\'' + je + '\'})">Écrire</button>' +
                '<button type="button" class="btn btn-secondary" style="font-size:0.73em;padding:5px 9px;color:#f87171;" onclick="EVAMail.removeAstralContact(\'' + ji + '\')">Supprimer</button>' +
              '</div>' +
            '</div>';
          }).join('')
        : '<div style="padding:26px;text-align:center;color:#9a9aa8;font-size:0.84em;grid-column:1/-1;">Aucun contact Astral Mail trouvé.</div>';
      root.innerHTML =
        '<div class="mail-shell gm-app">' +
          _gmTopBarHtml(true) +
          setupBanner +
          '<div class="gm-body">' +
            _gmSidebarHtml(true) +
            '<div class="gm-main gm-main-pad">' +
              '<div class="mail-contacts-panel">' +
                '<div class="mail-contact-form">' +
                  '<div style="font-weight:700;font-size:0.86em;color:#f3f4f8;margin-bottom:8px;">Ajouter un contact Astral Hub</div>' +
                  '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-bottom:8px;">' +
                    '<input id="amCtName" class="form-input" placeholder="Nom">' +
                    '<input id="amCtEmail" class="form-input" placeholder="email@exemple.com">' +
                    '<input id="amCtNote" class="form-input" placeholder="Note / contexte">' +
                  '</div>' +
                  '<button type="button" class="btn btn-primary" style="font-size:0.78em;padding:7px 14px;" onclick="EVAMail.saveAstralContact()">+ Enregistrer sur Astral Hub</button>' +
                '</div>' +
                '<div class="mail-contacts-grid">' + ctHtml + '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>';
      return;
    }

    var q = _normStr(_mailQuery);
    var shown = q
      ? _mailItems.filter(function(m) {
          return _normStr(m.from || '').indexOf(q) !== -1 ||
                 _normStr(m.subject || '').indexOf(q) !== -1 ||
                 _normStr(m.snippet || '').indexOf(q) !== -1;
        })
      : _mailItems;

    var mainHtml = '';
    if (_mailSelected) {
      var aiBoxHtml = '';
      if (_mailSelected._aiSummaryState) {
        var aiSt = _mailSelected._aiSummaryState;
        aiBoxHtml = '<div id="mailAiSummaryBox" class="mail-ai-card">' +
          '<div class="mail-ai-head"><span class="mail-ai-pulse"></span><span>Agent Mail E.V.A</span></div>' +
          '<div class="mail-ai-body">' + (aiSt.loading ? 'Analyse en cours...' : _linkifyEscapedText(aiSt.text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>')) + '</div>' +
        '</div>';
      }
      var bodyHtml = _mailSelected.html
        ? '<div class="mail-iframe-wrap gm-iframe-wrap"><iframe id="mailHtmlFrame" class="mail-html-frame" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" title="Contenu du message"></iframe></div>'
        : '<div class="mail-reader-body gm-reader-body">' + _linkifyEscapedText(_mailSelected.body || _mailSelected.snippet || '(Contenu vide)') + '</div>';
      var replyAddr = _esc(String(_mailSelected.from || '').match(/[^\s<>]+@[^\s<>]+/) ? String(_mailSelected.from || '').match(/[^\s<>]+@[^\s<>]+/)[0] : '').replace(/'/g, "\\'");
      var replySubj = _esc(_mailSelected.subject || '').replace(/'/g, "\\'");
      var senderLabel = _astralMailFilter === 'sent' ? (_mailSelected.to || '') : (_mailSelected.from || '');
      mainHtml =
        '<div class="gm-reader-bar">' +
          '<div class="gm-list-bar-left">' +
            '<button type="button" class="gm-back-btn" onclick="EVAMail.backToList()">' + _GM_ICONS.back + '<span>Retour</span></button>' +
            '<button type="button" class="gm-icon-btn danger" title="Supprimer" onclick="EVAMail.trashMsg(\'' + _esc(_mailSelected.id) + '\')">' + _GM_ICONS.trash + '</button>' +
          '</div>' +
          '<div class="gm-list-bar-right">' +
            '<button type="button" class="gm-ai-pill" onclick="EVAMail.askEvaSummarize()">' + _GM_ICONS.spark + '<span>Résumer avec E.V.A</span></button>' +
          '</div>' +
        '</div>' +
        '<div class="gm-reader-wrap">' +
          '<h2 class="gm-reader-subj">' + _esc(_mailSelected.subject || '(Sans objet)') + '</h2>' +
          '<div class="gm-reader-sender">' +
            _senderAvatarHtml(senderLabel, false, true) +
            '<div class="gm-reader-sender-info">' +
              '<div class="gm-reader-from">' + _esc(senderLabel) + '</div>' +
              '<div class="gm-reader-submeta">' + _esc(_fmtMailDate(_mailSelected.date)) + (_mailSelected.template ? ' · ' + _esc(_mailSelected.template) : '') + '</div>' +
            '</div>' +
            (_astralMailFilter !== 'sent' ? '<button type="button" class="gm-reply-btn" onclick="EVAMail.openCompose({provider:\'astral\',to:\'' + replyAddr + '\',subject:\'Re: ' + replySubj + '\',template:\'support_reply\'})">' + _GM_ICONS.reply + '<span>Répondre</span></button>' : '') +
          '</div>' +
          aiBoxHtml +
          bodyHtml +
          (_astralMailFilter !== 'sent' ? '<div class="gm-reader-foot"><button type="button" class="gm-reply-btn lg" onclick="EVAMail.openCompose({provider:\'astral\',to:\'' + replyAddr + '\',subject:\'Re: ' + replySubj + '\',template:\'support_reply\'})">' + _GM_ICONS.reply + '<span>Répondre</span></button></div>' : '') +
        '</div>';
    } else {
      var listHtml = shown.length
        ? shown.map(function(m) { return _gmRowHtml(m, true); }).join('')
        : '<div class="gm-empty">Aucun e-mail dans ce dossier.</div>';
      mainHtml = _gmListBarHtml(shown, true) + '<div class="gm-rows' + (_mailSelectedIds.size > 0 ? ' has-bulk-sel' : '') + '">' + listHtml + '</div>';
    }

    root.innerHTML =
      '<div class="mail-shell gm-app">' +
        _gmTopBarHtml(true) +
        setupBanner +
        '<div class="gm-body">' +
          _gmSidebarHtml(true) +
          '<div class="gm-main">' + mainHtml + '</div>' +
        '</div>' +
      '</div>';

    if (_mailSelected && _mailSelected.html) {
      _mountMailIframe(_mailSelected);
    }
  }

  function _mailToolbarHtml() {
    return _gmTopBarHtml(false);
  }

  function _renderMailView() {
    mountHeaderAvatarSwitcher('gmail', 'viewMail', 'EVAMail.load()');
    var root = document.getElementById('mailViewBody');
    if (!root) return;
    if (_mailProvider === 'astral') {
      _renderAstralMailView(root);
      return;
    }
    var st = loadState();
    var mailMode = (st.gmail && st.gmail.mode) || 'native';
    if (mailMode === 'off') {
      root.innerHTML =
        '<div class="mail-onboard-card">' +
          '<div style="font-size:1em;font-weight:700;color:#fca5a5;margin-bottom:6px;">Gmail est actuellement désactivé</div>' +
          '<p style="font-size:0.84em;color:#9a9aa8;line-height:1.6;margin-bottom:14px;">Réactivez Gmail dans vos paramètres Connecteurs pour le réafficher.</p>' +
          '<button type="button" class="btn btn-primary" onclick="EVAConnectors.setServiceMode(\'gmail\',\'native\').then(function(){EVAMail.load()})">Réactiver Gmail (Natif)</button>' +
        '</div>';
      return;
    }
    if (mailMode === 'mcp' || mailMode === 'codemod') {
      _renderCustomConnectorView('gmail', 'Mails', 'mail');
      return;
    }

    if (_mailFilter === 'contacts') {
      root.innerHTML =
        '<div class="mail-shell gm-app">' +
          _gmTopBarHtml(false) +
          '<div class="gm-body">' +
            _gmSidebarHtml(false) +
            '<div class="gm-main gm-main-pad">' + _renderContactsPanelHtml() + '</div>' +
          '</div>' +
        '</div>';
      return;
    }

    var allAccs = getAllAccountsForSection('gmail');
    var activeToks = getActiveTokensForSection('gmail');

    if (!allAccs.length) {
      root.innerHTML =
        '<div class="mail-shell">' +
          _mailToolbarHtml() +
          '<div class="mail-onboard-card">' +
            '<div style="width:40px;height:40px;border-radius:10px;background:rgba(0,212,255,0.1);color:#00d4ff;display:flex;align-items:center;justify-content:center;margin-bottom:12px;">' + _CONN_SVG.gmail + '</div>' +
            '<div style="font-size:1.05em;font-weight:700;color:#f4f4f8;margin-bottom:6px;">Connectez Google Workspace à E.V.A</div>' +
            '<p style="font-size:0.84em;color:#9a9aa8;line-height:1.6;margin-bottom:14px;">Une seule connexion synchronise Gmail, Google Agenda et Google Drive ensemble.</p>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
              '<button type="button" class="btn btn-primary" onclick="EVAMail.connect()">Connecter Google (Gmail, Agenda &amp; Drive)</button>' +
              '<button type="button" class="btn btn-secondary" onclick="EVAConnectors.connectGoogleWorkspace({secondary:true}).then(function(){EVAMail.load()})">+ Compte secondaire</button>' +
            '</div>' +
            '<div class="gws-unverified-tip">En cas d\'alerte Google « application non vérifiée », cliquez sur <strong>Paramètres avancés → Accéder</strong> et cochez toutes les cases.</div>' +
          '</div>' +
        '</div>';
      return;
    }

    if (!activeToks.length) {
      var anyEnabled = allAccs.some(function(a) { return a.enabled; });
      var prefAcc = allAccs.find(function(a) { return a.enabled && a.reauthRequired; }) || allAccs.find(function(a) { return a.isPrimary; }) || allAccs[0];
      root.innerHTML =
        '<div class="mail-shell">' +
          _mailToolbarHtml() +
          '<div class="mail-onboard-card">' +
            '<div style="font-size:1.02em;font-weight:700;color:#f4f4f8;margin-bottom:6px;">' + (anyEnabled ? 'Reconnexion Google requise' : 'Aucun compte mail activé') + '</div>' +
            '<p style="font-size:0.84em;color:#9a9aa8;line-height:1.6;margin-bottom:12px;">' + (anyEnabled ? 'Utilisez le menu profil Google en haut à droite ou cliquez ci-dessous pour autoriser Gmail avec renouvellement automatique.' : 'Activez au moins une adresse e-mail depuis l\'avatar Google en haut à droite.') + '</p>' +
            (anyEnabled && prefAcc
              ? '<button type="button" class="btn btn-primary" onclick="EVAConnectors.connectGoogleWorkspace({accountId:\'' + _esc(prefAcc.accountId || '') + '\',loginHint:\'' + _esc(prefAcc.email || '') + '\',isPrimary:' + (!!prefAcc.isPrimary) + ',secondary:' + (!prefAcc.isPrimary) + ',forceConsent:true}).then(function(ok){if(ok)EVAMail.load()})">Reconnecter ' + _esc(prefAcc.email || 'Google') + '</button>'
              : '') +
          '</div>' +
        '</div>';
      return;
    }

    if (_mailLastError) {
      var err = _mailLastError;
      var isReauth = err.code === 'GOOGLE_REAUTH_REQUIRED';
      var isScope = err.code === 'GOOGLE_SCOPE_MISSING' || /scope|insufficient|permission/i.test((err.reason || '') + ' ' + (err.detail || ''));
      var isTransient = err.code === 'GOOGLE_QUOTA_EXCEEDED' || err.code === 'GOOGLE_NETWORK_ERROR';
      var isApiOff = /not been used|disabled|accessNotConfigured/i.test((err.reason || '') + ' ' + (err.detail || ''));
      var firstTok = activeToks[0];
      root.innerHTML =
        '<div class="mail-shell">' +
          _mailToolbarHtml() +
          '<div class="mail-onboard-card">' +
            '<div style="font-size:1em;font-weight:700;color:#f87171;margin-bottom:6px;">Accès Gmail indisponible' + (err.status ? ' (HTTP ' + _esc(err.status) + ')' : '') + '</div>' +
            '<div style="font-size:0.82em;color:#d4d4dc;line-height:1.55;margin-bottom:12px;">' +
              (isApiOff
                ? 'Le service Gmail n\'est pas encore actif pour cette application.'
                : isScope
                  ? 'La permission Gmail n\'a pas été cochée lors de la connexion Google de <strong>' + _esc(firstTok.email) + '</strong>.'
                  : isReauth
                    ? 'L\'accès Google de <strong>' + _esc(firstTok.email) + '</strong> a été révoqué ou expiré.'
                    : _esc(err.detail || 'Erreur de connexion Gmail.')) +
            '</div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
              (isTransient
                ? '<button type="button" class="btn btn-primary" onclick="EVAMail.load()">Réessayer</button>'
                : '<button type="button" class="btn btn-primary" onclick="EVAConnectors.connectGoogleWorkspace({accountId:\'' + _esc(firstTok.accountId || '') + '\',loginHint:\'' + _esc(firstTok.email || '') + '\',isPrimary:' + (!!firstTok.isPrimary) + ',secondary:' + (!firstTok.isPrimary) + ',forceConsent:true}).then(function(ok){if(ok)EVAMail.load()})">' + (isReauth ? 'Reconnecter' : 'Ré-autoriser') + '</button>') +
            '</div>' +
          '</div>' +
        '</div>';
      return;
    }

    var mainHtml = '';
    if (_mailSelected) {
      var aiBoxHtml = '';
      if (_mailSelected._aiSummaryState) {
        var aiSt = _mailSelected._aiSummaryState;
        aiBoxHtml = '<div id="mailAiSummaryBox" class="mail-ai-card">' +
          '<div class="mail-ai-head">' +
            '<span class="mail-ai-pulse"></span>' +
            '<span>Agent Mail E.V.A</span>' +
            (aiSt.done ? '<button type="button" class="btn btn-secondary" style="margin-left:auto;font-size:0.72em;padding:3px 9px;" onclick="EVAMail.sendSummaryToChat()">Ouvrir dans le Chat</button>' : '') +
          '</div>' +
          '<div class="mail-ai-body">' + (aiSt.loading ? '<div class="mail-ai-skeleton"><span></span><span></span><span></span></div>Analyse de l\'e-mail en cours...' : _linkifyEscapedText(aiSt.text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>')) + '</div>' +
        '</div>';
      }

      var bodyHtml = '';
      if (_mailSelected.loadingBody) {
        bodyHtml = '<div class="gm-reader-loading"><span class="gm-dot-loader"></span>Chargement du message...</div>';
      } else if (_mailSelected.html) {
        bodyHtml = '<div class="mail-iframe-wrap gm-iframe-wrap"><iframe id="mailHtmlFrame" class="mail-html-frame" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" title="Contenu du message"></iframe></div>';
      } else {
        bodyHtml = '<div class="mail-reader-body gm-reader-body">' + _linkifyEscapedText(_mailSelected.body || _mailSelected.snippet || '(Contenu vide)') + '</div>';
      }

      var isSelStarred = (_mailSelected.isStarred || (Array.isArray(_mailSelected.labelIds) && _mailSelected.labelIds.indexOf('STARRED') !== -1));
      var selId = _esc(_mailSelected.id);
      mainHtml =
        '<div class="gm-reader-bar">' +
          '<div class="gm-list-bar-left">' +
            '<button type="button" class="gm-back-btn" onclick="EVAMail.backToList()">' + _GM_ICONS.back + '<span>Retour</span></button>' +
            '<button type="button" class="gm-icon-btn" title="Marquer non lu" onclick="EVAMail.toggleRead(\'' + selId + '\', true)">' + _GM_ICONS.unread + '</button>' +
            '<button type="button" class="gm-star-btn' + (isSelStarred ? ' starred' : '') + '" title="' + (isSelStarred ? 'Retirer le suivi' : 'Suivre') + '" onclick="EVAMail.toggleStar(\'' + selId + '\')">' + (isSelStarred ? '★' : '☆') + '</button>' +
            '<button type="button" class="gm-icon-btn danger" title="Mettre à la corbeille" onclick="EVAMail.trashMsg(\'' + selId + '\')">' + _GM_ICONS.trash + '</button>' +
          '</div>' +
          '<div class="gm-list-bar-right">' +
            '<button type="button" class="gm-ai-pill" onclick="EVAMail.askEvaSummarize()">' + _GM_ICONS.spark + '<span>Résumer avec E.V.A</span></button>' +
          '</div>' +
        '</div>' +
        '<div class="gm-reader-wrap">' +
          '<div class="gm-reader-head-line">' +
            '<h2 class="gm-reader-subj">' + _esc(_mailSelected.subject || '(Sans objet)') + '</h2>' +
            (_mailSelected.accountEmail ? '<span class="gm-account-chip">' + _esc(_mailSelected.accountEmail) + '</span>' : '') +
          '</div>' +
          '<div class="gm-reader-sender">' +
            _senderAvatarHtml(_mailSelected.from, false, false) +
            '<div class="gm-reader-sender-info">' +
              '<div class="gm-reader-from">' + _esc(_mailSelected.from || '?') + '</div>' +
              '<div class="gm-reader-submeta">' + _esc(_fmtMailDate(_mailSelected.date)) + (_mailSelected.accountEmail ? ' · à ' + _esc(_mailSelected.accountEmail) : '') + '</div>' +
            '</div>' +
            '<button type="button" class="gm-reply-btn" onclick="EVAMail.askEvaReply()">' + _GM_ICONS.reply + '<span>Répondre</span></button>' +
          '</div>' +
          aiBoxHtml +
          bodyHtml +
          '<div class="gm-reader-foot">' +
            '<button type="button" class="gm-reply-btn lg" onclick="EVAMail.askEvaReply()">' + _GM_ICONS.reply + '<span>Répondre</span></button>' +
          '</div>' +
        '</div>';
    } else {
      var listHtml = _mailItems.length
        ? _mailItems.map(function(m) { return _gmRowHtml(m, false); }).join('')
        : '<div class="gm-empty">Aucun e-mail dans ce dossier.</div>';
      mainHtml = _gmListBarHtml(_mailItems, false) + '<div class="gm-rows' + (_mailSelectedIds.size > 0 ? ' has-bulk-sel' : '') + '">' + listHtml + '</div>';
    }

    root.innerHTML =
      '<div class="mail-shell gm-app">' +
        _gmTopBarHtml(false) +
        '<div class="gm-body">' +
          _gmSidebarHtml(false) +
          '<div class="gm-main">' + mainHtml + '</div>' +
        '</div>' +
      '</div>';

    if (_mailSelected && _mailSelected.html && !_mailSelected.loadingBody) {
      _mountMailIframe(_mailSelected);
    }
  }

  w.EVAMail = {
    connect: async function() {
      var ok = await connectGoogleWorkspace({ isPrimary: true, forceConsent: true });
      if (ok) this.load();
    },
    setProvider: function(provider) {
      _mailProvider = provider === 'astral' ? 'astral' : 'gmail';
      _mailSelected = null;
      _mailSelectedIds.clear();
      _mailItems = [];
      _mailQuery = '';
      this.load(false);
    },
    selectUnifiedAccount: function(provider, email) {
      _mailProvider = provider === 'astral' ? 'astral' : 'gmail';
      _mailAccountFilter = email || 'all';
      _mailSelected = null;
      _mailSelectedIds.clear();
      this.load(false);
    },
    toggleSelect: function(id) {
      if (_mailSelectedIds.has(id)) _mailSelectedIds.delete(id);
      else _mailSelectedIds.add(id);
      _renderMailView();
    },
    toggleSelectAll: function() {
      var list = _mailItems || [];
      var allSel = list.length > 0 && list.every(function(m) { return _mailSelectedIds.has(m.id); });
      _mailSelectedIds.clear();
      if (!allSel) list.forEach(function(m) { _mailSelectedIds.add(m.id); });
      _renderMailView();
    },
    bulkAction: async function(act) {
      var ids = Array.from(_mailSelectedIds);
      if (!ids.length) return;
      if (act === 'trash' && !confirm('Déplacer ' + ids.length + ' message(s) vers la corbeille ?')) return;
      for (var i = 0; i < ids.length; i++) {
        var id = ids[i];
        var item = _mailItems.find(function(x) { return x.id === id; });
        if (!item) continue;
        try {
          if (act === 'read' && item.provider !== 'astral') await this.toggleRead(id, false);
          else if (act === 'unread' && item.provider !== 'astral') await this.toggleRead(id, true);
          else if (act === 'star') await this.toggleStar(id);
          else if (act === 'trash') {
            if (item.provider === 'astral' && w.EVAAstralMail) {
              if (_astralMailFilter === 'sent') await w.EVAAstralMail.deleteOutbox(id);
              else await w.EVAAstralMail.deleteInbox(id);
              _mailItems = _mailItems.filter(function(x) { return x.id !== id; });
            } else {
              var tok = (item.accountEmail ? getGoogleToken(item.accountEmail, 'gmail') : null) || getGoogleToken(null, 'gmail');
              if (tok) {
                await callGmailBackend({ op: 'trash', accountId: item.accountId || tok.accountId, accountEmail: item.accountEmail || tok.email, messageId: id });
                _mailItems = _mailItems.filter(function(x) { return x.id !== id; });
              }
            }
            if (_mailSelected && _mailSelected.id === id) _mailSelected = null;
          }
        } catch (_) {}
      }
      _mailSelectedIds.clear();
      if (w.toast) w.toast('Action appliquée à ' + ids.length + ' message(s)', 'success');
      _renderMailView();
    },
    setupEvaIdentity: async function() {
      if (!w.EVAAstralMail) return;
      try {
        await w.EVAAstralMail.upsertEvaIdentity();
        if (w.toast) w.toast('Expéditeur E.V.A (eva@astraltechnologie.fr) configuré sur Astral Hub ✓', 'success');
        this.load();
      } catch (e) {
        if (w.toast) w.toast('Erreur identité E.V.A : ' + (e.message || e), 'error');
      }
    },
    saveAstralContact: async function() {
      if (!w.EVAAstralMail) return;
      var name = ((document.getElementById('amCtName') || {}).value || '').trim();
      var email = ((document.getElementById('amCtEmail') || {}).value || '').trim();
      var note = ((document.getElementById('amCtNote') || {}).value || '').trim();
      if (!name || !email || email.indexOf('@') === -1) {
        if (w.toast) w.toast('Nom et adresse e-mail valides requis', 'warning');
        return;
      }
      try {
        await w.EVAAstralMail.saveContact({ name: name, email: email, note: note, tag: 'client' });
        if (w.toast) w.toast('Contact Astral enregistré ✓', 'success');
        this.load();
      } catch (e) {
        if (w.toast) w.toast('Erreur contact : ' + (e.message || e), 'error');
      }
    },
    removeAstralContact: async function(id) {
      if (!w.EVAAstralMail || !confirm('Supprimer ce contact Astral Hub ?')) return;
      try {
        await w.EVAAstralMail.deleteContact(id);
        if (w.toast) w.toast('Contact Astral supprimé', 'info');
        this.load();
      } catch (e) {
        if (w.toast) w.toast('Erreur suppression : ' + (e.message || e), 'error');
      }
    },
    backToList: function() {
      _mailSelected = null;
      _renderMailView();
    },
    switchAccount: async function(email) {
      await setActiveGoogleAccount(email);
      _mailItems = [];
      _mailSelected = null;
      _mailLastError = null;
      this.load();
    },
    setAccountFilter: function(email) {
      _mailAccountFilter = email || 'all';
      _mailSelected = null;
      this.load();
    },
    setFilter: function(f) {
      if (_mailProvider === 'astral') {
        _astralMailFilter = f;
        _mailSelected = null;
        if (f === 'contacts') {
          _mailQuery = '';
          this.load();
          return;
        }
        this.load();
        return;
      }
      _mailFilter = f;
      _mailSelected = null;
      if (f === 'contacts') {
        _mailQuery = '';
        _renderMailView();
        return;
      }
      this.load();
    },
    search: function(q) {
      _mailQuery = String(q || '').trim();
      if (_mailProvider === 'astral' || _mailFilter === 'contacts') {
        _renderMailView();
        return;
      }
      this.load();
    },
    toggleStar: async function(id) {
      var item = _mailItems.find(function(x) { return x.id === id; });
      if (!item) return;
      if (item.provider === 'astral' && w.EVAAstralMail) {
        var nextStar = !item.isStarred;
        item.isStarred = nextStar;
        _renderMailView();
        try { await w.EVAAstralMail.toggleStar(id, nextStar); }
        catch (e) { item.isStarred = !nextStar; _renderMailView(); }
        return;
      }
      var tok = (item.accountEmail ? getGoogleToken(item.accountEmail, 'gmail') : null) || getGoogleToken(null, 'gmail');
      if (!tok) return;
      var labels = Array.isArray(item.labelIds) ? item.labelIds.slice() : [];
      var currentlyStarred = (item.isStarred === true) || (labels.indexOf('STARRED') !== -1);
      item.isStarred = !currentlyStarred;
      item.labelIds = currentlyStarred ? labels.filter(function(l) { return l !== 'STARRED'; }) : labels.concat(['STARRED']);
      _renderMailView();
      try {
        await callGmailBackend({
          op: 'modify',
          accountId: item.accountId || tok.accountId,
          accountEmail: item.accountEmail || tok.email,
          messageId: id,
          addLabelIds: !currentlyStarred ? ['STARRED'] : [],
          removeLabelIds: currentlyStarred ? ['STARRED'] : []
        });
      } catch(e) {
        item.isStarred = currentlyStarred;
        item.labelIds = labels;
        _renderMailView();
        if (w.toast) w.toast('Erreur favori : ' + (e.message || e), 'error');
      }
    },
    toggleRead: async function(id, makeUnread) {
      var item = _mailItems.find(function(x) { return x.id === id; });
      if (!item) return;
      var tok = (item.accountEmail ? getGoogleToken(item.accountEmail, 'gmail') : null) || getGoogleToken(null, 'gmail');
      if (!tok) return;
      var labels = Array.isArray(item.labelIds) ? item.labelIds.slice() : [];
      var targetUnread = (typeof makeUnread === 'boolean') ? makeUnread : !((item.isUnread === true) || (labels.indexOf('UNREAD') !== -1));
      item.isUnread = targetUnread;
      item.labelIds = targetUnread
        ? (labels.indexOf('UNREAD') === -1 ? labels.concat(['UNREAD']) : labels)
        : labels.filter(function(l) { return l !== 'UNREAD'; });
      _renderMailView();
      try {
        await callGmailBackend({
          op: 'modify',
          accountId: item.accountId || tok.accountId,
          accountEmail: item.accountEmail || tok.email,
          messageId: id,
          addLabelIds: targetUnread ? ['UNREAD'] : [],
          removeLabelIds: !targetUnread ? ['UNREAD'] : []
        });
      } catch(_) {}
    },
    saveContact: _saveContactFromUi,
    editContact: _editContactFromUi,
    cancelEditContact: _cancelEditContactFromUi,
    removeContact: _deleteContactFromUi,
    load: async function(forceRefresh) {
      var cacheKey = _mailCacheKey();
      var cached = _mailCache[cacheKey];
      if (!forceRefresh && cached && (Date.now() - cached.ts) < _mailCacheTtlMs && Array.isArray(cached.items)) {
        _mailItems = cached.items;
        _renderMailView();
        _mailSyncing = true;
      }
      if (_mailProvider === 'astral') {
        if (!w.EVAAstralMail) {
          _astralMailError = { message: 'Module Astral Mail non chargé.' };
          _mailSyncing = false;
          _renderMailView();
          return;
        }
        _astralMailError = null;
        var aRoot = document.getElementById('mailViewBody');
        if (aRoot && !_astralMailLoadedOnce && !cached) {
          aRoot.innerHTML = '<div class="empty-state"><p>Chargement Astral Mail...</p></div>';
        }
        try {
          var [idRes, ctRes, msgRes] = await Promise.all([
            w.EVAAstralMail.getIdentities().catch(function() { return { identities: [] }; }),
            w.EVAAstralMail.getContacts().catch(function() { return { contacts: [] }; }),
            _astralMailFilter === 'contacts'
              ? Promise.resolve({ items: [] })
              : (_astralMailFilter === 'sent'
                  ? w.EVAAstralMail.getOutbox(40)
                  : w.EVAAstralMail.getInbox(_astralMailFilter, 40))
          ]);
          _astralMailIdentities = Array.isArray(idRes && (idRes.identities || idRes.items)) ? (idRes.identities || idRes.items) : [];
          _astralMailContacts = Array.isArray(ctRes && (ctRes.contacts || ctRes.items)) ? (ctRes.contacts || ctRes.items) : [];
          var rawItems = Array.isArray(msgRes && (msgRes.items || msgRes.messages || msgRes.outbox || msgRes.inbox))
            ? (msgRes.items || msgRes.messages || msgRes.outbox || msgRes.inbox)
            : [];
          _mailItems = rawItems.map(function(m) {
            return {
              id: m.id,
              provider: 'astral',
              from: m.from || m.fromEmail || m.senderName || 'Astral Mail',
              to: m.to || '',
              subject: m.subject || '(Sans objet)',
              snippet: String(m.text || m.snippet || '').slice(0, 180),
              body: m.text || '',
              html: m.html || '',
              date: m.receivedAt || m.sentAt || m.createdAt || '',
              priority: m.priority || 'normal',
              category: m.category || '',
              template: m.template || '',
              isUnread: m.read === false,
              isStarred: m.starred === true,
              accountEmail: 'Astral Mail'
            };
          });
          _mailCache[cacheKey] = { ts: Date.now(), items: _mailItems };
          _astralMailLoadedOnce = true;
          _mailSyncing = false;
          _renderMailView();
        } catch (err) {
          _astralMailError = err;
          _mailSyncing = false;
          _renderMailView();
        }
        return;
      }
      if (_mailFilter === 'contacts') {
        _mailSyncing = false;
        _renderMailView();
        return;
      }
      var st = loadState();
      if (st.gmail && st.gmail.mode !== 'native') {
        _mailSyncing = false;
        if (st.gmail.mode === 'mcp' || st.gmail.mode === 'codemod') {
          await runCustomSectionQuery('gmail', 'mail', '');
        } else {
          _renderMailView();
        }
        return;
      }
      var allToks = getActiveTokensForSection('gmail');
      if (!allToks.length) { _mailSyncing = false; _renderMailView(); return; }
      var toks = (_mailAccountFilter && _mailAccountFilter !== 'all')
        ? allToks.filter(function(t) { return String(t.email || '').toLowerCase() === String(_mailAccountFilter).toLowerCase(); })
        : allToks;
      if (!toks.length) toks = allToks;
      _mailLastError = null;
      var root = document.getElementById('mailViewBody');
      if (root && !_mailItems.length && !cached) root.innerHTML = '<div class="empty-state"><p>Chargement de vos messages...</p></div>';
      try {
        var qParts = [];
        var includeSpamTrash = false;
        if (_mailFilter === 'inbox') qParts.push('in:inbox');
        else if (_mailFilter === 'unread') qParts.push('is:unread');
        else if (_mailFilter === 'starred') qParts.push('is:starred');
        else if (_mailFilter === 'snoozed') qParts.push('in:snoozed');
        else if (_mailFilter === 'sent') qParts.push('in:sent');
        else if (_mailFilter === 'drafts') qParts.push('in:drafts');
        else if (_mailFilter === 'purchases') qParts.push('(category:purchases OR (in:inbox (commande OR facture OR livraison OR paiement)))');
        else if (_mailFilter === 'spam') { qParts.push('in:spam'); includeSpamTrash = true; }
        else if (_mailFilter === 'trash') { qParts.push('in:trash'); includeSpamTrash = true; }
        if (_mailQuery) qParts.push(_mailQuery);
        var qStr = qParts.join(' ');
        var perAccLimit = toks.length > 1 ? 12 : 20;

        var results = await Promise.all(toks.map(async function(tok) {
          try {
            var res = await callGmailBackend({
              op: 'list',
              accountId: tok.accountId,
              accountEmail: tok.email,
              maxResults: perAccLimit,
              includeSpamTrash: includeSpamTrash,
              q: qStr
            });
            var msgs = Array.isArray(res && res.messages) ? res.messages : [];
            return {
              error: null,
              items: msgs.map(function(m) {
                var lbls = Array.isArray(m.labelIds) ? m.labelIds : [];
                return Object.assign({}, m, {
                  accountId: tok.accountId,
                  accountEmail: m.accountEmail || tok.email,
                  isPrimary: tok.isPrimary,
                  labelIds: lbls,
                  isUnread: (typeof m.isUnread === 'boolean') ? m.isUnread : (lbls.indexOf('UNREAD') !== -1),
                  isStarred: (typeof m.isStarred === 'boolean') ? m.isStarred : (lbls.indexOf('STARRED') !== -1),
                  isImportant: (typeof m.isImportant === 'boolean') ? m.isImportant : (lbls.indexOf('IMPORTANT') !== -1),
                  body: null
                });
              })
            };
          } catch(e) {
            return {
              error: {
                code: (e && e.code) || '',
                status: (e && e.status) || 0,
                reason: (e && e.code) || '',
                detail: (e && e.message) || 'Erreur Gmail'
              },
              items: []
            };
          }
        }));

        var merged = [];
        var firstErr = null;
        var hasSuccess = false;
        results.forEach(function(r) {
          if (!r.error) hasSuccess = true;
          if (r.items && r.items.length) merged = merged.concat(r.items);
          else if (r.error && !firstErr) firstErr = r.error;
        });
        if (!hasSuccess && firstErr && firstErr.code !== 'GOOGLE_REAUTH_REQUIRED') {
          _mailLastError = firstErr;
        }
        merged.sort(function(a, b) {
          if ((b.dateTs || 0) !== (a.dateTs || 0)) return (b.dateTs || 0) - (a.dateTs || 0);
          return (b.isPrimary ? 1 : 0) - (a.isPrimary ? 1 : 0);
        });
        _mailItems = merged;
        _mailCache[cacheKey] = { ts: Date.now(), items: merged };
        _mailSyncing = false;
        _renderMailView();
        _prefetchTopGmailBodies(merged);
      } catch(e) {
        _mailSyncing = false;
        if (w.toast) w.toast('Erreur chargement Gmail : ' + e.message, 'error');
        _renderMailView();
      }
    },
    openMsg: async function(id) {
      var item = _mailItems.find(function(x) { return x.id === id; });
      if (!item) return;
      if (item.provider === 'astral') {
        if (item.isUnread && w.EVAAstralMail && _astralMailFilter !== 'sent') {
          item.isUnread = false;
          w.EVAAstralMail.markRead(id, true).catch(function() {});
        }
        _mailSelected = item;
        _renderMailView();
        return;
      }
      var tok = (item.accountEmail ? getGoogleToken(item.accountEmail, 'gmail') : null) || getGoogleToken(null, 'gmail');
      if (!tok) return;
      var wasUnread = (item.isUnread === true) || (Array.isArray(item.labelIds) && item.labelIds.indexOf('UNREAD') !== -1);
      if (wasUnread) {
        item.isUnread = false;
        item.labelIds = (item.labelIds || []).filter(function(l) { return l !== 'UNREAD'; });
        callGmailBackend({
          op: 'modify',
          accountId: item.accountId || tok.accountId,
          accountEmail: item.accountEmail || tok.email,
          messageId: id,
          removeLabelIds: ['UNREAD']
        }).catch(function(){});
      }
      var bCached = _mailBodyCache['gmail:' + id];
      if (bCached && !bCached.pending && item.html === undefined && item.body === null) {
        item.html = bCached.html || '';
        item.body = bCached.body || item.snippet || '';
        item.loadingBody = false;
      }
      _mailSelected = item;
      if (item.html === undefined && item.body === null) {
        item.loadingBody = true;
      }
      _renderMailView();
      if (item.loadingBody) {
        try {
          var res = await callGmailBackend({
            op: 'get',
            accountId: item.accountId || tok.accountId,
            accountEmail: item.accountEmail || tok.email,
            messageId: id,
            format: 'full'
          });
          var full = res && res.message;
          if (full) {
            var content = _extractMessageContent(full.payload);
            var html = content.html || '';
            if (html && content.inlineParts && content.inlineParts.length) {
              var resolved = 0;
              for (var pIdx = 0; pIdx < content.inlineParts.length && resolved < 10; pIdx++) {
                var p = content.inlineParts[pIdx];
                if (!p.cid || html.indexOf('cid:' + p.cid) === -1) continue;
                var b64data = p.data || '';
                if (!b64data && p.attachmentId) {
                  try {
                    var ar = await callGmailBackend({
                      op: 'attachment',
                      accountId: item.accountId || tok.accountId,
                      accountEmail: item.accountEmail || tok.email,
                      messageId: id,
                      attachmentId: p.attachmentId
                    });
                    b64data = (ar && ar.data) || '';
                  } catch(_) {}
                }
                if (b64data) {
                  var stdB64 = String(b64data).replace(/-/g, '+').replace(/_/g, '/');
                  html = html.split('cid:' + p.cid).join('data:' + p.mimeType + ';base64,' + stdB64);
                  resolved++;
                }
              }
            }
            item.html = html;
            item.body = content.text || _stripHtml(html) || item.snippet || '';
            _mailBodyCache['gmail:' + id] = {
              html: item.html,
              body: item.body,
              ts: Date.now()
            };
          }
        } catch(_) {}
        item.loadingBody = false;
        _mailSelected = item;
        _renderMailView();
      }
    },
    openMsgById: async function(id, accountEmail) {
      if (w.setView) w.setView('mail');
      var tok = (accountEmail ? getGoogleToken(accountEmail, 'gmail') : null) || getGoogleToken(null, 'gmail');
      if (!tok || !id) return;
      if (!_mailItems.length) await this.load();
      if (_mailItems.find(function(x) { return x.id === id; })) {
        await this.openMsg(id);
      } else {
        try {
          var mr = await callGmailBackend({
            op: 'get',
            accountId: tok.accountId,
            accountEmail: tok.email,
            messageId: id,
            format: 'metadata'
          });
          var mj = mr && mr.message;
          if (mj) {
            var h = {};
            (mj.payload && mj.payload.headers || []).forEach(function(x) { h[x.name] = x.value; });
            var entry = { id: id, accountId: tok.accountId, accountEmail: tok.email, from: h.From || '?', subject: h.Subject || '(Sans objet)', date: h.Date || '', snippet: mj.snippet || '', body: null };
            _mailItems.unshift(entry);
            await this.openMsg(id);
          }
        } catch(_) {}
      }
    },
    askEvaSummarize: async function() {
      if (!_mailSelected) return;
      var item = _mailSelected;
      item._aiSummaryState = { loading: true, done: false, text: '' };
      _renderMailView();
      var plain = (item.body || item.snippet || '').slice(0, 3500);
      var sysPrompt = 'Tu es l\'Agent Mail d\'E.V.A. Résume cet e-mail de façon claire et structurée en français avec exactement 3 blocs courts (**Essentiel**, **Points & Liens clés**, **Action attendue**). Aucun emoji excessif.';
      var usrMsg = 'Expéditeur : ' + item.from + '\nObjet : ' + item.subject + '\nDate : ' + (item.date || '') + '\n\nContenu :\n' + plain;
      try {
        var resText = '';
        if (w.EVAChatHandler && typeof w.EVAChatHandler.sendMessage === 'function') {
          var r = await w.EVAChatHandler.sendMessage(usrMsg, { systemPrompt: sysPrompt, skipHistory: true });
          if (r && r.success && r.content) resText = r.content;
        }
        if (!resText) {
          resText = '**Essentiel**\nE-mail de ' + item.from + ' au sujet de « ' + item.subject + ' ».\n\n**Aperçu**\n' + plain.slice(0, 420);
        }
        item._aiSummaryState = { loading: false, done: true, text: resText.trim() };
      } catch(e) {
        item._aiSummaryState = { loading: false, done: true, text: '**Résumé rapide**\n' + plain.slice(0, 420) };
      }
      if (_mailSelected && _mailSelected.id === item.id) _renderMailView();
    },
    sendSummaryToChat: async function() {
      if (!_mailSelected || !w.setView) return;
      var item = _mailSelected;
      var sum = (item._aiSummaryState && item._aiSummaryState.text) || (item.body || item.snippet || '').slice(0, 1200);
      w.setView('chat');
      var cardMd = '**Résumé Mail — ' + item.subject + '**\n\n' + sum + '\n\n```eva-mail\n' + _safeCardJson({
        title: 'Mail sélectionné',
        account: item.accountEmail || (getGoogleToken(null, 'gmail') || {}).email || '',
        emails: [{ id: item.id, accountEmail: item.accountEmail || '', from: item.from, subject: item.subject, date: item.date || '', snippet: (item.snippet || '').slice(0, 160) }]
      }) + '\n```';
      if (typeof w.appendMsg === 'function') w.appendMsg('eva', cardMd);
      if (typeof w.saveEvaOnlyMsg === 'function') {
        try { await w.saveEvaOnlyMsg(cardMd); } catch(_) {}
      } else if (typeof w.saveConvMsg === 'function') {
        try { await w.saveConvMsg('Résumé du mail : ' + item.subject, cardMd); } catch(_) {}
      }
    },
    askEvaReply: function() {
      if (!_mailSelected || !w.setView) return;
      var prompt = 'Rédige un brouillon de réponse courtois à cet e-mail de ' + _mailSelected.from + ' (Objet : Re: ' + _mailSelected.subject + ') et propose-le avec l\'action Gmail avant envoi :\n\n' + (_mailSelected.body || _mailSelected.snippet || '').slice(0, 2000);
      w.setView('chat');
      var inp = document.getElementById('msgInput');
      if (inp) { inp.value = prompt; if (w.handleSend) w.handleSend(); }
    },
    trashMsg: async function(id) {
      var item = _mailItems.find(function(x) { return x.id === id; });
      if (item && item.provider === 'astral' && w.EVAAstralMail) {
        if (!confirm('Supprimer définitivement cet e-mail Astral Mail ?')) return;
        try {
          if (_astralMailFilter === 'sent') await w.EVAAstralMail.deleteOutbox(id);
          else await w.EVAAstralMail.deleteInbox(id);
          _mailItems = _mailItems.filter(function(x) { return x.id !== id; });
          if (_mailSelected && _mailSelected.id === id) _mailSelected = null;
          if (w.toast) w.toast('E-mail Astral supprimé ✓', 'success');
          _renderMailView();
        } catch (e) {
          if (w.toast) w.toast('Erreur suppression : ' + (e.message || e), 'error');
        }
        return;
      }
      var tok = (item && item.accountEmail ? getGoogleToken(item.accountEmail, 'gmail') : null) || getGoogleToken(null, 'gmail');
      if (!tok || !confirm('Déplacer cet e-mail vers la corbeille Gmail ?')) return;
      try {
        await callGmailBackend({
          op: 'trash',
          accountId: (item && item.accountId) || tok.accountId,
          accountEmail: (item && item.accountEmail) || tok.email,
          messageId: id
        });
        _mailItems = _mailItems.filter(function(x) { return x.id !== id; });
        if (_mailSelected && _mailSelected.id === id) _mailSelected = null;
        if (w.toast) w.toast('E-mail déplacé vers la corbeille ✓', 'success');
        _renderMailView();
      } catch(e) {
        if (w.toast) w.toast('Erreur suppression : ' + (e.message || e), 'error');
      }
    },
    openCompose: function(prefill) {
      var activeToks = getActiveTokensForSection('gmail');
      var useAstral = (prefill && prefill.provider === 'astral') || (_mailProvider === 'astral' && !(prefill && prefill.provider === 'gmail'));
      var tok = (prefill && prefill.accountEmail ? getGoogleToken(prefill.accountEmail, 'gmail') : null) || activeToks[0] || getGoogleToken(null, 'gmail');
      if (!useAstral && !tok) {
        if (w.EVAAstralMail) { useAstral = true; }
        else { this.connect(); return; }
      }
      var existing = document.getElementById('mailComposeModal');
      if (existing) existing.remove();
      var contacts = useAstral ? _astralMailContacts.concat(getContacts()) : getContacts();
      var datalistHtml = contacts.length
        ? '<datalist id="mcContactsList">' + contacts.map(function(c) {
            return '<option value="' + _esc(c.email) + '">' + _esc(c.name) + (c.notes || c.note ? ' — ' + _esc(c.notes || c.note) : '') + '</option>';
          }).join('') + '</datalist>'
        : '';
      var chipsHtml = contacts.length
        ? '<div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;"><span style="font-size:0.72em;color:#94a3b8;">Contacts :</span>' +
            contacts.slice(0, 8).map(function(c) {
              return '<button type="button" class="cw-btn-muted" style="font-size:0.71em;padding:3px 8px;" onclick="document.getElementById(\'mcTo\').value=\'' + _esc(c.email).replace(/'/g, "\\'") + '\'">' + _esc(c.name) + '</button>';
            }).join('') +
          '</div>'
        : '';
      var providerSelHtml = '<select id="mcProvider" class="form-input" style="font-size:0.8em;" onchange="var b=document.getElementById(\'mcAstralOpts\');if(b)b.style.display=this.value===\'astral\'?\'flex\':\'none\';var g=document.getElementById(\'mcFromAcc\');if(g)g.style.display=this.value===\'astral\'?\'none\':\'\';">' +
        (activeToks.length ? '<option value="gmail"' + (!useAstral ? ' selected' : '') + '>Via Gmail Workspace</option>' : '') +
        (w.EVAAstralMail ? '<option value="astral"' + (useAstral ? ' selected' : '') + '>Via Astral Mail (@astraltechnologie.fr · templates officiels)</option>' : '') +
      '</select>';
      var fromSelectHtml = activeToks.length > 1
        ? '<select id="mcFromAcc" class="form-input" style="font-size:0.8em;' + (useAstral ? 'display:none;' : '') + '">' +
            activeToks.map(function(t) {
              var sel = tok && t.email === tok.email ? ' selected' : '';
              return '<option value="' + _esc(t.email) + '"' + sel + '>De : ' + _esc(t.email) + (t.isPrimary ? ' (Principal)' : '') + '</option>';
            }).join('') +
          '</select>'
        : '';
      var idOptsHtml = _astralMailIdentities.length
        ? '<select id="mcAstralIdentity" class="form-input" style="font-size:0.78em;">' +
            _astralMailIdentities.map(function(idn) {
              var sel = (prefill && prefill.identityId === idn.id) ? ' selected' : '';
              return '<option value="' + _esc(idn.id) + '"' + sel + '>Identité : ' + _esc(idn.name || idn.email) + ' (' + _esc(idn.email) + ')</option>';
            }).join('') +
          '</select>'
        : '';
      var tplOpts = (w.EVAAstralMail && w.EVAAstralMail.TEMPLATES) || [{ id: 'custom', label: 'Libre (design Astral)' }];
      var tplSelHtml = '<select id="mcAstralTemplate" class="form-input" style="font-size:0.78em;">' +
        tplOpts.map(function(tp) {
          var sel = ((prefill && prefill.template) || 'custom') === tp.id ? ' selected' : '';
          return '<option value="' + _esc(tp.id) + '"' + sel + '>Modèle : ' + _esc(tp.label) + '</option>';
        }).join('') +
      '</select>';
      var astralOptsHtml = '<div id="mcAstralOpts" style="display:' + (useAstral ? 'flex' : 'none') + ';flex-direction:column;gap:8px;padding:10px;border-radius:10px;background:rgba(167,139,250,0.06);border:1px solid rgba(167,139,250,0.22);">' +
        idOptsHtml +
        tplSelHtml +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
          '<input id="mcAstralCtaLabel" type="text" class="form-input" style="font-size:0.76em;" placeholder="Bouton CTA (optionnel)">' +
          '<input id="mcAstralCtaUrl" type="url" class="form-input" style="font-size:0.76em;" placeholder="URL CTA https://...">' +
        '</div>' +
      '</div>';
      var ov = document.createElement('div');
      ov.id = 'mailComposeModal';
      ov.style.cssText = 'position:fixed;inset:0;z-index:99990;background:rgba(0,0,0,0.72);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px;';
      ov.innerHTML =
        '<div style="background:#18181c;border:1px solid rgba(255,255,255,0.12);border-radius:16px;max-width:520px;width:100%;padding:20px;display:flex;flex-direction:column;gap:10px;max-height:92vh;overflow-y:auto;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;"><strong style="color:#00d4ff;">Nouveau message</strong><button type="button" onclick="this.closest(\'#mailComposeModal\').remove()" style="background:none;border:none;color:#9a9aa8;font-size:18px;cursor:pointer;">✕</button></div>' +
          providerSelHtml +
          fromSelectHtml +
          astralOptsHtml +
          chipsHtml +
          '<input id="mcTo" type="text" list="mcContactsList" class="form-input" placeholder="Destinataire (e-mail ou nom du contact, ex : Michel)" value="' + _esc((prefill && prefill.to) || '') + '">' +
          datalistHtml +
          '<input id="mcSubj" type="text" class="form-input" placeholder="Objet" value="' + _esc((prefill && prefill.subject) || '') + '">' +
          '<textarea id="mcBody" class="form-textarea" rows="6" placeholder="Votre message...">' + _esc((prefill && prefill.body) || '') + '</textarea>' +
          '<div style="display:flex;gap:8px;justify-content:flex-end;">' +
            '<button type="button" class="btn btn-secondary" onclick="this.closest(\'#mailComposeModal\').remove()">Annuler</button>' +
            '<button type="button" class="btn btn-primary" onclick="EVAMail.sendCompose()">Envoyer</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(ov);
    },
    sendCompose: async function() {
      var provEl = document.getElementById('mcProvider');
      var useAstral = (provEl && provEl.value === 'astral') || (!provEl && _mailProvider === 'astral');
      var rawTo = ((document.getElementById('mcTo') || {}).value || '').trim();
      var subj = (document.getElementById('mcSubj') || {}).value || '';
      var body = (document.getElementById('mcBody') || {}).value || '';
      var resolved = resolveContactRecipient(rawTo);
      var toEmail = (resolved && resolved.email) || (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawTo) ? rawTo : '');
      if (!toEmail) { if (w.toast) w.toast('Destinataire invalide ou contact introuvable', 'warning'); return; }
      if (useAstral && w.EVAAstralMail) {
        try {
          var idEl = document.getElementById('mcAstralIdentity');
          var tpEl = document.getElementById('mcAstralTemplate');
          var clEl = document.getElementById('mcAstralCtaLabel');
          var cuEl = document.getElementById('mcAstralCtaUrl');
          await w.EVAAstralMail.send({
            to: toEmail,
            subject: subj.trim() || 'Message Astral',
            text: body,
            template: (tpEl && tpEl.value) || 'custom',
            identityId: (idEl && idEl.value) || undefined,
            ctaLabel: (clEl && clEl.value.trim()) || undefined,
            ctaUrl: (cuEl && cuEl.value.trim()) || undefined
          });
          var am = document.getElementById('mailComposeModal');
          if (am) am.remove();
          if (w.toast) w.toast('Message Astral Mail envoyé à ' + toEmail + ' ✓', 'success');
          if (_mailProvider === 'astral') this.load();
        } catch (e) {
          if (w.toast) w.toast('Erreur Astral Mail : ' + (e.message || e), 'error');
        }
        return;
      }
      var fromEl = document.getElementById('mcFromAcc');
      var tok = (fromEl && fromEl.value ? getGoogleToken(fromEl.value, 'gmail') : null) || getGoogleToken(null, 'gmail');
      if (!tok) return;
      try {
        await callGmailBackend({
          op: 'send',
          accountId: tok.accountId,
          accountEmail: tok.email,
          to: toEmail,
          subject: subj.trim() || 'Message',
          body: body
        });
        var m = document.getElementById('mailComposeModal');
        if (m) m.remove();
        if (w.toast) w.toast('Message envoyé à ' + (resolved && resolved.contact ? (resolved.contact.name + ' (' + toEmail + ')') : toEmail) + ' ✓', 'success');
        if (_mailFilter !== 'contacts') this.load();
      } catch(e) {
        if (w.toast) w.toast('Erreur envoi : ' + (e.message || e), 'error');
      }
    }
  };

  /* ═══════════════════════════════════════════════════════════════════════
     VUE GOOGLE DRIVE DÉDIÉE (#viewDrive)
     ═══════════════════════════════════════════════════════════════════════ */
  var _driveQuery = '';
  var _driveFilter = 'all';
  var _driveViewMode = 'grid';
  var _driveCache = {};
  var _driveFiles = [];
  var _driveError = null;

  function _driveKindMeta(mime) {
    var m = String(mime || '').toLowerCase();
    if (m.indexOf('folder') !== -1) return { label: 'Dossier', cls: 'folder', icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>' };
    if (m.indexOf('document') !== -1) return { label: 'Doc', cls: 'doc', icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>' };
    if (m.indexOf('spreadsheet') !== -1 || m.indexOf('excel') !== -1) return { label: 'Tableur', cls: 'sheet', icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/></svg>' };
    if (m.indexOf('presentation') !== -1) return { label: 'Slides', cls: 'slide', icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>' };
    if (m.indexOf('pdf') !== -1) return { label: 'PDF', cls: 'pdf', icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>' };
    if (m.indexOf('image') !== -1) return { label: 'Image', cls: 'img', icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>' };
    return { label: 'Fichier', cls: 'other', icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/></svg>' };
  }

  function _formatBytes(b) {
    var n = Number(b || 0);
    if (!n) return '';
    if (n < 1024) return n + ' o';
    if (n < 1048576) return Math.round(n / 1024) + ' Ko';
    return (n / 1048576).toFixed(1) + ' Mo';
  }

  function _renderDriveView() {
    mountHeaderAvatarSwitcher('gdrive', 'viewDrive', 'EVADrive.load()');
    var root = document.getElementById('driveViewBody');
    if (!root) return;
    var st = loadState();
    var drvMode = (st.gdrive && st.gdrive.mode) || 'native';
    if (drvMode === 'off') {
      root.innerHTML =
        '<div class="mail-onboard-card">' +
          '<div style="font-size:1em;font-weight:700;color:#fca5a5;margin-bottom:6px;">Google Drive est désactivé</div>' +
          '<p style="font-size:0.84em;color:#9a9aa8;line-height:1.6;margin-bottom:14px;">Le connecteur Google Drive est actuellement sur Off.</p>' +
          '<button type="button" class="btn btn-primary" onclick="EVAConnectors.setServiceMode(\'gdrive\',\'native\').then(function(){EVADrive.load()})">Activer Google Drive (Natif)</button>' +
        '</div>';
      return;
    }
    if (drvMode === 'mcp' || drvMode === 'codemod') {
      _renderCustomConnectorView('gdrive', 'Drive', 'drive');
      return;
    }

    var allAccs = getAllAccountsForSection('gdrive');
    var activeToks = getActiveTokensForSection('gdrive');

    if (!allAccs.length) {
      root.innerHTML =
        '<div class="mail-onboard-card">' +
          '<div style="width:40px;height:40px;border-radius:10px;background:rgba(0,212,255,0.1);color:#00d4ff;display:flex;align-items:center;justify-content:center;margin-bottom:12px;">' + _CONN_SVG.gdrive + '</div>' +
          '<div style="font-size:1.05em;font-weight:700;color:#f4f4f8;margin-bottom:6px;">Connectez Google Drive à E.V.A</div>' +
          '<p style="font-size:0.84em;color:#9a9aa8;line-height:1.6;margin-bottom:14px;">Une seule connexion Google Workspace synchronise Gmail, Google Agenda et Google Drive.</p>' +
          '<button type="button" class="btn btn-primary" onclick="EVAMail.connect().then(function(){EVADrive.load()})">Connecter Google Workspace</button>' +
        '</div>';
      return;
    }

    if (!activeToks.length) {
      var anyEnabled = allAccs.some(function(a) { return a.enabled; });
      var prefAccD = allAccs.find(function(a) { return a.enabled && a.reauthRequired; }) || allAccs.find(function(a) { return a.isPrimary; }) || allAccs[0];
      root.innerHTML =
        '<div class="mail-shell">' +
          '<div class="mail-onboard-card">' +
            '<div style="font-size:1.02em;font-weight:700;color:#f4f4f8;margin-bottom:6px;">' + (anyEnabled ? 'Reconnexion Google requise' : 'Aucun compte Drive activé') + '</div>' +
            '<p style="font-size:0.84em;color:#9a9aa8;line-height:1.6;margin-bottom:12px;">' + (anyEnabled ? 'Utilisez le menu profil Google en haut à droite ou cliquez ci-dessous pour autoriser Google Drive avec renouvellement automatique.' : 'Activez au moins un compte Google depuis l\'avatar en haut à droite.') + '</p>' +
            (anyEnabled && prefAccD
              ? '<button type="button" class="btn btn-primary" onclick="EVAConnectors.connectGoogleWorkspace({accountId:\'' + _esc(prefAccD.accountId || '') + '\',loginHint:\'' + _esc(prefAccD.email || '') + '\',isPrimary:' + (!!prefAccD.isPrimary) + ',secondary:' + (!prefAccD.isPrimary) + ',forceConsent:true}).then(function(ok){if(ok)EVADrive.load()})">Reconnecter ' + _esc(prefAccD.email || 'Google') + '</button>'
              : '') +
          '</div>' +
        '</div>';
      return;
    }

    if (_driveError) {
      var firstD = activeToks[0];
      var drvTransient = _driveError.code === 'GOOGLE_QUOTA_EXCEEDED' || _driveError.code === 'GOOGLE_NETWORK_ERROR';
      var drvReauth = _driveError.code === 'GOOGLE_REAUTH_REQUIRED';
      root.innerHTML =
        '<div class="mail-shell">' +
          '<div class="mail-onboard-card">' +
            '<div style="font-size:1em;font-weight:700;color:#f87171;margin-bottom:6px;">Accès Google Drive indisponible (' + _esc(_driveError.detail || _driveError) + ')</div>' +
            '<p style="font-size:0.82em;color:#d4d4dc;line-height:1.55;margin-bottom:12px;">' +
              (drvTransient ? 'Erreur temporaire de quota ou de réseau.' : 'Ré-autorisez votre compte Google en cochant les permissions Google Drive.') +
            '</p>' +
            (drvTransient
              ? '<button type="button" class="btn btn-primary" onclick="EVADrive.load()">Réessayer</button>'
              : '<button type="button" class="btn btn-primary" onclick="EVAConnectors.connectGoogleWorkspace({accountId:\'' + _esc(firstD.accountId || '') + '\',loginHint:\'' + _esc(firstD.email || '') + '\',isPrimary:' + (!!firstD.isPrimary) + ',secondary:' + (!firstD.isPrimary) + ',forceConsent:true}).then(function(ok){if(ok)EVADrive.load()})">' + (drvReauth ? 'Reconnecter' : 'Ré-autoriser Google Drive') + '</button>') +
          '</div>' +
        '</div>';
      return;
    }

    var filesHtml = _driveFiles.length
      ? _driveFiles.map(function(f, idx) {
          var meta = _driveKindMeta(f.mimeType);
          var dt = f.modifiedTime ? new Date(f.modifiedTime).toLocaleDateString('fr-FR', { day:'2-digit', month:'short', year:'numeric' }) : '';
          var sz = _formatBytes(f.size);
          return '<div class="drive-file-card">' +
            '<div class="drive-file-top">' +
              '<div class="drive-file-icon ' + meta.cls + '">' + meta.icon + '</div>' +
              '<div style="min-width:0;flex:1;">' +
                '<div class="drive-file-name" title="' + _esc(f.name) + '">' + _esc(f.name) + '</div>' +
                '<div class="drive-file-meta">' + _esc(meta.label) + (sz ? ' · ' + sz : '') + (dt ? ' · ' + dt : '') + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="drive-file-foot">' +
              (f.accountEmail ? '<span class="drive-acc-tag">' + _esc(f.accountEmail) + '</span>' : '<span></span>') +
              '<div class="drive-file-actions">' +
                (f.webViewLink ? '<a class="btn btn-secondary" style="font-size:0.74em;padding:5px 10px;text-decoration:none;" href="' + _esc(f.webViewLink) + '" target="_blank" rel="noopener noreferrer">Ouvrir</a>' : '') +
                '<button type="button" class="btn btn-secondary" style="font-size:0.74em;padding:5px 10px;" onclick="EVADrive.sendByMail(' + idx + ')">Envoyer</button>' +
                '<button type="button" class="btn btn-primary" style="font-size:0.74em;padding:5px 10px;" onclick="EVADrive.askEvaByIdx(' + idx + ')">Demander à EVA</button>' +
              '</div>' +
            '</div>' +
          '</div>';
        }).join('')
      : '<div style="padding:28px;text-align:center;color:#9a9aa8;font-size:0.84em;grid-column:1/-1;">Aucun fichier trouvé sur Google Drive.</div>';

    root.innerHTML =
      '<div class="mail-shell drive-shell">' +
        '<div class="mail-top-bar gm-topbar drive-topbar">' +
          '<div class="gm-search-wrap drive-search-wrap">' +
            '<span class="gm-search-ic">' + _GM_ICONS.search + '</span>' +
            '<input type="search" class="gm-search-input" placeholder="Rechercher sur Drive..." value="' + _esc(_driveQuery) + '" onkeydown="if(event.key===\'Enter\')EVADrive.search(this.value)">' +
            (_driveQuery ? '<button type="button" class="gm-search-clear" title="Effacer" onclick="EVADrive.search(\'\')">✕</button>' : '') +
          '</div>' +
          '<div class="drive-controls-row">' +
            '<div class="mail-tabs drive-tabs">' +
              '<button type="button" class="mail-tab' + (_driveFilter === 'all' ? ' active' : '') + '" onclick="EVADrive.setFilter(\'all\')">Tous</button>' +
              '<button type="button" class="mail-tab' + (_driveFilter === 'folders' ? ' active' : '') + '" onclick="EVADrive.setFilter(\'folders\')">Dossiers</button>' +
              '<button type="button" class="mail-tab' + (_driveFilter === 'docs' ? ' active' : '') + '" onclick="EVADrive.setFilter(\'docs\')">Docs &amp; Sheets</button>' +
              '<button type="button" class="mail-tab' + (_driveFilter === 'pdf' ? ' active' : '') + '" onclick="EVADrive.setFilter(\'pdf\')">PDF</button>' +
              '<button type="button" class="mail-tab' + (_driveFilter === 'images' ? ' active' : '') + '" onclick="EVADrive.setFilter(\'images\')">Images</button>' +
            '</div>' +
            '<div class="drive-view-toggle">' +
              '<button type="button" class="drive-view-btn' + (_driveViewMode === 'grid' ? ' active' : '') + '" title="Grille" onclick="EVADrive.setViewMode(\'grid\')"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg></button>' +
              '<button type="button" class="drive-view-btn' + (_driveViewMode === 'list' ? ' active' : '') + '" title="Liste" onclick="EVADrive.setViewMode(\'list\')"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg></button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="' + (_driveViewMode === 'list' ? 'drive-list' : 'drive-grid') + '">' + filesHtml + '</div>' +
      '</div>';
  }

  w.EVADrive = {
    setFilter: function(f) { _driveFilter = f; this.load(false); },
    setViewMode: function(m) { _driveViewMode = m === 'list' ? 'list' : 'grid'; _renderDriveView(); },
    search: function(q) { _driveQuery = String(q || '').trim(); this.load(false); },
    askEva: function(name) {
      if (!w.setView) return;
      w.setView('chat');
      var inp = document.getElementById('msgInput');
      if (inp) {
        inp.value = 'Cherche et détaille mon fichier Google Drive « ' + name + ' »';
        if (w.handleSend) w.handleSend();
      }
    },
    askEvaByIdx: function(idx) {
      var f = _driveFiles[idx];
      if (f && f.name) this.askEva(f.name);
    },
    sendByMail: function(idx) {
      var f = _driveFiles[idx];
      if (!f) return;
      var link = f.webViewLink || (f.id ? ('https://drive.google.com/file/d/' + f.id + '/view') : '');
      if (w.setView) w.setView('mail');
      if (w.EVAMail && w.EVAMail.openCompose) {
        w.EVAMail.openCompose({
          accountEmail: f.accountEmail || '',
          subject: 'Partage Google Drive : ' + (f.name || 'Document'),
          body: 'Bonjour,\n\nVoici le lien vers le document Google Drive « ' + (f.name || 'Document') + ' » :\n' + link + '\n\nBien cordialement,'
        });
      }
    },
    load: async function(forceRefresh) {
      var st = loadState();
      if (st.gdrive && st.gdrive.mode !== 'native') {
        if (st.gdrive.mode === 'mcp' || st.gdrive.mode === 'codemod') {
          await runCustomSectionQuery('gdrive', 'drive', '');
        } else {
          _renderDriveView();
        }
        return;
      }
      var toks = getActiveTokensForSection('gdrive');
      if (!toks.length) { _renderDriveView(); return; }
      var dKey = _driveFilter + ':' + _driveQuery;
      var dCached = _driveCache[dKey];
      if (!forceRefresh && dCached && (Date.now() - dCached.ts) < 45000 && Array.isArray(dCached.files)) {
        _driveFiles = dCached.files;
        _renderDriveView();
      }
      _driveError = null;
      var root = document.getElementById('driveViewBody');
      if (root && !_driveFiles.length && !dCached) root.innerHTML = '<div class="empty-state"><p>Chargement Google Drive...</p></div>';
      try {
        var clauses = ['trashed = false'];
        if (_driveQuery) clauses.push("name contains '" + _driveQuery.replace(/'/g, "\\'") + "'");
        if (_driveFilter === 'folders') clauses.push("mimeType = 'application/vnd.google-apps.folder'");
        else if (_driveFilter === 'pdf') clauses.push("mimeType = 'application/pdf'");
        else if (_driveFilter === 'images') clauses.push("mimeType contains 'image/'");
        else if (_driveFilter === 'docs') clauses.push("(mimeType contains 'google-apps.document' or mimeType contains 'google-apps.spreadsheet' or mimeType contains 'google-apps.presentation')");
        var qStr = clauses.join(' and ');
        var perAcc = toks.length > 1 ? 16 : 24;

        var results = await Promise.all(toks.map(async function(tok) {
          try {
            var res = await callDriveBackend({
              op: 'list',
              accountId: tok.accountId,
              accountEmail: tok.email,
              pageSize: perAcc,
              q: qStr
            });
            var files = Array.isArray(res && res.files) ? res.files : [];
            return {
              error: null,
              files: files.map(function(f) {
                return Object.assign({}, f, { accountId: tok.accountId, accountEmail: tok.email, isPrimary: tok.isPrimary });
              })
            };
          } catch(e) {
            return { error: { code: (e && e.code) || '', detail: (e && e.message) || 'Erreur réseau' }, files: [] };
          }
        }));

        var allFiles = [];
        var firstErr = null;
        var hasSuccess = false;
        results.forEach(function(res) {
          if (!res.error) hasSuccess = true;
          if (res.files && res.files.length) allFiles = allFiles.concat(res.files);
          else if (res.error && !firstErr) firstErr = res.error;
        });
        if (!hasSuccess && firstErr && firstErr.code !== 'GOOGLE_REAUTH_REQUIRED') {
          _driveError = firstErr;
        }
        allFiles.sort(function(a, b) {
          return String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || ''));
        });
        _driveFiles = allFiles;
        _driveCache[dKey] = { ts: Date.now(), files: allFiles };
        _renderDriveView();
      } catch(e) {
        _driveError = { code: '', detail: e.message || 'Erreur réseau' };
        _renderDriveView();
      }
    }
  };
  w.EVAConnectors.runCustomSectionQuery = runCustomSectionQuery;
  setTimeout(syncNavVisibility, 60);
})(window);
