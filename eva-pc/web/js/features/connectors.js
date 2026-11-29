/* ═══════════════════════════════════════════════════════════════════════
   EVA — CONNECTORS.JS + EVAMail (V4.1)
   Dual Architecture : Agent Natif vs Codemod vs MCP JSON-RPC 2.0
   1 seule source de vérité par service + Google Workspace (Agenda/Gmail/Drive)
   + Catalogue élargi (GitHub, Notion, Slack, Discord, Linear, Spotify)
   + Serveurs MCP personnalisés + Vue Mails dédiée (#viewMail)
   ═══════════════════════════════════════════════════════════════════════ */
(function(w) {
  'use strict';

  var STORAGE_KEY = 'eva_connectors_v1';
  var GWS_TOKEN_KEY = 'eva_gws_oauth';
  var ONBOARDING_DISMISSED_KEY = 'eva_gws_onboarding_dismissed';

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
    var local = {};
    try { local = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch(_) {}
    var prof = (w.S && w.S.profile && w.S.profile.connectors) || {};
    var out = {};
    Object.keys(DEFAULT_STATE).forEach(function(k) {
      if (k === 'customMcps') {
        var rawCustom = Array.isArray(local.customMcps) && local.customMcps.length ? local.customMcps : (Array.isArray(prof.customMcps) ? prof.customMcps : []);
        out.customMcps = rawCustom.map(function(m) {
          return Object.assign({ type: 'mcp', enabled: true, auth: '', tool: '', code: '' }, m || {});
        });
      } else if (k === 'googleAccounts') {
        out.googleAccounts = _mergeAccounts(local.googleAccounts, prof.googleAccounts);
      } else if (k === 'enabledAccounts') {
        var le = local.enabledAccounts || {};
        var pe = prof.enabledAccounts || {};
        out.enabledAccounts = {
          calendar: Object.assign({}, pe.calendar || {}, le.calendar || {}),
          gmail: Object.assign({}, pe.gmail || {}, le.gmail || {}),
          gdrive: Object.assign({}, pe.gdrive || {}, le.gdrive || {})
        };
      } else if (k === 'activeGoogleEmail') {
        out.activeGoogleEmail = local.activeGoogleEmail || prof.activeGoogleEmail || '';
      } else {
        out[k] = Object.assign({}, DEFAULT_STATE[k], prof[k] || {}, local[k] || {});
      }
    });
    if (!out.activeGoogleEmail && out.googleAccounts.length) {
      var prim = out.googleAccounts.find(function(a) { return a.isPrimary; });
      out.activeGoogleEmail = (prim || out.googleAccounts[0]).email || '';
    }
    return out;
  }

  async function saveState(st) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(st)); } catch(_) {}
    if (w.S && w.S.profile) w.S.profile.connectors = st;
    if (w.S && w.S.user && w.db) {
      try {
        await w.db.collection('users').doc(w.S.user.uid).set({ connectors: st }, { merge: true });
      } catch(e) { console.warn('[Connectors] Firestore save:', e.message); }
    }
  }

  function _getSecondaryAuth() {
    var name = 'eva-gws-secondary';
    var existing = w.firebase.apps && w.firebase.apps.find(function(a) { return a.name === name; });
    var secApp = existing || w.firebase.initializeApp(w.firebase.app().options, name);
    return secApp.auth();
  }

  function getGoogleToken(email, section) {
    var st = loadState();
    var accs = st.googleAccounts || [];
    if (accs.length) {
      var secMap = section && st.enabledAccounts && st.enabledAccounts[section];
      var validAccs = accs.filter(function(a) {
        if (!a || !a.accessToken) return false;
        if (a.expiresAt && Date.now() >= a.expiresAt) return false;
        if (secMap && secMap[String(a.email || '').toLowerCase()] === false) return false;
        return true;
      });
      var target = email || st.activeGoogleEmail;
      if (target) {
        var exact = validAccs.find(function(a) { return String(a.email || '').toLowerCase() === String(target).toLowerCase(); });
        if (exact) return exact;
      }
      var pri = validAccs.find(function(a) { return a.isPrimary; }) || validAccs[0];
      if (pri) return pri;
    }
    try {
      var raw = JSON.parse(localStorage.getItem(GWS_TOKEN_KEY) || 'null');
      if (!raw || !raw.accessToken) return null;
      if (raw.expiresAt && Date.now() > raw.expiresAt) return null;
      if (email && raw.email && raw.email !== email) return null;
      return raw;
    } catch(_) { return null; }
  }

  async function connectGoogleWorkspace(opts) {
    opts = opts || {};
    if (!w.firebase || !w.firebase.auth || !w.auth) {
      if (w.toast) w.toast('Firebase Auth non disponible.', 'error');
      return false;
    }
    try {
      var provider = new w.firebase.auth.GoogleAuthProvider();
      provider.addScope('https://www.googleapis.com/auth/calendar.events');
      provider.addScope('https://www.googleapis.com/auth/gmail.modify');
      provider.addScope('https://www.googleapis.com/auth/gmail.readonly');
      provider.addScope('https://www.googleapis.com/auth/drive.readonly');
      var custom = { prompt: 'consent', access_type: 'offline' };
      if (opts.secondary) custom.prompt = 'select_account consent';
      else if (opts.loginHint) custom.login_hint = opts.loginHint;
      provider.setCustomParameters(custom);

      var result = null;
      var user = w.auth.currentUser;
      var isGooglePrimary = user && user.providerData && user.providerData.some(function(p) { return p.providerId === 'google.com'; });
      if (!opts.secondary && user && isGooglePrimary && (!opts.loginHint || opts.loginHint === user.email)) {
        result = await user.reauthenticateWithPopup(provider).catch(function() {
          return _getSecondaryAuth().signInWithPopup(provider);
        });
      } else {
        /* App Firebase isolée : n'écrase jamais la session principale S.user */
        result = await _getSecondaryAuth().signInWithPopup(provider);
      }

      var token = result && result.credential && result.credential.accessToken;
      if (!token) throw new Error('Jeton OAuth Google non reçu');
      var email = (result.user && result.user.email) || (user && user.email) || '';
      var isPrimary = !opts.secondary && (!user || !user.email || user.email === email || opts.isPrimary === true);
      var payload = {
        email: email,
        isPrimary: isPrimary,
        accessToken: token,
        expiresAt: Date.now() + 55 * 60 * 1000,
        connectedAt: Date.now()
      };
      try { localStorage.setItem(GWS_TOKEN_KEY, JSON.stringify(payload)); } catch(_) {}

      var st = loadState();
      st.googleAccounts = _mergeAccounts([payload], st.googleAccounts || []);
      if (isPrimary) {
        st.googleAccounts.forEach(function(a) { if (a.email !== email) a.isPrimary = false; });
      }
      st.activeGoogleEmail = email;
      if (st.calendar.mode === 'off') st.calendar.mode = 'native';
      if (st.gmail.mode === 'off') st.gmail.mode = 'native';
      if (st.gdrive.mode === 'off' && !st.userDisabledGdrive) st.gdrive.mode = 'native';
      await saveState(st);
      _mailLastError = null;
      if (w.toast) w.toast('Google Workspace connecté (' + (email || 'OAuth') + ')', 'success');
      return true;
    } catch(e) {
      console.warn('[GWS OAuth]', e);
      if (w.toast) w.toast('Connexion Google Workspace : ' + (e.message || 'annulée'), 'warning');
      return false;
    }
  }

  async function disconnectGoogleWorkspace(email) {
    var st = loadState();
    if (email) {
      st.googleAccounts = (st.googleAccounts || []).filter(function(a) { return a.email !== email; });
      if (st.activeGoogleEmail === email) {
        st.activeGoogleEmail = st.googleAccounts[0] ? st.googleAccounts[0].email : '';
      }
      try {
        var curRaw = JSON.parse(localStorage.getItem(GWS_TOKEN_KEY) || 'null');
        if (curRaw && curRaw.email === email) localStorage.removeItem(GWS_TOKEN_KEY);
      } catch(_) {}
    } else {
      st.googleAccounts = [];
      st.activeGoogleEmail = '';
      st.calendar.mode = 'off';
      st.gmail.mode = 'off';
      st.gdrive.mode = 'off';
      localStorage.removeItem(GWS_TOKEN_KEY);
    }
    await saveState(st);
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
      try {
        var curRaw = JSON.parse(localStorage.getItem(GWS_TOKEN_KEY) || 'null');
        if (curRaw && String(curRaw.email || '').toLowerCase() === String(email).toLowerCase()) {
          curRaw.expired = true;
          curRaw.expiresAt = Date.now() - 1000;
          localStorage.setItem(GWS_TOKEN_KEY, JSON.stringify(curRaw));
        }
      } catch(_) {}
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
    var accs = (st.googleAccounts || []).slice().sort(function(a, b) {
      if (a.isPrimary && !b.isPrimary) return -1;
      if (!a.isPrimary && b.isPrimary) return 1;
      return String(a.email || '').localeCompare(String(b.email || ''));
    });
    var map = (st.enabledAccounts && st.enabledAccounts[section]) || {};
    return accs.map(function(acc) {
      var emailKey = String(acc.email || '').toLowerCase();
      var enabled = map[emailKey] !== false;
      var valid = !!(acc.accessToken && (!acc.expiresAt || Date.now() < acc.expiresAt));
      return {
        email: acc.email,
        isPrimary: !!acc.isPrimary,
        enabled: enabled,
        valid: valid,
        expired: !valid,
        accessToken: acc.accessToken || ''
      };
    });
  }

  function getActiveTokensForSection(section) {
    return getAllAccountsForSection(section).filter(function(a) {
      return a.enabled && a.valid && a.accessToken;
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

  function renderAccountsStripHtml(section, reloadExpr) {
    var items = getAllAccountsForSection(section);
    var svcFlag = section === 'calendar' ? 'calendar' : (section === 'gdrive' ? 'gdrive' : 'gmail');
    if (!items.length) return '';
    var pills = items.map(function(it) {
      var safeEmail = _esc(it.email);
      var jsEmail = safeEmail.replace(/'/g, "\\'");
      return '<div class="gws-acc-pill' + (it.enabled ? ' enabled' : ' disabled') + (it.isPrimary ? ' primary' : '') + '">' +
        '<span class="gws-acc-dot ' + (it.valid ? 'ok' : 'exp') + '" title="' + (it.valid ? 'Session active' : 'Session à actualiser') + '"></span>' +
        '<span class="gws-acc-email" title="' + safeEmail + '">' + safeEmail + '</span>' +
        (it.isPrimary ? '<span class="gws-acc-prio">Principal</span>' : '') +
        (!it.valid ? '<button type="button" class="gws-acc-refresh" title="Actualiser le jeton" onclick="EVAConnectors.connectGoogleWorkspace({loginHint:\'' + jsEmail + '\',isPrimary:' + (!!it.isPrimary) + ',secondary:' + (!it.isPrimary) + '}).then(function(ok){if(ok){' + reloadExpr + ';}})">↻</button>' : '') +
        '<label class="eva-switch gws-acc-sw" title="' + (it.enabled ? 'Désactiver pour cette section' : 'Activer pour cette section') + '">' +
          '<input type="checkbox"' + (it.enabled ? ' checked' : '') + ' onchange="EVAConnectors.toggleAccountInSection(\'' + svcFlag + '\',\'' + jsEmail + '\',this.checked)">' +
          '<span class="eva-slider"></span>' +
        '</label>' +
      '</div>';
    }).join('');
    return '<div class="gws-accounts-strip">' +
      '<span class="gws-strip-lbl">Comptes :</span>' +
      pills +
      '<button type="button" class="gws-acc-add" onclick="EVAConnectors.connectGoogleWorkspace({secondary:true}).then(function(ok){if(ok){' + reloadExpr + ';}})">+ Compte</button>' +
    '</div>';
  }

  function syncViewsAfterProfile() {
    try {
      var st = loadState();
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(st)); } catch(_) {}
      var tok = getGoogleToken();
      if (tok) {
        try { localStorage.setItem(GWS_TOKEN_KEY, JSON.stringify(tok)); } catch(_) {}
      }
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
    var acc = (st.googleAccounts || []).find(function(a) { return a.email === email; });
    if (acc && acc.accessToken) {
      try { localStorage.setItem(GWS_TOKEN_KEY, JSON.stringify(acc)); } catch(_) {}
    }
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
  function buildSystemPromptAddendum() {
    var st = loadState();
    var parts = [];
    var disabled = [];
    if (st.calendar.mode !== 'off') {
      parts.push(
        '• Google Agenda [' + st.calendar.mode.toUpperCase() + (st.calendar.mcpUrl ? (' — ' + st.calendar.mcpUrl) : ' — source unique') + '] : ' +
        'utilise [ACTION:{"type":"gws_calendar","op":"list|create|update|delete","query":"...","range":"recent|upcoming","title":"...","start":"ISO","end":"ISO","id":"..."}] — toute écriture exige validation humaine.'
      );
    } else {
      disabled.push('Google Agenda');
    }
    if (st.gmail.mode !== 'off') {
      parts.push(
        '• Gmail [' + st.gmail.mode.toUpperCase() + (st.gmail.mcpUrl ? (' — ' + st.gmail.mcpUrl) : ' — source unique') + '] : ' +
        'utilise [ACTION:{"type":"gws_gmail","op":"list|read|draft|send|delete","query":"is:unread|newer_than:7d","to":"...","subject":"...","body":"...","id":"..."}] — JAMAIS d\'envoi ni suppression sans confirmation humaine.'
      );
    } else {
      disabled.push('Gmail');
    }
    if (st.gdrive.mode !== 'off') {
      parts.push('• Google Drive [' + st.gdrive.mode.toUpperCase() + (st.gdrive.mcpUrl ? (' — ' + st.gdrive.mcpUrl) : ' — natif') + '] : [ACTION:{"type":"gdrive_query","query":"nom du fichier ou vide pour récents"}].');
    } else {
      disabled.push('Google Drive');
    }
    if (st.spotify && st.spotify.mode !== 'off') {
      parts.push('• Spotify & Médias [' + st.spotify.mode.toUpperCase() + '] : connecté.');
    }
    if (st.notion.mode !== 'off') {
      parts.push('• Notion [' + st.notion.mode.toUpperCase() + '] : actif en complément des Notes E.V.A (jamais en doublon).');
    }
    if (st.github.mode !== 'off') {
      parts.push('• GitHub [' + st.github.mode.toUpperCase() + '] : utilise [ACTION:{"type":"github_query","op":"repos|issues|search","repo":"owner/repo","query":"..."}].');
    }
    if (st.slack.mode !== 'off' || st.discord.mode !== 'off') {
      parts.push('• Slack/Discord : message webhook via [ACTION:{"type":"slack_query","service":"slack|discord","message":"..."}] (validation requise).');
    }
    if (st.customMcps && st.customMcps.length) {
      st.customMcps.forEach(function(m) {
        if (m.enabled === false) {
          disabled.push(m.name);
          return;
        }
        if (m.type === 'codemod') {
          parts.push('• Code Mode « ' + m.name + ' » : exécute via [ACTION:{"type":"codemod_call","connector":"' + m.name + '","args":{...}}]' + (m.tool ? (' (action: ' + m.tool + ')') : ''));
        } else {
          var tList = (m.tools || []).map(function(t) { return t.name; }).slice(0, 8).join(', ');
          parts.push('• MCP « ' + m.name + ' » : appelle un outil via [ACTION:{"type":"mcp_call","server":"' + m.name + '","tool":"<nom>","args":{...}}]' + (tList ? (' (outils: ' + tList + ')') : ''));
        }
      });
    }
    var out = '';
    if (parts.length) {
      out += '\n\n[CONNECTEURS ACTIFS — EXÉCUTION DIRECTE]\n' +
        'RÈGLE OBLIGATOIRE : Si l\'utilisateur demande ses rendez-vous/agenda, ses e-mails ou ses fichiers Drive, inclus IMPÉRATIVEMENT le tag [ACTION:{...}] correspondant dans cette réponse (sans promettre "je vais consulter" sans tag).\n' +
        parts.join('\n');
    }
    if (disabled.length) {
      out += '\n[CONNECTEURS DÉSACTIVÉS PAR L\'UTILISATEUR] : ' + disabled.join(', ') + ' — indique clairement à l\'utilisateur qu\'il(s) sont désactivé(s) et peuvent être réactivés dans Paramètres → Connecteurs.';
    }
    return out;
  }

  function _formatEventTime(ev) {
    var raw = (ev.start && (ev.start.dateTime || ev.start.date)) || ev.date || '';
    if (!raw) return '';
    try {
      var d = new Date(raw);
      if (isNaN(d.getTime())) return String(raw);
      if (raw.length <= 10) {
        return d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · Journée';
      }
      return d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' +
             d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    } catch(_) { return String(raw); }
  }

  /* ── Agent Google Agenda ── */
  async function handleCalendarAction(action) {
    var st = loadState();
    if (st.calendar && st.calendar.mode === 'off') {
      return { disabled: true, service: 'Google Agenda', note: 'Google Agenda est désactivé dans Paramètres → Connecteurs.' };
    }
    var tok = getGoogleToken(null, 'calendar');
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
    if (op === 'list' || op === 'search') {
      var localEvs = (w.S && Array.isArray(w.S.events)) ? w.S.events : [];
      if (!tok) {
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
          events: mappedLocal,
          note: 'Connectez Google Workspace dans Paramètres → Connecteurs pour synchroniser Google Agenda.'
        };
      }
      var daysBack = /recen|récen|hier|dernier|pass|semaine/i.test((action.query || '') + ' ' + (action.range || '') + ' ' + (action.userText || '')) ? 14 : 2;
      var minDate = new Date(Date.now() - daysBack * 86400000);
      minDate.setHours(0, 0, 0, 0);
      var qParam = action.query ? ('&q=' + encodeURIComponent(action.query)) : '';
      var r = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=15&timeMin=' + encodeURIComponent(minDate.toISOString()) + qParam, {
        headers: { 'Authorization': 'Bearer ' + tok.accessToken }
      });
      if (r.status === 401) {
        await markGoogleAccountExpired(tok.email);
        return { needsAuth: true, service: 'Google Agenda' };
      }
      if (!r.ok) throw new Error('Google Agenda HTTP ' + r.status);
      var j = await r.json();
      var gItems = (j.items || []).map(function(ev) {
        return {
          id: ev.id || '',
          title: ev.summary || '(Sans titre)',
          when: _formatEventTime(ev),
          start: (ev.start && (ev.start.dateTime || ev.start.date)) || '',
          end: (ev.end && (ev.end.dateTime || ev.end.date)) || '',
          location: ev.location || '',
          link: ev.htmlLink || '',
          source: 'google'
        };
      });
      return { mode: 'google', account: tok.email || '', events: gItems };
    }
    var calConfirmOpts = {
      service: 'calendar',
      badge: '📅 Agent Agenda',
      badgeCls: 'agent-calendar',
      summary: (op === 'delete' ? 'Supprimer l\'événement : ' : (op === 'update' ? 'Modifier l\'événement : ' : 'Créer un événement : ')) + (action.title || 'Sans titre'),
      details: [
        action.start ? ('Début : ' + action.start) : '',
        action.end ? ('Fin : ' + action.end) : '',
        action.description ? ('Détails : ' + action.description) : ''
      ].filter(Boolean).join(' · '),
      confirmLabel: op === 'delete' ? '🗑️ Confirmer la suppression' : '✓ Confirmer dans Agenda',
      onConfirm: async function() {
        var t = getGoogleToken(null, 'calendar');
        if (!t) {
          if (w.db && w.S && w.S.user && op === 'create') {
            await w.db.collection('users').doc(w.S.user.uid).collection('events').add({
              title: action.title || 'Événement EVA',
              date: (action.start || new Date().toISOString()).slice(0, 10),
              time: (action.start && action.start.includes('T')) ? action.start.split('T')[1].slice(0, 5) : '',
              description: action.description || '',
              createdAt: w.timestamp ? w.timestamp() : new Date()
            });
            return 'Événement enregistré dans votre Agenda E.V.A ✓';
          }
          throw new Error('Compte Google Workspace requis pour cette opération');
        }
        if (op === 'create') {
          var cr = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + t.accessToken, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              summary: action.title || 'Événement EVA',
              description: action.description || '',
              start: { dateTime: action.start || new Date(Date.now() + 3600000).toISOString() },
              end:   { dateTime: action.end || new Date(Date.now() + 7200000).toISOString() }
            })
          });
          if (!cr.ok) throw new Error('Création Google Agenda HTTP ' + cr.status);
          return 'Événement ajouté à Google Agenda ✓';
        }
        if (op === 'delete' && action.id) {
          var dr = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events/' + encodeURIComponent(action.id), {
            method: 'DELETE',
            headers: { 'Authorization': 'Bearer ' + t.accessToken }
          });
          if (!dr.ok) throw new Error('Suppression Google Agenda HTTP ' + dr.status);
          return 'Événement supprimé de Google Agenda ✓';
        }
        if (op === 'update' && action.id) {
          var ur = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events/' + encodeURIComponent(action.id), {
            method: 'PATCH',
            headers: { 'Authorization': 'Bearer ' + t.accessToken, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              summary: action.title,
              description: action.description,
              start: action.start ? { dateTime: action.start } : undefined,
              end: action.end ? { dateTime: action.end } : undefined
            })
          });
          if (!ur.ok) throw new Error('Modification Google Agenda HTTP ' + ur.status);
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
    var tok = getGoogleToken(null, 'gmail');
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
    if (!tok) {
      if (!action._structured && w.appendMsg) {
        w.appendMsg('eva', 'Connectez **Google Workspace** dans **Paramètres → Connecteurs** ou l\'onglet **Mails** pour accéder à Gmail.');
      }
      return { needsAuth: true, service: 'Gmail' };
    }
    if (op === 'list' || op === 'read') {
      var q = action.query || 'newer_than:7d';
      var lr = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=6&q=' + encodeURIComponent(q), {
        headers: { 'Authorization': 'Bearer ' + tok.accessToken }
      });
      if (lr.status === 401) {
        await markGoogleAccountExpired(tok.email);
        return { needsAuth: true, service: 'Gmail' };
      }
      if (!lr.ok) throw new Error('Gmail HTTP ' + lr.status);
      var lj = await lr.json();
      var msgs = lj.messages || [];
      var details = [];
      for (var i = 0; i < Math.min(msgs.length, 6); i++) {
        var mr = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/' + msgs[i].id + '?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date', {
          headers: { 'Authorization': 'Bearer ' + tok.accessToken }
        });
        if (mr.ok) {
          var mj = await mr.json();
          var hdrs = {};
          (mj.payload && mj.payload.headers || []).forEach(function(h) { hdrs[h.name] = h.value; });
          details.push({ id: msgs[i].id, from: hdrs.From || '?', subject: hdrs.Subject || '(Sans objet)', date: hdrs.Date || '', snippet: mj.snippet || '' });
        }
      }
      if (!action._structured) renderGmailListCard(details);
      return { account: tok.email || '', query: q, emails: details };
    }

    var isDelete = op === 'delete';
    var mailConfirmOpts = {
      service: 'gmail',
      badge: '✉️ Agent Gmail',
      badgeCls: 'agent-gmail',
      summary: isDelete ? ('Supprimer cet e-mail (' + (action.id || '?') + ')') : ('E-mail prêt vers ' + (action.to || '(destinataire à confirmer)') + (tok.email ? (' (via ' + tok.email + ')') : '')),
      details: isDelete ? 'Suppression définitive — confirmation humaine requise.' : ('Objet : ' + (action.subject || 'Message de E.V.A') + '\nMessage : ' + (action.body || '')),
      confirmLabel: isDelete ? '🗑️ Confirmer la suppression' : '✉️ Envoyer cet e-mail',
      onConfirm: async function() {
        var t = getGoogleToken(tok.email, 'gmail');
        if (!t) throw new Error('Session Google Workspace expirée');
        if (isDelete && action.id) {
          if (!confirm('DOUBLE CONFIRMATION : Déplacer ce message Gmail vers la corbeille ?')) throw new Error('Annulé par l\'utilisateur');
          var dr = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/' + encodeURIComponent(action.id) + '/trash', {
            method: 'POST', headers: { 'Authorization': 'Bearer ' + t.accessToken }
          });
          if (!dr.ok) throw new Error('Gmail trash HTTP ' + dr.status);
          return 'E-mail mis à la corbeille ✓';
        }
        var subj = action.subject || 'Message';
        var rawMime = 'To: ' + (action.to || '') + '\r\nSubject: =?UTF-8?B?' + btoa(unescape(encodeURIComponent(subj))) + '?=\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n' + (action.body || '');
        var encoded = btoa(unescape(encodeURIComponent(rawMime))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        var sr = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + t.accessToken, 'Content-Type': 'application/json' },
          body: JSON.stringify({ raw: encoded })
        });
        if (!sr.ok) throw new Error('Envoi Gmail HTTP ' + sr.status);
        return 'E-mail envoyé à ' + action.to + ' ✓';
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
      var tok = getGoogleToken(null, 'gdrive');
      if (!tok) {
        if (!action._structured && w.appendMsg) w.appendMsg('eva', 'Connectez Google Workspace dans Paramètres → Connecteurs pour rechercher dans Google Drive.');
        return { needsAuth: true, service: 'Google Drive' };
      }
      var rawQ = String(action.query || '').trim();
      var driveQ = rawQ
        ? ("name contains '" + rawQ.replace(/'/g, "\\'") + "' and trashed = false")
        : 'trashed = false';
      var r = await fetch('https://www.googleapis.com/drive/v3/files?pageSize=10&orderBy=modifiedTime%20desc&fields=files(id,name,mimeType,modifiedTime,size,webViewLink)&q=' + encodeURIComponent(driveQ), {
        headers: { 'Authorization': 'Bearer ' + tok.accessToken }
      });
      if (r.status === 401) {
        await markGoogleAccountExpired(tok.email);
        return { needsAuth: true, service: 'Google Drive' };
      }
      if (!r.ok) throw new Error('Drive HTTP ' + r.status);
      var dj = await r.json();
      if (!action._structured && w.appendMsg) {
        var lines = (dj.files || []).map(function(f) { return '- [' + f.name + '](' + (f.webViewLink || '#') + ')'; }).join('\n') || 'Aucun fichier trouvé.';
        w.appendMsg('eva', '**Google Drive** :\n' + lines);
      }
      return { account: tok.email || '', query: rawQ, files: dj.files || [] };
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

  async function runActionStructured(action) {
    if (!action || !action.type) return null;
    var act = Object.assign({}, action, { _structured: true });
    if (act.type === 'gws_calendar') {
      var cRes = await handleCalendarAction(act);
      if (!cRes) return null;
      if (cRes.disabled || cRes.needsAuth || cRes.pendingConfirmation) return cRes;
      var cItems = cRes.events || [];
      return {
        kind: 'agenda',
        data: cRes,
        cardBlock: '```eva-agenda\n' + JSON.stringify({
          title: 'Agenda ' + (cRes.mode === 'google' ? 'Google' : 'E.V.A'),
          account: cRes.account || '',
          mode: cRes.mode || 'google',
          events: cItems.slice(0, 10)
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
        cardBlock: '```eva-mail\n' + JSON.stringify({
          title: 'Boîte Gmail',
          account: mRes.account || '',
          query: mRes.query || '',
          emails: mItems.slice(0, 6)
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
        cardBlock: '```eva-drive\n' + JSON.stringify({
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

  /* ── UI Cards (Confirmation / Gmail List / Onboarding) ── */
  function renderConfirmationCard(opts) {
    var list = document.getElementById('messagesList');
    if (!list) return;
    var div = document.createElement('div');
    div.className = 'message eva';
    div.innerHTML =
      '<div class="msg-content" style="max-width:520px;">' +
        '<div class="eva-agent-badge ' + _esc(opts.badgeCls || '') + '">' + _esc(opts.badge || 'Connecteur') + '</div>' +
        '<div class="msg-bubble" style="background:#18181c;border:1px solid rgba(0,212,255,0.28);border-radius:14px;padding:14px 16px;">' +
          '<div style="font-weight:700;font-size:0.9em;color:#ededf2;margin-bottom:6px;">' + _esc(opts.summary) + '</div>' +
          (opts.details ? '<div style="font-size:0.78em;color:#9a9aa8;white-space:pre-wrap;margin-bottom:12px;">' + _esc(opts.details) + '</div>' : '') +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;" class="gws-confirm-actions">' +
            '<button type="button" class="btn btn-primary gws-yes" style="padding:7px 14px;font-size:0.78em;">' + _esc(opts.confirmLabel || '✓ Confirmer') + '</button>' +
            '<button type="button" class="btn btn-secondary gws-no" style="padding:7px 14px;font-size:0.78em;">✕ Annuler</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    list.appendChild(div);
    list.scrollTop = list.scrollHeight;
    var yesBtn = div.querySelector('.gws-yes');
    var noBtn = div.querySelector('.gws-no');
    var box = div.querySelector('.gws-confirm-actions');
    yesBtn.onclick = async function() {
      yesBtn.disabled = true; noBtn.disabled = true;
      yesBtn.textContent = '⏳ Exécution...';
      try {
        var msg = await opts.onConfirm();
        box.innerHTML = '<span style="color:#4ade80;font-size:0.8em;font-weight:700;">' + _esc(msg || 'Action validée ✓') + '</span>';
      } catch(e) {
        box.innerHTML = '<span style="color:#f87171;font-size:0.8em;">Erreur : ' + _esc(e.message) + '</span>';
      }
    };
    noBtn.onclick = function() {
      box.innerHTML = '<span style="color:#9a9aa8;font-size:0.8em;">Action annulée par l\'utilisateur.</span>';
    };
  }

  function renderGmailListCard(emails) {
    var list = document.getElementById('messagesList');
    if (!list) return;
    var div = document.createElement('div');
    div.className = 'message eva';
    var itemsHtml = emails.length
      ? emails.map(function(m) {
          return '<div style="padding:8px 10px;border-bottom:1px solid rgba(255,255,255,0.06);">' +
            '<div style="font-size:0.8em;font-weight:700;color:#ededf2;">' + _esc(m.subject) + '</div>' +
            '<div style="font-size:0.7em;color:#00d4ff;">' + _esc(m.from) + '</div>' +
            '<div style="font-size:0.73em;color:#9a9aa8;margin-top:2px;">' + _esc(m.snippet) + '</div>' +
          '</div>';
        }).join('')
      : '<div style="padding:10px;font-size:0.8em;color:#9a9aa8;">Aucun message trouvé pour cette requête.</div>';
    div.innerHTML =
      '<div class="msg-content" style="max-width:560px;">' +
        '<div class="eva-agent-badge agent-gmail">✉️ Gmail · ' + emails.length + ' message(s)</div>' +
        '<div class="msg-bubble" style="background:#18181c;border:1px solid rgba(255,255,255,0.09);border-radius:14px;overflow:hidden;">' + itemsHtml + '</div>' +
      '</div>';
    list.appendChild(div);
    list.scrollTop = list.scrollHeight;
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
      localStorage.setItem(ONBOARDING_DISMISSED_KEY, '1');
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
    var accs = st.googleAccounts || [];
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
      var valid = acc.accessToken && (!acc.expiresAt || Date.now() < acc.expiresAt);
      return '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;border-radius:9px;background:#131317;border:1px solid ' + (isActive ? 'rgba(0,212,255,0.35)' : 'rgba(255,255,255,0.07)') + ';flex-wrap:wrap;">' +
        '<div style="min-width:0;flex:1;">' +
          '<div style="display:flex;align-items:center;gap:7px;font-size:0.8em;font-weight:600;color:#f4f4f8;">' +
            '<span style="width:7px;height:7px;border-radius:50%;background:' + (valid ? '#4ade80' : '#f59e0b') + ';flex-shrink:0;"></span>' +
            '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _esc(acc.email) + '</span>' +
            '<span style="font-size:0.82em;padding:1px 7px;border-radius:999px;background:rgba(255,255,255,0.06);color:#9ca3af;">' + (acc.isPrimary ? 'Principal' : 'Secondaire') + '</span>' +
          '</div>' +
          '<div style="font-size:0.7em;color:var(--text-muted);margin-top:2px;">' + (valid ? (isActive ? 'Actif pour Mails & Agenda' : 'Prêt en arrière-plan') : 'Jeton expiré — cliquez sur Reconnecter') + '</div>' +
        '</div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
          (!isActive && valid ? '<button type="button" class="btn btn-secondary" style="font-size:0.72em;padding:4px 9px;" onclick="window.EVAConnectors.uiSwitchGoogle(\'' + _esc(acc.email) + '\')">Utiliser</button>' : '') +
          (!valid ? '<button type="button" class="btn btn-primary" style="font-size:0.72em;padding:4px 9px;" onclick="window.EVAConnectors.connectGoogleWorkspace({loginHint:\'' + _esc(acc.email) + '\',secondary:' + (!acc.isPrimary) + '}).then(function(){renderSettings(\'connectors\')})">Reconnecter</button>' : '') +
          '<button type="button" class="btn btn-secondary" style="font-size:0.72em;padding:4px 9px;color:#f87171;" onclick="window.EVAConnectors.uiRemoveGoogle(\'' + _esc(acc.email) + '\')">Retirer</button>' +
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
              (!accs.length ? '<button type="button" class="btn btn-primary" style="font-size:0.75em;padding:6px 13px;" onclick="window.EVAConnectors.connectGoogleWorkspace({isPrimary:true}).then(function(){renderSettings(\'connectors\')})">Connecter Google (Principal)</button>' : '') +
              '<button type="button" class="btn btn-secondary" style="font-size:0.75em;padding:6px 12px;" onclick="window.EVAConnectors.connectGoogleWorkspace({secondary:true}).then(function(){renderSettings(\'connectors\')})">+ Compte secondaire</button>' +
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
        if (getGoogleToken()) return;
        if (localStorage.getItem(ONBOARDING_DISMISSED_KEY) === '1') return;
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
    syncViewsAfterProfile: syncViewsAfterProfile,
    syncNavVisibility: syncNavVisibility,
    getAllAccountsForSection: getAllAccountsForSection,
    getActiveTokensForSection: getActiveTokensForSection,
    toggleAccountInSection: toggleAccountInSection,
    renderAccountsStripHtml: renderAccountsStripHtml,
    setServiceMode: setServiceMode,
    buildSystemPromptAddendum: buildSystemPromptAddendum,
    handleCalendarAction: handleCalendarAction,
    handleGmailAction: handleGmailAction,
    handleGithubQuery: handleGithubQuery,
    handleConnectorAction: handleConnectorAction,
    runActionStructured: runActionStructured,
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
    uiRemoveGoogle: async function(email) {
      await disconnectGoogleWorkspace(email);
      var c = document.getElementById('settingsContent');
      if (c) renderSettingsSection(c);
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
  var _mailQuery = '';
  var _mailItems = [];
  var _mailSelected = null;
  var _mailLastError = null;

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
    frame.srcdoc = _sanitizeEmailHtml(item.html);
    frame.onload = function() {
      try {
        var doc = frame.contentDocument || (frame.contentWindow && frame.contentWindow.document);
        if (doc && doc.documentElement) {
          var h = Math.max(doc.documentElement.scrollHeight || 0, doc.body ? doc.body.scrollHeight : 0);
          frame.style.height = Math.max(240, Math.min(h + 24, 1800)) + 'px';
        }
      } catch(_) {
        frame.style.height = '480px';
      }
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

  function _renderMailView() {
    var root = document.getElementById('mailViewBody');
    if (!root) return;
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

    var allAccs = getAllAccountsForSection('gmail');
    var activeToks = getActiveTokensForSection('gmail');
    var stripHtml = renderAccountsStripHtml('gmail', 'EVAMail.load()');

    if (!allAccs.length) {
      root.innerHTML =
        '<div class="mail-onboard-card">' +
          '<div style="width:40px;height:40px;border-radius:10px;background:rgba(0,212,255,0.1);color:#00d4ff;display:flex;align-items:center;justify-content:center;margin-bottom:12px;">' + _CONN_SVG.gmail + '</div>' +
          '<div style="font-size:1.05em;font-weight:700;color:#f4f4f8;margin-bottom:6px;">Connectez Google Workspace à E.V.A</div>' +
          '<p style="font-size:0.84em;color:#9a9aa8;line-height:1.6;margin-bottom:14px;">Une seule connexion synchronise Gmail, Google Agenda et Google Drive ensemble.</p>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
            '<button type="button" class="btn btn-primary" onclick="EVAMail.connect()">Connecter Google (Gmail, Agenda &amp; Drive)</button>' +
            '<button type="button" class="btn btn-secondary" onclick="EVAConnectors.connectGoogleWorkspace({secondary:true}).then(function(){EVAMail.load()})">+ Compte secondaire</button>' +
          '</div>' +
          '<div class="gws-unverified-tip">En cas d\'alerte Google « application non vérifiée », cliquez sur <strong>Paramètres avancés → Accéder</strong> et cochez toutes les cases.</div>' +
        '</div>';
      return;
    }

    if (!activeToks.length) {
      var anyEnabled = allAccs.some(function(a) { return a.enabled; });
      root.innerHTML =
        '<div class="mail-shell">' +
          stripHtml +
          '<div class="mail-onboard-card">' +
            '<div style="font-size:1.02em;font-weight:700;color:#f4f4f8;margin-bottom:6px;">' + (anyEnabled ? 'Session Gmail à actualiser' : 'Aucun compte mail activé') + '</div>' +
            '<p style="font-size:0.84em;color:#9a9aa8;line-height:1.6;margin-bottom:12px;">' + (anyEnabled ? 'Vos comptes sont mémorisés. Cliquez sur ↻ sur l\'adresse souhaitée ci-dessus pour rafraîchir la session.' : 'Activez au moins une adresse e-mail dans la barre ci-dessus.') + '</p>' +
          '</div>' +
        '</div>';
      return;
    }

    if (_mailLastError) {
      var err = _mailLastError;
      var isScope = /scope|insufficient|permission/i.test((err.reason || '') + ' ' + (err.detail || ''));
      var isApiOff = /not been used|disabled|accessNotConfigured/i.test((err.reason || '') + ' ' + (err.detail || ''));
      var firstTok = activeToks[0];
      root.innerHTML =
        '<div class="mail-shell">' +
          stripHtml +
          '<div class="mail-onboard-card">' +
            '<div style="font-size:1em;font-weight:700;color:#f87171;margin-bottom:6px;">Accès Gmail indisponible (HTTP ' + _esc(err.status) + ')</div>' +
            '<div style="font-size:0.82em;color:#d4d4dc;line-height:1.55;margin-bottom:12px;">' +
              (isApiOff
                ? 'Le service Gmail n\'est pas encore actif pour cette application.'
                : isScope
                  ? 'La permission Gmail n\'a pas été cochée lors de la connexion Google de <strong>' + _esc(firstTok.email) + '</strong>.'
                  : _esc(err.detail || 'Erreur de connexion Gmail.')) +
            '</div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
              '<button type="button" class="btn btn-primary" onclick="EVAConnectors.connectGoogleWorkspace({loginHint:\'' + _esc(firstTok.email || '') + '\',isPrimary:' + (!!firstTok.isPrimary) + ',secondary:' + (!firstTok.isPrimary) + '}).then(function(ok){if(ok)EVAMail.load()})">Ré-autoriser</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      return;
    }

    var listHtml = _mailItems.length
      ? _mailItems.map(function(m) {
          var act = _mailSelected && _mailSelected.id === m.id ? ' active' : '';
          var senderClean = String(m.from || '?').replace(/<[^>]+>/g, '').replace(/"/g, '').trim() || m.from || '?';
          var ini = senderClean.charAt(0).toUpperCase() || '?';
          return '<div class="mail-row' + act + '" onclick="EVAMail.openMsg(\'' + _esc(m.id) + '\')">' +
            '<div class="mail-row-top">' +
              '<span class="mail-row-ava">' + _esc(ini) + '</span>' +
              '<div style="min-width:0;flex:1;">' +
                '<div class="mail-row-from">' + _esc(senderClean) + '</div>' +
                (m.accountEmail ? '<div class="mail-row-acc">' + _esc(m.accountEmail) + '</div>' : '') +
              '</div>' +
            '</div>' +
            '<div class="mail-row-subj">' + _esc(m.subject) + '</div>' +
            '<div class="mail-row-snip">' + _esc(m.snippet) + '</div>' +
          '</div>';
        }).join('')
      : '<div style="padding:28px;text-align:center;color:#9a9aa8;font-size:0.84em;">Aucun e-mail trouvé pour ce filtre.</div>';

    var aiBoxHtml = '';
    if (_mailSelected && _mailSelected._aiSummaryState) {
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
    if (_mailSelected) {
      if (_mailSelected.loadingBody) {
        bodyHtml = '<div class="mail-reader-body" style="color:var(--text-muted);">Chargement complet du message et des images...</div>';
      } else if (_mailSelected.html) {
        bodyHtml = '<div class="mail-iframe-wrap"><iframe id="mailHtmlFrame" class="mail-html-frame" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" title="Contenu HTML de l\'e-mail"></iframe></div>';
      } else {
        bodyHtml = '<div class="mail-reader-body">' + _linkifyEscapedText(_mailSelected.body || _mailSelected.snippet || '(Contenu vide)') + '</div>';
      }
    }

    var readerHtml = _mailSelected
      ? '<div class="mail-reader-mobile-back"><button type="button" class="btn btn-secondary" style="font-size:0.76em;padding:5px 11px;" onclick="EVAMail.backToList()">← Boîte de réception</button>' + (_mailSelected.accountEmail ? '<span class="mail-row-acc">' + _esc(_mailSelected.accountEmail) + '</span>' : '') + '</div>' +
        '<div class="mail-reader-head">' +
          '<div class="mail-reader-subj">' + _esc(_mailSelected.subject) + '</div>' +
          '<div class="mail-reader-meta">De : <strong>' + _esc(_mailSelected.from) + '</strong>' + (_mailSelected.date ? ' · ' + _esc(_mailSelected.date) : '') + '</div>' +
        '</div>' +
        '<div class="mail-reader-actions">' +
          '<button type="button" class="btn btn-primary" style="font-size:0.78em;padding:6px 12px;" onclick="EVAMail.askEvaSummarize()">Résumer avec EVA</button>' +
          '<button type="button" class="btn btn-secondary" style="font-size:0.78em;padding:6px 12px;" onclick="EVAMail.askEvaReply()">Répondre</button>' +
          '<button type="button" class="btn btn-secondary" style="font-size:0.78em;padding:6px 12px;color:#f87171;" onclick="EVAMail.trashMsg(\'' + _esc(_mailSelected.id) + '\')">Corbeille</button>' +
        '</div>' +
        aiBoxHtml +
        bodyHtml
      : '<div style="margin:auto;text-align:center;color:#9a9aa8;font-size:0.86em;padding:24px;">Sélectionnez un e-mail pour l\'afficher en HTML complet ou le résumer avec E.V.A.</div>';

    root.innerHTML =
      '<div class="mail-shell">' +
        stripHtml +
        '<div class="mail-toolbar">' +
          '<div class="mail-tabs">' +
            '<button type="button" class="mail-tab' + (_mailFilter === 'inbox' ? ' active' : '') + '" onclick="EVAMail.setFilter(\'inbox\')">Récents</button>' +
            '<button type="button" class="mail-tab' + (_mailFilter === 'unread' ? ' active' : '') + '" onclick="EVAMail.setFilter(\'unread\')">Non lus</button>' +
            '<button type="button" class="mail-tab' + (_mailFilter === 'sent' ? ' active' : '') + '" onclick="EVAMail.setFilter(\'sent\')">Envoyés</button>' +
          '</div>' +
          '<input type="search" id="mailSearchInput" class="mail-search" placeholder="Rechercher un expéditeur, objet..." value="' + _esc(_mailQuery) + '" onkeydown="if(event.key===\'Enter\')EVAMail.search(this.value)">' +
        '</div>' +
        '<div class="mail-grid' + (_mailSelected ? ' has-selection' : '') + '">' +
          '<div class="mail-list">' + listHtml + '</div>' +
          '<div class="mail-reader">' + readerHtml + '</div>' +
        '</div>' +
      '</div>';

    if (_mailSelected && _mailSelected.html && !_mailSelected.loadingBody) {
      _mountMailIframe(_mailSelected);
    }
  }

  w.EVAMail = {
    connect: async function() {
      var ok = await connectGoogleWorkspace({ isPrimary: true });
      if (ok) this.load();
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
    setFilter: function(f) {
      _mailFilter = f;
      this.load();
    },
    search: function(q) {
      _mailQuery = String(q || '').trim();
      this.load();
    },
    load: async function() {
      var st = loadState();
      if (st.gmail && st.gmail.mode !== 'native') {
        if (st.gmail.mode === 'mcp' || st.gmail.mode === 'codemod') {
          await runCustomSectionQuery('gmail', 'mail', '');
        } else {
          _renderMailView();
        }
        return;
      }
      var toks = getActiveTokensForSection('gmail');
      if (!toks.length) { _renderMailView(); return; }
      _mailLastError = null;
      var root = document.getElementById('mailViewBody');
      if (root && !_mailItems.length) root.innerHTML = '<div class="empty-state"><p>Synchronisation Gmail...</p></div>';
      try {
        var qParts = [];
        if (_mailFilter === 'unread') qParts.push('is:unread');
        else if (_mailFilter === 'sent') qParts.push('in:sent');
        if (_mailQuery) qParts.push(_mailQuery);
        var qStr = qParts.join(' ');
        var perAccLimit = toks.length > 1 ? 10 : 15;

        var results = await Promise.all(toks.map(async function(tok) {
          try {
            var lr = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=' + perAccLimit + (qStr ? ('&q=' + encodeURIComponent(qStr)) : ''), {
              headers: { 'Authorization': 'Bearer ' + tok.accessToken }
            });
            if (lr.status === 401) {
              await markGoogleAccountExpired(tok.email);
              return { error: null, items: [] };
            }
            if (!lr.ok) {
              var ej = await lr.json().catch(function() { return {}; });
              return {
                error: {
                  status: lr.status,
                  reason: (ej.error && ej.error.errors && ej.error.errors[0] && ej.error.errors[0].reason) || (ej.error && ej.error.status) || '',
                  detail: (ej.error && ej.error.message) || ('Gmail HTTP ' + lr.status)
                },
                items: []
              };
            }
            var lj = await lr.json();
            var ids = (lj.messages || []).slice(0, perAccLimit);
            var loaded = await Promise.all(ids.map(async function(item) {
              var mr = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/' + item.id + '?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date', {
                headers: { 'Authorization': 'Bearer ' + tok.accessToken }
              });
              if (!mr.ok) return null;
              var mj = await mr.json();
              var h = {};
              (mj.payload && mj.payload.headers || []).forEach(function(x) { h[x.name] = x.value; });
              var dTs = h.Date ? (Date.parse(h.Date) || 0) : 0;
              return {
                id: item.id,
                accountEmail: tok.email,
                isPrimary: tok.isPrimary,
                from: h.From || '?',
                subject: h.Subject || '(Sans objet)',
                date: h.Date || '',
                dateTs: dTs,
                snippet: mj.snippet || '',
                body: null
              };
            }));
            return { error: null, items: loaded.filter(Boolean) };
          } catch(e) {
            return { error: { status: 0, detail: e.message }, items: [] };
          }
        }));

        var merged = [];
        var firstErr = null;
        results.forEach(function(r) {
          if (r.items && r.items.length) merged = merged.concat(r.items);
          else if (r.error && !firstErr) firstErr = r.error;
        });
        if (!merged.length && firstErr) _mailLastError = firstErr;
        merged.sort(function(a, b) {
          if ((b.dateTs || 0) !== (a.dateTs || 0)) return (b.dateTs || 0) - (a.dateTs || 0);
          return (b.isPrimary ? 1 : 0) - (a.isPrimary ? 1 : 0);
        });
        _mailItems = merged;
        _renderMailView();
      } catch(e) {
        if (w.toast) w.toast('Erreur chargement Gmail : ' + e.message, 'error');
        _renderMailView();
      }
    },
    openMsg: async function(id) {
      var item = _mailItems.find(function(x) { return x.id === id; });
      if (!item) return;
      var tok = (item.accountEmail ? getGoogleToken(item.accountEmail) : null) || getGoogleToken();
      if (!tok) return;
      _mailSelected = item;
      if (item.html === undefined && item.body === null) {
        item.loadingBody = true;
      }
      _renderMailView();
      if (item.loadingBody) {
        try {
          var r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/' + encodeURIComponent(id) + '?format=full', {
            headers: { 'Authorization': 'Bearer ' + tok.accessToken }
          });
          if (r.ok) {
            var full = await r.json();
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
                    var ar = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/' + encodeURIComponent(id) + '/attachments/' + encodeURIComponent(p.attachmentId), {
                      headers: { 'Authorization': 'Bearer ' + tok.accessToken }
                    });
                    if (ar.ok) {
                      var aj = await ar.json();
                      b64data = aj.data || '';
                    }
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
          }
        } catch(_) {}
        item.loadingBody = false;
        _mailSelected = item;
        _renderMailView();
      }
    },
    openMsgById: async function(id) {
      if (w.setView) w.setView('mail');
      var tok = getGoogleToken(null, 'gmail');
      if (!tok || !id) return;
      if (!_mailItems.length) await this.load();
      if (_mailItems.find(function(x) { return x.id === id; })) {
        await this.openMsg(id);
      } else {
        try {
          var mr = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/' + encodeURIComponent(id) + '?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date', {
            headers: { 'Authorization': 'Bearer ' + tok.accessToken }
          });
          if (mr.ok) {
            var mj = await mr.json();
            var h = {};
            (mj.payload && mj.payload.headers || []).forEach(function(x) { h[x.name] = x.value; });
            var entry = { id: id, from: h.From || '?', subject: h.Subject || '(Sans objet)', date: h.Date || '', snippet: mj.snippet || '', body: null };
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
      var cardMd = '**Résumé Mail — ' + item.subject + '**\n\n' + sum + '\n\n```eva-mail\n' + JSON.stringify({
        title: 'Mail sélectionné',
        account: (getGoogleToken() || {}).email || '',
        emails: [{ id: item.id, from: item.from, subject: item.subject, date: item.date || '', snippet: (item.snippet || '').slice(0, 160) }]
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
      var tok = (item && item.accountEmail ? getGoogleToken(item.accountEmail) : null) || getGoogleToken();
      if (!tok || !confirm('Déplacer cet e-mail vers la corbeille Gmail ?')) return;
      var r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/' + encodeURIComponent(id) + '/trash', {
        method: 'POST', headers: { 'Authorization': 'Bearer ' + tok.accessToken }
      });
      if (r.ok) {
        _mailItems = _mailItems.filter(function(x) { return x.id !== id; });
        if (_mailSelected && _mailSelected.id === id) _mailSelected = null;
        if (w.toast) w.toast('E-mail déplacé vers la corbeille ✓', 'success');
        _renderMailView();
      }
    },
    openCompose: function() {
      var tok = getGoogleToken(null, 'gmail');
      if (!tok) { this.connect(); return; }
      var root = document.getElementById('mailViewBody');
      if (!root) return;
      var existing = document.getElementById('mailComposeModal');
      if (existing) existing.remove();
      var ov = document.createElement('div');
      ov.id = 'mailComposeModal';
      ov.style.cssText = 'position:fixed;inset:0;z-index:99990;background:rgba(0,0,0,0.72);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px;';
      ov.innerHTML =
        '<div style="background:#18181c;border:1px solid rgba(255,255,255,0.12);border-radius:16px;max-width:480px;width:100%;padding:20px;display:flex;flex-direction:column;gap:10px;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;"><strong style="color:#00d4ff;">Nouveau message</strong><button type="button" onclick="this.closest(\'#mailComposeModal\').remove()" style="background:none;border:none;color:#9a9aa8;font-size:18px;cursor:pointer;">✕</button></div>' +
          '<input id="mcTo" type="email" class="form-input" placeholder="Destinataire (ex: contact@exemple.com)">' +
          '<input id="mcSubj" type="text" class="form-input" placeholder="Objet">' +
          '<textarea id="mcBody" class="form-textarea" rows="6" placeholder="Votre message..."></textarea>' +
          '<div style="display:flex;gap:8px;justify-content:flex-end;">' +
            '<button type="button" class="btn btn-secondary" onclick="this.closest(\'#mailComposeModal\').remove()">Annuler</button>' +
            '<button type="button" class="btn btn-primary" onclick="EVAMail.sendCompose()">Envoyer</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(ov);
    },
    sendCompose: async function() {
      var tok = getGoogleToken(null, 'gmail');
      if (!tok) return;
      var to = (document.getElementById('mcTo') || {}).value || '';
      var subj = (document.getElementById('mcSubj') || {}).value || '';
      var body = (document.getElementById('mcBody') || {}).value || '';
      if (!to.trim()) { if (w.toast) w.toast('Destinataire requis', 'warning'); return; }
      var rawMime = 'To: ' + to.trim() + '\r\nSubject: ' + subj.trim() + '\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n' + body;
      var encoded = btoa(unescape(encodeURIComponent(rawMime))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      var sr = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + tok.accessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw: encoded })
      });
      if (!sr.ok) { if (w.toast) w.toast('Erreur envoi HTTP ' + sr.status, 'error'); return; }
      var m = document.getElementById('mailComposeModal');
      if (m) m.remove();
      if (w.toast) w.toast('Message envoyé à ' + to.trim() + ' ✓', 'success');
      this.load();
    }
  };

  /* ═══════════════════════════════════════════════════════════════════════
     VUE GOOGLE DRIVE DÉDIÉE (#viewDrive)
     ═══════════════════════════════════════════════════════════════════════ */
  var _driveQuery = '';
  var _driveFilter = 'all';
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
    var stripHtml = renderAccountsStripHtml('gdrive', 'EVADrive.load()');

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
      root.innerHTML =
        '<div class="mail-shell">' +
          stripHtml +
          '<div class="mail-onboard-card">' +
            '<div style="font-size:1.02em;font-weight:700;color:#f4f4f8;margin-bottom:6px;">' + (anyEnabled ? 'Session Google Drive à actualiser' : 'Aucun compte Drive activé') + '</div>' +
            '<p style="font-size:0.84em;color:#9a9aa8;line-height:1.6;margin-bottom:12px;">' + (anyEnabled ? 'Cliquez sur ↻ sur l\'adresse souhaitée ci-dessus pour renouveler l\'autorisation.' : 'Activez au moins un compte Google dans la barre ci-dessus.') + '</p>' +
          '</div>' +
        '</div>';
      return;
    }

    if (_driveError) {
      var firstD = activeToks[0];
      root.innerHTML =
        '<div class="mail-shell">' +
          stripHtml +
          '<div class="mail-onboard-card">' +
            '<div style="font-size:1em;font-weight:700;color:#f87171;margin-bottom:6px;">Accès Google Drive indisponible (' + _esc(_driveError) + ')</div>' +
            '<p style="font-size:0.82em;color:#d4d4dc;line-height:1.55;margin-bottom:12px;">Ré-autorisez votre compte Google en cochant les permissions Google Drive.</p>' +
            '<button type="button" class="btn btn-primary" onclick="EVAConnectors.connectGoogleWorkspace({loginHint:\'' + _esc(firstD.email || '') + '\',isPrimary:' + (!!firstD.isPrimary) + ',secondary:' + (!firstD.isPrimary) + '}).then(function(ok){if(ok)EVADrive.load()})">Ré-autoriser Google Drive</button>' +
          '</div>' +
        '</div>';
      return;
    }

    var filesHtml = _driveFiles.length
      ? _driveFiles.map(function(f) {
          var meta = _driveKindMeta(f.mimeType);
          var dt = f.modifiedTime ? new Date(f.modifiedTime).toLocaleDateString('fr-FR', { day:'2-digit', month:'short', year:'numeric' }) : '';
          var sz = _formatBytes(f.size);
          return '<div class="drive-file-card">' +
            '<div class="drive-file-top">' +
              '<div class="drive-file-icon ' + meta.cls + '">' + meta.icon + '</div>' +
              '<div style="min-width:0;flex:1;">' +
                '<div class="drive-file-name" title="' + _esc(f.name) + '">' + _esc(f.name) + '</div>' +
                '<div class="drive-file-meta">' + _esc(meta.label) + (sz ? ' · ' + sz : '') + (dt ? ' · ' + _esc(dt) : '') + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="drive-file-foot">' +
              (f.accountEmail ? '<span class="drive-acc-tag">' + _esc(f.accountEmail) + '</span>' : '<span></span>') +
              '<div class="drive-file-actions">' +
                (f.webViewLink ? '<a class="btn btn-secondary" style="font-size:0.74em;padding:5px 10px;text-decoration:none;" href="' + _esc(f.webViewLink) + '" target="_blank" rel="noopener noreferrer">Ouvrir</a>' : '') +
                '<button type="button" class="btn btn-primary" style="font-size:0.74em;padding:5px 10px;" onclick="EVADrive.askEva(\'' + _esc(f.name).replace(/'/g, "\\'") + '\')">Demander à EVA</button>' +
              '</div>' +
            '</div>' +
          '</div>';
        }).join('')
      : '<div style="padding:28px;text-align:center;color:#9a9aa8;font-size:0.84em;grid-column:1/-1;">Aucun fichier trouvé sur Google Drive.</div>';

    root.innerHTML =
      '<div class="mail-shell">' +
        stripHtml +
        '<div class="mail-toolbar">' +
          '<div class="mail-tabs">' +
            '<button type="button" class="mail-tab' + (_driveFilter === 'all' ? ' active' : '') + '" onclick="EVADrive.setFilter(\'all\')">Tous</button>' +
            '<button type="button" class="mail-tab' + (_driveFilter === 'docs' ? ' active' : '') + '" onclick="EVADrive.setFilter(\'docs\')">Docs &amp; Sheets</button>' +
            '<button type="button" class="mail-tab' + (_driveFilter === 'pdf' ? ' active' : '') + '" onclick="EVADrive.setFilter(\'pdf\')">PDFs</button>' +
            '<button type="button" class="mail-tab' + (_driveFilter === 'folders' ? ' active' : '') + '" onclick="EVADrive.setFilter(\'folders\')">Dossiers</button>' +
          '</div>' +
          '<input type="search" class="mail-search" placeholder="Rechercher un fichier Google Drive..." value="' + _esc(_driveQuery) + '" onkeydown="if(event.key===\'Enter\')EVADrive.search(this.value)">' +
        '</div>' +
        '<div class="drive-grid">' + filesHtml + '</div>' +
      '</div>';
  }

  w.EVADrive = {
    setFilter: function(f) { _driveFilter = f; this.load(); },
    search: function(q) { _driveQuery = String(q || '').trim(); this.load(); },
    askEva: function(name) {
      if (!w.setView) return;
      w.setView('chat');
      var inp = document.getElementById('msgInput');
      if (inp) {
        inp.value = 'Cherche et détaille mon fichier Google Drive « ' + name + ' »';
        if (w.handleSend) w.handleSend();
      }
    },
    load: async function() {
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
      _driveError = null;
      var root = document.getElementById('driveViewBody');
      if (root && !_driveFiles.length) root.innerHTML = '<div class="empty-state"><p>Synchronisation Google Drive...</p></div>';
      try {
        var clauses = ['trashed = false'];
        if (_driveQuery) clauses.push("name contains '" + _driveQuery.replace(/'/g, "\\'") + "'");
        if (_driveFilter === 'folders') clauses.push("mimeType = 'application/vnd.google-apps.folder'");
        else if (_driveFilter === 'pdf') clauses.push("mimeType = 'application/pdf'");
        else if (_driveFilter === 'docs') clauses.push("(mimeType contains 'google-apps.document' or mimeType contains 'google-apps.spreadsheet' or mimeType contains 'google-apps.presentation')");
        var q = encodeURIComponent(clauses.join(' and '));
        var perAcc = toks.length > 1 ? 16 : 24;

        var results = await Promise.all(toks.map(async function(tok) {
          try {
            var r = await fetch('https://www.googleapis.com/drive/v3/files?pageSize=' + perAcc + '&orderBy=modifiedTime%20desc&fields=files(id,name,mimeType,modifiedTime,size,webViewLink)&q=' + q, {
              headers: { 'Authorization': 'Bearer ' + tok.accessToken }
            });
            if (r.status === 401) {
              await markGoogleAccountExpired(tok.email);
              return { error: null, files: [] };
            }
            if (!r.ok) {
              var ej = await r.json().catch(function() { return {}; });
              return { error: (ej.error && ej.error.message) || ('HTTP ' + r.status), files: [] };
            }
            var j = await r.json();
            return {
              error: null,
              files: (j.files || []).map(function(f) {
                return Object.assign({}, f, { accountEmail: tok.email, isPrimary: tok.isPrimary });
              })
            };
          } catch(e) {
            return { error: e.message || 'Erreur réseau', files: [] };
          }
        }));

        var allFiles = [];
        var firstErr = null;
        results.forEach(function(res) {
          if (res.files && res.files.length) allFiles = allFiles.concat(res.files);
          else if (res.error && !firstErr) firstErr = res.error;
        });
        if (!allFiles.length && firstErr) _driveError = firstErr;
        allFiles.sort(function(a, b) {
          return String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || ''));
        });
        _driveFiles = allFiles;
        _renderDriveView();
      } catch(e) {
        _driveError = e.message || 'Erreur réseau';
        _renderDriveView();
      }
    }
  };
  w.EVAConnectors.runCustomSectionQuery = runCustomSectionQuery;
  setTimeout(syncNavVisibility, 60);
})(window);
