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
    calendar:          { mode: 'native', mcpUrl: '' },
    gmail:             { mode: 'native', mcpUrl: '' },
    gdrive:            { mode: 'off',    mcpUrl: '' },
    github:            { mode: 'off',    token: '', mcpUrl: '' },
    notion:            { mode: 'off',    token: '', mcpUrl: '' },
    slack:             { mode: 'off',    webhook: '', mcpUrl: '' },
    discord:           { mode: 'off',    webhook: '', mcpUrl: '' },
    linear:            { mode: 'off',    token: '', mcpUrl: '' },
    spotify:           { mode: 'off',    mcpUrl: '' },
    googleAccounts:    [], // [{ email, isPrimary, accessToken, expiresAt, scopes }]
    activeGoogleEmail: '',
    customMcps:        []  // [{ id, name, url, tools: [] }]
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
        out.customMcps = Array.isArray(local.customMcps) && local.customMcps.length ? local.customMcps : (Array.isArray(prof.customMcps) ? prof.customMcps : []);
      } else if (k === 'googleAccounts') {
        out.googleAccounts = _mergeAccounts(local.googleAccounts, prof.googleAccounts);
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

  function getGoogleToken(email) {
    var st = loadState();
    var target = email || st.activeGoogleEmail;
    var accs = st.googleAccounts || [];
    if (accs.length) {
      var hit = target ? accs.find(function(a) { return a.email === target; }) : null;
      if (!hit) hit = accs.find(function(a) { return a.isPrimary; }) || accs[0];
      if (hit && hit.accessToken && (!hit.expiresAt || Date.now() < hit.expiresAt)) {
        return hit;
      }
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
    if (extras && typeof extras === 'object') Object.assign(st[serviceKey], extras);
    await saveState(st);
    return st;
  }

  /* ── Client MCP HTTP JSON-RPC 2.0 (tools/list + tools/call) ── */
  async function mcpRpcCall(url, method, params) {
    var cleanUrl = String(url || '').trim();
    if (!cleanUrl) throw new Error('URL MCP manquante');
    var res = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method: method, params: params || {} })
    });
    if (!res.ok) throw new Error('MCP HTTP ' + res.status);
    var data = await res.json();
    if (data && data.error) throw new Error(data.error.message || 'Erreur MCP');
    return data ? data.result : null;
  }

  async function addCustomMcp(name, url) {
    var st = loadState();
    var item = {
      id: 'mcp_' + Date.now().toString(36),
      name: String(name || '').trim() || 'Serveur MCP',
      url: String(url || '').trim(),
      tools: [],
      status: 'pending'
    };
    if (!item.url) throw new Error('URL du serveur MCP requise');
    try {
      var res = await mcpRpcCall(item.url, 'tools/list', {});
      item.tools = (res && Array.isArray(res.tools)) ? res.tools.map(function(t) { return { name: t.name, description: t.description || '' }; }) : [];
      item.status = 'ok';
    } catch(e) {
      item.status = 'unreachable';
    }
    st.customMcps.push(item);
    await saveState(st);
    return item;
  }

  async function testCustomMcp(id) {
    var st = loadState();
    var m = st.customMcps.find(function(x) { return x.id === id; });
    if (!m) return null;
    try {
      var res = await mcpRpcCall(m.url, 'tools/list', {});
      m.tools = (res && Array.isArray(res.tools)) ? res.tools.map(function(t) { return { name: t.name, description: t.description || '' }; }) : [];
      m.status = 'ok';
    } catch(e) {
      m.status = 'unreachable';
    }
    await saveState(st);
    return m;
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
    if (st.calendar.mode !== 'off') {
      parts.push(
        '• Google Agenda [' + st.calendar.mode.toUpperCase() + ' — source unique] : ' +
        'utilise [ACTION:{"type":"gws_calendar","op":"list|create|update|delete","title":"...","start":"ISO","end":"ISO","id":"..."}] — toute écriture exige validation humaine.'
      );
    }
    if (st.gmail.mode !== 'off') {
      parts.push(
        '• Gmail [' + st.gmail.mode.toUpperCase() + ' — source unique] : ' +
        'utilise [ACTION:{"type":"gws_gmail","op":"list|read|draft|send|delete","query":"is:unread|newer_than:1d","to":"...","subject":"...","body":"...","id":"..."}] — JAMAIS d\'envoi ni suppression sans confirmation humaine.'
      );
    }
    if (st.gdrive.mode !== 'off') {
      parts.push('• Google Drive [' + st.gdrive.mode.toUpperCase() + '] : [ACTION:{"type":"gdrive_query","query":"nom du fichier"}].');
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
        var tList = (m.tools || []).map(function(t) { return t.name; }).slice(0, 8).join(', ');
        parts.push('• MCP « ' + m.name + ' » : appelle un outil via [ACTION:{"type":"mcp_call","server":"' + m.name + '","tool":"<nom>","args":{...}}]' + (tList ? (' (outils: ' + tList + ')') : ''));
      });
    }
    if (!parts.length) return '';
    return '\n\n[CONNECTEURS ACTIFS — ARCHITECTURE DUAL NATIF/CODEMOD/MCP]\n' + parts.join('\n');
  }

  /* ── Agent Google Agenda ── */
  async function handleCalendarAction(action) {
    var tok = getGoogleToken();
    var op = (action.op || 'list').toLowerCase();
    if (op === 'list' || op === 'search') {
      if (!tok) {
        var localEvs = (w.S && Array.isArray(w.S.events)) ? w.S.events : [];
        return {
          mode: 'local-fallback',
          events: localEvs.slice(0, 8),
          note: 'Connectez Google Workspace dans Paramètres → Connecteurs pour synchroniser Google Agenda.'
        };
      }
      var timeMin = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
      var qParam = action.query ? ('&q=' + encodeURIComponent(action.query)) : '';
      var r = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=10&timeMin=' + encodeURIComponent(timeMin) + qParam, {
        headers: { 'Authorization': 'Bearer ' + tok.accessToken }
      });
      if (!r.ok) throw new Error('Google Agenda HTTP ' + r.status);
      var j = await r.json();
      return { mode: 'google', events: j.items || [] };
    }
    renderConfirmationCard({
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
        var t = getGoogleToken();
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
    });
    return { pendingConfirmation: true };
  }

  /* ── Agent Gmail ── */
  async function handleGmailAction(action) {
    var tok = getGoogleToken();
    var op = (action.op || 'list').toLowerCase();
    if (!tok) {
      if (w.appendMsg) w.appendMsg('eva', '✉️ Connectez **Google Workspace** dans **Paramètres → Connecteurs** ou l\'onglet **Mails** pour accéder à Gmail.');
      return { needsAuth: true };
    }
    if (op === 'list' || op === 'read') {
      var q = action.query || 'newer_than:1d';
      var lr = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=6&q=' + encodeURIComponent(q), {
        headers: { 'Authorization': 'Bearer ' + tok.accessToken }
      });
      if (!lr.ok) throw new Error('Gmail HTTP ' + lr.status);
      var lj = await lr.json();
      var msgs = lj.messages || [];
      var details = [];
      for (var i = 0; i < Math.min(msgs.length, 5); i++) {
        var mr = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/' + msgs[i].id + '?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date', {
          headers: { 'Authorization': 'Bearer ' + tok.accessToken }
        });
        if (mr.ok) {
          var mj = await mr.json();
          var hdrs = {};
          (mj.payload && mj.payload.headers || []).forEach(function(h) { hdrs[h.name] = h.value; });
          details.push({ id: msgs[i].id, from: hdrs.From || '?', subject: hdrs.Subject || '(Sans objet)', snippet: mj.snippet || '' });
        }
      }
      renderGmailListCard(details);
      return { emails: details };
    }

    var isDelete = op === 'delete';
    renderConfirmationCard({
      service: 'gmail',
      badge: '✉️ Agent Gmail',
      badgeCls: 'agent-gmail',
      summary: isDelete ? ('Supprimer cet e-mail (' + (action.id || '?') + ')') : ('Brouillon e-mail vers ' + (action.to || '(destinataire à confirmer)')),
      details: isDelete ? 'Suppression définitive — confirmation humaine requise.' : ('Objet : ' + (action.subject || 'Sans objet') + '\n' + (action.body || '')),
      confirmLabel: isDelete ? '🗑️ Confirmer la suppression' : '✉️ Envoyer cet e-mail',
      onConfirm: async function() {
        var t = getGoogleToken();
        if (!t) throw new Error('Session Google Workspace expirée');
        if (isDelete && action.id) {
          if (!confirm('DOUBLE CONFIRMATION : Déplacer ce message Gmail vers la corbeille ?')) throw new Error('Annulé par l\'utilisateur');
          var dr = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/' + encodeURIComponent(action.id) + '/trash', {
            method: 'POST', headers: { 'Authorization': 'Bearer ' + t.accessToken }
          });
          if (!dr.ok) throw new Error('Gmail trash HTTP ' + dr.status);
          return 'E-mail mis à la corbeille ✓';
        }
        var rawMime = 'To: ' + (action.to || '') + '\r\nSubject: ' + (action.subject || '') + '\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n' + (action.body || '');
        var encoded = btoa(unescape(encodeURIComponent(rawMime))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        var sr = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + t.accessToken, 'Content-Type': 'application/json' },
          body: JSON.stringify({ raw: encoded })
        });
        if (!sr.ok) throw new Error('Envoi Gmail HTTP ' + sr.status);
        return 'E-mail envoyé à ' + action.to + ' ✓';
      }
    });
    return { pendingConfirmation: true };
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
      var tok = getGoogleToken();
      if (!tok) { if (w.appendMsg) w.appendMsg('eva', '📁 Connectez Google Workspace pour rechercher dans Google Drive.'); return null; }
      var q = encodeURIComponent("name contains '" + String(action.query || '').replace(/'/g, "\\'") + "' and trashed = false");
      var r = await fetch('https://www.googleapis.com/drive/v3/files?pageSize=8&fields=files(id,name,mimeType,webViewLink)&q=' + q, {
        headers: { 'Authorization': 'Bearer ' + tok.accessToken }
      });
      if (!r.ok) throw new Error('Drive HTTP ' + r.status);
      var dj = await r.json();
      if (w.appendMsg) {
        var lines = (dj.files || []).map(function(f) { return '- [' + f.name + '](' + (f.webViewLink || '#') + ')'; }).join('\n') || 'Aucun fichier trouvé.';
        w.appendMsg('eva', '📁 **Google Drive** :\n' + lines);
      }
      return dj;
    }
    if (action.type === 'slack_query') {
      var svc = action.service === 'discord' ? 'discord' : 'slack';
      var hook = (st[svc] && st[svc].webhook) || '';
      if (!hook) { if (w.appendMsg) w.appendMsg('eva', '⚠️ Webhook ' + svc + ' non configuré dans Paramètres → Connecteurs.'); return null; }
      renderConfirmationCard({
        service: svc,
        badge: (svc === 'discord' ? '🎮 Discord' : '💬 Slack'),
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
    if (action.type === 'mcp_call') {
      var srv = (st.customMcps || []).find(function(m) {
        return m.name.toLowerCase() === String(action.server || '').toLowerCase() || m.id === action.server;
      }) || (st.customMcps && st.customMcps[0]);
      if (!srv) throw new Error('Serveur MCP introuvable : ' + (action.server || ''));
      var out = await mcpRpcCall(srv.url, 'tools/call', { name: action.tool, arguments: action.args || {} });
      if (w.appendMsg) w.appendMsg('eva', '🔌 **MCP (' + srv.name + ' → ' + action.tool + ')** :\n```json\n' + JSON.stringify(out, null, 2).slice(0, 2000) + '\n```');
      return out;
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

  /* ── Rendu Paramètres → Connecteurs (Multi-comptes Google + Zéro Autofill) ── */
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
        return '<button type="button" onclick="window.EVAConnectors.uiSetMode(\'' + svc + '\',\'' + o.k + '\')" style="padding:4px 9px;border-radius:7px;font-size:0.72em;font-weight:600;cursor:pointer;border:none;transition:all 0.15s;background:' + (act ? 'rgba(255,255,255,0.12)' : 'transparent') + ';color:' + (act ? '#f4f4f8' : '#7f818d') + ';">' + o.l + '</button>';
      }).join('') + '</div>';
    }

    function secretInputHtml(id, placeholder, val) {
      return '<input id="' + id + '" name="eva_nofill_' + id + '" type="text" autocomplete="off" data-lpignore="true" data-1p-ignore="true" spellcheck="false" readonly onfocus="this.removeAttribute(\'readonly\')" class="form-input" style="font-size:0.76em;padding:7px 10px;-webkit-text-security:disc;" placeholder="' + placeholder + '" value="' + _esc(val || '') + '">';
    }

    function rowHtml(svgKey, name, sub, svc, mode, allowNative, inputHtml) {
      return '<div style="padding:12px 14px;border-bottom:1px solid rgba(255,255,255,0.06);">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">' +
          '<div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">' +
            '<span style="width:30px;height:30px;border-radius:8px;background:rgba(255,255,255,0.05);color:#cbd5e1;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">' + (_CONN_SVG[svgKey] || '') + '</span>' +
            '<div style="min-width:0;">' +
              '<div style="font-weight:600;font-size:0.84em;color:#f3f4f8;">' + name + '</div>' +
              (sub ? '<div style="font-size:0.72em;color:var(--text-muted);margin-top:1px;">' + sub + '</div>' : '') +
            '</div>' +
          '</div>' +
          modePills(svc, mode, allowNative) +
        '</div>' +
        (inputHtml ? '<div style="margin-top:9px;padding-left:40px;">' + inputHtml + '</div>' : '') +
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

    var mcpsHtml = (st.customMcps || []).map(function(m) {
      var ok = m.status === 'ok';
      return '<div style="padding:10px 14px;border-bottom:1px solid rgba(255,255,255,0.06);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">' +
        '<div style="min-width:0;flex:1;">' +
          '<div style="display:flex;align-items:center;gap:7px;font-weight:600;font-size:0.82em;color:#f3f4f8;">' +
            '<span style="width:7px;height:7px;border-radius:50%;background:' + (ok ? '#4ade80' : '#f59e0b') + ';flex-shrink:0;"></span>' +
            '<span>' + _esc(m.name) + '</span>' +
            '<span style="font-size:0.85em;color:var(--text-muted);font-weight:500;">' + (ok ? ((m.tools ? m.tools.length : 0) + ' outil(s)') : 'Hors ligne') + '</span>' +
          '</div>' +
          '<div style="font-size:0.71em;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px;">' + _esc(m.url) + '</div>' +
        '</div>' +
        '<div style="display:flex;gap:6px;">' +
          '<button type="button" class="btn btn-secondary" style="font-size:0.72em;padding:4px 10px;" onclick="window.EVAConnectors.uiTestMcp(\'' + _esc(m.id) + '\')">Tester</button>' +
          '<button type="button" class="btn btn-secondary" style="font-size:0.72em;padding:4px 9px;color:#f87171;" onclick="window.EVAConnectors.uiRemoveMcp(\'' + _esc(m.id) + '\')">✕</button>' +
        '</div>' +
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
              '<div style="font-weight:600;font-size:0.86em;color:#f3f4f8;">Comptes Google Workspace (Gmail &amp; Agenda)</div>' +
              '<div style="font-size:0.73em;color:var(--text-muted);margin-top:2px;">Synchronisés avec votre profil Firestore + support comptes secondaires</div>' +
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
          rowHtml('calendar', 'Google Agenda', 'Synchronisé avec votre vue Agenda', 'calendar', st.calendar.mode, true) +
          rowHtml('gmail', 'Gmail', 'Lecture et rédaction assistée dans Mails', 'gmail', st.gmail.mode, true) +
          rowHtml('gdrive', 'Google Drive', 'Recherche de documents Workspace', 'gdrive', st.gdrive.mode, true) +
          '<div style="border-bottom:none;">' + rowHtml('spotify', 'Spotify &amp; Médias', 'Lecture et contrôle de playlists', 'spotify', st.spotify.mode, false) + '</div>' +
        '</div>' +

        '<div class="settings-section-title" style="margin-top:10px;">Développement &amp; Équipe</div>' +
        '<div style="background:#18181c;border:1px solid rgba(255,255,255,0.08);border-radius:12px;overflow:hidden;margin-bottom:12px;">' +
          rowHtml('github', 'GitHub', 'Dépôts, issues et pull requests', 'github', st.github.mode, false,
            secretInputHtml('connGithubToken', 'Token GitHub PAT (ghp_...)', st.github.token)) +
          rowHtml('notion', 'Notion', 'Bases de connaissances et pages', 'notion', st.notion.mode, false,
            secretInputHtml('connNotionToken', 'Clé d\'intégration Notion (secret_...)', st.notion.token)) +
          rowHtml('slack', 'Slack', 'Notifications et canaux d\'équipe', 'slack', st.slack.mode, false,
            secretInputHtml('connSlackWebhook', 'Webhook Slack (https://hooks.slack.com/...)', st.slack.webhook)) +
          rowHtml('discord', 'Discord', 'Webhooks serveurs Discord', 'discord', st.discord.mode, false,
            secretInputHtml('connDiscordWebhook', 'Webhook Discord (https://discord.com/api/webhooks/...)', st.discord.webhook)) +
          rowHtml('linear', 'Linear / Trello', 'Suivi de tâches et sprints', 'linear', st.linear.mode, false,
            secretInputHtml('connLinearToken', 'Clé API Linear / Trello', st.linear.token)) +
          '<div style="padding:11px 14px;background:rgba(255,255,255,0.02);display:flex;justify-content:flex-end;">' +
            '<button type="button" class="btn btn-primary" style="font-size:0.78em;padding:7px 16px;" onclick="window.EVAConnectors.saveTokensFromUI()">Sauvegarder les clés</button>' +
          '</div>' +
        '</div>' +

        '<div class="settings-section-title" style="margin-top:16px;">Serveurs MCP personnalisés</div>' +
        '<div style="background:#18181c;border:1px solid rgba(255,255,255,0.08);border-radius:12px;overflow:hidden;">' +
          (mcpsHtml || '<div style="padding:12px 14px;font-size:0.76em;color:var(--text-muted);border-bottom:1px solid rgba(255,255,255,0.06);">Aucun serveur MCP configuré.</div>') +
          '<div style="padding:11px 14px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
            '<input id="newMcpName" type="text" autocomplete="off" data-lpignore="true" class="form-input" style="flex:1 1 130px;font-size:0.78em;padding:7px 10px;" placeholder="Nom (ex: Postgres)">' +
            '<input id="newMcpUrl" type="url" autocomplete="off" data-lpignore="true" class="form-input" style="flex:2 1 200px;font-size:0.78em;padding:7px 10px;" placeholder="https://mon-serveur-mcp/rpc">' +
            '<button type="button" class="btn btn-secondary" style="font-size:0.76em;padding:7px 13px;" onclick="window.EVAConnectors.uiAddMcp()">+ Ajouter</button>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  document.addEventListener('eva:authReady', function() {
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
    setServiceMode: setServiceMode,
    buildSystemPromptAddendum: buildSystemPromptAddendum,
    handleCalendarAction: handleCalendarAction,
    handleGmailAction: handleGmailAction,
    handleGithubQuery: handleGithubQuery,
    handleConnectorAction: handleConnectorAction,
    addCustomMcp: addCustomMcp,
    testCustomMcp: testCustomMcp,
    removeCustomMcp: removeCustomMcp,
    showOnboardingModal: showOnboardingModal,
    renderSettingsSection: renderSettingsSection,
    uiSwitchGoogle: async function(email) {
      await setActiveGoogleAccount(email);
      var c = document.getElementById('settingsContent');
      if (c) renderSettingsSection(c);
      if (w.EVAMail && w.EVAMail.load) w.EVAMail.load();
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
      if (w.toast) w.toast(svc + ' → ' + mode, 'success');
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
      var nEl = document.getElementById('newMcpName');
      var uEl = document.getElementById('newMcpUrl');
      if (!uEl || !uEl.value.trim()) { if (w.toast) w.toast('Entrez l\'URL du serveur MCP', 'warning'); return; }
      try {
        var added = await addCustomMcp(nEl ? nEl.value : '', uEl.value);
        if (w.toast) w.toast(added.status === 'ok' ? ('Serveur MCP connecté (' + added.tools.length + ' outils) ✓') : 'Serveur MCP enregistré (hors ligne pour le moment)', added.status === 'ok' ? 'success' : 'info');
        var c = document.getElementById('settingsContent');
        if (c) renderSettingsSection(c);
      } catch(e) { if (w.toast) w.toast(e.message, 'error'); }
    },
    uiTestMcp: async function(id) {
      var m = await testCustomMcp(id);
      if (w.toast && m) w.toast(m.status === 'ok' ? (m.name + ' : ' + m.tools.length + ' outil(s) actifs') : (m.name + ' injoignable'), m.status === 'ok' ? 'success' : 'warning');
      var c = document.getElementById('settingsContent');
      if (c) renderSettingsSection(c);
    },
    uiRemoveMcp: async function(id) {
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
      return decodeURIComponent(escape(atob(s)));
    } catch(_) { return ''; }
  }

  function _extractBody(payload) {
    if (!payload) return '';
    if (payload.body && payload.body.data && (!payload.mimeType || payload.mimeType === 'text/plain')) {
      return _decodeB64Url(payload.body.data);
    }
    if (Array.isArray(payload.parts)) {
      for (var i = 0; i < payload.parts.length; i++) {
        var found = _extractBody(payload.parts[i]);
        if (found) return found;
      }
      for (var j = 0; j < payload.parts.length; j++) {
        if (payload.parts[j].body && payload.parts[j].body.data) {
          return _decodeB64Url(payload.parts[j].body.data).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        }
      }
    }
    return '';
  }

  function _renderMailView() {
    var root = document.getElementById('mailViewBody');
    if (!root) return;
    var st = loadState();
    var accs = st.googleAccounts || [];
    var tok = getGoogleToken();
    if (!tok) {
      root.innerHTML =
        '<div class="mail-onboard-card">' +
          '<div style="width:40px;height:40px;border-radius:10px;background:rgba(0,212,255,0.1);color:#00d4ff;display:flex;align-items:center;justify-content:center;margin-bottom:12px;">' + _CONN_SVG.gmail + '</div>' +
          '<div style="font-size:1.05em;font-weight:700;color:#f4f4f8;margin-bottom:6px;">Connectez Gmail à E.V.A</div>' +
          '<p style="font-size:0.84em;color:#9a9aa8;line-height:1.6;margin-bottom:14px;">Consultez votre boîte de réception, résumez des fils de discussion et préparez vos réponses avec validation avant envoi.</p>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
            '<button type="button" class="btn btn-primary" onclick="EVAMail.connect()">Connecter Gmail &amp; Agenda</button>' +
            '<button type="button" class="btn btn-secondary" onclick="EVAConnectors.connectGoogleWorkspace({secondary:true}).then(function(){EVAMail.load()})">+ Compte secondaire</button>' +
          '</div>' +
          '<div class="gws-unverified-tip">En cas d\'alerte Google « application non vérifiée », cliquez sur <strong>Paramètres avancés → Accéder</strong> et cochez bien les permissions Gmail.</div>' +
        '</div>';
      return;
    }

    if (_mailLastError) {
      var err = _mailLastError;
      var isScope = /scope|insufficient|permission/i.test((err.reason || '') + ' ' + (err.detail || ''));
      var isApiOff = /not been used|disabled|accessNotConfigured/i.test((err.reason || '') + ' ' + (err.detail || ''));
      root.innerHTML =
        '<div class="mail-onboard-card">' +
          '<div style="font-size:1em;font-weight:700;color:#f87171;margin-bottom:6px;">Accès Gmail indisponible (HTTP ' + _esc(err.status) + ')</div>' +
          '<div style="font-size:0.82em;color:#d4d4dc;line-height:1.55;margin-bottom:12px;">' +
            (isApiOff
              ? 'Le service Gmail n\'est pas encore actif pour cette application. Veuillez réessayer ultérieurement ou contacter le support Astral Technologie.'
              : isScope
                ? 'La permission Gmail n\'a pas été cochée lors de la connexion Google de <strong>' + _esc(tok.email) + '</strong>.'
                : _esc(err.detail || 'Erreur de connexion Gmail.')) +
          '</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
            '<button type="button" class="btn btn-primary" onclick="EVAConnectors.connectGoogleWorkspace({loginHint:\'' + _esc(tok.email || '') + '\',secondary:' + (!tok.isPrimary) + '}).then(function(ok){if(ok)EVAMail.load()})">Ré-autoriser Gmail</button>' +
            '<button type="button" class="btn btn-secondary" onclick="EVAConnectors.connectGoogleWorkspace({secondary:true}).then(function(ok){if(ok)EVAMail.load()})">Changer / Ajouter un compte</button>' +
          '</div>' +
        '</div>';
      return;
    }

    var accSelectHtml = accs.length
      ? '<select class="cw-select" style="max-width:220px;" onchange="EVAMail.switchAccount(this.value)">' +
          accs.map(function(a) {
            return '<option value="' + _esc(a.email) + '"' + (a.email === tok.email ? ' selected' : '') + '>' + _esc(a.email) + (a.isPrimary ? ' (Principal)' : '') + '</option>';
          }).join('') +
        '</select>'
      : '<span style="font-size:0.74em;color:#4ade80;">' + _esc(tok.email || 'Gmail connecté') + '</span>';

    var listHtml = _mailItems.length
      ? _mailItems.map(function(m) {
          var act = _mailSelected && _mailSelected.id === m.id ? ' active' : '';
          return '<div class="mail-row' + act + '" onclick="EVAMail.openMsg(\'' + _esc(m.id) + '\')">' +
            '<div class="mail-row-from">' + _esc(m.from) + '</div>' +
            '<div class="mail-row-subj">' + _esc(m.subject) + '</div>' +
            '<div class="mail-row-snip">' + _esc(m.snippet) + '</div>' +
          '</div>';
        }).join('')
      : '<div style="padding:28px;text-align:center;color:#9a9aa8;font-size:0.84em;">Aucun e-mail trouvé pour ce filtre.</div>';

    var readerHtml = _mailSelected
      ? '<div class="mail-reader-head">' +
          '<div class="mail-reader-subj">' + _esc(_mailSelected.subject) + '</div>' +
          '<div class="mail-reader-meta">De : <strong>' + _esc(_mailSelected.from) + '</strong>' + (_mailSelected.date ? ' · ' + _esc(_mailSelected.date) : '') + '</div>' +
        '</div>' +
        '<div class="mail-reader-actions">' +
          '<button type="button" class="btn btn-secondary" style="font-size:0.78em;padding:6px 12px;" onclick="EVAMail.askEvaSummarize()">Résumer avec EVA</button>' +
          '<button type="button" class="btn btn-secondary" style="font-size:0.78em;padding:6px 12px;" onclick="EVAMail.askEvaReply()">Préparer une réponse</button>' +
          '<button type="button" class="btn btn-secondary" style="font-size:0.78em;padding:6px 12px;color:#f87171;" onclick="EVAMail.trashMsg(\'' + _esc(_mailSelected.id) + '\')">Corbeille</button>' +
        '</div>' +
        '<div class="mail-reader-body">' + _esc(_mailSelected.body || _mailSelected.snippet || '(Contenu vide)') + '</div>'
      : '<div style="margin:auto;text-align:center;color:#9a9aa8;font-size:0.86em;">Sélectionnez un e-mail pour le lire ou agir dessus avec E.V.A.</div>';

    root.innerHTML =
      '<div class="mail-shell">' +
        '<div class="mail-toolbar">' +
          '<div class="mail-tabs">' +
            '<button type="button" class="mail-tab' + (_mailFilter === 'inbox' ? ' active' : '') + '" onclick="EVAMail.setFilter(\'inbox\')">Récents</button>' +
            '<button type="button" class="mail-tab' + (_mailFilter === 'unread' ? ' active' : '') + '" onclick="EVAMail.setFilter(\'unread\')">Non lus</button>' +
            '<button type="button" class="mail-tab' + (_mailFilter === 'sent' ? ' active' : '') + '" onclick="EVAMail.setFilter(\'sent\')">Envoyés</button>' +
          '</div>' +
          '<input type="search" id="mailSearchInput" class="mail-search" placeholder="Rechercher un expéditeur, objet..." value="' + _esc(_mailQuery) + '" onkeydown="if(event.key===\'Enter\')EVAMail.search(this.value)">' +
          accSelectHtml +
        '</div>' +
        '<div class="mail-grid">' +
          '<div class="mail-list">' + listHtml + '</div>' +
          '<div class="mail-reader">' + readerHtml + '</div>' +
        '</div>' +
      '</div>';
  }

  w.EVAMail = {
    connect: async function() {
      var ok = await connectGoogleWorkspace({ isPrimary: true });
      if (ok) this.load();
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
      var tok = getGoogleToken();
      if (!tok) { _renderMailView(); return; }
      _mailLastError = null;
      var root = document.getElementById('mailViewBody');
      if (root && !_mailItems.length) root.innerHTML = '<div class="empty-state"><p>Synchronisation Gmail...</p></div>';
      try {
        var qParts = [];
        if (_mailFilter === 'unread') qParts.push('is:unread');
        else if (_mailFilter === 'sent') qParts.push('in:sent');
        if (_mailQuery) qParts.push(_mailQuery);
        var qStr = qParts.join(' ');
        var lr = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=15' + (qStr ? ('&q=' + encodeURIComponent(qStr)) : ''), {
          headers: { 'Authorization': 'Bearer ' + tok.accessToken }
        });
        if (lr.status === 401) {
          await disconnectGoogleWorkspace(tok.email);
          _renderMailView();
          return;
        }
        if (!lr.ok) {
          var ej = await lr.json().catch(function() { return {}; });
          var reason = (ej.error && ej.error.errors && ej.error.errors[0] && ej.error.errors[0].reason) || (ej.error && ej.error.status) || '';
          var detail = (ej.error && ej.error.message) || ('Gmail HTTP ' + lr.status);
          _mailLastError = { status: lr.status, reason: reason, detail: detail };
          _renderMailView();
          return;
        }
        var lj = await lr.json();
        var ids = (lj.messages || []).slice(0, 15);
        var loaded = await Promise.all(ids.map(async function(item) {
          var mr = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/' + item.id + '?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date', {
            headers: { 'Authorization': 'Bearer ' + tok.accessToken }
          });
          if (!mr.ok) return null;
          var mj = await mr.json();
          var h = {};
          (mj.payload && mj.payload.headers || []).forEach(function(x) { h[x.name] = x.value; });
          return { id: item.id, from: h.From || '?', subject: h.Subject || '(Sans objet)', date: h.Date || '', snippet: mj.snippet || '', body: null };
        }));
        _mailItems = loaded.filter(Boolean);
        _renderMailView();
      } catch(e) {
        if (w.toast) w.toast('Erreur chargement Gmail : ' + e.message, 'error');
        _renderMailView();
      }
    },
    openMsg: async function(id) {
      var tok = getGoogleToken();
      var item = _mailItems.find(function(x) { return x.id === id; });
      if (!item || !tok) return;
      _mailSelected = item;
      _renderMailView();
      if (item.body === null) {
        try {
          var r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/' + encodeURIComponent(id) + '?format=full', {
            headers: { 'Authorization': 'Bearer ' + tok.accessToken }
          });
          if (r.ok) {
            var full = await r.json();
            item.body = _extractBody(full.payload) || item.snippet || '';
            _mailSelected = item;
            _renderMailView();
          }
        } catch(_) {}
      }
    },
    askEvaSummarize: function() {
      if (!_mailSelected || !w.setView) return;
      var prompt = 'Résume cet e-mail de ' + _mailSelected.from + ' (Objet : ' + _mailSelected.subject + ') :\n\n' + (_mailSelected.body || _mailSelected.snippet || '').slice(0, 3000);
      w.setView('chat');
      var inp = document.getElementById('msgInput');
      if (inp) { inp.value = prompt; if (w.handleSend) w.handleSend(); }
    },
    askEvaReply: function() {
      if (!_mailSelected || !w.setView) return;
      var prompt = 'Rédige un brouillon de réponse courtois à cet e-mail de ' + _mailSelected.from + ' (Objet : Re: ' + _mailSelected.subject + ') et propose-le avec l\'action Gmail avant envoi :\n\n' + (_mailSelected.body || _mailSelected.snippet || '').slice(0, 2000);
      w.setView('chat');
      var inp = document.getElementById('msgInput');
      if (inp) { inp.value = prompt; if (w.handleSend) w.handleSend(); }
    },
    trashMsg: async function(id) {
      var tok = getGoogleToken();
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
      var tok = getGoogleToken();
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
            '<button type="button" class="btn btn-primary" onclick="EVAMail.sendCompose()">✉️ Envoyer</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(ov);
    },
    sendCompose: async function() {
      var tok = getGoogleToken();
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
})(window);
