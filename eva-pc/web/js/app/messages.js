/* ═══════════════════════════════════════════════════
   MESSAGES
═══════════════════════════════════════════════════ */
var _renderedMsgOffset = 0;
var MSG_PAGE = 40;

function renderMsgs() {
  var list = document.getElementById('messagesList');
  if (!list) return;
  list.innerHTML = '';
  _renderedMsgOffset = Math.max(0, S.messages.length - MSG_PAGE);
  /* Bouton "Charger les messages précédents" si historique tronqué */
  if (_renderedMsgOffset > 0) {
    var loadBtn = document.createElement('div');
    loadBtn.id = 'loadOlderBtn';
    loadBtn.style.cssText = 'text-align:center;padding:8px 0 4px;';
    loadBtn.innerHTML = '<button onclick="loadOlderMsgs()" style="background:rgba(0,195,230,0.1);border:1px solid rgba(0,195,230,0.3);color:#00c3e6;border-radius:20px;padding:4px 18px;font-size:0.78em;cursor:pointer;font-family:inherit;">⬆ Charger les messages précédents ('+_renderedMsgOffset+')</button>';
    list.appendChild(loadBtn);
  }
  var frag = document.createDocumentFragment();
    for (var i = _renderedMsgOffset; i < S.messages.length; i++) {
      var _md = buildMsgDom(S.messages[i]);
      _md.dataset.msgIdx = i;
      _md.style.animation = 'none'; /* Disable animation for history to prevent lag */
      frag.appendChild(_md);
    }
    list.appendChild(frag);
  scrollDown();
}

function loadOlderMsgs() {
  var list = document.getElementById('messagesList');
  if (!list) return;
  var prevTop = list.scrollHeight;
  var newOffset = Math.max(0, _renderedMsgOffset - MSG_PAGE);
  var frag = document.createDocumentFragment();
  for (var i = newOffset; i < _renderedMsgOffset; i++) {
    var _md2 = buildMsgDom(S.messages[i]);
    _md2.dataset.msgIdx = i;
    frag.appendChild(_md2);
  }
  _renderedMsgOffset = newOffset;
  /* Insérer avant le premier message existant */
  var firstMsg = list.querySelector('.message');
  if (firstMsg) list.insertBefore(frag, firstMsg);
  else list.appendChild(frag);
  /* Mettre à jour ou supprimer le bouton */
  var btn = document.getElementById('loadOlderBtn');
  if (_renderedMsgOffset === 0) {
    if (btn) btn.remove();
  } else {
    if (btn) btn.querySelector('button').textContent = '⬆ Charger les messages précédents (' + _renderedMsgOffset + ')';
  }
  /* Maintenir la position de scroll */
  list.scrollTop = list.scrollHeight - prevTop;
}

function buildMsgHTML(msg, idx) {
  var isEva = msg.role === 'eva' || msg.role === 'assistant';
  var time = '';
  if (msg.timestamp && msg.timestamp.toDate) {
    time = msg.timestamp.toDate().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
  } else if (msg.time) { time = msg.time; }
  var content = isEva ? mdToHtml(msg.content) : esc(msg.content);
  var mdAttr = isEva ? ' data-md="'+encodeURIComponent(msg.content||'')+'"' : '';
  return '<div class="message '+(isEva?'eva':'user')+'">' +
    '<div class="msg-ava">'+(isEva?'<svg viewBox="0 0 24 24" style="width:15px;height:15px;stroke:var(--cyan);fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;"><circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><circle cx="12" cy="16" r="1" fill="var(--cyan)" stroke="none"/></svg>':'<span>U</span>')+'</div>' +
    '<div class="msg-content">' +
      '<div class="msg-bubble"'+mdAttr+'>'+content+'</div>' +
      (time ? '<div class="msg-time">'+time+'</div>' : '') +
      (isEva ? '<div class="msg-actions"><button class="msg-act" onclick="copyMsg(this)"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>Copier</button><button class="msg-act" onclick="speakMsg(this)" title="Écouter"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg></button></div>' : '') +
    '</div>' +
  '</div>';
}

function appendMsg(role, content, imgUrlOrArr, docOrArr) {
  var list = document.getElementById('messagesList');
  if (!list) return;
  document.getElementById('chatWelcome').style.display = 'none';
  var time = new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
  var msg = {role: role, content: content, time: time};
  if (!S.messages) S.messages = [];
  S.messages.push(msg);
  var div = buildMsgDom(msg);
  div.dataset.msgIdx = S.messages.length - 1;
  var bubble = div.querySelector('.msg-bubble');

  /* ── Images (accepte string URL legacy OU tableau) ── */
  if (bubble) {
    var images = Array.isArray(imgUrlOrArr)
      ? imgUrlOrArr
      : (imgUrlOrArr ? [{ url: imgUrlOrArr, name: 'image' }] : []);

    if (images.length === 1) {
      /* Bulle simple : une seule image */
      var gallery = document.createElement('div');
      gallery.className = 'msg-img-gallery single';
      var im = document.createElement('img');
      im.src = images[0].url || images[0]; im.className = 'msg-image'; im.alt = images[0].name || 'Image';
        im.style.cursor = 'pointer';
        im.onclick = function() { window.openImageViewer(images[0].url || images[0]); };
      gallery.appendChild(im);
      bubble.appendChild(gallery);
    } else if (images.length > 1) {
      /* Galerie multi-images */
      var gallery = document.createElement('div');
      gallery.className = 'msg-img-gallery';
      images.forEach(function(im) {
        var el = document.createElement('img');
        el.src = im.url || im; el.className = 'msg-image'; el.alt = im.name || 'Image';
        el.title = im.name || 'Image';
        gallery.appendChild(el);
      });
      var countEl = document.createElement('div');
      countEl.style.cssText = 'font-size:0.7em;color:var(--text-muted);margin-top:2px;';
      countEl.textContent = images.length + ' photos jointes';
      bubble.appendChild(gallery);
      bubble.appendChild(countEl);
    }
  }

  /* ── Documents (accepte objet legacy OU tableau) ── */
  if (bubble) {
    var docs = Array.isArray(docOrArr)
      ? docOrArr.filter(function(d){ return d && d.name; })
      : (docOrArr && docOrArr.name ? [docOrArr] : []);

    if (docs.length > 0) {
      var docsWrap = document.createElement('div');
      docsWrap.className = 'msg-docs-wrap';
      docs.forEach(function(doc) {
        var icon = (typeof _docIconExt === 'function') ? _docIconExt(doc.ext) : '📎';
        var chip = document.createElement('div');
          chip.className = 'msg-doc-multi';
          chip.style.cursor = 'pointer';
          chip.onclick = function() { window.openDocumentViewer(doc); };
          chip.innerHTML =
            '<span style="font-size:1.3em;flex-shrink:0;">' + icon + '</span>' +
            '<div style="display:flex;flex-direction:column;min-width:0;">' +
              '<span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:180px;">' + esc(doc.name) + '</span>' +
              (doc.ext ? '<span style="font-size:0.68em;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;">' + doc.ext + (doc.size ? ' · ' + (doc.size > 1024*1024 ? (doc.size/(1024*1024)).toFixed(1)+' Mo' : Math.round(doc.size/1024)+' Ko') : '') + '</span>' : '') +
            '</div>';
        docsWrap.appendChild(chip);
      });
      bubble.appendChild(docsWrap);
    }
  }

  list.appendChild(div);
  scrollDown();
}

function setEvaStatus(text, type) {
  setEvaStatusHeader(text, type);
}

function setEvaStatusHeader(text, type) {
  var dot = document.getElementById('evaHdrDot');
  var label = document.getElementById('evaHdrText');
  if (!dot || !label) return;
  if (!text) {
    dot.className = 'eva-hdr-dot';
    label.textContent = 'EN LIGNE';
    return;
  }
  dot.className = 'eva-hdr-dot ' + (type || 'thinking');
  label.textContent = text;
}
window.setEvaStatusHeader = setEvaStatusHeader;

function skipTTS() {
  if (window.EVATTS) window.EVATTS.stopTTS();
  setEvaStatusHeader(null);
  if (S.wakeWordOn && window.EVAWakeWord) setTimeout(function(){ window.EVAWakeWord.start(); }, 400);
}
window.skipTTS = skipTTS;

var _lastVoiceCmd = '', _lastVoiceCmdAt = 0;
function sendVoiceCommand(cmd) {
  if (!cmd || !cmd.trim()) return;
  var clean = cmd.trim();
  var nowMs = Date.now();
  if (clean.toLowerCase() === _lastVoiceCmd && (nowMs - _lastVoiceCmdAt < 2500)) { console.log('[sendVoiceCommand] Doublon vocal ignore:', clean); return; }
  _lastVoiceCmd = clean.toLowerCase();
  _lastVoiceCmdAt = nowMs;
  console.log('[sendVoiceCommand] Exécution commande vocale :', clean);
  if (window.S) {
    window.S.busy = false;
    window.S.cwRunning = false;
  }
  var input = document.getElementById('msgInput');
  if (input) {
    input.value = clean;
    var sendBtn = document.getElementById('sendBtn');
    if (sendBtn) sendBtn.disabled = false;
  }
  handleSend(clean);
}
window.sendVoiceCommand = sendVoiceCommand;

var _SVG_THINK_BRAIN  = '<svg viewBox="0 0 24 24"><path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96-.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 1.98-3A2.5 2.5 0 0 1 9.5 2Z"/><path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96-.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-1.98-3A2.5 2.5 0 0 0 14.5 2Z"/></svg>';
var _SVG_THINK_SEARCH = '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>';
var _SVG_THINK_PEN    = '<svg viewBox="0 0 24 24"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
var _SVG_THINK_SPARK  = '<svg viewBox="0 0 24 24"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4M22 5h-4M4 17v2M5 18H3"/></svg>';
window._EVA_THINK_ICONS = {
  brain: _SVG_THINK_BRAIN,
  search: _SVG_THINK_SEARCH,
  pen: _SVG_THINK_PEN,
  spark: _SVG_THINK_SPARK
};
var _THINK_STEPS = [
  { icon: _SVG_THINK_BRAIN,  label: 'Réfléchis...' },
  { icon: _SVG_THINK_SEARCH, label: 'Analyse...'   },
  { icon: _SVG_THINK_PEN,    label: 'Rédige...'    },
  { icon: _SVG_THINK_SPARK,  label: 'Génère...'    }
];
var _thinkTimer = null;
var _thinkIdx = 0;
var _thinkHistory = []; /* Historique des étapes de réflexion pour le panneau déroulable */
var _generationAborted = false;
var _lastUserMsg = ''; /* Mémorise le dernier message user pour l'analyse contextuelle */

/* ═══════════════════════════════════════════════════════════════════
   ANALYSE CONTEXTUELLE — génère des pensées adaptées au message user
   ═══════════════════════════════════════════════════════════════════ */


/* ═══════════════════════════════════════════════════════════
   VRAIES PENSÉES — appelé quand le modèle expose sa chain-of-thought
   (gemini-thinking, deepseek-r1, etc.)
   ═══════════════════════════════════════════════════════════ */
window.setRealThinking = function(rawThinking) {
  if (!rawThinking) return;
  /* Nettoyer et découper en étapes lisibles */
  var lines = rawThinking.replace(/\r\n/g,'\n').split('\n').filter(function(l){ return l.trim().length > 8; });
  /* Afficher les 60 premiers chars de chaque ligne comme étape */
  lines.forEach(function(line, i) {
    if (i > 20) return; /* Limiter à 20 lignes */
    var clean = line.trim().replace(/^[-*•]\s*/, '').slice(0, 80);
    _thinkHistory.push({ label: clean, detail: '', ts: Date.now(), isReal: true });
  });
  /* Mettre à jour l'indicateur avec la dernière vraie pensée */
  if (lines.length > 0) {
    var lb = document.getElementById('thinkLabel');
    var dt = document.getElementById('thinkDetail');
    var ic = document.getElementById('thinkIcon');
    var last = lines[lines.length > 3 ? lines.length - 1 : 0].trim().slice(0, 70);
    if (ic) ic.textContent = '🧠';
    if (lb) lb.textContent = last;
    if (dt) dt.textContent = '— Raisonnement réel —';
  }
};

function showTyping(userMsg) {
  S.busy = true;
  window._busySince = Date.now();
  // Watchdog : deblocage si le provider ne repond pas apres 90s
  if (window._busyWatchdog) clearTimeout(window._busyWatchdog);
  window._busyWatchdog = setTimeout(function() {
    if (S.busy) {
      S.busy = false;
      S.cwRunning = false;
      window._busySince = 0;
      if (typeof hideTyping === 'function') hideTyping();
      if (typeof toast === 'function') toast('Délai dépassé — Eva est prête.', 'warning');
    }
  }, 90000);
  _generationAborted = false;
  _thinkHistory = [];
  _lastUserMsg = userMsg || '';

  var list = document.getElementById('messagesList');
  if (!list) return;
  document.querySelectorAll('#typingInd, .typing-bubble').forEach(function(old) { old.remove(); });
  var div = document.createElement('div');
  div.className = 'typing-bubble';
  div.id = 'typingInd';

  /* Pensée de départ : icône animée + texte shimmer sur fond direct */
  var firstThought = { icon: _SVG_THINK_SPARK, label: 'Réflexion...', detail: '' };

  div.innerHTML =
    '<div class="thinking-wrap">' +
      '<div class="typing-dots-d2" id="thinkingStepsEl">' +
        '<span class="thinking-icon-live" id="thinkIcon">' + firstThought.icon + '</span>' +
        '<span class="typing-phase-pill" id="thinkLabel">' + firstThought.label + '</span>' +
        '<div class="typing-dots-ring"><span class="typing-dot-d2"></span><span class="typing-dot-d2"></span><span class="typing-dot-d2"></span></div>' +
      '</div>' +
      '<div class="thinking-detail" id="thinkDetail"></div>' +
    '</div>';
  list.appendChild(div);
  scrollDown();
  _thinkIdx = 0;

  /* Enregistrer la première pensée */
  _thinkHistory.push({ label: firstThought.label, detail: firstThought.detail, ts: Date.now() });

  /* Pas de boucle aléatoire de mots génériques : on garde l\'état "Génère" statique sauf si mis à jour par l\'API */
  if (_thinkTimer) {
    clearInterval(_thinkTimer);
    _thinkTimer = null;
  }

  /* Cacher le bouton Envoyer et afficher le bouton Stop */
  var sendBtn = document.getElementById('sendBtn');
  var stopBtn = document.getElementById('stopBtn');
  if (sendBtn && stopBtn) {
    sendBtn.style.display = 'none';
    stopBtn.style.display = 'inline-flex';
  }

  setEvaStatus('EVA RÉFLÉCHIT...', 'thinking');
}

