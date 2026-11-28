/* EVA Mode Live — Interface vocale pro sans emoji avec visualiseur Web Audio & repli texte */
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

  var SVG_MIC = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>';
  var SVG_MIC_OFF = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="2" x2="22" y2="22"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><line x1="12" y1="19" x2="12" y2="22"/></svg>';
  var SVG_SKIP = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/></svg>';
  var SVG_CLOSE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
  var SVG_SEND = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>';
  var SVG_EVA_MARK = '<svg viewBox="0 0 360 110" width="68" height="22" fill="none" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="evaLiveG" x1="0" y1="0" x2="360" y2="110" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#00d4ff"/><stop offset="100%" stop-color="#b794f6"/></linearGradient></defs><path d="M22 18 H94 L82 32 H22 Z M22 48 H84 L74 62 H22 Z M34 78 H94 V92 H22 Z" fill="url(#evaLiveG)"/><path d="M118 18 H136 L176 92 H158 Z M226 10 L118 82 L126 70 L214 14 Z M174 92 L214 18 H196 L165 76 Z" fill="url(#evaLiveG)"/><path d="M242 92 L276 18 H296 L332 92 H313 L286 34 L260 92 Z" fill="url(#evaLiveG)"/></svg>';

  var LIVE_CSS = [
    '#evaLiveOverlay{position:fixed;inset:0;z-index:12000;background:#0e0e11;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:max(20px,env(safe-area-inset-top)) 20px max(24px,env(safe-area-inset-bottom));color:#f4f4f8;font-family:Inter,system-ui,-apple-system,sans-serif;opacity:0;pointer-events:none;transition:opacity 0.24s ease;}',
    '#evaLiveOverlay::before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 50% 42%,rgba(0,212,255,0.08) 0%,rgba(183,148,246,0.05) 38%,transparent 68%);}',
    '#evaLiveOverlay.open{opacity:1;pointer-events:all;}',
    '.eva-live-hdr{position:relative;z-index:2;width:min(100%,680px);display:flex;align-items:center;justify-content:space-between;gap:12px;}',
    '.eva-live-pill{display:inline-flex;align-items:center;gap:9px;height:34px;padding:0 14px;border-radius:999px;background:#18181c;border:1px solid rgba(255,255,255,0.09);font-size:0.74em;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:#d4d6e0;}',
    '.eva-live-dot{width:7px;height:7px;border-radius:50%;background:#00d4ff;box-shadow:0 0 10px rgba(0,212,255,0.75);}',
    '#evaLiveOverlay[data-state="thinking"] .eva-live-dot{background:#b794f6;box-shadow:0 0 10px rgba(183,148,246,0.75);}',
    '#evaLiveOverlay[data-state="muted"] .eva-live-dot{background:#71717a;box-shadow:none;}',
    '#evaLiveOverlay[data-state="speaking"] .eva-live-dot{background:#34d399;box-shadow:0 0 10px rgba(52,211,153,0.75);}',
    '.eva-live-close-x{width:36px;height:36px;border-radius:50%;border:1px solid rgba(255,255,255,0.1);background:#18181c;color:#c8cad6;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all 0.16s ease;}',
    '.eva-live-close-x:hover{background:rgba(239,68,68,0.14);border-color:rgba(239,68,68,0.4);color:#fca5a5;}',
    '.eva-live-stage{position:relative;z-index:2;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:26px;width:min(100%,620px);text-align:center;}',
    '.eva-live-core-wrap{position:relative;width:210px;height:210px;display:flex;align-items:center;justify-content:center;}',
    '.eva-live-halo{position:absolute;inset:6px;border-radius:50%;border:1px solid rgba(0,212,255,0.22);background:radial-gradient(circle,rgba(0,212,255,0.12) 0%,rgba(183,148,246,0.05) 58%,transparent 75%);transition:transform 0.08s ease-out,border-color 0.25s ease;}',
    '.eva-live-orbit{position:absolute;inset:-14px;width:calc(100% + 28px);height:calc(100% + 28px);pointer-events:none;opacity:0.7;}',
    '#evaLiveOverlay[data-state="thinking"] .eva-live-orbit{animation:evaLiveSpin 3.4s linear infinite;}',
    '#evaLiveOverlay[data-state="speaking"] .eva-live-halo{border-color:rgba(52,211,153,0.45);animation:evaLiveBreath 1.5s ease-in-out infinite;}',
    '.eva-live-orb{position:relative;z-index:2;width:124px;height:124px;border-radius:50%;background:linear-gradient(155deg,#1b1c22 0%,#121216 100%);border:1px solid rgba(255,255,255,0.12);box-shadow:0 16px 40px rgba(0,0,0,0.55),inset 0 1px 0 rgba(255,255,255,0.08);display:flex;align-items:center;justify-content:center;}',
    '.eva-live-wave{display:flex;align-items:center;justify-content:center;gap:6px;height:36px;}',
    '.eva-live-wave span{width:3px;height:8px;border-radius:999px;background:linear-gradient(180deg,#00d4ff,#b794f6);opacity:0.8;transition:height 0.07s ease;}',
    '.eva-live-transcript{min-height:68px;max-height:150px;overflow-y:auto;width:100%;padding:0 12px;display:flex;flex-direction:column;align-items:center;gap:8px;scrollbar-width:thin;}',
    '.eva-live-user{font-size:0.86em;color:#8e91a0;max-width:520px;line-height:1.45;}',
    '.eva-live-reply{font-size:1.06em;line-height:1.55;color:#f4f4f8;font-weight:500;max-width:560px;}',
    '.eva-live-bottom{position:relative;z-index:2;width:min(100%,520px);display:flex;flex-direction:column;gap:14px;align-items:center;}',
    '.eva-live-quickform{width:100%;display:flex;align-items:center;gap:8px;background:#18181c;border:1px solid rgba(255,255,255,0.09);border-radius:999px;padding:5px 6px 5px 18px;}',
    '.eva-live-quickform:focus-within{border-color:rgba(0,212,255,0.45);}',
    '.eva-live-quickform input{flex:1;min-width:0;background:transparent;border:none;outline:none;color:#f4f4f8;font-size:0.86em;}',
    '.eva-live-quickform button{width:34px;height:34px;border-radius:50%;border:none;background:rgba(0,212,255,0.16);color:#00d4ff;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;}',
    '.eva-live-controls{display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;width:100%;}',
    '.eva-live-btn{height:44px;padding:0 18px;border-radius:999px;border:1px solid rgba(255,255,255,0.1);background:#18181c;color:#e5e7eb;font-size:0.82em;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;transition:all 0.16s ease;}',
    '.eva-live-btn:hover{border-color:rgba(255,255,255,0.22);background:#202026;}',
    '.eva-live-btn.muted{border-color:rgba(239,68,68,0.42);color:#fca5a5;background:rgba(239,68,68,0.12);}',
    '.eva-live-btn.danger{border-color:rgba(239,68,68,0.38);background:rgba(239,68,68,0.14);color:#fecaca;}',
    '@keyframes evaLiveSpin{to{transform:rotate(360deg);}}',
    '@keyframes evaLiveBreath{0%,100%{transform:scale(0.96);opacity:0.75;}50%{transform:scale(1.06);opacity:1;}}',
    '@media(max-width:600px){.eva-live-core-wrap{width:176px;height:176px;}.eva-live-orb{width:104px;height:104px;}.eva-live-btn{padding:0 14px;height:40px;font-size:0.78em;}}'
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
        '<button type="button" class="eva-live-close-x" id="evaLiveCloseX" title="Quitter Live">' + SVG_CLOSE + '</button>' +
      '</div>' +
      '<div class="eva-live-stage">' +
        '<div class="eva-live-core-wrap">' +
          '<svg class="eva-live-orbit" viewBox="0 0 220 220" fill="none">' +
            '<circle cx="110" cy="110" r="102" stroke="rgba(255,255,255,0.08)" stroke-width="1" stroke-dasharray="4 8"/>' +
            '<path d="M110 8 A102 102 0 0 1 212 110" stroke="#00d4ff" stroke-width="1.5" stroke-linecap="round"/>' +
          '</svg>' +
          '<div class="eva-live-halo" id="evaLiveRingInner"></div>' +
          '<div class="eva-live-orb">' + SVG_EVA_MARK + '</div>' +
        '</div>' +
        '<div class="eva-live-wave" id="evaLiveWave">' +
          '<span></span><span></span><span></span><span></span><span></span><span></span>' +
          '<span></span><span></span><span></span><span></span><span></span><span></span>' +
        '</div>' +
        '<div class="eva-live-transcript">' +
          '<div class="eva-live-user" id="evaLiveUserText">Parlez ou saisissez votre message ci-dessous.</div>' +
          '<div class="eva-live-reply" id="evaLiveReplyText"></div>' +
        '</div>' +
      '</div>' +
      '<div class="eva-live-bottom">' +
        '<form class="eva-live-quickform" id="evaLiveQuickForm">' +
          '<input type="text" id="evaLiveInput" placeholder="Écrire en mode Live..." autocomplete="off">' +
          '<button type="submit" aria-label="Envoyer">' + SVG_SEND + '</button>' +
        '</form>' +
        '<div class="eva-live-controls">' +
          '<button type="button" class="eva-live-btn" id="evaLiveMuteBtn">' + SVG_MIC + '<span>Micro actif</span></button>' +
          '<button type="button" class="eva-live-btn" id="evaLiveSkipBtn">' + SVG_SKIP + '<span>Interrompre</span></button>' +
          '<button type="button" class="eva-live-btn danger" id="evaLiveEndBtn">' + SVG_CLOSE + '<span>Quitter</span></button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(ov);

    ov.querySelector('#evaLiveCloseX').onclick = closeLiveMode;
    ov.querySelector('#evaLiveEndBtn').onclick = closeLiveMode;
    ov.querySelector('#evaLiveMuteBtn').onclick = function() {
      _muteMic = !_muteMic;
      this.classList.toggle('muted', _muteMic);
      this.innerHTML = (_muteMic ? SVG_MIC_OFF : SVG_MIC) + '<span>' + (_muteMic ? 'Micro coupé' : 'Micro actif') + '</span>';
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
        _setLiveState('listening', 'À vous');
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
        ring.style.transform = 'scale(' + (1 + Math.min(0.22, avg * 0.4)).toFixed(3) + ')';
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
    _setLiveState('listening', 'Écoute active');
    try {
      w.EVASTS.startListening(
        function(partial) {
          if (partial) _setLiveState('listening', 'Vous parlez', partial);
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
          var msg = err && err.message ? err.message : 'Micro indisponible — utilisez la saisie texte';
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
    _setLiveState('thinking', 'EVA réfléchit', text, '');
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
      if (!reply) reply = 'Message reçu.';
      _setLiveState('speaking', 'EVA répond', text, reply);

      if (w.EVATTS && typeof w.EVATTS.speakTextStreaming === 'function') {
        w.EVATTS.speakTextStreaming(reply, (w.S && w.S.config) || {});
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
      _setLiveState('listening', 'Erreur', text, (e && e.message) || 'Erreur de réponse');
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
    if (mb) { mb.classList.remove('muted'); mb.innerHTML = SVG_MIC + '<span>Micro actif</span>'; }
    _setLiveState('listening', 'Initialisation micro', 'Parlez ou saisissez votre message ci-dessous.', '');
    await _initMicAnalyser();
    _startAudioVisualizer();

    if (!w.EVASTS) {
      _setLiveState('muted', 'Saisie vocale indisponible — utilisez le champ texte');
      return;
    }
    try {
      var ok = await w.EVASTS.requestMicPermission();
      if (!ok) {
        _muteMic = true;
        if (mb) { mb.classList.add('muted'); mb.innerHTML = SVG_MIC_OFF + '<span>Micro refusé</span>'; }
        _setLiveState('muted', 'Permission micro requise');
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
