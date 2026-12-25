var _convsSyncUid = null;
var _convsPinnedUnsub = null;
var _convsRecentUnsub = null;
var _convsPinnedMap = {};
var _convsRecentMap = {};
var _convsLoadedDispatched = false;
var _convMsgCache = {};
var _loadConvSeq = 0;

function _convTsMs(v) {
  if (!v) return 0;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v === 'object' && typeof v.seconds === 'number') return v.seconds * 1000;
  if (v instanceof Date) return v.getTime();
  return Number(v) || 0;
}

function _cleanupConvsSync() {
  if (_convsPinnedUnsub) { try { _convsPinnedUnsub(); } catch(_) {} _convsPinnedUnsub = null; }
  if (_convsRecentUnsub) { try { _convsRecentUnsub(); } catch(_) {} _convsRecentUnsub = null; }
  _convsPinnedMap = {};
  _convsRecentMap = {};
  _convMsgCache = {};
  _convsSyncUid = null;
}

function _mergeAndRenderConvs() {
  var tempMap = Object.assign({}, _convsRecentMap, _convsPinnedMap);
  var all = Object.values(tempMap);
  all.sort(function(a, b) {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    if (a.isPinned && b.isPinned) {
      return _convTsMs(b.pinnedAt) - _convTsMs(a.pinnedAt);
    }
    return _convTsMs(b.updatedAt) - _convTsMs(a.updatedAt);
  });
  S.convs = all;
  if (S.convId) {
    var active = tempMap[S.convId];
    if (active && active.title) {
      var hdr = document.getElementById('convTitleHeader');
      if (hdr && hdr.textContent !== active.title) hdr.textContent = active.title;
    }
  }
  var si = document.getElementById('searchInput');
  renderConvs(si ? si.value : '');
  if (!_convsLoadedDispatched) {
    _convsLoadedDispatched = true;
    document.dispatchEvent(new CustomEvent('eva:appFullyLoaded'));
  }
}

async function loadConvs() {
  if (!S.user) {
    _cleanupConvsSync();
    if (!_convsLoadedDispatched) {
      _convsLoadedDispatched = true;
      document.dispatchEvent(new CustomEvent('eva:appFullyLoaded'));
    }
    return;
  }
  var uid = S.user.uid;
  if (_convsSyncUid === uid && _convsRecentUnsub) {
    _mergeAndRenderConvs();
    return;
  }
  _cleanupConvsSync();
  _convsSyncUid = uid;
  _convsLoadedDispatched = false;

  try {
    var col = db.collection('users').doc(uid).collection('conversations');
    _convsPinnedUnsub = col.where('isPinned', '==', true).onSnapshot(function(snap) {
      var nextPinned = {};
      snap.forEach(function(d) { nextPinned[d.id] = Object.assign({ id: d.id }, d.data()); });
      _convsPinnedMap = nextPinned;
      _mergeAndRenderConvs();
    }, function(e) {
      console.warn('loadConvs pinned onSnapshot:', e);
    });

    _convsRecentUnsub = col.orderBy('updatedAt', 'desc').onSnapshot(function(snap) {
      var nextRecent = {};
      snap.forEach(function(d) { nextRecent[d.id] = Object.assign({ id: d.id }, d.data()); });
      _convsRecentMap = nextRecent;
      _mergeAndRenderConvs();
    }, function(e) {
      console.error('loadConvs recent onSnapshot:', e);
      if (!_convsLoadedDispatched) {
        _convsLoadedDispatched = true;
        document.dispatchEvent(new CustomEvent('eva:appFullyLoaded'));
      }
    });
  } catch(e) {
    console.error('loadConvs:', e);
    if (!_convsLoadedDispatched) {
      _convsLoadedDispatched = true;
      document.dispatchEvent(new CustomEvent('eva:appFullyLoaded'));
    }
  }
}