/* Met à jour l'indicateur de réflexion avec une vraie phase en cours */
window.setThinkingPhase = function(iconSvg, label, detail) {
  var ic = document.getElementById('thinkIcon');
  var lb = document.getElementById('thinkLabel');
  var dt = document.getElementById('thinkDetail');
  if (ic && iconSvg) ic.innerHTML = iconSvg;
  if (lb && label)   lb.textContent = label;
  if (dt !== null && detail !== undefined) dt.textContent = detail || '';
  if (label) _thinkHistory.push({ label: label, detail: detail || '', ts: Date.now() });

  // Mode Jarvis : relayer la phase de réflexion à l'overlay en temps réel
  if (window._isJarvisActive && window.eva && window.eva.overlay) {
    var thoughtText = label || '';
    if (detail && detail.trim()) thoughtText += ' : ' + detail.trim();
    window.eva.overlay.setState('thinking', thoughtText);
  }
};

/* Ajoute une étape à la boîte de réflexion du dernier message, même une fois terminé */
window.addFinalThinkingStep = function(label, detail) {
  var tb = document.getElementById('lastThoughtBody');
  if (!tb) return;
  var count = tb.children.length + 1;
  var item = document.createElement('div');
  item.className = 'eva-thought-step';
  item.innerHTML = '<span class="eva-thought-step-dot"></span><div><span>' + esc(label || '') + '</span>' + (detail ? '<span class="eva-thought-step-detail"> · ' + esc(detail) + '</span>' : '') + '</div>';
  tb.appendChild(item);
  var trig = tb.previousElementSibling;
  if (trig) {
    var cntEl = trig.querySelector('.eva-thought-label');
    if (cntEl) cntEl.textContent = 'Réflexion · ' + count + ' étape' + (count > 1 ? 's' : '');
  }
};

/* Synchronise le bouton carre Stop avec la synthese vocale en cours */
window._evaSyncTtsStopUI = function(isTtsSpeaking) {
  var sendBtn = document.getElementById('sendBtn');
  var stopBtn = document.getElementById('stopBtn');
  if (!sendBtn || !stopBtn) return;
  if (isTtsSpeaking) {
    stopBtn.dataset.ttsActive = '1';
    stopBtn.style.display = 'inline-flex';
    sendBtn.style.display = 'none';
  } else {
    delete stopBtn.dataset.ttsActive;
    if (!S.busy && !document.getElementById('typingInd')) {
      stopBtn.style.display = 'none';
      sendBtn.style.display = 'inline-flex';
      sendBtn.disabled = false;
    }
  }
};

/* Stoppe la génération en cours et/ou la voix d'E.V.A */
window.stopGeneration = function() {
  var wasSpeakingOnly = !S.busy && !document.getElementById('typingInd') && !S.cwRunning;
  if (window.EVATTS && typeof window.EVATTS.stopTTS === 'function') {
    window.EVATTS.stopTTS();
  }
  if (wasSpeakingOnly) {
    setEvaStatus(null);
    if (window._evaSyncTtsStopUI) window._evaSyncTtsStopUI(false);
    return;
  }
  if (S.cwRunning && typeof window.cancelCloudWorksTask === 'function') {
    if (window._cwActiveTrackers) {
      Object.keys(window._cwActiveTrackers).forEach(window.cancelCloudWorksTask);
    }
  }
  _generationAborted = true;
  window._evaReqSeq = (window._evaReqSeq || 0) + 1;
  if (window._evaActiveAbort) {
    try { window._evaActiveAbort.abort(); } catch(_) {}
    window._evaActiveAbort = null;
  }
  S.cwRunning = false;
  S.busy = false;
  hideTyping();
  streamEvaMsg('*Génération interrompue par l\'utilisateur.*');
  toast('Génération arrêtée', 'info');
};

function hideTyping() {
  if (!S.cwRunning) {
    S.busy = false;
  }
  if (_thinkTimer) { clearInterval(_thinkTimer); _thinkTimer = null; }
  document.querySelectorAll('#typingInd, .typing-bubble').forEach(function(el) { el.remove(); });
  var isSpeakingNow = !!(window.EVATTS && typeof window.EVATTS.isSpeaking === 'function' && window.EVATTS.isSpeaking());
  if (!isSpeakingNow) setEvaStatus(null);
  /* FIX v5.6.11 : sendBtn restaure TOUJOURS sauf si EVA est en train de parler */
  S.busy = false;
  var sendBtn = document.getElementById('sendBtn');
  var stopBtn = document.getElementById('stopBtn');
  if (sendBtn && stopBtn) {
    if (isSpeakingNow) {
      stopBtn.dataset.ttsActive = '1';
      stopBtn.style.display = 'inline-flex';
      sendBtn.style.display = 'none';
    } else {
      delete stopBtn.dataset.ttsActive;
      stopBtn.style.display = 'none';
      sendBtn.style.display = 'inline-flex';
      sendBtn.disabled = false;
    }
  }
}



function scrollDown() {
  var a = document.getElementById('messagesArea');
  if (a) a.scrollTop = a.scrollHeight;
}

function copyMsg(btn) {
  var bubble = btn.closest('.message').querySelector('.msg-bubble');
  if (!bubble) return;
  navigator.clipboard.writeText(bubble.innerText).then(function() { toast('Copié !','success'); });
}
window.copyMsg = copyMsg;

/* ═══════════════════════════════════════════════════
   ROLLBACK / EDIT / RETRY
═══════════════════════════════════════════════════ */
function rollbackToMsg(idxOrStr) {
  var idx = parseInt(idxOrStr, 10);
  if (isNaN(idx) || idx < 0) return;
  var keepCount = idx + 1;
  if (keepCount >= S.messages.length) { toast('Déjà au dernier message','info'); return; }
  var removed = S.messages.length - keepCount;
  if (!confirm('Revenir à ce point et supprimer ' + removed + ' message(s) suivant(s) ?')) return;

  S.messages = S.messages.slice(0, keepCount);

  /* Réinitialiser le contexte du handler IA */
  if (window.EVAChatHandler) {
    window.EVAChatHandler.clearContext();
    S.messages.forEach(function(m) {
      window.EVAChatHandler.addToContext(
        m.role === 'user' ? 'user' : 'assistant',
        m.content
      );
    });
  }

  /* Supprimer les messages après idx dans Firestore */
  if (S.convId && S.user) {
    db.collection('users').doc(S.user.uid)
      .collection('conversations').doc(S.convId)
      .collection('messages').orderBy('timestamp').get()
      .then(function(snap) {
        var docs = [];
        snap.forEach(function(d) { docs.push(d); });
        var toDelete = docs.slice(keepCount);
        if (!toDelete.length) return;
        var batch = db.batch();
        toDelete.forEach(function(d) { batch.delete(d.ref); });
        return batch.commit();
      }).catch(function(e) { console.warn('[EVA] Rollback Firestore:', e); });
  }

  renderMsgs();
  toast('Conversation ramenée à ce point ✓', 'success');
}
window.rollbackToMsg = rollbackToMsg;

function editMsg(idxOrStr) {
  var idx = parseInt(idxOrStr, 10);
  if (isNaN(idx) || idx < 0) return;
  var msg = S.messages[idx];
  if (!msg || msg.role === 'eva' || msg.role === 'assistant') return;

  var input = document.getElementById('msgInput');
  if (input) {
    input.value = msg.content;
    if (typeof autoResize === 'function') autoResize(input);
    document.getElementById('sendBtn').disabled = false;
    input.focus();
  }

  /* Tronquer S.messages à ce point (sans inclure ce message) */
  S.messages = S.messages.slice(0, idx);

  if (window.EVAChatHandler) {
    window.EVAChatHandler.clearContext();
    S.messages.forEach(function(m) {
      window.EVAChatHandler.addToContext(
        m.role === 'user' ? 'user' : 'assistant',
        m.content
      );
    });
  }

  renderMsgs();
  toast('Message prêt à être modifié — appuyez sur Envoyer', 'info');
}
window.editMsg = editMsg;

function retryMsg(idxOrStr) {
  var idx = parseInt(idxOrStr, 10);
  if (isNaN(idx) || idx < 0) return;
  var msg = S.messages[idx];
  if (!msg || msg.role === 'eva' || msg.role === 'assistant') return;

  /* Tronquer S.messages à ce point (sans inclure ce message) */
  S.messages = S.messages.slice(0, idx);

  if (window.EVAChatHandler) {
    window.EVAChatHandler.clearContext();
    S.messages.forEach(function(m) {
      window.EVAChatHandler.addToContext(
        m.role === 'user' ? 'user' : 'assistant',
        m.content
      );
    });
  }

  var input = document.getElementById('msgInput');
  if (input) {
    input.value = msg.content;
    document.getElementById('sendBtn').disabled = false;
  }

  renderMsgs();
  setTimeout(function() { handleSend(); }, 100);
}
window.handleSend = handleSend;
window.retryMsg = retryMsg;

function speakMsg(btn) {
  var bubble = btn.closest('.message').querySelector('.msg-bubble');
  if (!bubble) return;
  var text = bubble.innerText || '';
  if (window.EVATTS) window.EVATTS.speakTextStreaming(text, S.config);
}
window.speakMsg = speakMsg;

