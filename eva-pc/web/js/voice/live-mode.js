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
    '#evaLiveOverlay{position:fixed;inset:0;z-index:12000;background:radial-gradient(circle at 50% 42%,#12141c 0%,#08090c 72%);display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:max(22px,env(safe-area-inset-top)) 20px max(26px,env(safe-area-inset-bottom));color:#f4f4f8;font-family:Inter,system-ui,-apple-system,sans-serif;opacity:0;pointer-events:none;transition:opacity 0.32s cubic-bezier(.22,.61,.36,1);overflow:hidden;}',
    '#evaLiveOverlay.open{opacity:1;pointer-events:all;}',
    '.eva-live-bg-glow{position:absolute;inset:-25%;pointer-events:none;background:radial-gradient(circle at 50% 42%,rgba(0,212,255,0.12) 0%,rgba(123,139,245,0.08) 32%,rgba(183,148,246,0.04) 48%,transparent 68%);filter:blur(56px);transition:transform 0.55s ease,opacity 0.5s ease;z-index:0;}',
    '#evaLiveOverlay[data-state="speaking"] .eva-live-bg-glow{background:radial-gradient(circle at 50% 42%,rgba(52,211,153,0.16) 0%,rgba(0,212,255,0.11) 36%,transparent 70%);transform:scale(1.1);}',
    '#evaLiveOverlay[data-state="thinking"] .eva-live-bg-glow{background:radial-gradient(circle at 50% 42%,rgba(167,139,250,0.18) 0%,rgba(56,189,248,0.09) 36%,transparent 70%);transform:scale(1.05);}',
    '#evaLiveOverlay[data-state="muted"] .eva-live-bg-glow{opacity:0.3;}',
    '.eva-live-hdr{position:relative;z-index:2;width:min(100%,820px);display:flex;align-items:center;justify-content:space-between;gap:12px;}',
    '.eva-live-pill{display:inline-flex;align-items:center;gap:9px;height:36px;padding:0 16px;border-radius:999px;background:rgba(22,23,30,0.72);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border:1px solid rgba(255,255,255,0.09);font-size:0.74em;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:#d6d8e4;box-shadow:0 8px 24px rgba(0,0,0,0.35);}',
    '.eva-live-dot{width:8px;height:8px;border-radius:50%;background:#00d4ff;box-shadow:0 0 12px rgba(0,212,255,0.95);transition:background 0.25s ease,box-shadow 0.25s ease;}',
    '#evaLiveOverlay[data-state="thinking"] .eva-live-dot{background:#b794f6;box-shadow:0 0 14px rgba(183,148,246,0.95);animation:evaDotBlink 1s ease-in-out infinite;}',
    '#evaLiveOverlay[data-state="muted"] .eva-live-dot{background:#71717a;box-shadow:none;}',
    '#evaLiveOverlay[data-state="speaking"] .eva-live-dot{background:#34d399;box-shadow:0 0 14px rgba(52,211,153,0.95);}',
    '.eva-live-close-x{width:40px;height:40px;border-radius:50%;border:1px solid rgba(255,255,255,0.09);background:rgba(22,23,30,0.72);backdrop-filter:blur(18px);color:#c8cad6;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all 0.2s ease;}',
    '.eva-live-close-x:hover{background:rgba(239,68,68,0.18);border-color:rgba(239,68,68,0.45);color:#fca5a5;transform:rotate(90deg);}',
    '.eva-live-stage{position:relative;z-index:2;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;width:min(100%,680px);text-align:center;min-height:0;}',
    '.eva-live-core-wrap{position:relative;width:300px;height:300px;display:flex;align-items:center;justify-content:center;flex-shrink:0;}',
    '#evaLiveCanvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;}',
    '.eva-live-orb{position:relative;z-index:2;width:142px;height:142px;border-radius:50%;background:radial-gradient(circle at 32% 26%,rgba(36,39,50,0.95),rgba(11,12,17,0.98));border:1px solid rgba(255,255,255,0.14);box-shadow:0 24px 64px rgba(0,0,0,0.72),0 0 38px rgba(0,212,255,0.12),inset 0 1px 0 rgba(255,255,255,0.14);display:flex;align-items:center;justify-content:center;padding:22px;transition:transform 0.16s cubic-bezier(.22,.61,.36,1),box-shadow 0.3s ease,border-color 0.3s ease;}',
    '#evaLiveOverlay[data-state="speaking"] .eva-live-orb{border-color:rgba(52,211,153,0.34);box-shadow:0 24px 64px rgba(0,0,0,0.72),0 0 46px rgba(52,211,153,0.22),inset 0 1px 0 rgba(255,255,255,0.16);}',
    '#evaLiveOverlay[data-state="thinking"] .eva-live-orb{border-color:rgba(167,139,250,0.36);box-shadow:0 24px 64px rgba(0,0,0,0.72),0 0 42px rgba(167,139,250,0.2),inset 0 1px 0 rgba(255,255,255,0.16);}',
    '.eva-live-logo-img{width:100%;height:auto;max-width:96px;object-fit:contain;pointer-events:none;user-select:none;filter:drop-shadow(0 6px 18px rgba(0,212,255,0.22));}',
    '.eva-live-wave{display:flex;align-items:center;justify-content:center;gap:4px;height:38px;padding:0 14px;}',
    '.eva-live-wave span{width:3px;height:5px;border-radius:999px;background:linear-gradient(180deg,#38bdf8,#818cf8);opacity:0.86;transition:height 0.08s ease-out,background 0.25s ease;}',
    '#evaLiveOverlay[data-state="speaking"] .eva-live-wave span{background:linear-gradient(180deg,#34d399,#22d3ee);}',
    '#evaLiveOverlay[data-state="thinking"] .eva-live-wave span{background:linear-gradient(180deg,#c4b5fd,#38bdf8);}',
    '#evaLiveOverlay[data-state="muted"] .eva-live-wave span{opacity:0.22;}',
    '.eva-live-transcript{min-height:64px;max-height:132px;overflow-y:auto;width:100%;padding:0 16px;display:flex;flex-direction:column;align-items:center;gap:8px;scrollbar-width:thin;}',
    '.eva-live-user{font-size:0.86em;color:#94a3b8;max-width:520px;line-height:1.45;}',
    '.eva-live-reply{font-size:1.06em;line-height:1.58;color:#f8fafc;font-weight:500;max-width:580px;animation:evaLiveFadeUp 0.25s ease;}',
    '.eva-live-bottom{position:relative;z-index:2;width:min(100%,540px);display:flex;flex-direction:column;gap:12px;align-items:center;flex-shrink:0;}',
    '.eva-live-quickform{width:100%;display:flex;align-items:center;gap:8px;background:rgba(20,21,28,0.82);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border:1px solid rgba(255,255,255,0.1);border-radius:999px;padding:5px 6px 5px 18px;box-shadow:0 10px 30px rgba(0,0,0,0.4);}',
    '.eva-live-quickform:focus-within{border-color:rgba(0,212,255,0.45);}',
    '.eva-live-quickform input{flex:1;min-width:0;background:transparent;border:none;outline:none;color:#f4f4f8;font-size:0.88em;}',
    '.eva-live-quickform button{width:36px;height:36px;border-radius:50%;border:none;background:rgba(0,212,255,0.18);color:#38bdf8;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;transition:background 0.16s ease,transform 0.14s ease;}',
    '.eva-live-quickform button:hover{background:rgba(0,212,255,0.3);transform:scale(1.04);}',
    '.eva-live-controls{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:6px;border-radius:999px;background:rgba(18,19,25,0.88);backdrop-filter:blur(22px);border:1px solid rgba(255,255,255,0.09);box-shadow:0 14px 36px rgba(0,0,0,0.48);flex-wrap:wrap;}',
    '.eva-live-btn{height:40px;padding:0 16px;border-radius:999px;border:1px solid transparent;background:rgba(255,255,255,0.05);color:#e5e7eb;font-size:0.8em;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:7px;transition:all 0.18s ease;}',
    '.eva-live-btn:hover{background:rgba(255,255,255,0.11);}',
    '.eva-live-btn.muted{border-color:rgba(239,68,68,0.4);color:#fca5a5;background:rgba(239,68,68,0.13);}',
    '.eva-live-btn.danger{border-color:rgba(239,68,68,0.32);background:rgba(239,68,68,0.13);color:#fecaca;}',
    '.eva-live-btn.danger:hover{background:rgba(239,68,68,0.24);}',
    '@keyframes evaDotBlink{0%,100%{opacity:1;}50%{opacity:0.4;}}',
    '@keyframes evaLiveFadeUp{from{opacity:0;transform:translateY(5px);}to{opacity:1;transform:none;}}',
    '@media(max-width:600px){.eva-live-core-wrap{width:240px;height:240px;}.eva-live-orb{width:118px;height:118px;padding:18px;}.eva-live-logo-img{max-width:78px;}.eva-live-btn{padding:0 12px;height:37px;font-size:0.75em;}}'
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
          '<canvas id="evaLiveCanvas" width="360" height="360"></canvas>' +
          '<div class="eva-live-orb" id="evaLiveOrb"><img src="/assets/images/eva-logo.png" class="eva-live-logo-img" alt="E.V.A" draggable="false"></div>' +
        '</div>' +
        '<div class="eva-live-wave" id="evaLiveWave">' +
          '<span></span><span></span><span></span><span></span><span></span><span></span>' +
          '<span></span><span></span><span></span><span></span><span></span><span></span>' +
          '<span></span><span></span><span></span><span></span>' +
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
    var orb = document.getElementById('evaLiveOrb');
    var canvas = document.getElementById('evaLiveCanvas');
    var ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
    var bars = wave ? wave.querySelectorAll('span') : [];
    var data = _analyser ? new Uint8Array(_analyser.frequencyBinCount) : null;
    var t = 0;
    var smoothAmp = 0.08;
    var particles = [];
    for (var p = 0; p < 18; p++) {
      particles.push({
        angle: (p / 18) * Math.PI * 2,
        speed: (p % 2 === 0 ? 1 : -0.7) * (0.004 + (p % 5) * 0.0014),
        radiusOffset: 88 + (p % 4) * 14,
        size: 1.3 + (p % 3) * 0.8,
        alpha: 0.35 + (p % 4) * 0.15
      });
    }

    function drawCoreCanvas(st, amp, phase) {
      if (!ctx || !canvas) return;
      var wC = canvas.width, hC = canvas.height;
      var cx = wC / 2, cy = hC / 2;
      ctx.clearRect(0, 0, wC, hC);

      var palette = st === 'speaking'
        ? ['rgba(52,211,153,', 'rgba(0,212,255,', 'rgba(56,189,248,']
        : st === 'thinking'
          ? ['rgba(167,139,250,', 'rgba(56,189,248,', 'rgba(196,181,253,']
          : st === 'muted'
            ? ['rgba(113,113,122,', 'rgba(82,82,91,', 'rgba(113,113,122,']
            : ['rgba(0,212,255,', 'rgba(123,139,245,', 'rgba(183,148,246,'];

      var baseR = 86 + amp * 16;
      var glow = ctx.createRadialGradient(cx, cy, 48, cx, cy, baseR + 68);
      glow.addColorStop(0, palette[0] + (st === 'muted' ? '0.10)' : (0.18 + amp * 0.25).toFixed(2) + ')'));
      glow.addColorStop(0.55, palette[1] + (st === 'muted' ? '0.04)' : (0.08 + amp * 0.14).toFixed(2) + ')'));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR + 68, 0, Math.PI * 2);
      ctx.fill();

      // 3 multi-harmonic neural energy ribbons
      for (var layer = 0; layer < 3; layer++) {
        var steps = 96;
        var layerR = baseR + layer * 13;
        var freqA = 3 + layer;
        var freqB = 5 - layer;
        var distort = (st === 'muted' ? 1.2 : (3.5 + amp * 18)) * (1 + layer * 0.18);
        ctx.beginPath();
        for (var k = 0; k <= steps; k++) {
          var a = (k / steps) * Math.PI * 2;
          var wv = Math.sin(a * freqA + phase * (1.2 + layer * 0.35)) * distort
                 + Math.cos(a * freqB - phase * (0.9 + layer * 0.25)) * (distort * 0.55);
          var r = layerR + wv;
          var x = cx + Math.cos(a) * r;
          var y = cy + Math.sin(a) * r;
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = palette[layer] + (st === 'muted' ? '0.20)' : (0.55 - layer * 0.13 + amp * 0.2).toFixed(2) + ')');
        ctx.lineWidth = layer === 0 ? 1.8 : 1.2;
        ctx.stroke();
      }

      // Orbital micro-nodes
      if (st !== 'muted') {
        for (var n = 0; n < particles.length; n++) {
          var pt = particles[n];
          pt.angle += pt.speed * (1 + amp * 2.2 + (st === 'thinking' ? 0.9 : 0));
          var pr = pt.radiusOffset + amp * 22 + Math.sin(phase * 1.3 + n) * 4;
          var px = cx + Math.cos(pt.angle) * pr;
          var py = cy + Math.sin(pt.angle) * pr;
          ctx.fillStyle = palette[n % 3] + (pt.alpha + amp * 0.3).toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(px, py, pt.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    function tick() {
      if (!_active) { _rafId = null; return; }
      t += 0.045;
      var ov = document.getElementById('evaLiveOverlay');
      var st = ov ? ov.getAttribute('data-state') : 'listening';
      var avg = 0;
      if (_analyser && data && st === 'listening' && !_muteMic) {
        _analyser.getByteFrequencyData(data);
        for (var i = 0; i < bars.length; i++) {
          var v = data[Math.min(i * 2 + 1, data.length - 1)] || 0;
          avg += v;
          bars[i].style.height = Math.max(5, Math.min(34, 5 + Math.round((v / 255) * 29))) + 'px';
        }
        avg = avg / (bars.length || 1) / 255;
      } else {
        var amp = st === 'speaking' ? 20 : (st === 'thinking' ? 11 : 3);
        for (var j = 0; j < bars.length; j++) {
          var centerBoost = 1 - Math.abs(j - (bars.length - 1) / 2) / ((bars.length || 1) / 2) * 0.35;
          var h = 5 + Math.round((Math.sin(t * 3.1 + j * 0.55) * 0.5 + 0.5) * amp * centerBoost);
          bars[j].style.height = h + 'px';
        }
        avg = st === 'speaking' ? (0.45 + Math.sin(t * 2.8) * 0.16) : (st === 'thinking' ? 0.24 : 0.06);
      }
      smoothAmp += (avg - smoothAmp) * 0.18;
      if (orb && st !== 'muted') {
        orb.style.transform = 'scale(' + (1 + Math.min(0.08, smoothAmp * 0.14)).toFixed(3) + ')';
      } else if (orb) {
        orb.style.transform = 'scale(0.97)';
      }
      drawCoreCanvas(st, smoothAmp, t);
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
        await new Promise(function(resolve) {
          var start = Date.now();
          var sawSpeaking = false;
          var timer = setInterval(function() {
            var speaking = !!(w.EVATTS && w.EVATTS.isSpeaking && w.EVATTS.isSpeaking());
            if (speaking) sawSpeaking = true;
            var timedOutNoStart = !sawSpeaking && (Date.now() - start > 2400);
            if (!_active || (sawSpeaking && !speaking) || timedOutNoStart || Date.now() - start > 45000) {
              clearInterval(timer);
              resolve();
            }
          }, 140);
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