window._convTab = window._convTab || 'chat';
window.setConvTab = function(tab) {
  window._convTab = tab === 'voice' ? 'voice' : 'chat';
  var cBtn = document.getElementById('convTabChat');
  var vBtn = document.getElementById('convTabVoice');
  if (cBtn) cBtn.classList.toggle('active', window._convTab === 'chat');
  if (vBtn) vBtn.classList.toggle('active', window._convTab === 'voice');
  var si = document.getElementById('searchInput');
  renderConvs(si ? si.value : '');
};

function renderConvs(filter) {
  var list = document.getElementById('convList');
  if (!list) return;
  var allConvs = S.convs || [];
  var chatCount = allConvs.filter(function(c){ return !c.isVoiceSession; }).length;
  var voiceCount = allConvs.filter(function(c){ return !!c.isVoiceSession; }).length;
  var cCntEl = document.getElementById('convTabChatCount');
  var vCntEl = document.getElementById('convTabVoiceCount');
  if (cCntEl) cCntEl.textContent = chatCount;
  if (vCntEl) vCntEl.textContent = voiceCount;

  var wantVoice = window._convTab === 'voice';
  var convs = allConvs.filter(function(c){ return wantVoice ? !!c.isVoiceSession : !c.isVoiceSession; });
  if (filter) {
    var f = filter.toLowerCase();
    convs = convs.filter(function(c){ return (c.title||'').toLowerCase().includes(f); });
  }
  if (!convs.length) {
    list.innerHTML = '<div class="conv-empty">' + (wantVoice ? 'Aucune session vocale' : 'Aucune conversation') + '</div>';
    return;
  }
  var _svgDots = '<svg viewBox="0 0 24 24" width="14" height="14"><circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/></svg>';
  var _svgPen  = '<svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>';
  var _svgTrash= '<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';

  var _svgPin  = '<svg viewBox="0 0 24 24" style="transform: rotate(45deg); stroke: currentColor; fill: none; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round;"><path d="M16 11V7a4 4 0 0 0-8 0v4l-2 4h12z"/><path d="M12 15v6"/></svg>';

  var _svgMic = '<svg viewBox="0 0 24 24" style="width:13px;height:13px;stroke:#38bdf8;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/></svg>';
  var _svgChat = '<svg viewBox="0 0 24 24" style="width:13px;height:13px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';

  list.innerHTML = convs.map(function(c) {
    var act = c.id === S.convId;
    var pinIcon = c.isPinned ? '<div style="position:absolute;top:5px;right:5px;color:#f1c40f;width:16px;height:16px;">'+_svgPin+'</div>' : '';
    var pinBtnText = c.isPinned ? 'Désépingler' : 'Épingler';
    var isVoice = !!(c.isVoiceSession || c.type === 'voice' || c.liveEngine === 'gemini-live' || c.liveBadge === 'Gemini Live');
    var isGeminiLive = !!(c.liveEngine === 'gemini-live' || c.liveBadge === 'Gemini Live' || c.aiProvider === 'gemini-live');
    var liveBadgeHtml = isGeminiLive
      ? '<span style="display:inline-block;margin-left:6px;padding:1px 6px;border-radius:999px;font-size:0.68em;font-weight:700;background:rgba(56,189,248,0.16);color:#38bdf8;border:1px solid rgba(56,189,248,0.38);vertical-align:middle;">Gemini Live</span>'
      : '';
    return '<div class="conv-item'+(act?' active':'')+'" data-id="'+c.id+'" style="position:relative;">' +
      pinIcon +
      '<div class="conv-icon">'+(isVoice ? _svgMic : _svgChat)+'</div>' +
      '<div class="conv-body"><div class="conv-title">'+esc(c.title||'Conversation')+liveBadgeHtml+'</div><div class="conv-preview">'+esc(c.lastMessage||'')+'</div></div>' +
      '<div class="conv-menu-wrap">' +
        '<button class="conv-menu-btn" data-id="'+c.id+'" title="Options" aria-label="Options">'+_svgDots+'</button>' +
        '<div class="conv-dropdown">' +
          '<button class="conv-dropdown-item conv-pin-trigger" data-id="'+c.id+'" data-pinned="'+(c.isPinned?1:0)+'">'+_svgPin+pinBtnText+'</button>' +
          '<button class="conv-dropdown-item conv-rename-trigger" data-id="'+c.id+'">'+_svgPen+'Renommer</button>' +
          '<button class="conv-dropdown-item danger conv-del-trigger" data-id="'+c.id+'">'+_svgTrash+'Supprimer</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join('');

  /* Clic sur la conversation — ouvrir sauf si c'est le menu */
  list.querySelectorAll('.conv-item').forEach(function(el) {
    el.addEventListener('click', function(e) {
      if (e.target.closest('.conv-menu-wrap')) return;
      loadConv(this.dataset.id);
    });
  });

  /* Bouton ⋮ — toggle dropdown */
  list.querySelectorAll('.conv-menu-btn').forEach(function(btn) {
    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      var wrap = this.closest('.conv-menu-wrap');
      var dd   = wrap.querySelector('.conv-dropdown');
      var isOpen = dd.classList.contains('open');
      /* Fermer tous les autres */
      list.querySelectorAll('.conv-dropdown.open').forEach(function(d){ d.classList.remove('open'); });
      if (!isOpen) dd.classList.add('open');
    });
  });

  /* Épingler / Désépingler */
  list.querySelectorAll('.conv-pin-trigger').forEach(function(btn) {
    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      this.closest('.conv-dropdown').classList.remove('open');
      var id = this.dataset.id;
      var isPinned = this.dataset.pinned === '1';
      togglePinConv(id, !isPinned);
    });
  });

  /* Renommer */
  list.querySelectorAll('.conv-rename-trigger').forEach(function(btn) {
    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      this.closest('.conv-dropdown').classList.remove('open');
      renameConv(this.dataset.id);
    });
  });

  /* Supprimer */
  list.querySelectorAll('.conv-del-trigger').forEach(function(btn) {
    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      this.closest('.conv-dropdown').classList.remove('open');
      delConv(this.dataset.id);
    });
  });
}