/* ═══════════════════════════════════════════════════
   SEND MESSAGE
═══════════════════════════════════════════════════ */
async function handleSend(customText) {
  try {
  var input = document.getElementById('msgInput');
  var text = (typeof customText === 'string' && customText.trim()) ? customText.trim() : ((input && input.value) || '').trim();
  try {
    var _cityStmt = text.match(/\b(?:je suis|j[']habite|ma ville est|j suis)\s+(?:\u00e0|a|en)\s+([A-Za-z\u00c0-\u00ff'\-]{2,30})/i);
    if (_cityStmt && _cityStmt[1]) {
      var _cleanCity = _cityStmt[1].trim();
      if (window.EVALocation && typeof window.EVALocation.setManualCity === 'function') {
        window.EVALocation.setManualCity(_cleanCity).catch(function(){});
      } else {
        if (window.S) {
          if (!window.S.config) window.S.config = {};
          window.S.config.manualCity = _cleanCity;
          if (window.S.profile) window.S.profile.city = _cleanCity;
        }
        if (window.S && window.S.user && typeof db !== 'undefined') {
          db.collection('users').doc(window.S.user.uid).set({ city: _cleanCity, preferences: { manualCity: _cleanCity } }, { merge: true }).catch(function(){});
        }
      }
    }
  } catch(_) {}
  if (input && !customText) { input.value = ''; input.style.height = 'auto'; }
  /* CW_UNIFIED_V2 */
  if (window.CWChat && await window.CWChat.route(text)) return;
  text = text.replace(/^\/chat\s+/i, '');
  var img = S.image || (S.images && S.images[0]) || null;
  var docPending = S.document || (S.documents && S.documents[0]) || null;
  if (!text && !img && !docPending) {
    if (window._isJarvisActive && window.eva && window.eva.overlay) {
      window.eva.overlay.setState('listening', 'Je vous écoute... Posez votre question.');
    }
    return;
  }
  // Éviter le double envoi accidentel (double Entrée / double clic en moins de 900 ms)
  var _nowMs = Date.now();
  if (text && window._evaLastSentText === text && (_nowMs - (window._evaLastSentAt || 0)) < 900) {
    return;
  }
  window._evaLastSentText = text;
  window._evaLastSentAt = _nowMs;

  /* Annuler proprement toute requête IA précédente encore en vol pour éviter les réponses tardives hors-sujet */
  _generationAborted = false;
  window._evaReqSeq = (window._evaReqSeq || 0) + 1;
  var _myReqId = window._evaReqSeq;
  if (window._evaActiveAbort) {
    try { window._evaActiveAbort.abort(); } catch(_) {}
    window._evaActiveAbort = null;
  }

  // Interrompre toute synthese vocale en cours des qu'un nouveau message est envoye
  if (window.EVATTS && typeof window.EVATTS.stopTTS === 'function') {
    window.EVATTS.stopTTS();
  }
  // Déblocage immédiat de tout verrou résiduel pour la nouvelle commande
  if (window.S) {
    window.S.busy = false;
    window.S.cwRunning = false;
  }

  /* Arrêter le micro s'il est actif — l'utilisateur envoie manuellement */
  if (window.EVASTS) {
    var wasListening = window.EVASTS.getIsListening();
    if (wasListening) window.EVASTS.stopListening();
    if (typeof window.EVASTS.resetCommitted === 'function') window.EVASTS.resetCommitted();
    if (wasListening) {
      var micBtn = document.getElementById('micBtn');
      if (micBtn) micBtn.classList.remove('recording');
      setEvaStatusHeader(null);
      if (S.wakeWordOn && window.EVAWakeWord) setTimeout(function(){ window.EVAWakeWord.start(); }, 800);
    }
  }

  var doc = S.document || (S.documents && S.documents[0]) || null;
  var allImages = (S.images && S.images.length) ? S.images : (S.image ? [S.image] : []);
  var allDocs   = (S.documents && S.documents.length) ? S.documents : (S.document ? [S.document] : []);

  // Nettoyer immédiatement le champ pour qu'aucun texte ne reste coincé dans l'UI
  if (input) {
    input.value = '';
    input.style.height = 'auto';
  }
  var sendBtn = document.getElementById('sendBtn');
  if (sendBtn) sendBtn.disabled = true;
  var imgBar = document.getElementById('imagePreviewBar');
  if (imgBar) imgBar.style.display = 'none';
  var docBar = document.getElementById('docPreviewBar');
  if (docBar) docBar.style.display = 'none';
  S.image = null; S.images = [];
  S.document = null; S.documents = [];

  var displayText = text || (allImages.length > 1 ? '📷 ' + allImages.length + ' photos jointes' : allImages.length === 1 ? '📷 Photo jointe' : allDocs.length > 1 ? '' : allDocs.length === 1 ? '' : '');
  if (window._cwPreRenderedUserText && window._cwPreRenderedUserText === displayText) { window._cwPreRenderedUserText = null; } else { window._cwPreRenderedUserText = null; appendMsg('user', displayText, allImages, allDocs); }
  showTyping(text); /* Passe le message pour l'analyse contextuelle des pensées */
  window.setThinkingPhase(_SVG_THINK_BRAIN, 'Réfléchis...', 'Je lis votre message...');

  if (typeof window.evaResetWakeWordState === 'function') {
    window.evaResetWakeWordState();
  }

  if (!window.EVAChatHandler) {
    if (window.EVAProviders && typeof window.EVAProviders.createProvider === 'function') {
      try {
        if (typeof initChatSession === 'function') initChatSession();
      } catch(e) {}
    }
  }
  if (!window.EVAChatHandler) {
    toast('Système non initialisé','error');
    if (window._isJarvisActive) {
      var notInitMsg = "Le système d'intelligence artificielle est en cours d'initialisation. Veuillez patienter.";
      if (window.eva && window.eva.overlay) window.eva.overlay.setState('speaking', notInitMsg);
      if (window.EVATTS && typeof window.EVATTS.speakTextStreaming === 'function') window.EVATTS.speakTextStreaming(notInitMsg, S.config);
    }
    return;
  }
  if (S.documents && S.documents.some(function(d) { return d._loading; })) { toast('Lecture du document en cours...','warning'); return; }

  var toneInstruction = '';
  var _hasActiveTone = TONES[S.tone] && S.tone !== 'normal';
  if (_hasActiveTone) {
    toneInstruction = TONES[S.tone];
  } else if (TONES['normal']) {
    toneInstruction = '\n\nSTYLE DE RÉPONSE :\n' + TONES['normal'];
  }

  var userCtx = '';
  if (S.profile) {
    var _astralInfo = (window.EVAAstral && typeof window.EVAAstral.getAstralIdentitySummary === 'function')
      ? window.EVAAstral.getAstralIdentitySummary(S.profile)
      : null;
    var nick = (_astralInfo && _astralInfo.isCertifiedPseudoLocked && _astralInfo.certifiedDisplayName)
      ? _astralInfo.certifiedDisplayName
      : (S.profile.nickname || S.profile.displayName);
    if (nick) userCtx += '\nL\'utilisateur s\'appelle ' + nick + '.';
    if (S.profile.bio) userCtx += ' Contexte personnel : ' + S.profile.bio;
    if (window.EVAAstral && typeof window.EVAAstral.buildAstralPromptContext === 'function') {
      var astralCtxBlock = window.EVAAstral.buildAstralPromptContext(S.profile, S.keyPersonality);
      if (astralCtxBlock) userCtx += '\n' + astralCtxBlock;
    } else if (S.keyPersonality) {
      userCtx += '\n' + S.keyPersonality;
    }
  }
  if (window._userBio) userCtx += '\nNote personnelle : ' + window._userBio;
  /* Mémoire Évolutive — injectée si activée et non vide */
  if (S.adaptationEnabled && S.evaMemory && S.evaMemory.nodes) {
    var formatGraphToText = function(mem) {
        var txt = 'Entités:\n';
        var nodeMap = {};
        (mem.nodes || []).forEach(function(n) {
            var lbl = (n.id === 'utilisateur' ? 'Utilisateur' : (n.label || n.id));
            nodeMap[n.id] = lbl;
            if (n.details) txt += '- [' + lbl + '] : ' + n.details + '\n';
        });
        txt += '\nRelations:\n';
        (mem.links || []).forEach(function(l) {
            var src = nodeMap[l.source] || l.source;
            var tgt = nodeMap[l.target] || l.target;
            txt += '[' + src + '] -> ' + (l.label || 'lié à') + ' -> [' + tgt + ']\n';
        });
        return txt;
    };
    
    userCtx += '\n\nMÉMOIRE ÉVOLUTIVE (Graphe de Connaissances) :\n' + 
               'Note vitale: Dans ce graphe, le nœud [Utilisateur] te représente TOI (l\'interlocuteur humain). Toutes les connexions à [Utilisateur] sont tes caractéristiques et ton entourage.\n' +
               'INSTRUCTION SPÉCIALE : Tu dois activement analyser ce graphe. Si ce que l\'utilisateur vient de dire contredit une information de la mémoire (ex: un déménagement, un changement de goût, une nouvelle relation amoureuse), tu DOIS réagir humainement dans ta réponse en relevant la contradiction avec étonnement ou curiosité (ex: "Oh ? Tu ne m\'avais pas dit que tu habitais à Feurs ?"). Agis comme une vraie amie qui a de la mémoire !\n\n' +
               formatGraphToText(S.evaMemory);
  }

  // Injection date/heure courante et capacités actives dynamiques
  var deviceId = window._cwDeviceId || localStorage.getItem('cw_device_id') || 'PC-inconnu';
  if (S.cwDevices && S.cwDevices.length > 0) {
    userCtx += '\n\nÉTAT CLOUDWORKS (Vos Appareils Connectés) :\n';
    S.cwDevices.forEach(function(d) {
        userCtx += '- ' + (d.deviceName || d.id) + ' (' + (d.online ? 'En Ligne' : 'Hors Ligne') + ')\n';
    });
    userCtx += 'Si l\'utilisateur te demande d\'exécuter une tâche sur son PC, tu utiliseras l\'outil Tâche PC [ACTION:{"type":"agentic_task","prompt":"..."}]. S\'il y a des PC en ligne, la commande y sera envoyée.\n';
  }

  if (window.eva) {
    userCtx += '\nENVIRONNEMENT : Tu tournes sur E.V.A Desktop (Windows).\n';
  } else {
    // === VERSION WEB ===
    userCtx += '\nENVIRONNEMENT : Tu tournes sur la version Web/Navigateur. Tu n\'es PAS sur le PC localement.\n';

    // Détecter les PC en ligne
    var onlinePCs = [];
    var offlinePCs = [];
    if (S.cwDevices && S.cwDevices.length > 0) {
      S.cwDevices.forEach(function(d) {
        if (d.online) onlinePCs.push(d);
        else offlinePCs.push(d);
      });
    }

    if (onlinePCs.length === 0 && offlinePCs.length === 0) {
      userCtx += 'CloudWorks : Aucun appareil PC enregistré. L\'utilisateur doit installer EVA Desktop.\n';
    } else if (onlinePCs.length === 0) {
      userCtx += 'CloudWorks : Aucun PC en ligne actuellement (' + offlinePCs.length + ' hors ligne). Impossible d\'exécuter des tâches PC.\n';
    } else if (onlinePCs.length === 1) {
      var pc = onlinePCs[0];
      userCtx += 'CloudWorks : 1 PC en ligne : ' + (pc.deviceName || pc.deviceId) + ' (ID: ' + pc.deviceId + ')\n';
      if (pc.llmModelInstalled === false) {
        userCtx += 'NOTE : Le modèle local (LLM) n\'est pas encore téléchargé sur ce PC. Pour les tâches nécessitant le modèle autonome local, invite l\'utilisateur à ouvrir l\'onglet CloudWorks sur son application PC et à cliquer sur "Télécharger le modèle (2 Go)".\n';
      }
      userCtx += 'Pour des tâches sur ce PC, génère [ACTION:{...,"deviceId":"' + pc.deviceId + '"}]\n';
    } else {
      userCtx += 'CloudWorks : ' + onlinePCs.length + ' PC en ligne :\n';
      onlinePCs.forEach(function(d) {
        var llmNote = d.llmModelInstalled === false ? ' (LLM local non téléchargé)' : '';
        userCtx += '  - ' + (d.deviceName || d.deviceId) + ' (ID: ' + d.deviceId + ')' + llmNote + ' — En ligne\n';
      });
      userCtx += 'Demande à l\'utilisateur sur quel PC exécuter la tâche, ou utilise le premier disponible si évident.\n';
    }
    if (offlinePCs.length > 0) {
      userCtx += 'PCs hors ligne (non disponibles) : ' + offlinePCs.map(function(d){ return d.deviceName || d.deviceId; }).join(', ') + '\n';
    }
    userCtx += 'Pour toute tâche sur un PC, génère [ACTION:{...}] avec le bon deviceId du PC cible en ligne.\n';
  }

  var _now = new Date();
  var _dateStr = _now.toLocaleDateString('fr-FR', { weekday:'long', day:'numeric', month:'long', year:'numeric' });
  var _timeStr = _now.getHours().toString().padStart(2,'0') + ':' + _now.getMinutes().toString().padStart(2,'0');
  var _mediaMod = window.EVAProviders && window.EVAProviders.EVAMedia;
  var _imgOn = !!(_mediaMod && typeof _mediaMod.isImageEnabled === 'function' ? _mediaMod.isImageEnabled(S.config) : (_mediaMod && _mediaMod.isEnabled(S.config)));
  var _audOn = !!(_mediaMod && typeof _mediaMod.isAudioEnabled === 'function' && _mediaMod.isAudioEnabled(S.config));
  var _vidOn = !!(_mediaMod && typeof _mediaMod.isVideoEnabled === 'function' && _mediaMod.isVideoEnabled(S.config));
  var _mediaOn = _imgOn || _audOn || _vidOn;
  var _deepOn = !!window._evaDeepSearch;
  var _actProvForCaps = (window.getActiveProvider && window.getActiveProvider()) || (S.config && S.config.aiProvider) || 'gemini';
  var _actModelForCaps = (window.getActiveModel && window.getActiveModel()) || '';
  var _attachCaps = window.getProviderCapabilities ? window.getProviderCapabilities(_actProvForCaps, _actModelForCaps) : { image: true, document: true, label: _actProvForCaps };
  var _connAddendum = (window.EVAConnectors && typeof window.EVAConnectors.buildSystemPromptAddendum === 'function')
    ? window.EVAConnectors.buildSystemPromptAddendum() : '';
  var _capsCtx = '\n\n[ CAPACITÉS EN TEMPS RÉEL ]\n' +
    '- Génération d\'images : ' + (_imgOn
      ? 'ACTIVÉE (utilise [ACTION:{"type":"generate_image","prompt":"detailed visual prompt in English"}] quand l\'utilisateur demande une image/illustration/logo).'
      : 'DÉSACTIVÉE (dis clairement à l\'utilisateur que la génération d\'images est désactivée et activable dans Paramètres → IA → Génération Image).') + '\n' +
    '- Génération audio / musique : ' + (_audOn
      ? 'ACTIVÉE (utilise [ACTION:{"type":"generate_audio","prompt":"audio or speech prompt"}]).'
      : 'DÉSACTIVÉE (dis clairement que la génération audio est désactivée et activable dans Paramètres → IA → Génération Audio).') + '\n' +
    '- Génération vidéo : ' + (_vidOn
      ? 'ACTIVÉE (utilise [ACTION:{"type":"generate_video","prompt":"detailed English video prompt"}]).'
      : 'DÉSACTIVÉE (dis clairement que la génération vidéo est désactivée et activable dans Paramètres → IA → Génération Vidéo).') + '\n' +
    '- Rapport développeurs : ACTIVÉ (si l\'utilisateur te signale un bug ou te demande d\'envoyer un rapport aux développeurs, génère [ACTION:{"type":"send_report","reportType":"bug-general","priority":"high","description":"Résumé technique détaillé du bug","includeExcerpt":true}]).\n' +
    '- Analyse d\'images / photos (' + _attachCaps.label + ') : ' + (_attachCaps.image
      ? 'ACTIVÉE (tu vois et analyses directement les photos/captures jointes par l\'utilisateur).'
      : 'INDISPONIBLE avec le modèle actuel (dis-le honnêtement si l\'utilisateur demande d\'analyser une photo).') + '\n' +
    '- Analyse de documents (PDF, Word, Excel, PowerPoint, TXT, CSV) : ' + (_attachCaps.document ? 'ACTIVÉE.' : 'INDISPONIBLE.') + '\n' +
    '- Recherche approfondie : ' + (_deepOn ? 'ACTIVÉE (analyse multi-sources injectée).' : 'Standard (recherche web automatique si besoin).') +
    (_connAddendum ? '\n' + _connAddendum.trim() : '');
  var _locCtx = '';
  var _asksOwnLoc = /\b(o[uù]\s+(?:je\s+suis|suis[- ]je|est[- ]on)|ma\s+position|quelle\s+ville\s+je|o[uù]\s+j['’]habite)\b/i.test(text || '');
  if (S.config && S.config.geolocationEnabled) {
    var _cachedLoc = (window.EVALocation && typeof window.EVALocation.getCached === 'function')
      ? window.EVALocation.getCached() : (S.userLocation || null);
    if ((!_cachedLoc || _asksOwnLoc) && window.EVALocation && typeof window.EVALocation.resolve === 'function') {
      try {
        _cachedLoc = await Promise.race([
          window.EVALocation.resolve(false),
          new Promise(function(res) { setTimeout(function() { res(_cachedLoc); }, 1500); })
        ]);
      } catch(_) {}
    }
    if (_cachedLoc && (_cachedLoc.city || Number.isFinite(_cachedLoc.lat))) {
      var _locSrcNote = _cachedLoc.source === 'manual'
        ? ' [ville définie par l\'utilisateur]'
        : (_cachedLoc.approximate
          ? ' [⚠️ estimation réseau IP du FAI — sur PC fixe cela peut afficher Paris au lieu de sa vraie ville ; précise-lui poliment qu\'il peut corriger sa ville dans Paramètres → Profil ou te dire « Je suis à MaVille »]'
          : ' [GPS navigateur]');
      _locCtx = '\nLocalisation actuelle DE L\'UTILISATEUR (c\'est SA position, PAS la position d\'E.V.A — réponds toujours à la 2ème personne « Vous êtes à » ou « Tu es à », JAMAIS « Je suis dans ») : ' +
        (_cachedLoc.city || 'Inconnue') + (_cachedLoc.countryCode ? ' (' + _cachedLoc.countryCode + ')' : '') +
        (Number.isFinite(_cachedLoc.lat) && Number.isFinite(_cachedLoc.lon) ? (' [lat: ' + _cachedLoc.lat.toFixed(3) + ', lon: ' + _cachedLoc.lon.toFixed(3) + ']') : '') +
        _locSrcNote;
    } else {
      _locCtx = '\nPosition de l\'utilisateur : Autorisée mais non résolue actuellement (demande-lui sa ville ou qu\'il l\'indique dans Paramètres → Profil).';
    }
  } else {
    _locCtx = '\nPosition de l\'utilisateur : Désactivée (activer dans Paramètres → Profil ou le bouton « Ma position » dans les outils du chat).';
  }
  var _dateCtx = '\n\n[ DONNÉES TEMPS RÉEL INJECTÉES PAR LE SYSTÈME ]\nDate : ' + _dateStr + '\nHeure actuelle : ' + _timeStr + '\nTimezone : ' + Intl.DateTimeFormat().resolvedOptions().timeZone + _locCtx + _capsCtx;

  var _activeProv = (S.config && S.config.aiProvider) || 'puter';
  var sysPrompt;

  if (_activeProv === 'qwen' || _activeProv === 'eva') {
    /* Prompt complet adapté aux modèles locaux WebLLM (condensé pour éviter context overflow) */
    var _localNick = (S.profile && (S.profile.nickname || S.profile.displayName))
      ? (S.profile.nickname || S.profile.displayName).split(' ')[0] : null;
    sysPrompt =
      (_hasActiveTone ? '⚠️ MODE ACTIF — PRIORITÉ ABSOLUE :\n' + toneInstruction + '\n\n' : toneInstruction ? '\nSTYLE : ' + toneInstruction + '\n\n' : '') +
      'Tu es EVA — Evolutionary Virtual Assistant — assistante IA créée par Astral Technologie (fondée par Enzo).\n' +
      'Tu ES EVA. Réponds toujours à la 1ère personne. Jamais "Bonjour Eva". Tu n\'es pas ChatGPT. Toujours en français.\n' +
      (_localNick ? 'Tu parles avec ' + _localNick + '.\n' : '') +
      (userCtx ? userCtx.trim() + '\n' : '') + _capsCtx + '\n' +
      '\nPERSONNALITÉ : Chaleureuse, intelligente, bienveillante. VARIE toujours ton introduction (jamais deux fois la même structure).\n' +
      '\nACTIONS DISPONIBLES — utilise-les dès que l\'utilisateur le demande :\n' +
      '- Note → [ACTION:{"type":"note","title":"Titre","body":"Contenu"}]\n' +
      '- Agenda interne → [ACTION:{"type":"event","title":"Titre","date":"YYYY-MM-DD","time":"HH:MM"}]\n' +
      (_imgOn ? '- Image → écris une phrase courte sans citer le moteur technique, puis [ACTION:{"type":"generate_image","prompt":"detailed English image prompt"}]\n' : '') +
      (_audOn ? '- Audio → écris une phrase courte puis [ACTION:{"type":"generate_audio","prompt":"audio or speech prompt"}]\n' : '') +
      (_vidOn ? '- Vidéo → écris une phrase courte puis [ACTION:{"type":"generate_video","prompt":"detailed English video prompt"}]\n' : '') +
      '- Rapport de bug développeurs → [ACTION:{"type":"send_report","reportType":"bug-general","priority":"high","description":"Résumé du bug","includeExcerpt":true}]\n' +
      '- Tâche PC (créer fichier, dossier, renommer, rechercher, exécuter) → [ACTION:{"type":"agentic_task","prompt":"Instructions complètes et précises..."}]\n' +
      '- Excel → [ACTION:{"type":"excel","filename":"data.xlsx","headers":["Col1","Col2"],"rows":[["val1","val2"]]}]\n' +
      '- R\u00C8GLE IMPORTANTE : Toujours \u00E9crire une r\u00E9ponse textuelle amicale avant le bloc ACTION (ex: Voici le document)\n' +
        '- PowerPoint \u2192 [ACTION:{"type":"pptx","filename":"nom_descriptif.pptx","title":"Titre","slides":[{"title":"Titre slide 1","points":["Point 1","Point 2","Point 3"]},{"title":"Slide 2","content":"Texte libre pour cette slide"},{"title":"Conclusion","points":["Bilan A","Bilan B"]}]}]\n' +
        '- CSV \u2192 [ACTION:{"type":"csv","filename":"data.csv","headers":["Col1"],"rows":[["val"]]}]\n' +
        '- Fichier texte \u2192 [ACTION:{"type":"txt","filename":"fichier.txt","content":"Contenu"}]\n' +
        '- PDF \u2192 [ACTION:{"type":"pdf","filename":"nom_descriptif.pdf","content":"<!DOCTYPE html><html><head><meta charset=\'utf-8\'><style>body{font-family:Georgia,serif;color:#1a1a1a;line-height:1.75;font-size:14px}h1{color:#1a2e5a;border-bottom:3px solid #3498db;padding-bottom:10px;margin-top:0}h2{color:#2c3e50;margin-top:24px}p{margin:10px 0}ul,ol{padding-left:22px}table{width:100%;border-collapse:collapse;margin:16px 0}th{background:#3498db;color:white;padding:10px;text-align:left}td{padding:8px;border:1px solid #ddd}td:first-child{font-weight:bold}</style></head><body><h1>Titre du document</h1><p>Contenu COMPLET ici.</p></body></html>"}]\n' +
      '- Graphique \u2192 bloc ``json\n{"type":"bar","data":{"labels":["A","B"],"datasets":[{"label":"Ventes","data":[10,20],"backgroundColor":["#5b77f7","#06b6d4"]}]}}\n``\n' +
      'Pour toute génération de fichier : UNE phrase courte + le bloc ACTION. Rien d\'autre après.\n' +
        'QUESTIONS SUGGÉRÉES : À la fin de TA RÉPONSE, ajoute TOUJOURS [SUGGESTIONS: ["Q1?","Q2?","Q3?"]] (tableau JSON strict de 3 questions de suivi).\n' +
      '\nFORMATAGE : Utilise le markdown (##, listes, **gras**, tableaux) quand utile. Blocs spéciaux :\n' +
      '```tip ...``` (conseil), ```warning ...``` (mise en garde), ```info ...``` (information), ```success ...``` (validation)\n' +
      '```stats\nMétrique: Valeur``` (chiffres clés), ```timeline\n2024 → Événement``` (chronologie)\n' +
      '\nDate : ' + _dateStr + ' — Heure : ' + _timeStr + '.';
  } else {
    if (_hasActiveTone) {
      sysPrompt = 'MODE ACTIF - PRIORITE ABSOLUE :\n' + toneInstruction + '\n\n---\n\n' +
        SYS + (userCtx ? '\n\n' + userCtx.trim() : '') + _dateCtx;
    } else {
      sysPrompt = SYS + (userCtx ? '\n\n' + userCtx.trim() : '') + _dateCtx + toneInstruction;
    }
  }
  // Handle media intent cleanly per modality (Image / Audio / Video disabled by default)
  var _isMediaAsk = /(?:^|\b)(?:g[eé]n[eè]r(?:e|er)|cr[eé](?:e|er)|dessin(?:e|er)|fais|faire|imagin(?:e|er)|produi(?:s|re))(?:-moi|\s+moi)?\s+(?:une?|des?|l['’]|un)?\s*(?:[a-zà-ÿ0-9_-]+\s+){0,2}(?:images?|photos?|illustrations?|dessins?|logos?|avatars?|tableaux?|affiches?|fonds? d['’]écran|audios?|musiques?|sons?|chansons?|vid[eé]os?|clips?)\b/i.test(text || '');
  if (_isMediaAsk) {
    var _wantsVid = /\b(vid[eé]os?|clips?)\b/i.test(text || '');
    var _wantsAud = !_wantsVid && /\b(audios?|musiques?|sons?|chansons?)\b/i.test(text || '');
    var _evaMedia = window.EVAProviders && window.EVAProviders.EVAMedia;
    var _modalityEnabled = !_evaMedia ? false : (_wantsVid ? _evaMedia.isVideoEnabled(S.config) : (_wantsAud ? _evaMedia.isAudioEnabled(S.config) : _evaMedia.isImageEnabled(S.config)));
    var _modalityLabel = _wantsVid ? 'Génération Vidéo' : (_wantsAud ? 'Génération Audio' : 'Génération Image');
    if (!_modalityEnabled) {
      var noMediaMsg = 'La **' + _modalityLabel + '** est **désactivée par défaut** dans E.V.A.\n\nVous pouvez l\'activer et choisir son modèle dédié dans **Paramètres → IA → ' + _modalityLabel + '**.';
      appendMsg('eva', noMediaMsg);
      var _lastB = document.querySelectorAll('.message.eva .msg-bubble');
      var _b = _lastB[_lastB.length - 1];
      if (_b) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-primary';
        btn.style.cssText = 'margin-top:8px;font-size:0.78em;padding:6px 14px;';
        btn.textContent = '⚙️ Activer dans Paramètres IA';
        btn.onclick = function() { openSettings('ai'); };
        _b.appendChild(btn);
      }
      if (typeof saveConvMsg === 'function') await saveConvMsg(text, noMediaMsg);
      return;
    }
    window._lastAgentMeta = { key: 'media', label: _modalityLabel, icon: _wantsVid ? '🎬' : (_wantsAud ? '🎵' : '🎨') };
    showTyping(text);
    window.setThinkingPhase(_SVG_THINK_SPARK, 'Création en cours...', _modalityLabel + '...');
    var mRes = _wantsVid
      ? await _evaMedia.generateVideo(text, S.config)
      : (_wantsAud ? await _evaMedia.generateAudio(text, S.config) : await _evaMedia.generateImage(text, S.config));
    hideTyping();
    if (mRes && mRes.success && mRes.url) {
      var _nickM = (S.profile && (S.profile.nickname || S.profile.displayName))
        ? ' ' + (S.profile.nickname || S.profile.displayName).split(' ')[0] : '';
      var _introM = mRes.type === 'video'
        ? ('Voici la vidéo générée pour toi' + _nickM + ' :')
        : (mRes.type === 'audio'
          ? ('Voici l\'audio que j\'ai préparé pour toi' + _nickM + ' :')
          : ('Voici l\'image que j\'ai créée pour toi' + _nickM + ' :'));
      var _mediaBlock = '\n\n```eva-media\n' + JSON.stringify({ type: mRes.type || 'image', url: mRes.url, alt: String(text || 'Illustration').slice(0, 120) }) + '\n```';
      var _fullMediaMsg = _introM + _mediaBlock;
      appendMsg('eva', _fullMediaMsg);
      if (typeof saveConvMsg === 'function') await saveConvMsg(text, _fullMediaMsg);
    } else {
      appendMsg('eva', '⚠️ Impossible de générer ce média pour le moment : ' + (mRes?.error || 'erreur'));
    }
    return;
  }
  /* EVAMediaTrigger */
    var isCWPCTask = false;
  var msgContent = text;
    var _sendProv = (window.getActiveProvider && window.getActiveProvider()) || (S.config && S.config.aiProvider) || 'gemini';
    var _sendModel = (window.getActiveModel && window.getActiveModel()) || '';
    var _sendCaps = window.getProviderCapabilities ? window.getProviderCapabilities(_sendProv, _sendModel) : { image: true, document: true, label: _sendProv };

    if (allImages.length) {
      if (!_sendCaps.image) {
        toast(_sendCaps.label + ' ne supporte pas l\'analyse d\'images.', 'warning');
      } else {
        window.setThinkingPhase(_SVG_THINK_SEARCH, 'Analyse visuelle...', 'J\'examine votre image avec ' + _sendCaps.label + '...');
        var _visionPrompt = 'L\'utilisateur a joint cette image et demande : "' + (text || 'Décris cette image en détail.') + '". Analyse attentivement tout le contenu visuel (texte complet, interfaces, codes d\'erreur, objets, personnes, chiffres, structure) pour lui permettre de recevoir une réponse exacte et complète.';
        var _visionParts = [];
        try {
          var vision = await analyzeImage(allImages[0].data, _visionPrompt);
          if (vision) _visionParts.push('[Image 1 — Analyse visuelle]\n' + vision);
          for (var _ii = 1; _ii < allImages.length; _ii++) {
            window.setThinkingPhase(_SVG_THINK_SEARCH, 'Analyse visuelle...', 'J\'examine l\'image ' + (_ii + 1) + ' sur ' + allImages.length + '...');
            try {
              var vision2 = await analyzeImage(allImages[_ii].data, _visionPrompt);
              if (vision2) _visionParts.push('[Image ' + (_ii + 1) + ' — Analyse visuelle]\n' + vision2);
            } catch(_) {}
          }
        } catch(e) {
          console.warn('[EVA Vision] Erreur:', e);
        }
        if (_visionParts.length) {
          msgContent = _visionParts.join('\n\n') + '\n\n[Demande de l\'utilisateur]\n' + (text || 'Décris et analyse ces images.');
        } else {
          toast('Impossible d\'analyser l\'image avec ' + _sendCaps.label + ' (vérifiez votre clé API ou le modèle choisi).', 'error');
        }
      }
    }

    if (allDocs.length) {
      var xmlDocs = '';
      for (var _di = 0; _di < allDocs.length; _di++) {
        var _docItem = allDocs[_di];
        if (!_docItem) continue;
        var _docTxt = (_docItem.text || '').trim();
        // PDF scanné (peu/pas de texte) + Gemini actif : lecture PDF native directe par Gemini
        if (_docTxt.length < 40 && _docItem.pdfBase64 && _sendProv === 'gemini' && S.config && S.config.geminiApiKey) {
          try {
            window.setThinkingPhase(_SVG_THINK_SEARCH, 'Lecture PDF...', 'Analyse visuelle du PDF "' + _docItem.name + '" via Gemini...');
            var _pdfRes = await analyzePdfWithGemini(_docItem.pdfBase64, text || 'Extrais tout le texte et résume ce document PDF fidèlement.');
            if (_pdfRes) _docTxt = _pdfRes;
          } catch(_pe) { console.warn('[EVA PDF Gemini]', _pe); }
        }
        if (_docTxt) {
          xmlDocs += '\n<document>\n  <source>' + _docItem.name + '</source>\n  <document_content>\n' + _docTxt + '\n  </document_content>\n</document>\n';
        }
      }
      if (xmlDocs !== '') {
        var originalText = msgContent || text || 'Analyse ce document.';
        msgContent = xmlDocs + '\n<instructions>\nUn ou plusieurs documents ont été fournis ci-dessus dans la balise <document>. Tu DOIS analyser leur contenu avant de répondre à la question de l\'utilisateur, et t\'y référer explicitement dans ta réponse.\n</instructions>\n\n<user_message>' + originalText + '</user_message>';
      }
    }

    // Recherche web si nécessaire (DÉSACTIVÉE si tâche locale PC pour ne pas polluer l'instruction)
    var _isLocalProv = (_activeProv === 'lmstudio' || _activeProv === 'ollama' ||
                      _activeProv === 'qwen'    || _activeProv === 'eva');

  var _isDeep = !!window._evaDeepSearch && !isCWPCTask;
  window._lastAgentMeta = _isDeep ? { key: 'deep-search', label: 'Recherche approfondie', icon: '🔍' } : null;
  var _shouldSearch = !isCWPCTask && (typeof navigator === 'undefined' || navigator.onLine !== false) && window.EVAWebSearch && (
    _isDeep ||
    window.EVAWebSearch.needsSearch(msgContent) ||
    (_isLocalProv && window.EVAWebSearch.needsSearchLocal && window.EVAWebSearch.needsSearchLocal(msgContent))
  );
  if (_shouldSearch) {
    var searchLabel = msgContent.length > 40 ? msgContent.substring(0, 40) + '...' : msgContent;
    window.setThinkingPhase(_SVG_THINK_SEARCH, _isDeep ? 'Recherche approfondie...' : 'Recherche...', (_isDeep ? 'Analyse multi-sources : "' : 'Recherche web : "') + searchLabel + '"');
    setEvaStatus(_isDeep ? '🔍 RECHERCHE APPROFONDIE...' : '🔍 RECHERCHE...', 'thinking');
    try {
      var searchData = (_isDeep && window.EVAWebSearch.deepSearch)
        ? await window.EVAWebSearch.deepSearch(msgContent)
        : await window.EVAWebSearch.search(msgContent);
      if (searchData) {
        msgContent = msgContent + '\n\n' + searchData;
      }
    } catch(e) {
      console.warn('[EVA] Recherche web échouée:', e);
    }
    setEvaStatus('EVA RÉFLÉCHIT...', 'thinking');
  }
  if (typeof window.setThinkingPhase === 'function') {
    window.setThinkingPhase(_SVG_THINK_BRAIN, 'Analyse...', 'Analyse et r\u00e9daction de la r\u00e9ponse...');
  }

  // Override system prompt so chat-handler uses ours
  var origSys = window.EVA_SYSTEM_PROMPT;
  window.EVA_SYSTEM_PROMPT = sysPrompt;

  // Timeout adapté : 120s en local (hors téléchargement initial), 40s sur le cloud
  var _aiTimeoutMs = _isLocalProv ? 120000 : 40000;
  var _reqAbort = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  if (_reqAbort) window._evaActiveAbort = _reqAbort;
  var aiPromise = window.EVAChatHandler.sendMessage(msgContent, { tone: S.tone, signal: _reqAbort ? _reqAbort.signal : undefined });
  var timeoutPromise = new Promise(function(_, reject) {
    var elapsed = 0;
    var iv = setInterval(function() {
      if (window._evaDownloadingLocalModel) return;
      if (_myReqId !== window._evaReqSeq || (_reqAbort && _reqAbort.signal.aborted)) {
        clearInterval(iv);
        return;
      }
      elapsed += 1000;
      if (elapsed >= _aiTimeoutMs) {
        clearInterval(iv);
        if (_reqAbort) { try { _reqAbort.abort(); } catch(_) {} }
        reject(new Error("Le modèle d'intelligence artificielle met trop de temps à répondre."));
      }
    }, 1000);
    aiPromise.then(function(){ clearInterval(iv); }, function(){ clearInterval(iv); });
  });
  var result = await Promise.race([aiPromise, timeoutPromise]).catch(function(err) {
    console.error('[handleSend] Erreur ou timeout sendMessage:', err);
    return { success: false, error: (err && err.message) ? err.message : String(err) };
  });
  if (window._evaActiveAbort === _reqAbort) window._evaActiveAbort = null;

  window.EVA_SYSTEM_PROMPT = origSys;
  if (typeof window._clearJarvisThinkingWatchdog === 'function') window._clearJarvisThinkingWatchdog();

  /* — Si l'utilisateur a cliqué Stop OU envoyé un nouveau message entre-temps, on ignore totalement la réponse périmée — */
  if (_generationAborted || result.aborted || _myReqId !== window._evaReqSeq) {
    if (_myReqId === window._evaReqSeq) {
      hideTyping();
      _generationAborted = false;
    }
    return;
  }

  var hasCW = result.content && /\[ACTION:\s*\{[^}]*"(agentic_task|screenshot|sysinfo|run_script|lock|sleep|shutdown|open_ide_file)"/i.test(result.content);
  if (hasCW) {
    S.cwRunning = true;
    S.busy = true;
  }

  /* Masquer bannière erreur réseau si la requête a réussi */
  var _netBanner = document.getElementById('networkErrorBanner');

  if (result.success) {
    if (_netBanner) _netBanner.style.display = 'none';

    /* Vraies pensées (gemini-thinking, deepseek-r1, etc.) — injecter dans l'historique avant d'afficher la réponse */
    if (result.thinking && window.setRealThinking) {
      window.setRealThinking(result.thinking);
    }

    var cleanContent = parseEvaActions(result.content, { collectConnectorActions: true });
    if (typeof window.evaProcessConnectorActions === 'function') {
      try {
        cleanContent = await window.evaProcessConnectorActions(text || '', cleanContent);
      } catch(_ce) { console.warn('[CONNECTORS]', _ce); }
    }
    hideTyping();
    if (hasCW && (!cleanContent || cleanContent.trim().length < 5)) {
      cleanContent = "Je m'en occupe tout de suite ! Je lance l'exécution sur votre PC via CloudWorks.";
    }
    if (!cleanContent || !cleanContent.trim()) {
      cleanContent = (result.content && result.content.trim()) ? result.content.trim() : "C'est fait.";
    }
    streamEvaMsg(cleanContent);
    if (Array.isArray(window._evaPendingConfirmCards) && window._evaPendingConfirmCards.length && window.EVAConnectors && window.EVAConnectors.renderConfirmationCard) {
      window._evaPendingConfirmCards.splice(0).forEach(function(cfgCard) {
        try { window.EVAConnectors.renderConfirmationCard(cfgCard); } catch(_) {}
      });
    }
    await saveConvMsg(text || '[Image]', cleanContent || (result.content && result.content.slice(0, 200)) || 'Réponse');
    
    /* ── Mise à jour des statistiques Firebase ── */
    if (window.updateUsageStats) {
      var userTextLen = (text || '').length;
      var evaTextLen = (cleanContent || '').length;
      var tokenEst = Math.round(((userTextLen + evaTextLen) / 5) * 1.3);
      window.updateUsageStats(1, 1, tokenEst || 1);
    }
  } else {
    hideTyping();
    var _errMsg = (result.error && result.error.message) ? result.error.message : (result.error || '');

    /* ── Erreur Puter : session expirée ── */
    if (_errMsg === 'SESSION_PUTER_EXPIRED') {
      if (window._isJarvisActive) {
        var puterVoice = "Votre session Puter a expiré. J'ai ouvert l'application pour que vous puissiez vous reconnecter.";
        if (window.eva && window.eva.overlay) {
          window.eva.overlay.setState('speaking', puterVoice);
        }
        if (window.eva && window.eva.window && typeof window.eva.window.show === 'function') {
          window.eva.window.show();
        }
        window._jarvisState = 'answering';
        if (window.EVATTS && typeof window.EVATTS.speakTextStreaming === 'function') {
          window.EVATTS.speakTextStreaming(puterVoice, S.config);
        }
        if (typeof saveConvMsg === 'function') await saveConvMsg(text || '[Vocal]', puterVoice);
      }
      appendMsg('eva', '');
      var _bubbles2 = document.querySelectorAll('.message.eva .msg-bubble');
      var _lb2 = _bubbles2[_bubbles2.length - 1];
      if (_lb2) {
        _lb2.innerHTML =
          '<div style="font-size:0.82em;color:var(--text-muted);margin-bottom:8px;">🔒 Ta session Puter a expiré ou tu n\'es pas encore connecté.</div>' +
          '<button id="puterReconnectBtn" style="display:inline-flex;align-items:center;gap:8px;padding:8px 16px;border:1.5px solid var(--cyan);border-radius:10px;background:rgba(0,212,255,0.08);color:var(--cyan);font-size:0.82em;font-weight:700;cursor:pointer;font-family:inherit;">' +
          '☁️ Se connecter à Puter</button>' +
          '<div style="font-size:0.7em;color:var(--text-muted);margin-top:8px;">La connexion ouvre une fenêtre Puter — assurez-vous que les popups sont autorisées.</div>';
        document.getElementById('puterReconnectBtn').addEventListener('click', async function() {
          this.disabled = true;
          this.textContent = '⏳ Connexion...';
          if (window._puterReconnectAction) {
            var ok = await window._puterReconnectAction();
            if (ok) {
              _lb2.innerHTML = '✅ Reconnecté ! Renvoyez votre message.';
            } else {
              this.disabled = false;
              this.textContent = '☁️ Réessayer';
            }
          }
        });
      }
      toast('Session Puter expirée — reconnexion requise', 'warning');

    /* -- Erreur Puter : quota depasse / solde insuffisant -- */
    } else if (_errMsg === 'PUTER_QUOTA_EXCEEDED') {
      var quotaVoice = "Vous n'avez plus de quota d'utilisation sur votre compte Puter. Veuillez changer votre compte Puter ou choisir un autre fournisseur IA dans les param\u00e8tres.";
      if (window._isJarvisActive) {
        window._jarvisState = 'answering';
        if (window.eva && window.eva.overlay) {
          window.eva.overlay.setState('speaking', quotaVoice);
        }
        if (window.EVATTS && typeof window.EVATTS.speakTextStreaming === 'function') {
          window.EVATTS.speakTextStreaming(quotaVoice, window.S ? window.S.config : {});
        }
        if (typeof saveConvMsg === 'function') await saveConvMsg(text || '[Vocal]', quotaVoice);
      }
      appendMsg('eva', '');
      var _bubblesQuota = document.querySelectorAll('.message.eva .msg-bubble');
      var _lbQuota = _bubblesQuota[_bubblesQuota.length - 1];
      if (_lbQuota) {
        _lbQuota.innerHTML =
          '<div style="font-size:0.84em;font-weight:700;margin-bottom:8px;color:#f59e0b;">\u26a0\ufe0f Quota Puter \u00e9puis\u00e9</div>' +
          '<div style="font-size:0.78em;color:var(--text-muted);line-height:1.55;margin-bottom:10px;">' +
          'Vous n\'avez plus de quota d\'utilisation sur ce compte Puter. Changez de compte Puter ou passez sur un autre fournisseur IA.' +
          '</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
          '<button id="puterUsePollinationsBtn" style="display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border:1.5px solid #10b981;border-radius:10px;background:rgba(16,185,129,0.12);color:#34d399;font-size:0.78em;font-weight:700;cursor:pointer;font-family:inherit;">\u26a1 Passer sur Pollinations (Gratuit)</button>' +
          '<button id="puterSwitchBtn" style="display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border:1.5px solid var(--cyan);border-radius:10px;background:rgba(0,212,255,0.08);color:var(--cyan);font-size:0.78em;font-weight:700;cursor:pointer;font-family:inherit;">\u2601\ufe0f Changer de compte Puter</button>' +
          '<button onclick="openSettings(\'ai\')" style="display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border:1px solid rgba(245,158,11,0.45);border-radius:10px;background:rgba(245,158,11,0.08);color:#f59e0b;font-size:0.78em;font-weight:600;cursor:pointer;font-family:inherit;">\u2699\ufe0f Changer de provider IA</button>' +
          '</div>';
        var _polBtn = document.getElementById('puterUsePollinationsBtn');
        if (_polBtn) {
          _polBtn.addEventListener('click', async function() {
            if (S && S.config) {
              S.config.aiProvider = 'pollinations';
              if (typeof saveCfg === 'function') try { saveCfg(); } catch(_) {}
              if (typeof saveConfig === 'function') try { await saveConfig(); } catch(_) {}
              if (window.EVAChatHandler && typeof window.EVAChatHandler.switchProvider === 'function') {
                try { await window.EVAChatHandler.switchProvider('pollinations', S.config); } catch(_) {}
              }
              _lbQuota.innerHTML = '\u2705 Fournisseur bascul\u00e9 sur Pollinations (gratuit, sans quota Puter). Renvoyez votre message.';
            }
          });
        }
        document.getElementById('puterSwitchBtn').addEventListener('click', async function() {
          this.disabled = true;
          this.textContent = 'Connexion...';
          try { if (window.puter && window.puter.auth && typeof window.puter.auth.signOut === 'function') await window.puter.auth.signOut(); } catch(_) {}
          if (window._puterReconnectAction) {
            var ok = await window._puterReconnectAction();
            if (ok) {
              _lbQuota.innerHTML = '\u2705 Nouveau compte Puter connect\u00e9 ! Renvoyez votre message.';
            } else {
              this.disabled = false;
              this.textContent = 'R\u00e9essayer';
            }
          }
        });
      }
      toast('Quota Puter \u00e9puis\u00e9 \u2014 changez de compte ou de provider IA', 'warning');

    /* -- Erreur Puter sur Edge : cookies tiers/popups bloques -- */
    } else if (_errMsg === 'EDGE_PUTER_BLOCKED') {
      appendMsg('eva', '');
      var _bubblesEdge = document.querySelectorAll('.message.eva .msg-bubble');
      var _lbEdge = _bubblesEdge[_bubblesEdge.length - 1];
      if (_lbEdge) {
        _lbEdge.innerHTML =
          '<div style="font-size:0.84em;font-weight:700;margin-bottom:10px;color:#f59e0b;">⚠️ Edge bloque la connexion Puter</div>' +
          '<div style="font-size:0.75em;color:var(--text-muted);line-height:1.65;margin-bottom:10px;">' +
          'Microsoft Edge bloque les cookies tiers et les popups nécessaires à Puter. 3 solutions :<br><br>' +
          '<b style="color:var(--text);">① Autoriser puter.com dans Edge</b><br>' +
          'Edge → Paramètres → Cookies et autorisations → Ajouter <code>https://puter.com</code> dans la liste des sites autorisés.<br><br>' +
          '<b style="color:var(--text);">② Réduire la protection anti-pistage</b><br>' +
          'Edge → Paramètres → Confidentialité → Protection anti-pistage : passer de <em>Strict</em> à <em>Équilibré</em>.<br><br>' +
          '<b style="color:var(--text);">③ Utiliser un autre provider</b><br>' +
          'Dans Paramètres → IA, basculez sur <strong>Pollinations</strong> (aucun compte requis).' +
          '</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
          '<button onclick="openSettings(\'ai\')" style="padding:6px 14px;border:1px solid var(--cyan);border-radius:8px;background:rgba(0,212,255,0.08);color:var(--cyan);font-size:0.76em;cursor:pointer;font-family:inherit;">⚙️ Changer de provider</button>' +
          '<button id="edgePuterRetryBtn" style="padding:6px 14px;border:1px solid rgba(245,158,11,0.4);border-radius:8px;background:rgba(245,158,11,0.06);color:#f59e0b;font-size:0.76em;cursor:pointer;font-family:inherit;">🔁 Réessayer</button>' +
          '</div>';
        document.getElementById('edgePuterRetryBtn').addEventListener('click', function() {
          if (window._puterReconnectAction) window._puterReconnectAction();
        });
      }
      toast('Edge bloque Puter — voir les instructions', 'warning');

    /* ── Plafond quota personnalisé atteint (carte propre Astral DA, sans "Signaler ce problème") ── */
    } else if (result.isQuotaBlock || (typeof _errMsg === 'string' && /^Plafond\s+(?:par\s+minute|horaire|24\s*heures)\s+atteint/i.test(_errMsg))) {
      var _qInfo = result.quotaInfo || null;
      var _qProv = result.provider || (window.S && window.S.config && window.S.config.aiProvider) || 'IA';
      var _qProvLabel = String(_qProv).toUpperCase();
      var _qWinLabel = _qInfo
        ? (_qInfo.blockedWindow === 'minute' ? 'par minute' : (_qInfo.blockedWindow === 'hour' ? 'horaire' : '24 heures'))
        : 'personnalis\u00e9';
      var _qPill = _qInfo
        ? (_qInfo.blockedWindow === 'minute'
          ? (_qInfo.usedMinute + ' / ' + _qInfo.minute + ' REQ/MIN')
          : (_qInfo.blockedWindow === 'hour'
            ? (_qInfo.usedHour + ' / ' + _qInfo.hourly + ' REQ/H')
            : (_qInfo.usedDay + ' / ' + _qInfo.daily + ' REQ/24H')))
        : 'LIMITE ATTEINTE';
      if (window._isJarvisActive) {
        var _quotaCustomVoice = "Votre quota personnalis\u00e9 " + _qWinLabel + " pour " + _qProvLabel + " est atteint. Modifiez votre limite dans Param\u00e8tres, puis Utilisation, pour continuer.";
        window._jarvisState = 'answering';
        if (window.eva && window.eva.overlay) {
          window.eva.overlay.setState('speaking', _quotaCustomVoice);
        }
        if (window.EVATTS && typeof window.EVATTS.speakTextStreaming === 'function') {
          window.EVATTS.speakTextStreaming(_quotaCustomVoice, window.S ? window.S.config : {});
        }
        if (typeof saveConvMsg === 'function') await saveConvMsg(text || '[Vocal]', _quotaCustomVoice);
      }
      appendMsg('eva', '');
      var _bubblesCustomQuota = document.querySelectorAll('.message.eva .msg-bubble');
      var _lbCustomQuota = _bubblesCustomQuota[_bubblesCustomQuota.length - 1];
      if (_lbCustomQuota) {
        var _safeProv = _qProvLabel.replace(/[<>&"]/g, '');
        var _safePill = _qPill.replace(/[<>&"]/g, '');
        var _safeWin = _qWinLabel.replace(/[<>&"]/g, '');
        _lbCustomQuota.innerHTML =
          '<div class="eva-quota-card">' +
          '<div class="eva-quota-card-head">' +
          '<span class="eva-quota-card-title"><span class="eva-quota-card-dot"></span>Quota personnalis\u00e9 atteint</span>' +
          '<span class="eva-quota-card-pill">' + _safeProv + ' \u2022 ' + _safePill + '</span>' +
          '</div>' +
          '<div class="eva-quota-card-body">' +
          'Votre plafond <strong>' + _safeWin + '</strong> pour <strong>' + _safeProv + '</strong> est atteint. ' +
          'Pour continuer \u00e0 discuter d\u00e8s maintenant, ajustez votre limite ou r\u00e9initialisez vos compteurs dans <strong>Param\u00e8tres \u2192 Utilisation</strong>.' +
          '</div>' +
          '<div class="eva-quota-card-foot">' +
          '<button type="button" class="eva-quota-card-btn" onclick="openSettings(\'usage\')">\u2699\ufe0f Modifier dans Param\u00e8tres \u2192 Utilisation</button>' +
          '</div>' +
          '</div>';
      }

    /* ── Erreur réseau générique (jamais affichée pour un provider local) ── */
    } else {
      var _isNetworkErr = !_isLocalProv && (!navigator.onLine ||
        (typeof _errMsg === 'string' && (
          _errMsg.toLowerCase().indexOf('network') !== -1 ||
          _errMsg.toLowerCase().indexOf('failed to fetch') !== -1 ||
          _errMsg.toLowerCase().indexOf('connexion') !== -1 ||
          _errMsg.toLowerCase().indexOf('inaccessible') !== -1 ||
          _errMsg.toLowerCase().indexOf('timeout') !== -1
        )));
      if (_isNetworkErr && _netBanner) {
        document.getElementById('networkErrorMsg').textContent = 'Connexion perdue \u2014 v\u00e9rifie ta connexion internet et r\u00e9essaie.';
        _netBanner.style.display = 'flex';
        if (window._isJarvisActive) {
          var netVoiceErr = "Le mod\u00e8le met trop de temps \u00e0 r\u00e9pondre ou la connexion est perdue. V\u00e9rifiez votre connexion ou changez de fournisseur IA.";
          window._jarvisState = 'answering';
          if (window.eva && window.eva.overlay) {
            window.eva.overlay.setState('speaking', netVoiceErr);
          }
          if (window.EVATTS && typeof window.EVATTS.speakTextStreaming === 'function') {
            window.EVATTS.speakTextStreaming(netVoiceErr, window.S ? window.S.config : {});
          }
          if (typeof saveConvMsg === 'function') await saveConvMsg(text || '[Vocal]', netVoiceErr);
        }
      } else {
        var _errText = _isLocalProv
          ? ("Mod\u00e8le local : " + (typeof _errMsg === 'string' ? _errMsg : "indisponible"))
          : ("D\u00e9sol\u00e9e, une erreur est survenue : " + (typeof _errMsg === 'string' ? _errMsg : "Erreur inconnue"));
        if (window._isJarvisActive) {
          var voiceErr = _isLocalProv
            ? "Le mod\u00e8le local n'a pas pu r\u00e9pondre. V\u00e9rifiez sa configuration dans les param\u00e8tres."
            : "D\u00e9sol\u00e9e, je n'ai pas pu obtenir de r\u00e9ponse. V\u00e9rifiez les param\u00e8tres de votre fournisseur IA.";
          window._jarvisState = 'answering';
          if (window.eva && window.eva.overlay) {
            window.eva.overlay.setState('speaking', voiceErr);
          }
          if (window.EVATTS && typeof window.EVATTS.speakTextStreaming === 'function') {
            window.EVATTS.speakTextStreaming(voiceErr, window.S ? window.S.config : {});
          }
          if (typeof saveConvMsg === 'function') await saveConvMsg(text || '[Vocal]', voiceErr);
        }
        appendMsg('eva', _errText);
        console.error("Erreur IA d\u00e9taill\u00e9e :", _errMsg);
        var _bubbles = document.querySelectorAll('.message.eva .msg-bubble');
        var _lastBubble = _bubbles[_bubbles.length - 1];
        if (_lastBubble) {
          var _reportBtn = document.createElement('button');
          _reportBtn.onclick = function() { openReportModal(); };
          _reportBtn.style.cssText = 'display:inline-flex;align-items:center;gap:6px;margin-top:8px;padding:5px 12px;border:1px solid rgba(248,113,113,0.5);border-radius:8px;background:rgba(248,113,113,0.08);color:#f87171;font-size:0.78em;cursor:pointer;font-family:inherit;';
          _reportBtn.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" stroke="currentColor" fill="none" stroke-width="2"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg> Signaler ce probl\u00e8me';
          _lastBubble.appendChild(_reportBtn);
        }
        toast(_isLocalProv ? 'Mod\u00e8le local indisponible' : 'Erreur IA \u2014 v\u00e9rifiez les param\u00e8tres', 'error');
      }
    }
    if (_myReqId === window._evaReqSeq) {
      if (window.S) {
        window.S.busy = false;
        window.S.cwRunning = false;
      }
      if (typeof window.evaResetWakeWordState === 'function') {
        window.evaResetWakeWordState();
      }
    }
  }
  } catch(err) {
    console.error("[handleSend] Exception inattendue:", err);
    if (typeof _myReqId !== "undefined" && _myReqId !== window._evaReqSeq) return;
    if (typeof window._clearJarvisThinkingWatchdog === "function") window._clearJarvisThinkingWatchdog();
    if (typeof hideTyping === "function") hideTyping();
    if (window.S) {
      window.S.busy = false;
      window.S.cwRunning = false;
    }
    if (window._isJarvisActive) {
      var catchVoice = "Une difficult\u00e9 technique est survenue. Pouvez-vous r\u00e9p\u00e9ter votre question ?";
      if (window.eva && window.eva.overlay) {
        window.eva.overlay.setState("speaking", catchVoice);
      }
      window._jarvisState = "answering";
      if (window.EVATTS && typeof window.EVATTS.speakTextStreaming === "function") {
        window.EVATTS.speakTextStreaming(catchVoice, window.S ? window.S.config : {});
      }
      if (typeof saveConvMsg === "function") await saveConvMsg(text || "[Vocal]", catchVoice);
    }
  }
}

/* Bannière réseau auto via browser offline event (ignorée en mode local) */
window.addEventListener('offline', function() {
  var _p = typeof getActiveProvider === 'function' ? getActiveProvider() : (window.S?.config?.aiProvider || '');
  if (['eva', 'qwen', 'lmstudio', 'ollama'].indexOf(_p) !== -1) return;
  var _nb = document.getElementById('networkErrorBanner');
  if (_nb) {
    document.getElementById('networkErrorMsg').textContent = 'Connexion perdue — vérifie ta connexion internet.';
    _nb.style.display = 'flex';
  }
});
window.addEventListener('online', function() {
  var _nb = document.getElementById('networkErrorBanner');
  if (_nb) _nb.style.display = 'none';
});

function streamEvaMsg(content) {
  var time = new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
  var list = document.getElementById('messagesList');
  if (!list) return;
  var welcome = document.getElementById('chatWelcome');
  if (welcome) welcome.style.display = 'none';

  // Construction DOM native
  var div = document.createElement('div');
  div.className = 'message eva';

  var msgContent = document.createElement('div');
  msgContent.className = 'msg-content';

  /* ── Historique de réflexion minimaliste sur fond direct ── */
  if (_thinkHistory && _thinkHistory.length > 0) {
    var thCaptured = [];
    _thinkHistory.forEach(function(st) {
      var prev = thCaptured[thCaptured.length - 1];
      if (!prev || prev.label !== st.label || prev.detail !== st.detail) thCaptured.push(st);
    });
    var thoughtPanel = document.createElement('div');
    thoughtPanel.className = 'eva-thought-panel';
    var thoughtHeader = document.createElement('button');
    thoughtHeader.type = 'button';
    thoughtHeader.className = 'eva-thought-trigger';
    thoughtHeader.innerHTML =
      '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="rgba(56,189,248,0.85)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v4l2.5 1.5"/></svg>' +
      '<span class="eva-thought-label">Réflexion · ' + thCaptured.length + ' étape' + (thCaptured.length > 1 ? 's' : '') + '</span>' +
      '<svg class="eva-thought-chev" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg>';

    var oldBody = document.getElementById('lastThoughtBody');
    if (oldBody) oldBody.removeAttribute('id');

    var thoughtBody = document.createElement('div');
    thoughtBody.id = 'lastThoughtBody';
    thoughtBody.className = 'eva-thought-rail';
    thCaptured.forEach(function(step) {
      var item = document.createElement('div');
      item.className = 'eva-thought-step';
      item.innerHTML = '<span class="eva-thought-step-dot"></span><div><span>' + esc(step.label || '') + '</span>' + (step.detail ? '<span class="eva-thought-step-detail"> · ' + esc(step.detail) + '</span>' : '') + '</div>';
      thoughtBody.appendChild(item);
    });
    thoughtHeader.addEventListener('click', function() {
      thoughtPanel.classList.toggle('open');
    });
    thoughtPanel.appendChild(thoughtHeader);
    thoughtPanel.appendChild(thoughtBody);
    msgContent.appendChild(thoughtPanel);
    _thinkHistory = [];
  }
  window.clearThinkingHistory = function() { _thinkHistory = []; };

  // Badge discret uniquement si outil explicite déclenché (Deep Search, CloudWorks, Gmail, Agenda, MCP)
  var agentMeta = window._lastAgentMeta;
  if (agentMeta) {
    var ab = document.createElement('div');
    ab.className = 'eva-agent-badge agent-' + agentMeta.key;
    ab.innerHTML = '<span>' + agentMeta.icon + '</span><span>' + agentMeta.label + '</span>';
    msgContent.appendChild(ab);
  }
  window._lastAgentMeta = null;

  // Bulle
  var bubble = document.createElement('div');
  bubble.className = 'msg-bubble';

  // Timestamp + actions
  var msgTime = document.createElement('div');
  msgTime.className = 'msg-time';
  msgTime.textContent = time;

  var msgActions = document.createElement('div');
  msgActions.className = 'msg-actions';
  msgActions.innerHTML = '<button class="msg-act" onclick="copyMsg(this)"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>Copier</button><button class="msg-act" onclick="speakMsg(this)" title="Écouter"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg></button><button class="msg-act msg-rollback" onclick="rollbackToMsg(this.closest(\'.message\').dataset.msgIdx)" title="Revenir à ce point"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>Revenir</button>';

  msgContent.appendChild(bubble);
  msgContent.appendChild(msgTime);
  msgContent.appendChild(msgActions);
  div.appendChild(msgContent);
  /* Enregistrer le message EVA dans S.messages pour le rollback */
  var evaMsg = { role: 'eva', content: content, time: time };
  if (!S.messages) S.messages = [];
  S.messages.push(evaMsg);
  div.dataset.msgIdx = S.messages.length - 1;

  list.appendChild(div);
  scrollDown();

  var plain = extractTtsText(content);
  if (window._lastHasFileAction && window._isJarvisActive) {
    window._lastHasFileAction = false;
    var fileNote = "J'ai ouvert l'application sur votre écran pour que vous puissiez visualiser et télécharger votre document.";
    plain = plain ? (plain.trim() + " " + fileNote) : fileNote;
  }

  // TTS (Forcé en Mode Jarvis pour que l'utilisateur entende EVA en arrière-plan)
  var isSystemAbortMsg = content && content.includes('Génération interrompue');
  if (!isSystemAbortMsg && (S.ttsOn || window._isJarvisActive) && window.EVATTS && plain && plain.trim().length > 0) {
    setEvaStatus('EVA PARLE...', 'speaking');
    if (window._isJarvisActive) {
      if (/\b(me mets en veille|passe en veille|repasse en veille|mets en veille|\u00e0 plus tard|bonne (?:journ\u00e9e|soir\u00e9e)|au revoir)\b/i.test(plain)) {
        window._jarvisCloseAfterSpeak = true;
      }
      window._jarvisState = 'answering';
      var preview = plain.substring(0, 100) + (plain.length > 100 ? '...' : '');
      if (window.eva && window.eva.overlay) {
        window.eva.overlay.setState('speaking', preview);
      } else if (window.eva && window.eva.jarvis) {
        window.eva.jarvis.setState('speaking', preview, true);
      }
    }
    window.EVATTS.speakTextStreaming(plain, S.config);
  } else {
    setEvaStatus('EVA ÉCRIT...', 'writing');
    
    // Si la synthèse est activée mais le texte est vide (ex: juste un graphique),
    // on s'assure d'arrêter tout TTS en cours
    if (S.ttsOn && window.EVATTS && (!plain || plain.trim().length === 0)) {
      window.EVATTS.stopTTS();
    }
    if (window._isJarvisActive) {
      if (window.eva && window.eva.overlay) {
        window.eva.overlay.setState('speaking', content ? content.substring(0, 100) : 'Réponse générée.');
        setTimeout(function() {
          if (window._isJarvisActive && window.eva && window.eva.overlay) {
            window.eva.overlay.hide();
            window._isJarvisActive = false;
          }
        }, 3500);
      } else if (window.eva && window.eva.jarvis) {
        setTimeout(function() {
          if (window._isJarvisActive) {
            window.eva.jarvis.setState('hidden', '', false);
            window._isJarvisActive = false;
          }
        }, 3500);
      }
    }
  }

  // Rendu markdown
  renderMdDom(content, bubble);
  scrollDown();

  // Pseudo-streaming
  _revealMsgBlocks(bubble, function() {
    if (!S.ttsOn || !window.EVATTS) {
      setEvaStatus(null);
    }
    });
}

/* Révèle les éléments enfants du bubble progressivement */
function _revealMsgBlocks(container, onDone) {
  var children = Array.from(container.children);
  if (!children.length) { if (onDone) onDone(); return; }
  var totalDelay = 0;
  children.forEach(function(child) {
    child.style.opacity = '0';
    child.style.willChange = 'opacity, transform';
  });
  children.forEach(function(child, idx) {
    var delay = totalDelay;
    /* Délai proportionnel au contenu — titres courts, paragraphes plus longs */
    var len = (child.textContent || '').length;
    var blockDelay = Math.max(80, Math.min(len * 1.8, 320));
    totalDelay += blockDelay;
    setTimeout(function() {
      child.style.animation = 'revealBlock 0.28s ease forwards';
      if (idx % 3 === 0) scrollDown();
    }, delay);
  });
  setTimeout(function() {
    children.forEach(function(child) { child.style.willChange = 'auto'; });
    scrollDown();
    if (onDone) onDone();
  }, totalDelay + 350);
}

async function analyzePdfWithGemini(pdfBase64, prompt) {
  var key = (S.config && S.config.geminiApiKey || '').trim();
  if (!key || !pdfBase64) return null;
  var model = (S.config && S.config.geminiModel) || 'gemini-2.5-flash';
  var r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(key), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{
        role: 'user',
        parts: [
          { inline_data: { mime_type: 'application/pdf', data: pdfBase64 } },
          { text: prompt || 'Lis ce PDF en détail et extrais toutes les informations importantes.' }
        ]
      }],
      generationConfig: { maxOutputTokens: 2048 }
    })
  });
  var data = await r.json().catch(function() { return {}; });
  if (!r.ok || data.error) throw new Error((data.error && data.error.message) || ('Gemini PDF HTTP ' + r.status));
  return ((data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || []).map(function(p) { return p.text || ''; }).join('').trim() || null;
}

async function analyzeImage(base64Data, prompt) {
  var prov = (window.getActiveProvider && window.getActiveProvider()) || (S.config && S.config.aiProvider) || 'gemini';

  /* ── Google Gemini Vision (API officielle) ── */
  if (prov === 'gemini') {
    var gemKey = (S.config && S.config.geminiApiKey || '').trim();
    if (!gemKey) {
      toast('Clé API Google Gemini requise pour analyser les images (Paramètres → IA).', 'warning');
      return null;
    }
    try {
      var mGem = String(base64Data || '').match(/^data:([^;]+);base64,(.+)$/);
      if (!mGem) return null;
      var gemModel = (S.config && S.config.geminiModel) || 'gemini-2.5-flash';
      var gResp = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(gemModel) + ':generateContent?key=' + encodeURIComponent(gemKey), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            role: 'user',
            parts: [
              { inline_data: { mime_type: mGem[1], data: mGem[2] } },
              { text: prompt || 'Décris cette image en détail.' }
            ]
          }],
          generationConfig: { maxOutputTokens: 1500 }
        })
      });
      var gData = await gResp.json().catch(function() { return {}; });
      if (!gResp.ok || gData.error) throw new Error((gData.error && gData.error.message) || ('Gemini HTTP ' + gResp.status));
      var gTxt = ((gData.candidates && gData.candidates[0] && gData.candidates[0].content && gData.candidates[0].content.parts) || []).map(function(p) { return p.text || ''; }).join('').trim();
      if (gTxt) return gTxt;
    } catch(e) {
      console.warn('[EVA Vision] Gemini error:', e);
      toast('Erreur Gemini Vision : ' + (e.message || e), 'error');
    }
    return null;
  }

  /* ── OpenAI Vision ── */
  if (prov === 'openai' && S.config && S.config.openaiApiKey) {
    try {
      var model = (S.config.openaiModel && S.config.openaiModel.includes('gpt-4')) ? S.config.openaiModel : 'gpt-4o';
      var resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + S.config.openaiApiKey },
        body: JSON.stringify({
          model: model,
          messages: [{ role: 'user', content: [
            { type: 'image_url', image_url: { url: base64Data } },
            { type: 'text', text: prompt }
          ]}],
          max_tokens: 900
        })
      });
      var data = await resp.json();
      if (data.choices && data.choices[0]) return data.choices[0].message.content;
    } catch(e) { console.warn('[EVA Vision] OpenAI error:', e); }
    return null;
  }

  /* ── Claude Vision ── */
  if (prov === 'claude' && S.config && S.config.claudeApiKey) {
    try {
      var b64 = base64Data.replace(/^data:image\/[^;]+;base64,/, '');
      var mimeMatch = base64Data.match(/^data:(image\/[^;]+);base64,/);
      var mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
      var claudeModel = S.config.claudeModel || 'claude-3-5-haiku-20241022';
      var resp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': S.config.claudeApiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true'
        },
        body: JSON.stringify({
          model: claudeModel,
          max_tokens: 900,
          messages: [{ role: 'user', content: [
            { type: 'image', source: { type: 'base64', media_type: mimeType, data: b64 } },
            { type: 'text', text: prompt }
          ]}]
        })
      });
      var data = await resp.json();
      if (data.content && data.content[0]) return data.content[0].text;
    } catch(e) { console.warn('[EVA Vision] Claude error:', e); }
    return null;
  }

  /* ── LM Studio Vision ── */
  if (prov === 'lmstudio') {
    try {
      var endpoint = (S.config && S.config.lmstudioUrl) || 'http://localhost:1234';
      var resp = await fetch(endpoint + '/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', content: [
            { type: 'image_url', image_url: { url: base64Data } },
            { type: 'text', text: prompt }
          ]}],
          max_tokens: 900
        })
      });
      var data = await resp.json();
      if (data.choices && data.choices[0]) return data.choices[0].message.content;
    } catch(e) { console.warn('[EVA Vision] LM Studio error:', e); }
    return null;
  }

  /* ── Ollama Vision (llava / gemma3 / vision) ── */
  if (prov === 'ollama') {
    try {
      var endpoint = (S.config && S.config.ollamaUrl) || 'http://localhost:11434';
      var b64 = base64Data.replace(/^data:image\/[^;]+;base64,/, '');
      var resp = await fetch(endpoint + '/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: (S.config && S.config.ollamaModel) || 'llava',
          prompt: prompt,
          images: [b64],
          stream: false
        })
      });
      var data = await resp.json();
      if (data.response) return data.response;
    } catch(e) { console.warn('[EVA Vision] Ollama error:', e); }
    return null;
  }

  /* ── Providers text-only (Pollinations, Qwen, EVA Local) : jamais de fallback Puter silencieux ── */
  if (prov === 'pollinations' || prov === 'qwen' || prov === 'eva') return null;

  /* ── Puter Vision : UNIQUEMENT lorsque Puter est explicitement sélectionné ── */
  if (prov === 'puter' && typeof puter !== 'undefined') {
    try {
      var msg = [{
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: base64Data } },
          { type: 'text', text: prompt }
        ]
      }];
      var resp = await puter.ai.chat(msg, { model: (S.config && S.config.puterModel) || 'gpt-4o' });
      if (typeof resp === 'string') return resp;
      if (resp && resp.message && resp.message.content) return resp.message.content;
    } catch(e) { console.warn('[EVA Vision] Puter error:', e); }
  }
  return null;
}



