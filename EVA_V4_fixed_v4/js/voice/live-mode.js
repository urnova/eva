/* EVA Mode Live — Interface vocale fluide Obsidian (logo officiel, aura Web Audio, zéro emoji) */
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

  var SVG_MIC = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>';
  var SVG_MIC_OFF = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="2" x2="22" y2="22"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><line x1="12" y1="19" x2="12" y2="22"/></svg>';
  var SVG_SKIP = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';
  var SVG_CLOSE = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
  var SVG_SEND = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>';

  var LIVE_CSS = [
    '#evaLiveOverlay{position:fixed;inset:0;z-index:12000;background:#0a0b0e;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:max(22px,env(safe-area-inset-top)) 20px max(26px,env(safe-area-inset-bottom));color:#f4f4f8;font-family:Inter,system-ui,-apple-system,sans-serif;opacity:0;pointer-events:none;transition:opacity 0.28s cubic-bezier(.22,.61,.36,1);overflow:hidden;}',
    '#evaLiveOverlay.open{opacity:1;pointer-events:all;}',
    '.eva-live-bg-glow{position:absolute;inset:-20%;pointer-events:none;background:radial-gradient(circle at 50% 44%,rgba(0,212,255,0.14) 0%,rgba(123,139,245,0.08) 32%,rgba(183,148,246,0.04) 50%,transparent 70%);filter:blur(48px);transition:transform 0.4s ease,opacity 0.4s ease;z-index:0;}',
    '#evaLiveOverlay[data-state="speaking"] .eva-live-bg-glow{background:radial-gradient(circle at 50% 44%,rgba(52,211,153,0.18) 0%,rgba(0,212,255,0.10) 36%,transparent 70%);transform:scale(1.08);}',
    '#evaLiveOverlay[data-state="thinking"] .eva-live-bg-glow{background:radial-gradient(circle at 50% 44%,rgba(183,148,246,0.18) 0%,rgba(0,212,255,0.08) 36%,transparent 70%);}',
    '#evaLiveOverlay[data-state="muted"] .eva-live-bg-glow{opacity:0.35;}',
    '.eva-live-hdr{position:relative;z-index:2;width:min(100%,760px);display:flex;align-items:center;justify-content:space-between;gap:12px;}',
    '.eva-live-pill{display:inline-flex;align-items:center;gap:9px;height:36px;padding:0 15px;border-radius:999px;background:rgba(24,25,31,0.78);backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,0.09);font-size:0.75em;font-weight:600;letter-spacing:0.05em;text-transform:uppercase;color:#d6d8e4;}',
    '.eva-live-dot{width:7px;height:7px;border-radius:50%;background:#00d4ff;box-shadow:0 0 12px rgba(0,212,255,0.9);transition:background 0.25s ease,box-shadow 0.25s ease;}',
    '#evaLiveOverlay[data-state="thinking"] .eva-live-dot{background:#b794f6;box-shadow:0 0 12px rgba(183,148,246,0.9);}',
    '#evaLiveOverlay[data-state="muted"] .eva-live-dot{background:#71717a;box-shadow:none;}',
    '#evaLiveOverlay[data-state="speaking"] .eva-live-dot{background:#34d399;box-shadow:0 0 12px rgba(52,211,153,0.9);}',
    '.eva-live-close-x{width:38px;height:38px;border-radius:50%;border:1px solid rgba(255,255,255,0.09);background:rgba(24,25,31,0.78);backdrop-filter:blur(16px);color:#c8cad6;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all 0.18s ease;}',
    '.eva-live-close-x:hover{background:rgba(239,68,68,0.16);border-color:rgba(239,68,68,0.42);color:#fca5a5;}',
    '.eva-live-stage{position:relative;z-index:2;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px;width:min(100%,640px);text-align:center;}',
    '.eva-live-core-wrap{position:relative;width:250px;height:250px;display:flex;align-items:center;justify-content:center;}',
    '.eva-live-aurora{position:absolute;inset:14px;border-radius:50%;background:conic-gradient(from 0deg,rgba(0,212,255,0.52),rgba(123,139,245,0.35),rgba(183,148,246,0.5),rgba(0,212,255,0.52));filter:blur(18px);opacity:0.45;animation:evaLiveSpinSlow 9s linear infinite;transition:opacity 0.25s ease,transform 0.12s ease-out;}',
    '#evaLiveOverlay[data-state="speaking"] .eva-live-aurora{background:conic-gradient(from 0deg,rgba(52,211,153,0.65),rgba(0,212,255,0.5),rgba(183,148,246,0.45),rgba(52,211,153,0.65));opacity:0.78;animation-duration:4.5s;}',
    '#evaLiveOverlay[data-state="thinking"] .eva-live-aurora{opacity:0.7;animation-duration:2.8s;}',
    '#evaLiveOverlay[data-state="muted"] .eva-live-aurora{opacity:0.15;animation-play-state:paused;}',
    '.eva-live-pulse-ring{position:absolute;inset:18px;border-radius:50%;border:1px solid rgba(0,212,255,0.22);pointer-events:none;transition:transform 0.09s ease-out,border-color 0.25s ease;}',
    '.eva-live-pulse-ring.outer{inset:-2px;border-color:rgba(183,148,246,0.12);}',
    '#evaLiveOverlay[data-state="speaking"] .eva-live-pulse-ring{border-color:rgba(52,211,153,0.45);animation:evaLiveRipple 2s ease-out infinite;}',
    '.eva-live-orb{position:relative;z-index:2;width:154px;height:154px;border-radius:50%;background:radial-gradient(circle at 32% 28%,rgba(34,36,46,0.94),rgba(13,14,19,0.98));border:1px solid rgba(255,255,255,0.14);box-shadow:0 24px 64px rgba(0,0,0,0.7),inset 0 1px 0 rgba(255,255,255,0.12);display:flex;align-items:center;justify-content:center;padding:24px;}',
    '.eva-live-logo-img{width:100%;height:auto;max-width:104px;object-fit:contain;pointer-events:none;user-select:none;filter:drop-shadow(0 4px 16px rgba(0,212,255,0.2));}',
    '.eva-live-wave{display:flex;align-items:center;justify-content:center;gap:5px;height:36px;}',
    '.eva-live-wave span{width:3px;height:6px;border-radius:999px;background:linear-gradient(180deg,#00d4ff,#b794f6);opacity:0.85;transition:height 0.07s ease;}',
    '#evaLiveOverlay[data-state="speaking"] .eva-live-wave span{background:linear-gradient(180deg,#34d399,#00d4ff);}',
    '#evaLiveOverlay[data-state="muted"] .eva-live-wave span{opacity:0.25;}',
    '.eva-live-transcript{min-height:68px;max-height:148px;overflow-y:auto;width:100%;padding:0 14px;display:flex;flex-direction:column;align-items:center;gap:10px;scrollbar-width:thin;}',
    '.eva-live-user{font-size:0.86em;color:#9195a6;max-width:520px;line-height:1.45;}',
    '.eva-live-reply{font-size:1.08em;line-height:1.58;color:#f5f6fa;font-weight:500;max-width:580px;}',
    '.eva-live-bottom{position:relative;z-index:2;width:min(100%,540px);display:flex;flex-direction:column;gap:14px;align-items:center;}',
    '.eva-live-quickform{width:100%;display:flex;align-items:center;gap:8px;background:rgba(24,25,31,0.82);backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,0.1);border-radius:999px;padding:5px 6px 5px 18px;}',
    '.eva-live-quickform:focus-within{border-color:rgba(0,212,255,0.45);}',
    '.eva-live-quickform input{flex:1;min-width:0;background:transparent;border:none;outline:none;color:#f4f4f8;font-size:0.88em;}',
    '.eva-live-quickform button{width:36px;height:36px;border-radius:50%;border:none;background:rgba(0,212,255,0.18);color:#00d4ff;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;transition:background 0.16s ease;}',
    '.eva-live-quickform button:hover{background:rgba(0,212,255,0.3);}',
    '.eva-live-controls{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:6px;border-radius:999px;background:rgba(20,21,26,0.86);backdrop-filter:blur(20px);border:1px solid rgba(255,255,255,0.08);flex-wrap:wrap;}',
    '.eva-live-btn{height:42px;padding:0 18px;border-radius:999px;border:1px solid transparent;background:rgba(255,255,255,0.05);color:#e5e7eb;font-size:0.81em;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;transition:all 0.16s ease;}',
    '.eva-live-btn:hover{background:rgba(255,255,255,0.11);}',
    '.eva-live-btn.muted{border-color:rgba(239,68,68,0.42);color:#fca5a5;background:rgba(239,68,68,0.14);}',
    '.eva-live-btn.danger{border-color:rgba(239,68,68,0.35);background:rgba(239,68,68,0.14);color:#fecaca;}',
    '.eva-live-btn.danger:hover{background:rgba(239,68,68,0.24);}',
    '@keyframes evaLiveSpinSlow{to{transform:rotate(360deg);}}',
    '@keyframes evaLiveRipple{0%{transform:scale(0.95);opacity:0.75;}100%{transform:scale(1.18);opacity:0;}}',
    '@media(max-width:600px){.eva-live-core-wrap{width:204px;height:204px;}.eva-live-orb{width:128px;height:128px;padding:18px;}.eva-live-btn{padding:0 14px;height:38px;font-size:0.77em;}}'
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
      '<div class="eva-live-bg-glow"></div>' +
      '<div class="eva-live-hdr">' +
        '<div class="eva-live-pill"><span class="eva-live-dot"></span><span id="evaLiveStateLabel">Écoute active</span></div>' +
        '<button type="button" class="eva-live-close-x" id="evaLiveCloseX" title="Quitter Live" aria-label="Quitter">' + SVG_CLOSE + '</button>' +
      '</div>' +
      '<div class="eva-live-stage">' +
        '<div class="eva-live-core-wrap">' +
          '<div class="eva-live-aurora" id="evaLiveAurora"></div>' +
          '<div class="eva-live-pulse-ring outer"></div>' +
          '<div class="eva-live-pulse-ring" id="evaLiveRingInner"></div>' +
          '<div class="eva-live-orb"><img src="/assets/images/eva-logo.png" class="eva-live-logo-img" alt="E.V.A" draggable="false"></div>' +
        '</div>' +
        '<div class="eva-live-wave" id="evaLiveWave">' +
          '<span></span><span></span><span></span><span></span><span></span><span></span>' +
          '<span></span><span></span><span></span><span></span><span></span><span></span>' +
          '<span></span><span></span>' +
        '</div>' +
        '<div class="eva-live-transcript">' +
          '<div class="eva-live-user" id="evaLiveUserText">Parlez naturellement ou saisissez un message ci-dessous.</div>' +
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
      if (w.EVATTS && w.EVATTS.stopTTS) w.EVATTS.stopTTS();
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
      if (w.EVATTS && w.EVATTS.stopTTS) try { w.EVATTS.stopTTS(); } catch(_) {}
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
    var aura = document.getElementById('evaLiveAurora');
    var bars = wave ? wave.querySelectorAll('span') : [];
    var data = _analyser ? new Uint8Array(_analyser.frequencyBinCount) : null;
    var t = 0;
    function tick() {
      if (!_active) { _rafId = null; return; }
      t += 0.13;
      var ov = document.getElementById('evaLiveOverlay');
      var st = ov ? ov.getAttribute('data-state') : 'listening';
      var avg = 0;
      if (_analyser && data && st === 'listening' && !_muteMic) {
        _analyser.getByteFrequencyData(data);
        for (var i = 0; i < bars.length; i++) {
          var v = data[Math.min(i * 2 + 1, data.length - 1)] || 0;
          avg += v;
          bars[i].style.height = Math.max(6, Math.min(34, 6 + Math.round((v / 255) * 28))) + 'px';
        }
        avg = avg / (bars.length || 1) / 255;
      } else {
        var amp = st === 'speaking' ? 16 : (st === 'thinking' ? 8 : 3);
        for (var j = 0; j < bars.length; j++) {
          var h = 6 + Math.round((Math.sin(t + j * 0.5) * 0.5 + 0.5) * amp);
          bars[j].style.height = h + 'px';
        }
        avg = st === 'speaking' ? 0.34 + Math.sin(t) * 0.12 : 0.05;
      }
      if (ring && st !== 'speaking') {
        ring.style.transform = 'scale(' + (1 + Math.min(0.24, avg * 0.45)).toFixed(3) + ')';
      }
      if (aura && !_muteMic) {
        aura.style.opacity = String((0.42 + Math.min(0.45, avg * 0.85)).toFixed(2));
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
      src.connect(_analyser);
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
      _setLiveState('speaking', 'EVA parle', text, reply);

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
    _setLiveState('listening', 'Initialisation micro', 'Parlez naturellement ou saisissez un message ci-dessous.', '');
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
    if (w.EVATTS && w.EVATTS.stopTTS) try { w.EVATTS.stopTTS(); } catch(_) {}
    if (w.EVATTS && w.EVATTS.stopAll) try { w.EVATTS.stopAll(); } catch(_) {}
    _stopMicAnalyser();
    var ov = document.getElementById('evaLiveOverlay');
    if (ov) ov.classList.remove('open');
  }

  function toggleLiveMode() {
    if (_active) closeLiveMode();
    else openLiveMode();
  }

  w.openLiveMode = openLiveMode;
  w.closeLiveMode = closeLiveMode;
  w.toggleLiveMode = toggleLiveMode;

  document.addEventListener('DOMContentLoaded', function() {
    var btn = document.getElementById('liveModeBtn');
    if (btn && !btn.dataset.evaLiveBound) {
      btn.dataset.evaLiveBound = '1';
      btn.addEventListener('click', toggleLiveMode);
    }
  });
})(window);