function filterConvs(q) { renderConvs(q); }

async function newConv() {
  S.convId = null; S.messages = []; S.conv = {};
  if (window.EVAChatHandler) window.EVAChatHandler.clearContext();
  document.getElementById('messagesList').innerHTML = '';
  document.getElementById('chatWelcome').style.display = '';
  if (typeof window.renderDynamicWelcome === 'function') window.renderDynamicWelcome();
  document.getElementById('convTitleHeader').textContent = 'Nouvelle conversation';
  document.querySelectorAll('.conv-item').forEach(function(el){el.classList.remove('active');});
  setView('chat');
  closeSidebar();
  updateModelSelectUI();
}

function _snapToMsgs(snap) {
  var list = [];
  var ctx = [];
  if (snap && typeof snap.forEach === 'function') {
    snap.forEach(function(d) {
      var m = Object.assign({id:d.id}, d.data());
      list.push(m);
      if (m.role === 'eva' || m.role === 'assistant') {
        ctx.push({role: 'assistant', content: m.content});
      } else if (m.role === 'user') {
        ctx.push({role: 'user', content: m.content});
      }
    });
  }
  return { list: list, ctx: ctx };
}

function _applyLoadedConv(id, parsed) {
  _convMsgCache[id] = parsed;
  S.messages = parsed.list.slice();
  if (window.EVAChatHandler) window.EVAChatHandler.setContext(parsed.ctx.slice());
  var wEl = document.getElementById('chatWelcome');
  if (wEl) wEl.style.display = 'none';
  if (typeof renderMsgs === 'function') renderMsgs();
}

function _raceTimeout(promise, ms) {
  return new Promise(function(resolve, reject) {
    var done = false;
    var t = setTimeout(function() {
      if (done) return;
      done = true;
      reject(new Error('TIMEOUT_CONV_LOAD'));
    }, ms);
    Promise.resolve(promise).then(function(val) {
      if (done) return;
      done = true;
      clearTimeout(t);
      resolve(val);
    }, function(err) {
      if (done) return;
      done = true;
      clearTimeout(t);
      reject(err);
    });
  });
}