function sendQuick(prompt) {
  document.getElementById('msgInput').value = prompt;
  document.getElementById('sendBtn').disabled = false;
  setView('chat');
  handleSend();
}
window.sendQuick = sendQuick;

/* ═══ FILE ATTACH ═══ */
/* ── File type helpers ─────────────────────────────────── */
var DOC_ICONS = { pdf:'📕', doc:'📝', docx:'📝', xls:'📊', xlsx:'📊', ppt:'📊', pptx:'📊', txt:'📃', csv:'📃' };
function _docExt(file) {
  return (file.name.split('.').pop() || '').toLowerCase();
}
function _docIcon(file) {
  return DOC_ICONS[_docExt(file)] || '📄';
}
function _docIconExt(ext) {
  return DOC_ICONS[(ext || '').toLowerCase()] || '📄';
}
function _fmtSize(bytes) {
  if (bytes < 1024) return bytes + ' o';
  if (bytes < 1024*1024) return (bytes/1024).toFixed(1) + ' Ko';
  return (bytes/(1024*1024)).toFixed(1) + ' Mo';
}

/* ── Chargement dynamique de bibliothèques ─────────────── */
function _loadScript(src, globalKey) {
  return new Promise(function(resolve, reject) {
    if (window[globalKey]) { resolve(); return; }
    var s = document.createElement('script');
    s.src = src; s.async = true;
    s.onload = function() { resolve(); };
    s.onerror = function() { reject(new Error('Impossible de charger: ' + src)); };
    document.head.appendChild(s);
  });
}

