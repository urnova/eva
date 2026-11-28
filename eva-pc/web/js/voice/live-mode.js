/* EVA Mode Live — Conversation vocale mains libres avec visualiseur audio & repli texte */
(function(w) {
  'use strict';

  var _active = false;
  var _muteMic = false;
  var _busy = false;
  var _liveConvCreated = false;
  var _audioCtx = null;
  var _analyser = null;
  var _micStream = null;
  var _rafId = null;

  var LIVE_CSS = [
    '#evaLiveOverlay{position:fixed;inset:0;z-index:12000;background:radial-gradient(circle at 50% 35%,rgba(0,212,255,0.09),rgba(17,17,20,0.98) 60%);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:max(22px,env(safe-area-inset-top)) 20px max(24px,env(safe-area-inset-bottom));color:#f3f4f8;font-family:Inter,system-ui,-apple-system,sans-serif;opacity:0;pointer-events:none;transition:opacity 0.24s ease;}',
    '#evaLiveOverlay.open{opacity:1;pointer-events:all;}',
    '.eva-live-hdr{width:min(100%,680px);display:flex;align-items:center;justify-content:space-between;gap:12px;}',
    '.eva-live-pill{display:inline-flex;align-items:center;gap:8px;padding:6px 14px;border-radius:999px;background:rgba(24,24,30,0.88);border:1px solid rgba(255,255,255,0.1);font-size:0.78em;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:#d4d6e0;}',
    '.eva-live-dot{width:8px;height:8px;border-radius:50%;background:var(--cyan,#00d4ff);box-shadow:0 0 10px var(--cyan,#00d4ff);}',
    '#evaLiveOverlay[data-state="thinking"] .eva-live-dot{background:#b794f6;box-shadow:0 0 10px #b794f6;}',
    '#evaLiveOverlay[data-state="muted"] .eva-live-dot{background:#71717a;box-shadow:none;}',
    '#evaLiveOverlay[data-state="speaking"] .eva-live-dot{background:#34d399;box-shadow:0 0 10px #34d399;}',
    '.eva-live-close-x{width:36px;height:36px;border-radius:50%;border:1px solid rgba(255,255,255,0.12);background:rgba(255,255,255,0.05);color:#d4d6e0;font-size:1.1em;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all 0.16s;}',
    '.eva-live-close-x:hover{background:rgba(239,68,68,0.16);border-color:rgba(239,68,68,0.45);color:#fca5a5;}',
    '.eva-live-stage{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;width:min(100%,620px);text-align:center;}',
    '.eva-live-core-wrap{position:relative;width:190px;height:190px;display:flex;align-items:center;justify-content:center;}',
    '.eva-live-ring{position:absolute;inset:0;border-radius:50%;border:1.5px solid rgba(0,212,255,0.3);background:radial-gradient(circle,rgba(0,212,255,0.16) 0%,rgba(183,148,246,0.07) 58%,transparent 75%);transition:transform 0.08s ease-out,border-color 0.25s ease;}',
    '.eva-live-ring.outer{inset:-16px;border-color:rgba(183,148,246,0.22);background:transparent;}',
    '#evaLiveOverlay[data-state="speaking"] .eva-live-ring{border-color:rgba(52,211,153,0.55);animation:evaLiveBreath 1.4s ease-in-out infinite;}',
    '#evaLiveOverlay[data-state="thinking"] .eva-live-ring.outer{border-top-color:#b794f6;border-right-color:var(--cyan,#00d4ff);animation:evaLiveSpin 1.8s linear infinite;}',
    '.eva-live-orb{position:relative;z-index:2;width:108px;height:108px;border-radius:50%;background:linear-gradient(145deg,#181c26,#101218);border:1px solid rgba(0,212,255,0.4);box-shadow:0 0 38px rgba(0,212,255,0.22),inset 0 0 20px rgba(0,212,255,0.14);display:flex;align-items:center;justify-content:center;}',
    '.eva-live-orb img{width:52px;height:52px;opacity:0.92;filter:drop-shadow(0 0 12px rgba(0,212,255,0.45));}',
    '.eva-live-wave{display:flex;align-items:center;justify-content:center;gap:5px;height:36px;}',
    '.eva-live-wave span{width:4px;height:8px;border-radius:999px;background:linear-gradient(180deg,var(--cyan,#00d4ff),#b794f6);opacity:0.75;transition:height 0.07s ease;}',
    '.eva-live-transcript{min-height:66px;max-height:150px;overflow-y:auto;width:100%;padding:0 10px;display:flex;flex-direction:column;gap:6px;scrollbar-width:thin;}',
    '.eva-live-user{font-size:0.88em;color:#9ca3af;font-style:italic;}',
    '.eva-live-reply{font-size:1.05em;line-height:1.5;color:#f3f4f6;font-weight:500;}',
    '.eva-live-bottom{width:min(100%,540px);display:flex;flex-direction:column;gap:12px;align-items:center;}',
    '.eva-live-quickform{width:100%;display:flex;gap:8px;background:rgba(24,24,30,0.9);border:1px solid rgba(255,255,255,0.1);border-radius:999px;padding:5px 6px 5px 16px;}',
    '.eva-live-quickform input{flex:1;background:transparent;border:none;outline:none;color:#f3f4f6;font-size:0.86em;}',
    '.eva-live-quickform button{padding:7px 14px;border-radius:999px;border:none;background:rgba(0,212,255,0.18);color:var(--cyan,#00d4ff);font-size:0.8em;font-weight:600;cursor:pointer;}',
    '.eva-live-controls{display:flex;align-items:center;justify-content:center;gap:14px;flex-wrap:wrap;}',
    '.eva-live-btn{height:48px;padding:0 20px;border-radius:999px;border:1px solid rgba(255,255,255,0.12);background:rgba(26,26,32,0.92);color:#e5e7eb;font-size:0.86em;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:8px;transition:all 0.16s;}',
    '.eva-live-btn:hover{border-color:rgba(0,212,255,0.45);transform:translateY(-1px);}',
    '.eva-live-btn.muted{border-color:rgba(239,68,68,0.45);color:#fca5a5;background:rgba(239,68,68,0.12);}',
    '.eva-live-btn.danger{border-color:rgba(239,68,68,0.45);background:rgba(239,68,68,0.18);color:#fecaca;}',
    '@keyframes evaLiveSpin{to{transform:rotate(360deg);}}',
    '@keyframes evaLiveBreath{0%,100%{transform:scale(0.96);opacity:0.75;}50%{transform:scale(1.06);opacity:1;}}'
  ].join('\n');

  function _ensureUI() {
    if (!document.getElementById('evaLiveStyle')) {
      var st = document.createElement('style');
      st.id = 'evaLiveStyle';
      st.textContent = LIVE_CSS;
      document.head.appendChild(st);
    }
    var ov = document.getElementById('evaLiveOverlay');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'evaLiveOverlay';
    ov.setAttribute('data-state', 'listening');
    ov.innerHTML =
      '<div class="eva-live-hdr">' +
        '<div class="eva-live-pill"><span class="eva-live-dot"></span><span id="evaLiveStateLabel">Écoute active</span></div>' +
        '<button type="button" class="eva-live-close-x" id="evaLiveCloseX" title="Quitter Live">✕</button>' +
      '</div>' +
      '<div class="eva-live-stage">' +
        '<div class="eva-live-core-wrap">' +
          '<div class="eva-live-ring outer" id="evaLiveRingOuter"></div>' +
          '<div class="eva-live-ring" id="evaLiveRingInner"></div>' +
          '<div class="eva-live-orb"><img src="assets/images/eva-logo.svg" alt="EVA"></div>' +
        '</div>' +
        '<div class="eva-live-wave" id="evaLiveWave">' +
          '<span></span><span></span><span></span><span></span><span></span><span></span>' +
          '<span></span><span></span><span></span><span></span><span></span><span></span>' +
        '</div>' +
        '<div class="eva-live-transcript">' +
          '<div class="eva-live-user" id="evaLiveUserText">Parlez naturellement ou tapez ci-dessous…</div>' +
          '<div class="eva-live-reply" id="evaLiveReplyText"></div>' +
        '</div>' +
      '</div>' +
      '<div class="eva-live-bottom">' +
        '<form class="eva-live-quickform" id="evaLiveQuickForm">' +
          '<input type="text" id="evaLiveInput" placeholder="Envoyer un message rapide en Live…" autocomplete="off">' +
          '<button type="submit">Envoyer</button>' +
        '</form>' +
        '<div class="eva-live-controls">' +
          '<button type="button" class="eva-live-btn" id="evaLiveMuteBtn">🎙️ Micro actif</button>' +
          '<button type="button" class="eva-live-btn" id="evaLiveSkipBtn">⏭️ Interrompre</button>' +
          '<button type="button" class="eva-live-btn danger" id="evaLiveEndBtn">✕ Quitter</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(ov);

    ov.querySelector('#evaLiveCloseX').onclick = closeLiveMode;
    ov.querySelector('#evaLiveEndBtn').onclick = closeLiveMode;
    ov.querySelector('#evaLiveMuteBtn').onclick = function() {
      _muteMic = !_muteMic;
      this.classList.toggle('muted', _muteMic);
      this.textContent = _muteMic ? '🔇 Micro coupé' : '🎙️ Micro actif';
      if (_muteMic && w.EVASTS) w.EVASTS.stopListening();
      if (_muteMic) {
        _setLiveState('muted', 'Micro en pause');
      } else {
        _setLiveState('listening', 'Écoute active');
        if (!_busy) _listenNextTurn();
      }
    };
    ov.querySelector('#evaLiveSkipBtn').onclick = function() {
      if (w.EVATTS && w.EVATTS.stopAll) w.EVATTS.stopAll();
      _busy = false;
      if (!_muteMic) {
        _setLiveState('listening', 'À vous…');
        _listenNextTurn();
      }
    };
    ov.querySelector('#evaLiveQuickForm').onsubmit = function(ev) {
      ev.preventDefault();
      var inp = document.getElementById('evaLiveInput');
      var val = inp ? inp.value.trim() : '';
      if (!val || _busy) return;
      inp.value = '';
      if (w.EVASTS) try { w.EVASTS.stopListening(); } catch(_) {}
      if (w.EVATTS && w.EVATTS.stopAll) try { w.EVATTS.stopAll(); } catch(_) {}
      _processLiveUtterance(val);
    };
    return ov;
  }

  function _setLiveState(st, label, userTxt, replyTxt) {
    var ov = document.getElementById('evaLiveOverlay');
    if (ov) ov.setAttribute('data-state', st || 'listening');
    var lbl = document.getElementById('evaLiveStateLabel');
    if (lbl && label) lbl.textContent = label;
    var ut = document.getElementById('evaLiveUserText');
    if (ut && userTxt !== undefined) ut.textContent = userTxt;
    var rt = document.getElementById('evaLiveReplyText');
    if (rt && replyTxt !== undefined) rt.textContent = replyTxt;
  }

  function _startAudioVisualizer() {
    if (_rafId) return;
    var wave = document.getElementById('evaLiveWave');
    var ring = document.getElementById('evaLiveRingInner');
    var bars = wave ? wave.querySelectorAll('span') : [];
    var data = _analyser ? new Uint8Array(_analyser.frequencyBinCount) : null;
    var t = 0;
    function tick() {
      if (!_active) { _rafId = null; return; }
      t += 0.14;
      var ov = document.getElementById('evaLiveOverlay');
      var st = ov ? ov.getAttribute('data-state') : 'listening';
      var avg = 0;
      if (_analyser && data && st === 'listening' && !_muteMic) {
        _analyser.getByteFrequencyData(data);
        for (var i = 0; i < bars.length; i++) {
          var v = data[Math.min(i * 2 + 2, data.length - 1)] || 0;
          avg += v;
          bars[i].style.height = Math.max(7, Math.min(34, 7 + Math.round((v / 255) * 27))) + 'px';
        }
        avg = avg / (bars.length || 1) / 255;
      } else {
        var amp = st === 'speaking' ? 14 : (st === 'thinking' ? 7 : 3);
        for (var j = 0; j < bars.length; j++) {
          var h = 7 + Math.round((Math.sin(t + j * 0.55) * 0.5 + 0.5) * amp);
          bars[j].style.height = h + 'px';
        }
        avg = st === 'speaking' ? 0.32 + Math.sin(t) * 0.12 : 0.06;
      }
      if (ring && st !== 'speaking') {
        ring.style.transform = 'scale(' + (1 + Math.min(0.24, avg * 0.45)).toFixed(3) + ')';
      }
      _rafId = requestAnimationFrame(tick);
    }
    _rafId = requestAnimationFrame(tick);
  }

  async function _initMicAnalyser() {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
      _micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      var Ctx = w.AudioContext || w.webkitAudioContext;
      if (!Ctx) return;
      _audioCtx = new Ctx();
      var src = _audioCtx.createMediaStreamSource(_micStream);
      _analyser = _audioCtx.createAnalyser();
      _analyser.fftSize = 64;
      src.connect(_audioCtx);
    } catch (_) {}
  }

  function _stopMicAnalyser() {
    if (_rafId) { cancelAnimationFrame(_rafId); _rafId = null; }
    if (_micStream) {
      try { _micStream.getTracks().forEach(function(tr) { tr.stop(); }); } catch(_) {}
      _micStream = null;
    }
    if (_audioCtx) {
      try { _audioCtx.close(); } catch(_) {}
      _audioCtx = null;
    }
    _analyser = null;
  }

  async function _ensureLiveVoiceConversation() {
    if (_liveConvCreated) return;
    _liveConvCreated = true;
    try {
      if (w.S && !w.S.convId && w.newConv) await w.newConv();
      if (w.S && w.S.convId && w.db && w.S.user) {
        w.db.collection('users').doc(w.S.user.uid).collection('conversations').doc(w.S.convId)
          .update({ type: 'voice' }).catch(function() {});
      }
    } catch (_) {}
  }

  function _listenNextTurn() {
    if (!_active || _muteMic || _busy || !w.EVASTS) return;
    _setLiveState('listening', 'Écoute active…');
    try {
      w.EVASTS.startListening(
        function(partial) {
          if (partial) _setLiveState('listening', 'Vous parlez…', '« ' + partial + ' »');
        },
        function(finalText) {
          if (!_active || _muteMic) return;
          var txt = (finalText || '').trim();
          if (!txt) {
            setTimeout(_listenNextTurn, 250);
            return;
          }
          if (w.EVASTS) try { w.EVASTS.stopListening(); } catch(_) {}
          _processLiveUtterance(txt);
        },
        function(err) {
          if (!_active || _muteMic) return;
          var msg = err && err.message ? err.message : 'Micro indisponible — utilisez la saisie texte ci-dessous';
          _setLiveState('muted', msg);
        },
        { continuous: false, silent: true }
      );
    } catch (_) {
      _setLiveState('muted', 'Reconnaissance vocale indisponible');
    }
  }

  async function _processLiveUtterance(text) {
    if (_busy) return;
    _busy = true;
    _setLiveState('thinking', 'EVA réfléchit…', '« ' + text + ' »', '');
    try {
      await _ensureLiveVoiceConversation();
      var reply = '';
      if (w.EVAChatHandler && typeof w.EVAChatHandler.sendMessage === 'function') {
        var r = await w.EVAChatHandler.sendMessage(text, { voice: true });
        reply = (r && (r.content || r.reply || r.text)) || (typeof r === 'string' ? r : '');
      }
      if (!reply && w.sendMessage) {
        var inp = document.getElementById('msgInput');
        if (inp) {
          inp.value = text;
          await w.sendMessage();
        }
      }
      if (!reply) reply = "Message reçu.";
      _setLiveState('speaking', 'EVA répond…', '« ' + text + ' »', reply);

      if (w.EVATTS && typeof w.EVATTS.speakTextStreaming === 'function') {
        w.EVATTS.speakTextStreaming(reply, (w.S && w.S.config) || {});
        /* Laisser 750 ms au moteur TTS (Piper / WebSpeech) pour démarrer avant le polling isSpeaking */
        await new Promise(function(res) { setTimeout(res, 750); });
        await new Promise(function(resolve) {
          var start = Date.now();
          var timer = setInterval(function() {
            var speaking = w.EVATTS && w.EVATTS.isSpeaking && w.EVATTS.isSpeaking();
            if (!_active || !speaking || Date.now() - start > 45000) {
              clearInterval(timer);
              resolve();
            }
          }, 180);
        });
      }
    } catch (e) {
      _setLiveState('listening', 'Erreur', '« ' + text + ' »', (e && e.message) || 'Erreur de réponse');
      await new Promise(function(r) { setTimeout(r, 1400); });
    }
    _busy = false;
    if (_active && !_muteMic) _listenNextTurn();
  }

  async function openLiveMode() {
    var ov = _ensureUI();
    _active = true;
    _muteMic = false;
    _busy = false;
    _liveConvCreated = false;
    ov.classList.add('open');
    var mb = document.getElementById('evaLiveMuteBtn');
    if (mb) { mb.classList.remove('muted'); mb.textContent = '🎙️ Micro actif'; }
    _setLiveState('listening', 'Initialisation micro…', 'Dites quelque chose à EVA…', '');
    await _initMicAnalyser();
    _startAudioVisualizer();

    if (!w.EVASTS) {
      _setLiveState('muted', 'Reconnaissance vocale non disponible — utilisez la saisie texte');
      return;
    }
    try {
      var ok = await w.EVASTS.requestMicPermission();
      if (!ok) {
        _muteMic = true;
        if (mb) { mb.classList.add('muted'); mb.textContent = '🔇 Micro refusé'; }
        _setLiveState('muted', 'Permission micro requise (ou tapez votre message)');
        return;
      }
    } catch (_) {}
    _listenNextTurn();
  }

  function closeLiveMode() {
    _active = false;
    _busy = false;
    if (w.EVASTS) try { w.EVASTS.stopListening(); } catch(_) {}
    if (w.EVATTS && w.EVATTS.stopAll) try { w.EVATTS.stopAll(); } catch(_) {}
    _stopMicAnalyser();
    var ov = document.getElementById('evaLiveOverlay');
    if (ov) ov.classList.remove('open');
  }

  w.openLiveMode = openLiveMode;
  w.closeLiveMode = closeLiveMode;

  document.addEventListener('DOMContentLoaded', function() {
    var btn = document.getElementById('liveModeBtn');
    if (btn) btn.addEventListener('click', openLiveMode);
  });
})(window);