async function loadConv(id) {
  if (!id || !S.user || !S.user.uid) return;
  var mySeq = ++_loadConvSeq;
  var prevProv = (S.conv && S.conv.provider) || (S.config && S.config.aiProvider) || '';
  S.convId = id;
  var expWrap = document.getElementById('hdrExportWrap');
  if (expWrap) expWrap.style.display = id ? '' : 'none';
  setView('chat');
  closeSidebar();

  var wEl = document.getElementById('chatWelcome');
  if (wEl) wEl.style.display = 'none';

  var conv = S.convs.find(function(c){return c.id===id;});
  if (conv) {
    var hdr = document.getElementById('convTitleHeader');
    if (hdr) hdr.textContent = conv.title || 'Conversation';
  }
  /* Restaurer le modele de la conversation sans ecraser le fournisseur global configure */
  S.conv = {};
  var activeProv = (S.config && S.config.aiProvider) || 'puter';
  if (conv && conv.aiProvider && conv.aiProvider === activeProv) S.conv.provider = conv.aiProvider;
  if (conv && conv.aiModel && (!conv.aiProvider || conv.aiProvider === activeProv)) S.conv.model = conv.aiModel;
  var restProv = S.conv.provider || activeProv;
  var mk = {eva:'evaModel','eva-uncensored':'evaUncensoredModel',puter:'puterModel',pollinations:'pollinationsModel',gemini:'geminiModel',openai:'openaiModel',claude:'claudeModel',qwen:'qwenModel'}[restProv];
  if (mk && S.conv.model) S.config[mk] = S.conv.model;
  if (window.EVAChatHandler && restProv !== prevProv) {
    window.EVAChatHandler.initChatHandler(Object.assign({aiProvider:restProv}, S.config));
  }
  if (typeof updateProviderLabel === 'function') updateProviderLabel(restProv);
  if (typeof updateModelSelectUI === 'function') updateModelSelectUI();
  renderConvs();

  var msgsRef = db.collection('users').doc(S.user.uid)
    .collection('conversations').doc(id)
    .collection('messages').orderBy('timestamp','asc').limit(100);

  // 1. Affichage instantané depuis le cache mémoire si disponible
  var showedInstant = false;
  if (_convMsgCache[id] && Array.isArray(_convMsgCache[id].list)) {
    _applyLoadedConv(id, _convMsgCache[id]);
    showedInstant = true;
  } else {
    var _ml = document.getElementById('messagesList');
    if (_ml) {
      _ml.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;gap:10px;padding:44px 16px;color:var(--text-muted);font-size:0.84em;">' +
        '<span class="typing-dots-ring"><span class="typing-dot-d2"></span><span class="typing-dot-d2"></span><span class="typing-dot-d2"></span></span>' +
        '<span>Chargement de la conversation…</span></div>';
    }
    // 2. Lecture rapide du cache local IndexedDB (évite d'attendre le réseau / verrou multi-onglet)
    try {
      var cacheSnap = await _raceTimeout(msgsRef.get({ source: 'cache' }), 1200);
      if (mySeq !== _loadConvSeq) return;
      if (cacheSnap && cacheSnap.size > 0) {
        _applyLoadedConv(id, _snapToMsgs(cacheSnap));
        showedInstant = true;
      }
    } catch(_) {}
  }

  // 3. Synchronisation serveur bornée (8 s) — jamais de chargement infini
  try {
    var snap = await _raceTimeout(msgsRef.get({ source: 'server' }), 8000);
    if (mySeq !== _loadConvSeq) return;
    _applyLoadedConv(id, _snapToMsgs(snap));
  } catch(e) {
    if (mySeq !== _loadConvSeq) return;
    if (!showedInstant) {
      // Dernier essai par défaut sans option source si le mock ou le SDK ne gère pas {source:'server'}
      try {
        var fallbackSnap = await _raceTimeout(msgsRef.get(), 4000);
        if (mySeq !== _loadConvSeq) return;
        _applyLoadedConv(id, _snapToMsgs(fallbackSnap));
      } catch(e2) {
        if (mySeq !== _loadConvSeq) return;
        console.error('loadConv:', e2 || e);
        var _mlErr = document.getElementById('messagesList');
        if (_mlErr) {
          _mlErr.innerHTML = '<div style="text-align:center;padding:44px 16px;color:var(--text-muted);font-size:0.84em;">' +
            '<div style="margin-bottom:10px;">Le chargement a pris trop de temps.</div>' +
            '<button type="button" class="btn btn-secondary" style="font-size:0.85em;padding:7px 14px;" onclick="loadConv(\'' + String(id).replace(/'/g, '') + '\')">Réessayer</button>' +
          '</div>';
        }
      }
    }
  }
}

async function delConv(id) {
  if (!confirm('Supprimer cette conversation ?')) return;
  try {
    await db.collection('users').doc(S.user.uid).collection('conversations').doc(id).delete();
    delete _convsPinnedMap[id];
    delete _convsRecentMap[id];
    delete _convMsgCache[id];
    if (S.convId === id) newConv();
    S.convs = (S.convs || []).filter(function(c){ return c.id !== id; });
    renderConvs();
  } catch(e) { toast('Erreur suppression','error'); }
}

function renameConv(id) {
  var item = document.querySelector('.conv-item[data-id="'+id+'"]');
  if (!item) return;
  var titleEl = item.querySelector('.conv-title');
  var current = titleEl ? titleEl.textContent : 'Conversation';
  var inp = document.createElement('input');
  inp.className = 'conv-rename-input';
  inp.value = current;
  inp.maxLength = 80;
  if (titleEl) {
    titleEl.replaceWith(inp);
  }
  inp.focus();
  inp.select();
  var done = false;
  async function save() {
    if (done) return;
    done = true;
    var newTitle = inp.value.trim() || current;
    var newTitleEl = document.createElement('div');
    newTitleEl.className = 'conv-title';
    newTitleEl.textContent = newTitle;
    inp.replaceWith(newTitleEl);
    if (newTitle === current) return;
    var conv = S.convs.find(function(c){return c.id===id;});
    if (conv) conv.title = newTitle;
    if (S.convId === id) document.getElementById('convTitleHeader').textContent = newTitle;
    try {
      await db.collection('users').doc(S.user.uid).collection('conversations').doc(id).update({title:newTitle});
    } catch(e) { toast('Erreur renommage','error'); }
  }
  inp.addEventListener('blur', save);
  inp.addEventListener('keydown', function(e) {
    if (e.key === 'Enter') { e.preventDefault(); inp.blur(); }
    if (e.key === 'Escape') { inp.value = current; inp.blur(); }
  });
}
window.renameConv = renameConv;

async function togglePinConv(id, isPinned) {
  var conv = S.convs.find(function(c){return c.id===id;});
  if (conv) {
    conv.isPinned = isPinned;
    conv.pinnedAt = isPinned ? window.timestamp() : null;
    try {
      await db.collection('users').doc(S.user.uid).collection('conversations').doc(id).update({
        isPinned: isPinned,
        pinnedAt: conv.pinnedAt
      });
      // Re-trier et ré-afficher
      S.convs.sort(function(a, b) {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        if (a.isPinned && b.isPinned) return (b.pinnedAt || 0) - (a.pinnedAt || 0);
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });
      renderConvs();
    } catch(e) { toast('Erreur épinglage','error'); }
  }
}
window.togglePinConv = togglePinConv;

async function saveConvMsg(userMsg, evaMsg) {
  if (!S.user) { document.dispatchEvent(new CustomEvent('eva:appFullyLoaded')); return; }
  try {
    var liveMeta = (window._evaPendingVoiceMeta && typeof window._evaPendingVoiceMeta === 'object')
      ? Object.assign({}, window._evaPendingVoiceMeta) : null;
    var ref;
    if (!S.convId) {
      var title = userMsg.slice(0,52);
      ref = db.collection('users').doc(S.user.uid).collection('conversations').doc();
      S.convId = ref.id;
      var expWrap = document.getElementById('hdrExportWrap');
      if (expWrap) expWrap.style.display = '';
      var data = Object.assign({
        title: title,
        lastMessage: evaMsg.slice(0,80),
        createdAt: window.timestamp(),
        updatedAt: window.timestamp(),
        aiProvider: getActiveProvider(),
        aiModel: getActiveModel()
      }, liveMeta || {});
      await ref.set(data);
      var localRec = Object.assign({id:ref.id}, data);
      _convsRecentMap[ref.id] = Object.assign({}, localRec);
      S.convs.unshift(localRec);
      document.getElementById('convTitleHeader').textContent = title;
    } else {
      ref = db.collection('users').doc(S.user.uid).collection('conversations').doc(S.convId);
      var upd = Object.assign({lastMessage:evaMsg.slice(0,80), updatedAt:window.timestamp()}, liveMeta || {});
      await ref.update(upd);
      var c = S.convs.find(function(x){return x.id===S.convId;});
      if (c) Object.assign(c, upd);
      if (_convsRecentMap[S.convId]) Object.assign(_convsRecentMap[S.convId], upd);
    }
    var msgs = ref.collection('messages');
    var attMeta = (window.S && window.S.documents ? window.S.documents.map(function(d){ return { name: d.name, ext: d.ext, size: d.size }; }) : []);
    await msgs.add({ role: 'user', content: userMsg, attachments: attMeta.length ? attMeta : null, timestamp: window.timestamp() });
    var pendingCards = Array.isArray(window._evaPendingActionCards) ? window._evaPendingActionCards.splice(0) : [];
    var evaDocPayload = { role: 'eva', content: evaMsg, timestamp: window.timestamp() };
    if (pendingCards.length) evaDocPayload.actionCards = pendingCards;
    if (window._evaPendingThinking && String(window._evaPendingThinking).trim()) {
      evaDocPayload.thinking = String(window._evaPendingThinking).slice(0, 6000);
      if (window._evaPendingThinkingEffort) evaDocPayload.reasoningEffort = String(window._evaPendingThinkingEffort);
    }
    window._evaPendingThinking = '';
    window._evaPendingThinkingEffort = '';
    var evaRef = await msgs.add(evaDocPayload);
    if (evaRef && evaRef.id) {
      window._lastSavedEvaMsgId = evaRef.id;
      if (Array.isArray(S.messages) && S.messages.length) {
        for (var smi = S.messages.length - 1; smi >= 0; smi--) {
          if (S.messages[smi] && (S.messages[smi].role === 'eva' || S.messages[smi].role === 'assistant')) {
            S.messages[smi].id = evaRef.id;
            if (pendingCards.length) S.messages[smi].actionCards = pendingCards.slice();
            if (evaDocPayload.thinking) {
              S.messages[smi].thinking = evaDocPayload.thinking;
              if (evaDocPayload.reasoningEffort) S.messages[smi].reasoningEffort = evaDocPayload.reasoningEffort;
            }
            break;
          }
        }
      }
      var _mlDom = document.getElementById('messagesList');
      if (_mlDom && typeof _mlDom.querySelectorAll === 'function') {
        var _evaNodes = _mlDom.querySelectorAll('.message.eva');
        if (_evaNodes && _evaNodes.length) {
          var _lastNode = _evaNodes[_evaNodes.length - 1];
          if (_lastNode && _lastNode.dataset) _lastNode.dataset.msgId = evaRef.id;
        }
      }
    }
    if (S.convId) delete _convMsgCache[S.convId];
    if (window._pendingDocArtifacts && window._pendingDocArtifacts.length) {
      while (window._pendingDocArtifacts.length) {
        var art = window._pendingDocArtifacts.shift();
        await msgs.add({ role: 'eva', type: 'doc_artifact', content: '📄 ' + art.name, docArtifact: art, timestamp: window.timestamp() }).catch(function(){});
      }
    }
    
    // Assurer le bon tri après mise à jour
    S.convs.sort(function(a, b) {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      if (a.isPinned && b.isPinned) return (b.pinnedAt || 0) - (a.pinnedAt || 0);
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    
    renderConvs();
    /* Mémoire Évolutive — extraction à chaque échange (arrière-plan, non-bloquant) */
    if (S.adaptationEnabled) {
      var _now = Date.now();
      /* Throttle : max 1 extraction par minute pour éviter les appels excessifs */
      if (!S._lastExtractTime || (_now - S._lastExtractTime) > 60000) {
        S._lastExtractTime = _now;
        extractUserInsights(userMsg, evaMsg);
      }
    }
  } catch(e) { console.error('saveConvMsg:',e); }
}

async function saveEvaOnlyMsg(evaMsg) {
  if (!S.user) return;
  try {
    var ref;
    if (!S.convId) {
      ref = db.collection('users').doc(S.user.uid).collection('conversations').doc();
      S.convId = ref.id;
      var data = {title: 'Tâche CloudWorks', lastMessage: (evaMsg || '').slice(0,80), createdAt: window.timestamp(), updatedAt: window.timestamp(), aiProvider: getActiveProvider(), aiModel: getActiveModel()};
      await ref.set(data);
      S.convs.unshift(Object.assign({id: ref.id}, data));
      var hdr = document.getElementById('convTitleHeader');
      if (hdr) hdr.textContent = data.title;
    } else {
      ref = db.collection('users').doc(S.user.uid).collection('conversations').doc(S.convId);
      await ref.update({lastMessage: (evaMsg || '').slice(0,80), updatedAt: window.timestamp()});
      var c = S.convs.find(function(x){return x.id === S.convId;});
      if (c) c.lastMessage = (evaMsg || '').slice(0,80);
    }
    var msgs = ref.collection('messages');
    await msgs.add({role: 'eva', content: evaMsg, timestamp: window.timestamp()});
    if (S.convId) delete _convMsgCache[S.convId];

    S.convs.sort(function(a, b) {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      if (a.isPinned && b.isPinned) return (b.pinnedAt || 0) - (a.pinnedAt || 0);
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    renderConvs();
  } catch(e) { console.error('saveEvaOnlyMsg:', e); }
}
window.saveEvaOnlyMsg = saveEvaOnlyMsg;

async function saveCustomMsg(msgData) {
  if (!S.user || !S.convId) return null;
  try {
    var ref = db.collection('users').doc(S.user.uid).collection('conversations').doc(S.convId);
    var msgs = ref.collection('messages');
    var toSave = Object.assign({}, msgData, {
      timestamp: msgData.timestamp || window.timestamp()
    });
    var docRef = await msgs.add(toSave);
    return docRef.id;
  } catch(e) {
    console.error('saveCustomMsg:', e);
    return null;
  }
}
window.saveCustomMsg = saveCustomMsg;

async function updateConvActionCardState(convId, msgId, cardId, patch) {
  if (!S.user || !convId || !msgId || !cardId) return;
  try {
    var msgRef = db.collection('users').doc(S.user.uid)
      .collection('conversations').doc(convId)
      .collection('messages').doc(msgId);
    var snap = await msgRef.get();
    if (!snap || !snap.exists) return;
    var data = snap.data() || {};
    var cards = Array.isArray(data.actionCards) ? data.actionCards.slice() : [];
    var updated = false;
    for (var i = 0; i < cards.length; i++) {
      if (cards[i] && cards[i].id === cardId) {
        cards[i] = Object.assign({}, cards[i], patch || {});
        updated = true;
        break;
      }
    }
    if (!updated) return;
    await msgRef.update({ actionCards: cards });
    if (_convMsgCache[convId] && Array.isArray(_convMsgCache[convId].list)) {
      var cached = _convMsgCache[convId].list.find(function(m) { return m.id === msgId; });
      if (cached) cached.actionCards = cards;
    }
    if (S.convId === convId && Array.isArray(S.messages)) {
      var memMsg = S.messages.find(function(m) { return m && m.id === msgId; });
      if (memMsg) memMsg.actionCards = cards;
    }
  } catch(e) {
    console.warn('[EVA] updateConvActionCardState:', e);
  }
}
window.updateConvActionCardState = updateConvActionCardState;
window._invalidateConvCache = function(convId) {
  if (convId) delete _convMsgCache[convId];
};