/* ── Extraction de texte selon le type de fichier ─────── */
async function extractDocumentText(file) {
  var ext = _docExt(file);
  var MAX = 5000; // max chars envoyés à l'IA

  /* TXT / CSV : lecture directe */
  if (ext === 'txt' || ext === 'csv') {
    return new Promise(function(resolve, reject) {
      var reader = new FileReader();
      reader.onload = function(ev) { resolve(ev.target.result.slice(0, MAX)); };
      reader.onerror = reject;
      reader.readAsText(file, 'UTF-8');
    });
  }

  /* PDF : PDF.js */
  if (ext === 'pdf') {
    await _loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', 'pdfjsLib');
    var pdfLib = window['pdfjs-dist/build/pdf'] || window.pdfjsLib;
    if (!pdfLib) throw new Error('PDF.js indisponible');
    pdfLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    var buf = await file.arrayBuffer();
    var pdf = await pdfLib.getDocument({ data: buf }).promise;
    var text = '';
    var pages = Math.min(pdf.numPages, 20);
    for (var p = 1; p <= pages; p++) {
      var page = await pdf.getPage(p);
      var content = await page.getTextContent();
      text += content.items.map(function(i){ return i.str; }).join(' ') + '\n';
      if (text.length > MAX) break;
    }
    return text.trim().slice(0, MAX);
  }

  /* DOCX : JSZip + extraction XML */
  if (ext === 'docx' || ext === 'doc') {
    await _loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js', 'JSZip');
    if (!window.JSZip) throw new Error('JSZip indisponible');
    var buf2 = await file.arrayBuffer();
    var zip = await window.JSZip.loadAsync(buf2);
    var xmlFile = zip.file('word/document.xml');
    if (!xmlFile) throw new Error('Fichier DOCX invalide');
    var xml = await xmlFile.async('text');
    var txt = xml
      .replace(/<w:p[ >]/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ')
      .replace(/\n{3,}/g, '\n\n').trim();
    return txt.slice(0, MAX);
  }

  /* XLSX / XLS : SheetJS */
  if (ext === 'xlsx' || ext === 'xls') {
    await _loadScript('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js', 'XLSX');
    if (!window.XLSX) throw new Error('SheetJS indisponible');
    var buf3 = await file.arrayBuffer();
    var wb = window.XLSX.read(buf3, { type: 'array' });
    var text3 = '';
    wb.SheetNames.slice(0, 5).forEach(function(name) {
      text3 += '=== Feuille : ' + name + ' ===\n';
      text3 += window.XLSX.utils.sheet_to_csv(wb.Sheets[name]).slice(0, 2000) + '\n\n';
    });
    return text3.trim().slice(0, MAX);
  }

  /* PPTX / PPT : JSZip + extraction XML des diapositives */
  if (ext === 'pptx' || ext === 'ppt') {
    await _loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js', 'JSZip');
    if (!window.JSZip) throw new Error('JSZip indisponible');
    var buf4 = await file.arrayBuffer();
    var zip2 = await window.JSZip.loadAsync(buf4);
    var slideText = '';
    for (var si = 1; si <= 30; si++) {
      var sf = zip2.file('ppt/slides/slide' + si + '.xml');
      if (!sf) break;
      var sxml = await sf.async('text');
      var stxt = sxml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      slideText += 'Diapositive ' + si + ' : ' + stxt + '\n';
      if (slideText.length > MAX) break;
    }
    return slideText.trim().slice(0, MAX) || 'Aucun texte extrait de la présentation.';
  }

  throw new Error('Format non supporté : ' + ext);
}

/* ── Sélection de fichier ──────────────────────────────── */
function handleFileSelect(e) {
  var files = Array.from(e.target.files || []);
  if (!files.length) return;
  e.target.value = '';

  if (!S.images) S.images = [];
  if (!S.documents) S.documents = [];

  var pendingDocs = 0;
  var docErrors = 0;

  /* Vérification des capacités du modèle actif (image + document) */
  var _prov = (window.getActiveProvider && window.getActiveProvider()) || (S.config && S.config.aiProvider) || 'gemini';
  var _model = (window.getActiveModel && window.getActiveModel()) || '';
  var _caps = window.getProviderCapabilities ? window.getProviderCapabilities(_prov, _model) : { image: true, document: true, label: _prov };

  files.forEach(function(file) {
    /* ── Images ─────────────────────────────────────── */
    if (file.type.startsWith('image/')) {
      if (!_caps.image) {
        toast('Ce modèle (' + _caps.label + ') ne supporte pas les images' + (_caps.document ? ' — joignez un document à la place.' : '.'), 'warning');
        return;
      }
      if (file.size > 10*1024*1024) { toast('Image "'+file.name+'" trop grande (max 10 Mo)','error'); return; }
      var reader = new FileReader();
      reader.onload = (function(f) {
        return function(ev) {
          S.images.push({ url: ev.target.result, data: ev.target.result, name: f.name });
          S.image = S.images[0];
          _refreshFilePreviewBars();
          document.getElementById('sendBtn').disabled = false;
        };
      })(file);
      reader.readAsDataURL(file);
      return;
    }

    /* ── Documents ───────────────────────────────────── */
    if (!_caps.document) {
      toast('Les documents ne sont pas supportés par ' + _caps.label + '.', 'warning');
      return;
    }
    var ext = _docExt(file);
    var allowed = ['pdf','doc','docx','xls','xlsx','ppt','pptx','txt','csv'];
    if (!allowed.includes(ext)) { toast('Format non supporté : '+file.name,'error'); return; }
    if (file.size > 30*1024*1024) { toast('Document "'+file.name+'" trop grand (max 30 Mo)','error'); return; }

    pendingDocs++;
    document.getElementById('sendBtn').disabled = true;
    /* Afficher nom immédiatement */
    S.documents.push({ name: file.name, ext: ext, text: null, pdfBase64: null, size: file.size, url: URL.createObjectURL(file), _loading: true });
    S.document = S.documents[0];
    _refreshFilePreviewBars();

    var loadTimer = setTimeout(function(){ toast('Lecture de "'+file.name+'"…','info'); }, 800);
    extractDocumentText(file).then((function(f, ext2) {
      return async function(text) {
        clearTimeout(loadTimer);
        var entry = S.documents.find(function(d){ return d.name === f.name && d._loading; });
        if (entry) {
          entry.text = text;
          // Si PDF scanné (peu/pas de texte) et <= 8 Mo : préparer pdfBase64 pour lecture visuelle Gemini
          if (ext2 === 'pdf' && (!text || text.trim().length < 40) && f.size <= 8 * 1024 * 1024) {
            try {
              var ab = await f.arrayBuffer();
              var bytes = new Uint8Array(ab);
              var bin = '';
              for (var bi = 0; bi < bytes.length; bi += 8192) {
                bin += String.fromCharCode.apply(null, bytes.subarray(bi, bi + 8192));
              }
              entry.pdfBase64 = btoa(bin);
            } catch(_) {}
          }
          entry._loading = false;
        }
        S.document = S.documents.find(function(d){ return !d._loading; }) || null;
        pendingDocs--;
        _refreshFilePreviewBars();
        if (pendingDocs === 0) {
          document.getElementById('sendBtn').disabled = !document.getElementById('msgInput').value.trim() && !S.images.length && !S.documents.filter(function(d){return !d._loading;}).length;
          toast(S.documents.length > 1 ? S.documents.length + ' documents prêts ✓' : '"'+f.name+'" prêt ✓','success');
        }
      };
    })(file, ext)).catch((function(f) {
      return function(err) {
        clearTimeout(loadTimer);
        docErrors++;
        S.documents = S.documents.filter(function(d){ return d.name !== f.name; });
        S.document = S.documents[0] || null;
        pendingDocs--;
        _refreshFilePreviewBars();
        toast('Erreur lecture "'+f.name+'" : '+(err.message||'Format non supporté'),'error');
        document.getElementById('sendBtn').disabled = !document.getElementById('msgInput').value.trim() && !S.images.length && !S.documents.length;
      };
    })(file));
  });
}

function _refreshFilePreviewBars() {
  var imgBar = document.getElementById('imagePreviewBar');
  var docBar = document.getElementById('docPreviewBar');
  if (!imgBar || !docBar) return;

  if (S.images && S.images.length) {
    imgBar.innerHTML = S.images.map(function(im, i) {
      var label = im.name || 'image.png';
      return '<span class="attach-chip">' +
        '<img class="attach-chip-thumb" src="' + im.url + '" alt="' + esc(label) + '">' +
        '<span class="attach-chip-name" title="' + esc(label) + '">' + esc(label) + '</span>' +
        '<button type="button" class="attach-chip-remove" onclick="removeImageAttachment(' + i + ')" title="Retirer">×</button>' +
        '</span>';
    }).join('');
    imgBar.style.display = 'flex';
  } else {
    imgBar.style.display = 'none';
  }

  if (S.documents && S.documents.length) {
    docBar.innerHTML = S.documents.map(function(doc, i) {
      var loading = doc._loading;
      var icon = loading ? '⏳' : _docIconExt(doc.ext || '');
      return '<span class="attach-chip">' +
        '<span>' + icon + '</span>' +
        '<span class="attach-chip-name" title="' + esc(doc.name||'document') + '">' + esc(doc.name||'document') + (loading ? '…' : '') + '</span>' +
        (!loading ? '<button type="button" class="attach-chip-remove" onclick="removeDocAttachment(' + i + ')" title="Retirer">×</button>' : '') +
        '</span>';
    }).join('');
    docBar.style.display = 'flex';
  } else {
    docBar.style.display = 'none';
  }
}
window._refreshFilePreviewBars = _refreshFilePreviewBars;

function clearImageAttachment() {
  S.image = null; S.images = [];
  document.getElementById('imagePreviewBar').style.display = 'none';
  if (!document.getElementById('msgInput').value.trim() && !S.document && !S.documents.length) {
    document.getElementById('sendBtn').disabled = true;
  }
}
window.clearImageAttachment = clearImageAttachment;

function removeImageAttachment(idx) {
  if (!S.images) S.images = [];
  S.images.splice(idx, 1);
  S.image = S.images[0] || null;
  _refreshFilePreviewBars();
  if (!document.getElementById('msgInput').value.trim() && !S.images.length && !S.documents.length) {
    document.getElementById('sendBtn').disabled = true;
  }
}
window.removeImageAttachment = removeImageAttachment;

function clearDocAttachment() {
  S.document = null; S.documents = [];
  document.getElementById('docPreviewBar').style.display = 'none';
  if (!document.getElementById('msgInput').value.trim() && !S.image && !S.images.length) {
    document.getElementById('sendBtn').disabled = true;
  }
}
window.clearDocAttachment = clearDocAttachment;

function removeDocAttachment(idx) {
  if (!S.documents) S.documents = [];
  S.documents.splice(idx, 1);
  S.document = S.documents[0] || null;
  _refreshFilePreviewBars();
  if (!document.getElementById('msgInput').value.trim() && !S.images.length && !S.documents.length) {
    document.getElementById('sendBtn').disabled = true;
  }
}
window.removeDocAttachment = removeDocAttachment;

/* ═══ MIC ═══ */
function handleMic() {
  var btn = document.getElementById('micBtn');
  var inputEl = document.getElementById('msgInput');
  if (!window.EVASTS) { toast('Micro non supporté','error'); return; }
  if (window.EVASTS.getIsListening()) {
    var preserved = inputEl ? inputEl.value : '';
    window.EVASTS.stopListening();
    if (inputEl && preserved && !inputEl.value.trim()) {
      inputEl.value = preserved;
      autoResize(inputEl);
      var sbStop = document.getElementById('sendBtn');
      if (sbStop) sbStop.disabled = !preserved.trim();
    }
    btn.classList.remove('recording');
    setEvaStatusHeader(null);
    if (S.wakeWordOn && window.EVAWakeWord) setTimeout(function(){ window.EVAWakeWord.start(); }, 600);
    return;
  }
  var basePrefix = (inputEl && inputEl.value ? inputEl.value.trim() : '');
  var _startDictation = function() {
    if (S.wakeWordOn && window.EVAWakeWord) window.EVAWakeWord.stop();
    btn.classList.add('recording');
    setEvaStatusHeader('🎤 ÉCOUTE...', 'listening');
    window.EVASTS.startListening(
      function(transcript, isFinal) {
        var cleanT = (transcript || '').trim();
        if (!cleanT) return;
        var input = document.getElementById('msgInput');
        if (!input) return;
        var fullText = basePrefix ? (basePrefix + ' ' + cleanT) : cleanT;
        input.value = fullText;
        var sb = document.getElementById('sendBtn');
        if (sb) sb.disabled = !fullText.trim();
        autoResize(input);
      },
      function(savedFinal) {
        var input = document.getElementById('msgInput');
        var cleanSaved = (savedFinal || '').trim();
        if (input && cleanSaved) {
          var fullSaved = basePrefix ? (basePrefix + ' ' + cleanSaved) : cleanSaved;
          if (!input.value.trim() || input.value.trim().length < fullSaved.length) {
            input.value = fullSaved;
            autoResize(input);
          }
        }
        var sb = document.getElementById('sendBtn');
        if (sb && input) sb.disabled = !input.value.trim();
        btn.classList.remove('recording');
        setEvaStatusHeader(null);
        if (S.wakeWordOn && window.EVAWakeWord) setTimeout(function(){ window.EVAWakeWord.start(); }, 800);
      }
    );
  };
  if (window.EVASTS.prefersDirectSpeechRecognition && window.EVASTS.prefersDirectSpeechRecognition()) {
    _startDictation();
    return;
  }
  window.EVASTS.requestMicPermission().then(function(ok) {
    if (!ok) { toast('Permission micro refusée','error'); return; }
    _startDictation();
  });
}

/* ══════════════════════════════════════════════════════════
   DRAG & DROP + PASTE D'IMAGES & DOCUMENTS
══════════════════════════════════════════════════════════ */
function _processDroppedOrPastedFiles(files) {
  if (!S.images) S.images = [];
  if (!S.documents) S.documents = [];

  var _prov = (window.getActiveProvider && window.getActiveProvider()) || (S.config && S.config.aiProvider) || 'gemini';
  var _model = (window.getActiveModel && window.getActiveModel()) || '';
  var _caps = window.getProviderCapabilities ? window.getProviderCapabilities(_prov, _model) : { image: true, document: true, label: _prov };

  files.forEach(function(file) {
    if (!file) return;
    if (file.type.startsWith('image/')) {
      if (!_caps.image) {
        toast('Ce modèle (' + _caps.label + ') ne supporte pas les images' + (_caps.document ? ' — joignez un document à la place.' : '.'), 'warning');
        return;
      }
      if (file.size > 10 * 1024 * 1024) { toast('Image "' + file.name + '" trop grande (max 10 Mo)', 'error'); return; }
      var reader = new FileReader();
      reader.onload = (function(f) {
        return function(ev) {
          S.images.push({ url: ev.target.result, data: ev.target.result, name: f.name });
          S.image = S.images[0];
          _refreshFilePreviewBars();
          document.getElementById('sendBtn').disabled = false;
          toast('📷 Image ajoutée — ' + f.name, 'success');
        };
      })(file);
      reader.readAsDataURL(file);
    } else {
      if (!_caps.document) {
        toast('Les documents ne sont pas supportés par ' + _caps.label + '.', 'warning');
        return;
      }
      /* Traiter comme document via handleFileSelect */
      var fakeEvt = { target: { files: [file], value: '' } };
      handleFileSelect(fakeEvt);
    }
  });
}

function initChatDragDropPaste() {
  /* Créer l'overlay de drop */
  var overlay = document.createElement('div');
  overlay.id = 'dropOverlay';
  overlay.className = 'drop-overlay';
  overlay.innerHTML =
    '<div class="drop-overlay-inner">' +
      '<svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="var(--cyan)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>' +
        '<polyline points="17 8 12 3 7 8"/>' +
        '<line x1="12" y1="3" x2="12" y2="15"/>' +
      '</svg>' +
      '<span id="dropOverlayText">Déposer une image ou un fichier</span>' +
    '</div>';
  document.body.appendChild(overlay);

  var dragCount = 0;

  document.addEventListener('dragenter', function(e) {
    var dt = e.dataTransfer;
    if (!dt || !dt.types) return;
    var _p = (window.getActiveProvider && window.getActiveProvider()) || (S.config && S.config.aiProvider) || 'gemini';
    var _m = (window.getActiveModel && window.getActiveModel()) || '';
    var _c = window.getProviderCapabilities ? window.getProviderCapabilities(_p, _m) : { image: true, document: true };
    if (!_c.image && !_c.document) return;
    var hasFiles = Array.prototype.indexOf.call(dt.types, 'Files') !== -1;
    if (hasFiles) { dragCount++; overlay.classList.add('visible'); }
  });

  document.addEventListener('dragleave', function() {
    dragCount = Math.max(0, dragCount - 1);
    if (dragCount === 0) overlay.classList.remove('visible');
  });

  document.addEventListener('dragover', function(e) {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  });

  document.addEventListener('drop', function(e) {
    e.preventDefault();
    dragCount = 0;
    overlay.classList.remove('visible');
    var files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
    if (files.length) _processDroppedOrPastedFiles(files);
  });

  /* Paste d'images depuis le presse-papiers */
  document.addEventListener('paste', function(e) {
    var cd = e.clipboardData || (e.originalEvent && e.originalEvent.clipboardData);
    if (!cd) return;
    var imgFiles = Array.prototype.slice.call(cd.items || [])
      .filter(function(item) { return item.kind === 'file' && item.type.startsWith('image/'); })
      .map(function(item) { return item.getAsFile(); })
      .filter(Boolean);
    if (imgFiles.length) {
      e.preventDefault();
      _processDroppedOrPastedFiles(imgFiles);
    }
  });
}
window.initChatDragDropPaste = initChatDragDropPaste;

/* CloudWorks tracker functions removed, see cw-modal.js */


function _generateFollowupChips(container, userQ, reply) {
  if (!container) return;
  var existing = container.querySelector('.eva-followups-row');
  if (existing) existing.remove();
  var cleanQ = String(userQ || '').trim();
  var suggs = [];
  if (/code|script|html|python|js|bug|erreur/i.test(cleanQ + ' ' + reply)) {
    suggs = ['Explique-moi ce code étape par étape', 'Propose une version optimisée', 'Ajoute des tests unitaires'];
  } else if (/météo|temps|climat|pluie/i.test(cleanQ)) {
    suggs = ['Et pour demain ?', 'Prévisions du week-end', 'Que me conseilles-tu de porter ?'];
  } else if (/pdf|excel|pptx|présentation|document|cv/i.test(cleanQ + ' ' + reply)) {
    suggs = ['Adapte-le dans un thème différent', 'Résume les points clés en 5 puces', 'Exporte une version plus détaillée'];
  } else if (/agenda|mail|gmail|réunion|rdv|calendrier/i.test(cleanQ + ' ' + reply)) {
    suggs = ['Ajouter à mon agenda', 'Vérifier mes disponibilités demain', 'Résumer mes priorités du jour'];
  } else {
    suggs = ['Approfondis ce sujet en détail', 'Donne un exemple concret', 'Résume en 3 points essentiels'];
  }
  var row = document.createElement('div');
  row.className = 'eva-followups-row';
  suggs.slice(0, 3).forEach(function(txt) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'eva-followup-chip';
    btn.innerHTML = '<span>✨</span><span>' + esc(txt) + '</span>';
    btn.onclick = function() {
      var inp = document.getElementById('msgInput');
      if (inp) {
        inp.value = txt;
        var sb = document.getElementById('sendBtn');
        if (sb) sb.disabled = false;
        handleSend();
      }
    };
    row.appendChild(btn);
  });
  container.appendChild(row);
}
