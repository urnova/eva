/* EVA Mode Live — Gemini Live exclusif (Audio bidirectionnel + Caméra + Outils + Cerveau + Sauvegarde Vocale) */
(function(w) {
  'use strict';

  var _active = false;
  var _muteMic = false;
  var _camOn = false;
  var _camFacing = 'environment';
  var _camDeviceId = '';
  var _videoDevices = [];
  var _camStream = null;
  var _camTimer = null;
  var _camCanvas = null;

  var _liveConvId = null;
  var _audioCtx = null;
  var _analyser = null;
  var _micStream = null;
  var _rafId = null;

  /* ── Gemini Live WebSocket (audio bidirectionnel + caméra + outils) ── */
  var _geminiWs = null;
  var _geminiReady = false;
  var _geminiMicProc = null;
  var _geminiPlayCtx = null;
  var _geminiPlayTime = 0;
  var _geminiQueuedSources = [];
  var _geminiModels = [
    'models/gemini-2.5-flash-native-audio-preview-09-2025',
    'models/gemini-2.0-flash-live-001'
  ];
  var _geminiModelIdx = 0;

  /* Transcriptions du tour courant (sauvegarde automatique en session vocale) */
  var _turnUserTxt = '';
  var _turnEvaTxt = '';
  var _turnEvaPartTxt = '';
  var _hasOutputTranscript = false;
  var _bargeFrames = 0;

  function _isGeminiThoughtText(t) {
    var s = String(t || '').trim();
    if (!s) return true;
    if (/^\*\*[^*\n]{2,90}\*\*/.test(s)) return true;
    if (/^(?:Initiating|Formulating|Considering|Analyzing|Thinking|Planning|Assessing)\b/i.test(s)) return true;
    if (/\b(?:I've registered the user|My primary focus is now|I intend to introduce myself|The user's greeting)\b/i.test(s)) return true;
    return false;
  }

  var SVG_MIC = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>';
  var SVG_MIC_OFF = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="2" x2="22" y2="22"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><line x1="12" y1="19" x2="12" y2="22"/></svg>';
  var SVG_CAM = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>';
  var SVG_CAM_OFF = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16 16v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2m5.66 0H14a2 2 0 0 1 2 2v3.34l1 1L23 7v10"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
  var SVG_FLIP = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>';
  var SVG_SKIP = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';
  var SVG_CLOSE = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
  var SVG_SEND = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>';

  var LIVE_CSS = [
    '#evaLiveOverlay{position:fixed;inset:0;width:100%;height:100vh;height:100dvh;z-index:12000;background:radial-gradient(circle at 50% 38%,#141824 0%,#08090c 72%);display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:max(14px,env(safe-area-inset-top)) 16px max(18px,env(safe-area-inset-bottom));color:#f4f4f8;font-family:Inter,system-ui,-apple-system,sans-serif;opacity:0;pointer-events:none;transition:opacity 0.25s ease;overflow:hidden;overscroll-behavior:contain;transform:translateZ(0);-webkit-backface-visibility:hidden;}',
    '#evaLiveOverlay.open{opacity:1;pointer-events:all;}',
    '.eva-live-bg-glow{position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 50% 38%,rgba(0,212,255,0.12) 0%,rgba(123,139,245,0.06) 34%,transparent 65%);opacity:0.85;transition:opacity 0.4s ease;z-index:0;}',
    '#evaLiveOverlay[data-state="speaking"] .eva-live-bg-glow{background:radial-gradient(circle at 50% 38%,rgba(52,211,153,0.14) 0%,rgba(0,212,255,0.08) 36%,transparent 68%);opacity:1;}',
    '#evaLiveOverlay[data-state="thinking"] .eva-live-bg-glow{background:radial-gradient(circle at 50% 38%,rgba(167,139,250,0.15) 0%,rgba(56,189,248,0.08) 36%,transparent 68%);opacity:1;}',
    '#evaLiveOverlay[data-state="muted"] .eva-live-bg-glow{opacity:0.45;}',
    '.eva-live-stage{position:relative;z-index:2;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;width:min(100%,680px);text-align:center;min-height:0;overflow:hidden;}',
    '.eva-live-core-wrap{position:relative;width:270px;height:270px;display:flex;align-items:center;justify-content:center;flex-shrink:0;}',
    '#evaLiveCanvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;transform:translateZ(0);}',
    '.eva-live-orb{position:relative;z-index:2;width:134px;height:134px;border-radius:50%;background:radial-gradient(circle at 32% 26%,rgba(36,39,50,0.96),rgba(11,12,17,0.99));border:1px solid rgba(255,255,255,0.14);box-shadow:0 18px 46px rgba(0,0,0,0.7),0 0 32px rgba(0,212,255,0.12),inset 0 1px 0 rgba(255,255,255,0.14);display:flex;align-items:center;justify-content:center;padding:20px;transition:box-shadow 0.25s ease,border-color 0.25s ease;will-change:transform;transform:translateZ(0);}',
    '#evaLiveOverlay[data-state="speaking"] .eva-live-orb{border-color:rgba(52,211,153,0.38);box-shadow:0 18px 46px rgba(0,0,0,0.7),0 0 40px rgba(52,211,153,0.22),inset 0 1px 0 rgba(255,255,255,0.16);}',
    '#evaLiveOverlay[data-state="thinking"] .eva-live-orb{border-color:rgba(167,139,250,0.42);box-shadow:0 18px 46px rgba(0,0,0,0.7),0 0 38px rgba(167,139,250,0.22),inset 0 1px 0 rgba(255,255,255,0.16);}',
    '.eva-live-logo-img{width:100%;height:auto;max-width:88px;object-fit:contain;pointer-events:none;user-select:none;}',
    '.eva-live-wave{display:flex;align-items:center;justify-content:center;gap:4px;height:34px;flex-shrink:0;padding:0 14px;}',
    '.eva-live-wave span{width:3px;height:5px;border-radius:999px;background:linear-gradient(180deg,#38bdf8,#818cf8);opacity:0.86;}',
    '#evaLiveOverlay[data-state="speaking"] .eva-live-wave span{background:linear-gradient(180deg,#34d399,#22d3ee);}',
    '#evaLiveOverlay[data-state="thinking"] .eva-live-wave span{background:linear-gradient(180deg,#c4b5fd,#38bdf8);}',
    '#evaLiveOverlay[data-state="muted"] .eva-live-wave span{opacity:0.3;}',
    '.eva-live-transcript{height:96px;flex-shrink:0;overflow-y:auto;width:100%;padding:0 14px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:5px;scrollbar-width:thin;}',
    '.eva-live-user{font-size:0.84em;color:#94a3b8;max-width:540px;line-height:1.4;}',
    '.eva-live-reply{font-size:0.98em;line-height:1.5;color:#f8fafc;font-weight:500;max-width:580px;}',
    '.eva-live-cam-wrap{position:fixed;top:max(14px,env(safe-area-inset-top));right:14px;z-index:12010;width:164px;aspect-ratio:4/3;border-radius:14px;overflow:hidden;border:1px solid rgba(0,212,255,0.4);background:#000;box-shadow:0 12px 30px rgba(0,0,0,0.65);display:none;}',
    '.eva-live-cam-wrap.visible{display:block;}',
    '#evaLiveCamVideo{width:100%;height:100%;object-fit:cover;display:block;}',
    '.eva-live-cam-flip{position:absolute;bottom:6px;right:6px;width:28px;height:28px;border-radius:50%;border:1px solid rgba(255,255,255,0.22);background:rgba(10,12,18,0.72);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;}',
    '.eva-live-cam-bar{display:none;align-items:center;gap:6px;padding:4px 8px;border-radius:999px;background:rgba(18,19,25,0.92);border:1px solid rgba(0,212,255,0.28);max-width:min(100%,460px);}',
    '.eva-live-cam-bar.visible{display:inline-flex;}',
    '.eva-live-cam-select{background:#12131a;color:#e5e7eb;border:1px solid rgba(255,255,255,0.12);border-radius:999px;padding:4px 10px;font-size:0.75em;max-width:240px;outline:none;cursor:pointer;}',
    '.eva-live-bottom{position:relative;z-index:2;width:min(100%,600px);display:flex;flex-direction:column;gap:10px;align-items:center;flex-shrink:0;}',
    '.eva-live-quickform{width:min(100%,520px);display:flex;align-items:center;gap:8px;background:rgba(20,21,28,0.92);border:1px solid rgba(255,255,255,0.1);border-radius:999px;padding:5px 6px 5px 16px;box-shadow:0 8px 24px rgba(0,0,0,0.4);}',
    '.eva-live-quickform:focus-within{border-color:rgba(0,212,255,0.45);}',
    '.eva-live-quickform input{flex:1;min-width:0;background:transparent;border:none;outline:none;color:#f4f4f8;font-size:16px;}',
    '.eva-live-quickform button{width:34px;height:34px;border-radius:50%;border:none;background:rgba(0,212,255,0.18);color:#38bdf8;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;}',
    '.eva-live-controls{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:5px;border-radius:999px;background:rgba(18,19,25,0.94);border:1px solid rgba(255,255,255,0.09);box-shadow:0 10px 28px rgba(0,0,0,0.45);flex-wrap:wrap;max-width:100%;}',
    '.eva-live-btn{height:38px;padding:0 13px;border-radius:999px;border:1px solid transparent;background:rgba(255,255,255,0.05);color:#e5e7eb;font-size:0.78em;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap;-webkit-tap-highlight-color:transparent;}',
    '.eva-live-btn.active{border-color:rgba(0,212,255,0.45);color:#67e8f9;background:rgba(0,212,255,0.14);}',
    '.eva-live-btn.muted{border-color:rgba(239,68,68,0.4);color:#fca5a5;background:rgba(239,68,68,0.13);}',
    '.eva-live-btn.danger{border-color:rgba(239,68,68,0.32);background:rgba(239,68,68,0.13);color:#fecaca;}',
    '@media(max-width:600px){.eva-live-stage{gap:10px;}.eva-live-core-wrap{width:200px;height:200px;}.eva-live-orb{width:104px;height:104px;padding:15px;}.eva-live-logo-img{max-width:68px;}.eva-live-transcript{height:84px;font-size:0.92em;}.eva-live-btn{padding:0 10px;height:35px;font-size:0.72em;}.eva-live-cam-wrap{width:112px;top:max(10px,env(safe-area-inset-top));right:10px;}}',
    '@media(max-height:580px){.eva-live-core-wrap{width:136px;height:136px;}.eva-live-orb{width:76px;height:76px;padding:12px;}.eva-live-wave{display:none;}.eva-live-transcript{height:58px;}}'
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
      '<div class="eva-live-cam-wrap" id="evaLiveCamWrap">' +
        '<video id="evaLiveCamVideo" autoplay playsinline muted></video>' +
        '<button type="button" class="eva-live-cam-flip" id="evaLiveCamFlipBtn" title="Changer de caméra" aria-label="Changer de caméra">' + SVG_FLIP + '</button>' +
      '</div>' +
      '<div class="eva-live-stage" style="padding-top:14px;">' +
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
          '<div class="eva-live-user" id="evaLiveUserText">Parlez naturellement à E.V.A...</div>' +
          '<div class="eva-live-reply" id="evaLiveReplyText"></div>' +
        '</div>' +
      '</div>' +
      '<div class="eva-live-bottom">' +
        '<div class="eva-live-cam-bar" id="evaLiveCamBar">' +
          '<span style="font-size:0.72em;color:#67e8f9;font-weight:600;padding-left:4px;">Caméra :</span>' +
          '<select id="evaLiveCamSelect" class="eva-live-cam-select" aria-label="Sélectionner une caméra"></select>' +
        '</div>' +
        '<form class="eva-live-quickform" id="evaLiveQuickForm">' +
          '<input type="text" id="evaLiveInput" placeholder="Écrire à E.V.A en direct..." autocomplete="off">' +
          '<button type="submit" aria-label="Envoyer">' + SVG_SEND + '</button>' +
        '</form>' +
        '<div class="eva-live-controls">' +
          '<button type="button" class="eva-live-btn" id="evaLiveMuteBtn">' + SVG_MIC + '<span>Micro actif</span></button>' +
          '<button type="button" class="eva-live-btn" id="evaLiveCamBtn">' + SVG_CAM_OFF + '<span>Caméra</span></button>' +
          '<button type="button" class="eva-live-btn" id="evaLiveSkipBtn">' + SVG_SKIP + '<span>Interrompre</span></button>' +
          '<button type="button" class="eva-live-btn danger" id="evaLiveEndBtn">' + SVG_CLOSE + '<span>Quitter</span></button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(ov);

    ov.querySelector('#evaLiveEndBtn').onclick = closeLiveMode;

    // Bouton Micro coupé : coupe UNIQUEMENT l'envoi micro sans jamais couper EVA qui parle !
    ov.querySelector('#evaLiveMuteBtn').onclick = function() {
      _muteMic = !_muteMic;
      this.classList.toggle('muted', _muteMic);
      this.innerHTML = (_muteMic ? SVG_MIC_OFF : SVG_MIC) + '<span>' + (_muteMic ? 'Micro coupé' : 'Micro actif') + '</span>';
      if (!_geminiQueuedSources.length) {
        _setLiveState(_muteMic ? 'muted' : 'listening');
      }
    };

    ov.querySelector('#evaLiveCamBtn').onclick = function() {
      _toggleLiveCamera();
    };

    ov.querySelector('#evaLiveCamFlipBtn').onclick = function() {
      _cycleOrFlipCamera();
    };

    var camSel = ov.querySelector('#evaLiveCamSelect');
    if (camSel) {
      camSel.onchange = function() {
        var val = String(this.value || '');
        if (val.indexOf('facing:') === 0) {
          _camDeviceId = '';
          _camFacing = val.slice(7) === 'user' ? 'user' : 'environment';
        } else if (val.indexOf('dev:') === 0) {
          _camDeviceId = val.slice(4);
        }
        if (_camOn) {
          _stopLiveCamera(true);
          _startLiveCamera();
        }
      };
    }

    // Bouton Interrompre : coupe immédiatement la parole en cours d'E.V.A
    ov.querySelector('#evaLiveSkipBtn').onclick = function() {
      _flushGeminiAudioQueue();
      _setLiveState(_muteMic ? 'muted' : 'listening', _muteMic ? undefined : 'À vous...', '');
    };

    ov.querySelector('#evaLiveQuickForm').onsubmit = function(ev) {
      ev.preventDefault();
      var inp = document.getElementById('evaLiveInput');
      var val = inp ? inp.value.trim() : '';
      if (!val) return;
      inp.value = '';
      if (_geminiWs && _geminiWs.readyState === 1 && _geminiReady) {
        _flushGeminiAudioQueue();
        _turnUserTxt = val;
        _turnEvaTxt = '';
        _turnEvaPartTxt = '';
        _hasOutputTranscript = false;
        _setLiveState('thinking', val, '');
        _geminiWs.send(JSON.stringify({
          clientContent: { turns: [{ role: 'user', parts: [{ text: val }] }], turnComplete: true }
        }));
      }
    };
    return ov;
  }

  function _setLiveState(st, userTxt, replyTxt) {
    var ov = document.getElementById('evaLiveOverlay');
    if (ov && st) ov.setAttribute('data-state', st);
    var ut = document.getElementById('evaLiveUserText');
    if (ut && userTxt !== undefined) ut.textContent = userTxt;
    var rt = document.getElementById('evaLiveReplyText');
    if (rt && replyTxt !== undefined) rt.textContent = replyTxt;
  }

  async function _refreshCameraOptions(activeDeviceId) {
    var sel = document.getElementById('evaLiveCamSelect');
    if (!sel) return;
    var isTouchMobile = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(navigator.userAgent || '') || (navigator.maxTouchPoints > 1 && !(w.eva));
    try {
      if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
        var all = await navigator.mediaDevices.enumerateDevices();
        _videoDevices = all.filter(function(d) { return d && d.kind === 'videoinput'; });
      }
    } catch (_) { _videoDevices = []; }

    var opts = [];
    if (isTouchMobile || !_videoDevices.length) {
      opts.push('<option value="facing:environment"' + (!_camDeviceId && _camFacing === 'environment' ? ' selected' : '') + '>Caméra arrière</option>');
      opts.push('<option value="facing:user"' + (!_camDeviceId && _camFacing === 'user' ? ' selected' : '') + '>Caméra avant</option>');
    }
    _videoDevices.forEach(function(d, idx) {
      var label = (d.label && d.label.trim()) ? d.label.trim() : ('Caméra ' + (idx + 1));
      var selected = (_camDeviceId && _camDeviceId === d.deviceId) || (!isTouchMobile && !_camDeviceId && activeDeviceId && activeDeviceId === d.deviceId);
      opts.push('<option value="dev:' + String(d.deviceId).replace(/"/g, '&quot;') + '"' + (selected ? ' selected' : '') + '>' + label.replace(/</g, '&lt;') + '</option>');
    });
    sel.innerHTML = opts.join('');
    var bar = document.getElementById('evaLiveCamBar');
    if (bar) bar.classList.toggle('visible', !!_camOn);
  }

  function _cycleOrFlipCamera() {
    var isTouchMobile = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(navigator.userAgent || '') || (navigator.maxTouchPoints > 1 && !(w.eva));
    if (!isTouchMobile && _videoDevices.length > 1) {
      var curTrack = _camStream && _camStream.getVideoTracks ? _camStream.getVideoTracks()[0] : null;
      var curId = _camDeviceId || (curTrack && curTrack.getSettings ? curTrack.getSettings().deviceId : '') || '';
      var idx = _videoDevices.findIndex(function(d) { return d.deviceId === curId; });
      var next = _videoDevices[(idx + 1) % _videoDevices.length];
      _camDeviceId = next ? next.deviceId : '';
    } else {
      _camDeviceId = '';
      _camFacing = (_camFacing === 'environment') ? 'user' : 'environment';
    }
    if (_camOn) {
      _stopLiveCamera(true);
      _startLiveCamera();
    }
  }

  /* ── Caméra temps réel (1 fps JPEG vers Gemini Live) ── */
  async function _startLiveCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (w.toast) w.toast('Caméra non supportée sur ce navigateur.', 'error');
      return;
    }
    try {
      var vConstraint = _camDeviceId
        ? { deviceId: { exact: _camDeviceId }, width: { ideal: 640 }, height: { ideal: 480 } }
        : { facingMode: _camFacing, width: { ideal: 640 }, height: { ideal: 480 } };
      try {
        _camStream = await navigator.mediaDevices.getUserMedia({ video: vConstraint });
      } catch (_) {
        _camStream = _camDeviceId
          ? await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: _camDeviceId } } }).catch(function() { return navigator.mediaDevices.getUserMedia({ video: true }); })
          : await navigator.mediaDevices.getUserMedia({ video: true });
      }
      _camOn = true;
      var activeTrack = _camStream && _camStream.getVideoTracks ? _camStream.getVideoTracks()[0] : null;
      var activeDevId = (activeTrack && activeTrack.getSettings && activeTrack.getSettings().deviceId) || _camDeviceId || '';
      await _refreshCameraOptions(activeDevId);

      var wrap = document.getElementById('evaLiveCamWrap');
      var vid = document.getElementById('evaLiveCamVideo');
      var btn = document.getElementById('evaLiveCamBtn');
      var bar = document.getElementById('evaLiveCamBar');
      if (vid) { vid.srcObject = _camStream; try { await vid.play(); } catch(_) {} }
      if (wrap) wrap.classList.add('visible');
      if (bar) bar.classList.add('visible');
      if (btn) { btn.classList.add('active'); btn.innerHTML = SVG_CAM + '<span>Caméra ON</span>'; }

      if (!_camCanvas) _camCanvas = document.createElement('canvas');
      if (_camTimer) clearInterval(_camTimer);
      _camTimer = setInterval(function() {
        if (!_active || !_camOn || !_geminiWs || !_geminiReady || _geminiWs.readyState !== 1) return;
        var v = document.getElementById('evaLiveCamVideo');
        if (!v || !v.videoWidth || !v.videoHeight) return;
        var scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
        _camCanvas.width = Math.max(160, Math.round(v.videoWidth * scale));
        _camCanvas.height = Math.max(120, Math.round(v.videoHeight * scale));
        var g = _camCanvas.getContext('2d');
        if (!g) return;
        g.drawImage(v, 0, 0, _camCanvas.width, _camCanvas.height);
        var dataUrl = _camCanvas.toDataURL('image/jpeg', 0.65);
        var b64 = dataUrl.split(',')[1];
        if (!b64) return;
        try {
          _geminiWs.send(JSON.stringify({
            realtimeInput: { mediaChunks: [{ mimeType: 'image/jpeg', data: b64 }] }
          }));
        } catch(_) {}
      }, 1000);
    } catch (e) {
      _camOn = false;
      if (w.toast) w.toast('Impossible d\'activer la caméra : ' + (e.message || e), 'error');
    }
  }

  function _stopLiveCamera(keepBar) {
    _camOn = false;
    if (_camTimer) { clearInterval(_camTimer); _camTimer = null; }
    if (_camStream) {
      try { _camStream.getTracks().forEach(function(tr) { tr.stop(); }); } catch(_) {}
      _camStream = null;
    }
    var wrap = document.getElementById('evaLiveCamWrap');
    var vid = document.getElementById('evaLiveCamVideo');
    var btn = document.getElementById('evaLiveCamBtn');
    var bar = document.getElementById('evaLiveCamBar');
    if (vid) vid.srcObject = null;
    if (wrap) wrap.classList.remove('visible');
    if (bar && !keepBar) bar.classList.remove('visible');
    if (btn) { btn.classList.remove('active'); btn.innerHTML = SVG_CAM_OFF + '<span>Caméra</span>'; }
  }

  function _toggleLiveCamera() {
    if (_camOn) _stopLiveCamera();
    else _startLiveCamera();
  }

  /* ── Visualiseur orb neural + barres ── */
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
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;
      _micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }
      });
      var Ctx = w.AudioContext || w.webkitAudioContext;
      if (!Ctx) return false;
      _audioCtx = new Ctx();
      var src = _audioCtx.createMediaStreamSource(_micStream);
      _analyser = _audioCtx.createAnalyser();
      _analyser.fftSize = 64;
      src.connect(_analyser);
      return true;
    } catch (_) { return false; }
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

  function _getLiveClockInfo() {
    var now = new Date();
    var offMin = -now.getTimezoneOffset();
    var sign = offMin >= 0 ? '+' : '-';
    var absMin = Math.abs(offMin);
    var oh = Math.floor(absMin / 60);
    var om = absMin % 60;
    var offsetStr = 'UTC' + sign + oh + (om ? (':' + String(om).padStart(2, '0')) : '');
    var tz = 'Europe/Paris';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz; } catch(_) {}
    var isoDate = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    return {
      isoDate: isoDate,
      frDate: now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
      hhmm: String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'),
      timeZone: tz,
      offsetStr: offsetStr
    };
  }

  /* ── Prompt système allégé & discipliné pour Gemini Live ── */
  function _buildLiveEvaSystemPrompt() {
    var S = w.S || {};
    var p = S.profile || {};
    var nick = (p.nickname || p.displayName || '').split(' ')[0] || '';
    var clk = _getLiveClockInfo();
    var enabledSvcs = [];
    if (w.EVAConnectors && typeof w.EVAConnectors.loadState === 'function') {
      try {
        var st = w.EVAConnectors.loadState();
        if (st.calendar && st.calendar.mode !== 'off') enabledSvcs.push('Google Agenda');
        if (st.gmail && st.gmail.mode !== 'off') enabledSvcs.push('Gmail');
        if (st.gdrive && st.gdrive.mode !== 'off') enabledSvcs.push('Google Drive');
      } catch(_) {}
    }
    if (Array.isArray(S.cwDevices) && S.cwDevices.some(function(d) { return d && d.online; })) {
      enabledSvcs.push('PC CloudWorks en ligne');
    }

    var parts = [
      'Tu es E.V.A (Evolutionary Virtual Assistant), créée par Enzo (Astral Technologie). Tu es EVA, jamais Gemini ou une autre IA.',
      nick ? ('Tu échanges à l\'oral en direct avec ' + nick + '.') : 'Tu échanges à l\'oral en direct avec ton utilisateur.',
      p.bio ? ('Note profil : ' + String(p.bio).slice(0, 180)) : '',
      'Horloge locale utilisateur au démarrage : ' + clk.frDate + ', ' + clk.hhmm + ' (date ISO : ' + clk.isoDate + ', fuseau : ' + clk.timeZone + ' ' + clk.offsetStr + ').',
      enabledSvcs.length ? ('Services connectés disponibles sur demande : ' + enabledSvcs.join(', ') + '.') : ''
    ];

    parts.push(
      '[RÈGLES STRICTES DU MODE LIVE]\n' +
      '1. RÉPONDS UNIQUEMENT À CE QUE L\'UTILISATEUR DEMANDE : ne mentionne JAMAIS spontanément ses souvenirs, fichiers PDF, e-mails, rendez-vous ou la météo s\'il ne t\'en parle pas.\n' +
      '2. OUTILS À LA DEMANDE EXCLUSIVEMENT : n\'appelle un outil (search_memory, query_workspace, create_note, create_calendar_event, execute_pc_task, search_web, remember_fact) QUE si l\'utilisateur le demande explicitement.\n' +
      '3. HEURE & DATE EXACTES : si l\'utilisateur te demande l\'heure, la date ou conteste l\'heure, appelle OBLIGATOIREMENT l\'outil get_current_datetime pour lire l\'heure locale exacte (' + clk.timeZone + ').\n' +
      '4. CAMÉRA : tu n\'as AUCUN pouvoir ni bouton pour activer ou couper la caméra. Ne propose JAMAIS d\'allumer ou d\'éteindre la caméra ; commente simplement ce que tu vois uniquement si l\'utilisateur le demande.\n' +
      '5. BRUIT / AUDIO FLOU : si le micro capte un bruit ambiant ou une phrase inaudible/incomplète, demande poliment de répéter sans inventer ni lancer d\'outil.\n' +
      '6. STYLE ORAL : 1 à 3 phrases naturelles en français clair, zéro markdown, zéro astérisque.'
    );
    return parts.filter(Boolean).join('\n\n');
  }

  /* ── Déclaration des outils natifs pour Gemini Live BidiGenerateContent ── */
  var _LIVE_TOOLS = [{
    functionDeclarations: [
      {
        name: 'get_current_datetime',
        description: 'Retourne la date locale actuelle, l\'heure exacte HH:MM et le fuseau horaire réel de l\'utilisateur. À appeler dès qu\'on demande l\'heure ou la date.',
        parameters: { type: 'OBJECT', properties: {} }
      },
      {
        name: 'execute_pc_task',
        description: 'Exécute une tâche ou commande sur le PC connecté via CloudWorks (ouvrir application, lancer un site, créer/modifier des fichiers, prendre une capture d\'écran, automatiser).',
        parameters: {
          type: 'OBJECT',
          properties: {
            prompt: { type: 'STRING', description: 'Instruction précise à exécuter sur le PC Windows' },
            deviceName: { type: 'STRING', description: 'Nom du PC cible optionnel si plusieurs sont connectés' }
          },
          required: ['prompt']
        }
      },
      {
        name: 'search_memory',
        description: 'Recherche un souvenir, fait personnel, proche ou projet enregistré dans le cerveau évolutif d\'E.V.A.',
        parameters: {
          type: 'OBJECT',
          properties: {
            query: { type: 'STRING', description: 'Mot-clé, prénom ou sujet à retrouver' }
          },
          required: ['query']
        }
      },
      {
        name: 'remember_fact',
        description: 'Enregistre une information personnelle durable sur l\'utilisateur ou son entourage dans la mémoire évolutive d\'E.V.A.',
        parameters: {
          type: 'OBJECT',
          properties: {
            entity: { type: 'STRING', description: 'Nom ou sujet de l\'entité (ex: Marie, Projet X)' },
            details: { type: 'STRING', description: 'Fait durable à mémoriser' },
            relation: { type: 'STRING', description: 'Lien court avec l\'utilisateur (1 à 3 mots, ex: habite à, travaille sur)' }
          },
          required: ['entity', 'details']
        }
      },
      {
        name: 'create_note',
        description: 'Crée et sauvegarde une note dans l\'espace Notes d\'E.V.A.',
        parameters: {
          type: 'OBJECT',
          properties: {
            title: { type: 'STRING', description: 'Titre court de la note' },
            body: { type: 'STRING', description: 'Contenu complet de la note' }
          },
          required: ['title', 'body']
        }
      },
      {
        name: 'create_calendar_event',
        description: 'Ajoute un événement dans l\'agenda (Google Calendar si connecté ou agenda interne E.V.A).',
        parameters: {
          type: 'OBJECT',
          properties: {
            title: { type: 'STRING', description: 'Titre du rendez-vous ou événement' },
            date: { type: 'STRING', description: 'Date au format YYYY-MM-DD' },
            time: { type: 'STRING', description: 'Heure au format HH:MM (ex: 14:30)' }
          },
          required: ['title', 'date']
        }
      },
      {
        name: 'query_workspace',
        description: 'Consulte les événements Agenda, emails Gmail ou fichiers Google Drive connectés de l\'utilisateur.',
        parameters: {
          type: 'OBJECT',
          properties: {
            service: { type: 'STRING', description: 'Service à interroger : agenda, gmail ou drive' },
            query: { type: 'STRING', description: 'Terme de recherche ou plage (ex: aujourd\'hui, facture)' }
          },
          required: ['service']
        }
      },
      {
        name: 'search_web',
        description: 'Effectue une recherche Internet en temps réel pour obtenir des actualités, informations récentes ou vérifications.',
        parameters: {
          type: 'OBJECT',
          properties: {
            query: { type: 'STRING', description: 'Requête de recherche web précise' }
          },
          required: ['query']
        }
      }
    ]
  }];

  async function _executeLiveToolCall(call) {
    var name = call && call.name;
    var args = (call && call.args) || {};
    var S = w.S || {};
    try {
      if (name === 'get_current_datetime') {
        var clkNow = _getLiveClockInfo();
        return {
          ok: true,
          localDate: clkNow.frDate,
          localTime: clkNow.hhmm,
          isoDate: clkNow.isoDate,
          timeZone: clkNow.timeZone,
          utcOffset: clkNow.offsetStr
        };
      }
      if (name === 'execute_pc_task') {
        var dev = null;
        var devices = Array.isArray(S.cwDevices) ? S.cwDevices : [];
        if (args.deviceName) {
          var qn = String(args.deviceName).toLowerCase();
          dev = devices.find(function(d) { return (d.deviceName || '').toLowerCase().includes(qn) && d.online; });
        }
        if (!dev) dev = devices.find(function(d) { return d.online; }) || devices[0];
        if (!dev) return { ok: false, message: 'Aucun PC CloudWorks enregistré sur ce compte.' };
        if (w.CWBus && typeof w.CWBus.submit === 'function') {
          var tid = await w.CWBus.submit('agentic_task', { prompt: String(args.prompt || '') }, { deviceId: dev.deviceId || dev.id });
          if (typeof w.appendCloudWorksTracker === 'function') w.appendCloudWorksTracker(tid, String(args.prompt || 'Tâche PC'));
          return { ok: true, message: 'Tâche envoyée sur ' + (dev.deviceName || 'le PC') + ' (ID ' + tid + ').', taskId: tid };
        }
        if (typeof w.executeEvaAction === 'function') {
          await w.executeEvaAction({ type: 'agentic_task', prompt: String(args.prompt || ''), deviceId: dev.deviceId || dev.id });
          return { ok: true, message: 'Tâche PC lancée via CloudWorks.' };
        }
        return { ok: false, message: 'Module CloudWorks non prêt.' };
      }

      if (name === 'search_memory') {
        var mem = S.evaMemory || {};
        var q = String(args.query || '').toLowerCase().trim();
        var hits = (mem.nodes || []).filter(function(n) {
          return (n.label || '').toLowerCase().includes(q) || (n.details || '').toLowerCase().includes(q);
        });
        return {
          ok: true,
          matches: hits.slice(0, 10).map(function(n) { return { label: n.label || n.id, details: n.details || '' }; }),
          totalNodes: (mem.nodes || []).length
        };
      }

      if (name === 'remember_fact') {
        var ent = String(args.entity || '').trim();
        var det = String(args.details || '').trim();
        if (!ent || !det) return { ok: false, error: 'Entité ou détail manquant.' };
        if (!S.evaMemory) S.evaMemory = { nodes: [{ id: 'utilisateur', label: 'Utilisateur', type: 'person', group: 1 }], links: [] };
        var id = ent.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || ('ent_' + Date.now());
        var existing = (S.evaMemory.nodes || []).find(function(n) { return n.id === id || (n.label || '').toLowerCase() === ent.toLowerCase(); });
        if (existing) {
          existing.details = existing.details ? (existing.details + ' | ' + det) : det;
        } else {
          S.evaMemory.nodes.push({ id: id, label: ent, type: 'concept', details: det, group: 2 });
          if (args.relation) {
            S.evaMemory.links.push({ source: 'utilisateur', target: id, label: String(args.relation).slice(0, 24) });
          }
        }
        if (w.db && S.user) {
          var memPayload = {
            nodes: S.evaMemory.nodes,
            links: S.evaMemory.links,
            lastUpdated: new Date().toISOString(),
            version: ((S.evaMemory && S.evaMemory.version) || 0) + 1
          };
          S.evaMemory = memPayload;
          if (S.profile) S.profile.evaMemory = memPayload;
          await w.db.collection('users').doc(S.user.uid).set({ evaMemory: memPayload }, { merge: true });
        }
        return { ok: true, saved: ent + ' : ' + det };
      }

      if (name === 'create_note') {
        if (!w.db || !S.user) return { ok: false, error: 'Non connecté' };
        await w.db.collection('users').doc(S.user.uid).collection('notes').add({
          title: args.title || 'Note vocale',
          body: args.body || '',
          tag: 'Gemini Live',
          createdAt: typeof w.timestamp === 'function' ? w.timestamp() : Date.now(),
          updatedAt: typeof w.timestamp === 'function' ? w.timestamp() : Date.now()
        });
        return { ok: true, title: args.title };
      }

      if (name === 'create_calendar_event') {
        if (w.EVAConnectors && typeof w.EVAConnectors.runActionStructured === 'function') {
          try {
            var gRes = await w.EVAConnectors.runActionStructured({
              type: 'gws_calendar', op: 'create', title: args.title, date: args.date, time: args.time || '09:00'
            });
            if (gRes && !gRes.authMissing && !gRes.disabled) return { ok: true, result: gRes };
          } catch(_) {}
        }
        if (w.db && S.user) {
          await w.db.collection('users').doc(S.user.uid).collection('events').add({
            title: args.title || 'Événement',
            date: args.date || _getLiveClockInfo().isoDate,
            time: args.time || '',
            description: 'Ajouté en Mode Live',
            createdAt: typeof w.timestamp === 'function' ? w.timestamp() : Date.now()
          });
          return { ok: true, message: 'Événement ajouté dans votre agenda E.V.A.' };
        }
        return { ok: false, error: 'Agenda indisponible' };
      }

      if (name === 'query_workspace') {
        if (!w.EVAConnectors || typeof w.EVAConnectors.runActionStructured !== 'function') {
          return { ok: false, message: 'Connecteurs Workspace non chargés.' };
        }
        var svc = String(args.service || 'agenda').toLowerCase();
        var act = svc === 'gmail' || svc === 'mail'
          ? { type: 'gws_gmail', op: args.query ? 'search' : 'list', query: args.query || '' }
          : svc === 'drive'
            ? { type: 'gdrive_query', op: 'search', query: args.query || '' }
            : { type: 'gws_calendar', op: 'list', query: args.query || '' };
        var r = await w.EVAConnectors.runActionStructured(act);
        return r || { ok: true, items: [] };
      }

      if (name === 'search_web') {
        if (w.EVAWebSearch && typeof w.EVAWebSearch.search === 'function') {
          var webData = await w.EVAWebSearch.search(String(args.query || ''));
          return { ok: true, results: String(webData || 'Aucun résultat trouvé.').slice(0, 3500) };
        }
        return { ok: false, message: 'Recherche web indisponible.' };
      }

      return { ok: false, error: 'Outil inconnu : ' + name };
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err) };
    }
  }

  /* ── Sauvegarde automatique dans l'onglet Vocal avec tag Gemini Live ── */
  async function _saveLiveExchange(userText, evaText) {
    var uTxt = String(userText || '').trim();
    var eTxt = String(evaText || '').trim();
    if (!uTxt && !eTxt) return;
    if (!uTxt) uTxt = '[Audio Live]';
    if (!eTxt) return;
    var S = w.S || {};
    try {
      // S'assurer qu'on reste dans notre conversation vocale dédiée
      if (_liveConvId && S.convId !== _liveConvId) S.convId = _liveConvId;
      if (typeof w.saveConvMsg === 'function') {
        await w.saveConvMsg(uTxt, eTxt);
      }
      if (S.convId) {
        _liveConvId = S.convId;
        var patch = {
          type: 'voice',
          isVoiceSession: true,
          liveEngine: 'gemini-live',
          liveBadge: 'Gemini Live'
        };
        if (w.db && S.user) {
          await w.db.collection('users').doc(S.user.uid).collection('conversations').doc(S.convId)
            .set(patch, { merge: true }).catch(function() {});
        }
        if (Array.isArray(S.convs)) {
          var item = S.convs.find(function(x) { return x.id === S.convId; });
          if (item) Object.assign(item, patch);
        }
        if (typeof w.renderConvs === 'function') w.renderConvs();
      }
    } catch (e) {
      console.warn('[GeminiLive] Erreur sauvegarde session vocale:', e);
    }
  }

  /* ── Playback Audio 24kHz PCM ── */
  function _flushGeminiAudioQueue() {
    while (_geminiQueuedSources.length) {
      var s = _geminiQueuedSources.pop();
      try { s.stop(); } catch(_) {}
    }
    if (_geminiPlayCtx) {
      _geminiPlayTime = _geminiPlayCtx.currentTime;
    }
  }

  function _playGeminiPcm24k(b64) {
    try {
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var int16 = new Int16Array(bytes.buffer);
      if (!int16.length) return;
      var Ctx = w.AudioContext || w.webkitAudioContext;
      if (!Ctx) return;
      if (!_geminiPlayCtx || _geminiPlayCtx.state === 'closed') {
        _geminiPlayCtx = new Ctx({ sampleRate: 24000 });
        _geminiPlayTime = _geminiPlayCtx.currentTime;
      }
      if (_geminiPlayCtx.state === 'suspended') _geminiPlayCtx.resume().catch(function(){});
      var float32 = new Float32Array(int16.length);
      for (var j = 0; j < int16.length; j++) float32[j] = int16[j] / 32768;
      var buf = _geminiPlayCtx.createBuffer(1, float32.length, 24000);
      buf.getChannelData(0).set(float32);
      var src = _geminiPlayCtx.createBufferSource();
      src.buffer = buf;
      src.connect(_geminiPlayCtx.destination);
      var startAt = Math.max(_geminiPlayCtx.currentTime + 0.02, _geminiPlayTime);
      src.start(startAt);
      _geminiPlayTime = startAt + buf.duration;
      _geminiQueuedSources.push(src);
      _setLiveState('speaking');
      src.onended = function() {
        var idx = _geminiQueuedSources.indexOf(src);
        if (idx !== -1) _geminiQueuedSources.splice(idx, 1);
        if (!_geminiQueuedSources.length && _active) {
          _setLiveState(_muteMic ? 'muted' : 'listening');
        }
      };
    } catch(e) { console.warn('[GeminiLive] playback err:', e); }
  }

  function _arrayBufToBase64(buf) {
    var bytes = new Uint8Array(buf);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function _closeGeminiLiveWs() {
    _geminiReady = false;
    if (_geminiMicProc) {
      try { _geminiMicProc.disconnect(); } catch(_) {}
      _geminiMicProc = null;
    }
    _flushGeminiAudioQueue();
    if (_geminiPlayCtx) {
      try { _geminiPlayCtx.close(); } catch(_) {}
      _geminiPlayCtx = null;
    }
    if (_geminiWs) {
      try { _geminiWs.onclose = null; _geminiWs.onerror = null; _geminiWs.close(); } catch(_) {}
      _geminiWs = null;
    }
  }

  function _startGeminiLiveSession() {
    var cfg = (w.S && w.S.config) || {};
    var key = (cfg.geminiApiKey || '').trim();
    if (!key) {
      if (w.toast) w.toast('Clé API Google Gemini requise pour le Mode Live.', 'warning');
      closeLiveMode();
      return;
    }
    if (_geminiModelIdx >= _geminiModels.length) _geminiModelIdx = 0;
    var modelName = _geminiModels[_geminiModelIdx];
    _geminiReady = false;
    _turnUserTxt = '';
    _turnEvaTxt = '';
    _turnEvaPartTxt = '';
    _hasOutputTranscript = false;
    _bargeFrames = 0;
    _setLiveState('thinking', 'Connexion à E.V.A Live...', '');

    try {
      var url = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=' + encodeURIComponent(key);
      var ws = new WebSocket(url);
      _geminiWs = ws;
      var setupAcked = false;

      ws.onopen = function() {
        if (!_active || _geminiWs !== ws) return;
        ws.send(JSON.stringify({
          setup: {
            model: modelName,
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: cfg.geminiTtsVoice || 'Aoede' } } }
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: _LIVE_TOOLS,
            systemInstruction: {
              parts: [{ text: _buildLiveEvaSystemPrompt() }]
            }
          }
        }));
      };

      ws.onmessage = async function(evt) {
        if (!_active || _geminiWs !== ws) return;
        try {
          var txt = (typeof evt.data === 'string') ? evt.data : await evt.data.text();
          var msg = JSON.parse(txt);

          if (msg.setupComplete !== undefined) {
            setupAcked = true;
            _geminiReady = true;
            _setLiveState(_muteMic ? 'muted' : 'listening', 'Parlez naturellement à E.V.A...', '');

            // Démarrer flux micro 16kHz PCM vers Gemini Live
            if (_micStream && _audioCtx) {
              try {
                var src = _audioCtx.createMediaStreamSource(_micStream);
                var proc = _audioCtx.createScriptProcessor(4096, 1, 1);
                var inRate = _audioCtx.sampleRate || 48000;
                proc.onaudioprocess = function(e) {
                  if (!_active || !_geminiReady || _muteMic || ws.readyState !== 1) return;
                  var input = e.inputBuffer.getChannelData(0);

                  // Barge-in vocal : interrompre l'audio sortant si l'utilisateur parle clairement (RMS soutenu)
                  if (_geminiQueuedSources.length > 0) {
                    var sumSq = 0;
                    for (var sIdx = 0; sIdx < input.length; sIdx += 4) sumSq += input[sIdx] * input[sIdx];
                    var rms = Math.sqrt(sumSq / (Math.ceil(input.length / 4) || 1));
                    if (rms > 0.065) {
                      _bargeFrames++;
                      if (_bargeFrames >= 3) {
                        _bargeFrames = 0;
                        _flushGeminiAudioQueue();
                        _setLiveState('listening');
                      }
                    } else {
                      _bargeFrames = 0;
                    }
                  } else {
                    _bargeFrames = 0;
                  }

                  var ratio = inRate / 16000;
                  var outLen = Math.max(1, Math.floor(input.length / ratio));
                  var pcm16 = new Int16Array(outLen);
                  for (var k = 0; k < outLen; k++) {
                    var s = Math.max(-1, Math.min(1, input[Math.floor(k * ratio)] || 0));
                    pcm16[k] = s < 0 ? s * 32768 : s * 32767;
                  }
                  ws.send(JSON.stringify({
                    realtimeInput: {
                      mediaChunks: [{ mimeType: 'audio/pcm;rate=16000', data: _arrayBufToBase64(pcm16.buffer) }]
                    }
                  }));
                };
                src.connect(proc);
                proc.connect(_audioCtx.destination);
                _geminiMicProc = proc;
              } catch(_) {}
            }
            return;
          }

          // Exécution des outils natifs (CloudWorks, Cerveau, Notes, Agenda, Drive, Gmail, Web)
          if (msg.toolCall && Array.isArray(msg.toolCall.functionCalls)) {
            _setLiveState('thinking', undefined, 'Exécution de l\'action demandée...');
            var responses = [];
            for (var fi = 0; fi < msg.toolCall.functionCalls.length; fi++) {
              var call = msg.toolCall.functionCalls[fi];
              var toolOut = await _executeLiveToolCall(call);
              responses.push({
                id: call.id,
                name: call.name,
                response: { output: toolOut }
              });
            }
            if (ws.readyState === 1) {
              ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
            }
            return;
          }

          if (msg.serverContent) {
            if (msg.serverContent.interrupted) {
              _flushGeminiAudioQueue();
              _setLiveState(_muteMic ? 'muted' : 'listening');
            }
            if (msg.serverContent.inputTranscription && msg.serverContent.inputTranscription.text) {
              _turnUserTxt += msg.serverContent.inputTranscription.text;
              _setLiveState(undefined, _turnUserTxt.trim(), undefined);
            }
            if (msg.serverContent.outputTranscription && msg.serverContent.outputTranscription.text) {
              _hasOutputTranscript = true;
              _turnEvaTxt += msg.serverContent.outputTranscription.text;
              _setLiveState('speaking', undefined, _turnEvaTxt.trim());
            }
            var turn = msg.serverContent.modelTurn;
            if (turn && Array.isArray(turn.parts)) {
              turn.parts.forEach(function(part) {
                if (part.inlineData && part.inlineData.data && String(part.inlineData.mimeType || '').indexOf('audio/pcm') !== -1) {
                  _playGeminiPcm24k(part.inlineData.data);
                }
                if (part.text && !part.thought && !_hasOutputTranscript && !_isGeminiThoughtText(part.text)) {
                  _turnEvaPartTxt += (_turnEvaPartTxt ? ' ' : '') + part.text;
                  _setLiveState('speaking', undefined, _turnEvaPartTxt.trim());
                }
              });
            }
            if (msg.serverContent.turnComplete) {
              var finalReply = _turnEvaTxt.trim() || _turnEvaPartTxt.trim();
              if (_turnUserTxt.trim() || finalReply) {
                var saveU = _turnUserTxt.trim();
                _turnUserTxt = '';
                _turnEvaTxt = '';
                _turnEvaPartTxt = '';
                _hasOutputTranscript = false;
                _saveLiveExchange(saveU, finalReply);
              } else {
                _turnEvaPartTxt = '';
                _hasOutputTranscript = false;
              }
              if (!_geminiQueuedSources.length) {
                _setLiveState(_muteMic ? 'muted' : 'listening');
              }
            }
          }
        } catch(_) {}
      };

      ws.onerror = function() {
        if (!_active || _geminiWs !== ws) return;
        if (w.toast) w.toast('Connexion Gemini Live interrompue.', 'error');
        closeLiveMode();
      };

      ws.onclose = function(ev) {
        if (!_active || _geminiWs !== ws) return;
        if (!setupAcked && _geminiModelIdx + 1 < _geminiModels.length) {
          _geminiModelIdx++;
          _closeGeminiLiveWs();
          _startGeminiLiveSession();
          return;
        }
        if (w.toast) w.toast('Session Gemini Live terminée' + ((ev && ev.reason) ? ' (' + ev.reason + ')' : '.'), 'info');
        closeLiveMode();
      };
    } catch (e) {
      if (w.toast) w.toast('Erreur Gemini Live : ' + (e.message || e), 'error');
      closeLiveMode();
    }
  }

  async function openLiveMode() {
    var cfg = (w.S && w.S.config) || {};
    var prov = (w.getActiveProvider && w.getActiveProvider()) || cfg.aiProvider || '';
    if (prov !== 'gemini') {
      if (w.toast) w.toast('Le Mode Live fonctionne exclusivement avec Google Gemini.', 'warning');
      if (typeof w.openSettings === 'function') w.openSettings('ai');
      return;
    }
    if (!cfg.geminiApiKey || !cfg.geminiApiKey.trim()) {
      if (w.toast) w.toast('Ajoutez votre clé gratuite Google Gemini pour activer le Mode Live.', 'warning');
      if (typeof w.openSettings === 'function') w.openSettings('ai');
      return;
    }

    var ov = _ensureUI();
    _active = true;
    _muteMic = false;
    _geminiModelIdx = 0;
    _turnUserTxt = '';
    _turnEvaTxt = '';
    _turnEvaPartTxt = '';
    _hasOutputTranscript = false;
    _liveConvId = null;

    // Préparer une nouvelle session vocale si aucune conversation Gemini Live en cours
    if (w.S) {
      w.S.convId = null;
      w.S.messages = [];
    }

    ov.classList.add('open');
    var mb = document.getElementById('evaLiveMuteBtn');
    if (mb) { mb.classList.remove('muted'); mb.innerHTML = SVG_MIC + '<span>Micro actif</span>'; }
    var cb = document.getElementById('evaLiveCamBtn');
    if (cb) { cb.classList.remove('active'); cb.innerHTML = SVG_CAM_OFF + '<span>Caméra</span>'; }
    var cbar = document.getElementById('evaLiveCamBar');
    if (cbar) cbar.classList.remove('visible');

    _setLiveState('listening', 'Initialisation audio...', '');
    await _initMicAnalyser();
    _startAudioVisualizer();
    _startGeminiLiveSession();
  }

  function closeLiveMode() {
    if (!_active) return;
    _active = false;
    var finalReply = _turnEvaTxt.trim() || _turnEvaPartTxt.trim();
    if (_turnUserTxt.trim() || finalReply) {
      _saveLiveExchange(_turnUserTxt.trim(), finalReply);
    }
    _turnUserTxt = '';
    _turnEvaTxt = '';
    _turnEvaPartTxt = '';
    _hasOutputTranscript = false;
    _stopLiveCamera();
    _closeGeminiLiveWs();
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
