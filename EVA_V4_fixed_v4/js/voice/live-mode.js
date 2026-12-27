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
  var _micDeviceId = '';
  var _audioDevices = [];
  var _micError = '';
  var _pausedWakeWord = false;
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
    '.eva-live-tool-pill{display:inline-flex;align-items:center;gap:8px;padding:6px 14px;border-radius:999px;background:rgba(15,23,42,0.82);border:1px solid rgba(56,189,248,0.34);box-shadow:0 6px 22px rgba(0,0,0,0.45),0 0 18px rgba(56,189,248,0.14);font-size:0.78em;font-weight:600;color:#e0f2fe;opacity:0;transform:translateY(6px) scale(0.96);pointer-events:none;transition:opacity 0.22s ease,transform 0.22s ease,border-color 0.22s ease,box-shadow 0.22s ease;max-width:min(92vw,440px);backdrop-filter:blur(10px);}',
    '.eva-live-tool-pill.visible{opacity:1;transform:translateY(0) scale(1);}',
    '.eva-live-tool-pill[data-kind="brain"]{border-color:rgba(167,139,250,0.48);color:#ede9fe;box-shadow:0 6px 22px rgba(0,0,0,0.45),0 0 20px rgba(167,139,250,0.22);}',
    '.eva-live-tool-pill[data-kind="cloudworks"]{border-color:rgba(251,146,60,0.5);color:#ffedd5;box-shadow:0 6px 22px rgba(0,0,0,0.45),0 0 20px rgba(249,115,22,0.22);}',
    '.eva-live-tool-pill[data-kind="mail"]{border-color:rgba(56,189,248,0.5);color:#e0f2fe;}',
    '.eva-live-tool-pill[data-kind="calendar"]{border-color:rgba(52,211,153,0.5);color:#d1fae5;box-shadow:0 6px 22px rgba(0,0,0,0.45),0 0 20px rgba(16,185,129,0.2);}',
    '.eva-live-tool-pill[data-kind="weather"],.eva-live-tool-pill[data-kind="search"]{border-color:rgba(96,165,250,0.5);color:#dbeafe;}',
    '.eva-live-tool-dot{width:8px;height:8px;border-radius:50%;background:currentColor;box-shadow:0 0 10px currentColor;animation:evaLiveToolPulse 1s ease-in-out infinite;flex-shrink:0;}',
    '@keyframes evaLiveToolPulse{0%,100%{transform:scale(0.82);opacity:0.65;}50%{transform:scale(1.25);opacity:1;}}',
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
    '.eva-live-mic-bar{display:none;align-items:center;gap:6px;padding:4px 8px;border-radius:999px;background:rgba(18,19,25,0.92);border:1px solid rgba(56,189,248,0.28);max-width:min(100%,460px);}',
    '.eva-live-mic-bar.visible{display:inline-flex;}',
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
        '<div class="eva-live-tool-pill" id="evaLiveToolPill" data-kind="search" aria-live="polite">' +
          '<span class="eva-live-tool-dot"></span>' +
          '<span id="evaLiveToolText"></span>' +
        '</div>' +
        '<div id="evaLiveWeatherCard" class="eva-live-wx-pill" hidden></div>' +
        '<div class="eva-live-transcript">' +
          '<div class="eva-live-user" id="evaLiveUserText">Parlez naturellement à E.V.A...</div>' +
          '<div class="eva-live-reply" id="evaLiveReplyText"></div>' +
        '</div>' +
      '</div>' +
      '<div class="eva-live-bottom">' +
        '<div class="eva-live-mic-bar" id="evaLiveMicBar">' +
          '<span style="font-size:0.72em;color:#38bdf8;font-weight:600;padding-left:4px;">Micro :</span>' +
          '<select id="evaLiveMicSelect" class="eva-live-cam-select" aria-label="Sélectionner un microphone"></select>' +
        '</div>' +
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

    var micSel = ov.querySelector('#evaLiveMicSelect');
    if (micSel) {
      micSel.onchange = async function() {
        var val = String(this.value || '');
        _micDeviceId = val;
        _stopMicAnalyser();
        var micOk = await _initMicAnalyser(val);
        _startAudioVisualizer();
        var mb = document.getElementById('evaLiveMuteBtn');
        if (micOk) {
          _muteMic = false;
          if (mb) { mb.classList.remove('muted'); mb.innerHTML = SVG_MIC + '<span>Micro actif</span>'; }
          _setLiveState('listening', 'Microphone actif — parlez à E.V.A...', '');
          if (_geminiWs && _geminiWs.readyState === 1 && _geminiReady) {
            _attachLiveMicProcessor(_geminiWs);
          }
        } else if (_micError) {
          if (w.toast) w.toast(_micError, 'warning');
          if (mb) { mb.classList.add('muted'); mb.innerHTML = SVG_MIC_OFF + '<span>Micro indisponible</span>'; }
          _setLiveState('muted', _micError, '');
        }
      };
    }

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

  function _describeMicError(err) {
    var name = (err && err.name) || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Accès au microphone refusé (vérifiez les permissions du navigateur ou de Windows).';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'Aucun microphone détecté sur cet appareil (vérifiez le branchement / périphérique par défaut Windows).';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Microphone déjà utilisé par une autre application ou bloqué par le pilote audio.';
    }
    if (name === 'OverconstrainedError') {
      return 'Le microphone ne supporte pas la configuration audio demandée.';
    }
    if (typeof location !== 'undefined' && location.protocol === 'http:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      return 'Le microphone requiert une connexion sécurisée HTTPS.';
    }
    return 'Microphone inaccessible (' + (err && err.message ? err.message : (name || 'erreur audio')) + ').';
  }

  async function _refreshMicOptions(activeDeviceId) {
    var sel = document.getElementById('evaLiveMicSelect');
    var bar = document.getElementById('evaLiveMicBar');
    if (!sel) return;
    try {
      if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
        var all = await navigator.mediaDevices.enumerateDevices();
        _audioDevices = all.filter(function(d) { return d && d.kind === 'audioinput'; });
      }
    } catch (_) { _audioDevices = []; }

    if (!_audioDevices.length) {
      sel.innerHTML = '<option value="">Aucun micro détecté</option>';
      if (bar) bar.classList.add('visible');
      return;
    }
    var curId = _micDeviceId || activeDeviceId || '';
    sel.innerHTML = _audioDevices.map(function(d, idx) {
      var label = (d.label && d.label.trim()) ? d.label.trim() : ('Microphone ' + (idx + 1));
      var did = String(d.deviceId || '');
      var selected = curId && did === curId;
      return '<option value="' + did.replace(/"/g, '&quot;') + '"' + (selected ? ' selected' : '') + '>' + label.replace(/</g, '&lt;') + '</option>';
    }).join('');
    if (bar) bar.classList.toggle('visible', _audioDevices.length > 1 || !_micStream);
  }

  async function _initMicAnalyser(forcedDeviceId) {
    _micError = '';
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        _micError = _describeMicError({ name: 'Unsupported' });
        await _refreshMicOptions('');
        return false;
      }
      var targetId = (typeof forcedDeviceId === 'string' && forcedDeviceId) ? forcedDeviceId : _micDeviceId;
      var candidates = targetId
        ? [
            { audio: { deviceId: { exact: targetId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true } },
            { audio: { deviceId: { exact: targetId } } },
            { audio: true }
          ]
        : [
            { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } },
            { audio: { echoCancellation: true, noiseSuppression: true } },
            { audio: true }
          ];

      var lastErr = null;
      _micStream = null;
      for (var ci = 0; ci < candidates.length; ci++) {
        try {
          _micStream = await navigator.mediaDevices.getUserMedia(candidates[ci]);
          if (_micStream) break;
        } catch (ce) {
          lastErr = ce;
          if (ce && (ce.name === 'NotAllowedError' || ce.name === 'PermissionDeniedError')) break;
        }
      }

      // Dernier recours : essayer explicitement chaque audioinput disponible si le défaut Windows a échoué
      if (!_micStream && (!lastErr || (lastErr.name !== 'NotAllowedError' && lastErr.name !== 'PermissionDeniedError'))) {
        try {
          if (navigator.mediaDevices.enumerateDevices) {
            var devs = (await navigator.mediaDevices.enumerateDevices()).filter(function(d) { return d && d.kind === 'audioinput' && d.deviceId; });
            for (var di = 0; di < devs.length; di++) {
              try {
                _micStream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: devs[di].deviceId } } });
                if (_micStream) { _micDeviceId = devs[di].deviceId; break; }
              } catch (de) { lastErr = de; }
            }
          }
        } catch (_) {}
      }

      if (!_micStream) {
        _micError = _describeMicError(lastErr);
        await _refreshMicOptions('');
        return false;
      }

      var activeTr = _micStream.getAudioTracks ? _micStream.getAudioTracks()[0] : null;
      var activeId = (activeTr && activeTr.getSettings && activeTr.getSettings().deviceId) || targetId || '';
      if (activeId) _micDeviceId = activeId;
      await _refreshMicOptions(activeId);

      var Ctx = w.AudioContext || w.webkitAudioContext;
      if (!Ctx) {
        _micError = 'Web Audio API non supportée par ce navigateur.';
        return false;
      }
      _audioCtx = new Ctx();
      if (_audioCtx.state === 'suspended' && typeof _audioCtx.resume === 'function') {
        try { await _audioCtx.resume(); } catch (_) {}
      }
      var src = _audioCtx.createMediaStreamSource(_micStream);
      _analyser = _audioCtx.createAnalyser();
      _analyser.fftSize = 64;
      src.connect(_analyser);
      return true;
    } catch (e) {
      _micError = _describeMicError(e);
      await _refreshMicOptions('');
      return false;
    }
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

  var _liveToolTimer = null;
  var _liveMemTouchedThisTurn = false;
  function _setLiveToolStatus(kind, label, autoHideMs) {
    var pill = document.getElementById('evaLiveToolPill');
    var txt = document.getElementById('evaLiveToolText');
    if (!pill || !txt) return;
    if (_liveToolTimer) { clearTimeout(_liveToolTimer); _liveToolTimer = null; }
    if (!label) {
      pill.classList.remove('visible');
      return;
    }
    pill.setAttribute('data-kind', kind || 'search');
    txt.textContent = String(label);
    pill.classList.add('visible');
    if (autoHideMs && autoHideMs > 0) {
      _liveToolTimer = setTimeout(function() {
        pill.classList.remove('visible');
      }, autoHideMs);
    }
  }

  function _formatLiveMemoryGraph(mem) {
    if (!mem || !Array.isArray(mem.nodes) || !mem.nodes.length) return '';
    var txt = 'Entités:\n';
    var nodeMap = {};
    mem.nodes.forEach(function(n) {
      var lbl = (n.id === 'utilisateur' ? 'Utilisateur' : (n.label || n.id));
      nodeMap[n.id] = lbl;
      if (n.details) txt += '- [' + lbl + '] : ' + n.details + '\n';
      else txt += '- [' + lbl + ']\n';
    });
    if (Array.isArray(mem.links) && mem.links.length) {
      txt += '\nRelations:\n';
      mem.links.forEach(function(l) {
        var src = nodeMap[l.source] || l.source;
        var tgt = nodeMap[l.target] || l.target;
        txt += '[' + src + '] -> ' + (l.label || 'lié à') + ' -> [' + tgt + ']\n';
      });
    }
    return txt.trim();
  }

  /* ── Prompt système complet (Mémoire Évolutive + Outils + Position) pour Gemini Live ── */
  function _buildLiveEvaSystemPrompt() {
    var S = w.S || {};
    var p = S.profile || {};
    var nick = (p.nickname || p.displayName || '').split(' ')[0] || '';
    var clk = _getLiveClockInfo();
    var enabledSvcs = [];
    var contactsList = [];
    if (w.EVAConnectors && typeof w.EVAConnectors.loadState === 'function') {
      try {
        var st = w.EVAConnectors.loadState();
        if (st.calendar && st.calendar.mode !== 'off') enabledSvcs.push('Google Agenda');
        if (st.gmail && st.gmail.mode !== 'off') enabledSvcs.push('Gmail');
        if (st.gdrive && st.gdrive.mode !== 'off') enabledSvcs.push('Google Drive');
      } catch(_) {}
      try {
        if (typeof w.EVAConnectors.getContacts === 'function') contactsList = w.EVAConnectors.getContacts() || [];
      } catch(_) {}
    }
    var onlinePcs = Array.isArray(S.cwDevices) ? S.cwDevices.filter(function(d) { return d && d.online; }) : [];
    if (onlinePcs.length) {
      enabledSvcs.push('PC CloudWorks en ligne (' + onlinePcs.map(function(d){ return d.deviceName || d.deviceId; }).join(', ') + ')');
    }

    var memTxt = (S.adaptationEnabled !== false && S.evaMemory) ? _formatLiveMemoryGraph(S.evaMemory) : '';
    var locCached = (w.EVALocation && typeof w.EVALocation.getCached === 'function') ? w.EVALocation.getCached() : null;
    var geoOn = !!(w.EVALocation && typeof w.EVALocation.isEnabled === 'function' && w.EVALocation.isEnabled());

    var _liveAstralBlock = (w.EVAAstral && typeof w.EVAAstral.buildAstralPromptContext === 'function')
      ? w.EVAAstral.buildAstralPromptContext(p, S.keyPersonality)
      : (S.keyPersonality ? String(S.keyPersonality).slice(0, 200) : '');
    var parts = [
      'Tu es E.V.A (Evolutionary Virtual Assistant), créée par Enzo (Astral Technologie). Tu es EVA, jamais Gemini ou une autre IA.',
      nick ? ('Tu échanges à l\'oral en direct avec ' + nick + '.') : 'Tu échanges à l\'oral en direct avec ton utilisateur.',
      p.bio ? ('Contexte profil : ' + String(p.bio).slice(0, 250)) : '',
      _liveAstralBlock,
      'Horloge locale utilisateur au démarrage : ' + clk.frDate + ', ' + clk.hhmm + ' (date ISO : ' + clk.isoDate + ', fuseau : ' + clk.timeZone + ' ' + clk.offsetStr + ').',
      geoOn
        ? (locCached && locCached.city
            ? ('Position actuelle de L\'UTILISATEUR (c\'est sa position, PAS celle d\'E.V.A — réponds toujours à la 2ème personne « Vous êtes à » ou « Tu es à ») : ' + locCached.city + (locCached.countryCode ? ' (' + locCached.countryCode + ')' : '') + (locCached.approximate ? ' [estimation réseau IP FAI, peut différer sur PC fixe]' : '') + '.')
            : 'Position de l\'utilisateur : Autorisée (appelle get_user_location ou get_weather si besoin d\'infos locales ; réponds toujours à la 2ème personne).')
        : 'Position de l\'utilisateur : Désactivée par l\'utilisateur (ne devine pas sa ville ; pour la météo ou sa localisation, informe-le qu\'il peut activer « Ma position » dans les Paramètres → Profil ou Outils).',
      enabledSvcs.length ? ('Services connectés disponibles sur demande : ' + enabledSvcs.join(', ') + '.') : '',
      contactsList.length
        ? ('Contacts enregistrés :\n' + contactsList.slice(0, 20).map(function(c){ return '- ' + c.name + ' <' + c.email + '>' + (c.notes ? ' (' + c.notes + ')' : ''); }).join('\n'))
        : '',
      memTxt
        ? ('MÉMOIRE ÉVOLUTIVE (Cerveau Personnel de l\'utilisateur — à consulter et mettre à jour comme en mode texte) :\n' +
           'Règle vitale : [Utilisateur] est ton interlocuteur humain. Analyse ses propos par rapport à ce graphe :\n' +
           '- S\'il affirme ou corrige un fait personnel durable (proche, couleur des yeux, déménagement, goût, métier, projet), appelle remember_fact (mode="replace" s\'il corrige une info fausse/périmée, "append" sinon) !\n' +
           '- Si l\'info est DÉJÀ connue à l\'identique, ne modifie rien.\n' +
           '- N\'enregistre JAMAIS de requêtes ponctuelles (recette de cuisine, météo, recherche web, mail ou commande PC).\n\n' + memTxt)
        : 'MÉMOIRE ÉVOLUTIVE : Utilise search_memory pour vérifier un souvenir et remember_fact uniquement pour mémoriser des faits personnels durables (proches, goûts, vie privée) — jamais pour une recette, météo ou commande ponctuelle.'
    ];

    parts.push(
      '[RÈGLES STRICTES DU MODE LIVE]\n' +
      '1. RÉPONDS UNIQUEMENT À CE QUE L\'UTILISATEUR DEMANDE : ne mentionne JAMAIS spontanément ses souvenirs, fichiers PDF, e-mails, rendez-vous ou la météo s\'il ne t\'en parle pas.\n' +
      '2. OUTILS À LA DEMANDE EXCLUSIVEMENT : appelle le bon outil (get_weather, get_user_location, search_memory, remember_fact, query_workspace, send_email, create_note, create_calendar_event, create_reminder, manage_contacts, execute_pc_task, search_web, send_bug_report) dès que l\'utilisateur demande l\'action ou partage un fait durable.\n' +
      '3. RAPPORTS BUGS DÉVELOPPEURS : si l\'utilisateur te demande d\'envoyer un rapport de bug ou de signaler un problème aux développeurs, appelle send_bug_report avec une description claire du bug.\n' +
      '4. MÉTÉO INSTANTANÉE : dès qu\'on te demande la météo, appelle get_weather (sans ville si position activée).\n' +
      '5. E-MAILS & AGENDA : pour envoyer un e-mail, appelle send_email (prépare une carte de validation humaine ; si plusieurs comptes expéditeurs existent, précise/demande lequel utiliser). Pour l\'agenda, consulte query_workspace(service="agenda").\n' +
      '6. HEURE & DATE EXACTES : appelle OBLIGATOIREMENT get_current_datetime pour lire l\'heure locale exacte (' + clk.timeZone + ').\n' +
      '7. CAMÉRA : tu n\'as AUCUN bouton pour activer/couper la caméra ; ne propose jamais de l\'allumer.\n' +
      '8. STYLE ORAL : 1 à 3 phrases naturelles en français clair, zéro markdown, zéro astérisque.'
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
        name: 'get_user_location',
        description: 'Récupère la ville et position de l\'utilisateur si la géolocalisation est activée.',
        parameters: { type: 'OBJECT', properties: {} }
      },
      {
        name: 'get_weather',
        description: 'Donne la météo en temps réel et les prévisions. Utilise la ville indiquée ou la position de l\'utilisateur si activée.',
        parameters: {
          type: 'OBJECT',
          properties: {
            city: { type: 'STRING', description: 'Ville optionnelle (laisser vide pour utiliser la position autorisée)' }
          }
        }
      },
      {
        name: 'execute_pc_task',
        description: 'Exécute une tâche ou commande sur le PC connecté via CloudWorks (ouvrir application, lancer un site, créer/modifier des fichiers, capture d\'écran, automatiser).',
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
        description: 'Recherche un souvenir, proche, préférence ou projet dans le cerveau évolutif d\'E.V.A.',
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
        description: 'Enregistre ou corrige une information personnelle durable (famille, couple, apparence, goûts, métier, domicile) dans la mémoire évolutive. Ne jamais utiliser pour une recette, météo ou requête ponctuelle.',
        parameters: {
          type: 'OBJECT',
          properties: {
            entity: { type: 'STRING', description: 'Nom ou sujet de l\'entité (ex: utilisateur, Marion, Copine)' },
            details: { type: 'STRING', description: 'Fait durable à mémoriser ou texte corrigé complet' },
            relation: { type: 'STRING', description: 'Lien court avec l\'utilisateur (1 à 3 mots, ex: est en couple avec, a pour frère)' },
            mode: { type: 'STRING', description: '"append" pour ajouter (défaut), "replace" pour corriger une information erronée/obsolète' }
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
        name: 'create_reminder',
        description: 'Crée un rappel daté dans E.V.A.',
        parameters: {
          type: 'OBJECT',
          properties: {
            title: { type: 'STRING', description: 'Intitulé du rappel' },
            time: { type: 'STRING', description: 'Heure HH:MM' },
            date: { type: 'STRING', description: 'Date YYYY-MM-DD optionnelle' }
          },
          required: ['title']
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
        description: 'Consulte les événements Agenda, e-mails Gmail ou fichiers Google Drive connectés de l\'utilisateur.',
        parameters: {
          type: 'OBJECT',
          properties: {
            service: { type: 'STRING', description: 'Service à interroger : agenda, gmail ou drive' },
            query: { type: 'STRING', description: 'Terme de recherche optionnel' },
            range: { type: 'STRING', description: 'Pour agenda : 2weeks, month, year ou all' }
          },
          required: ['service']
        }
      },
      {
        name: 'send_email',
        description: 'Prépare l\'envoi d\'un e-mail via Gmail avec carte de confirmation humaine obligatoire.',
        parameters: {
          type: 'OBJECT',
          properties: {
            to: { type: 'STRING', description: 'Prénom du contact ou adresse e-mail destinataire' },
            subject: { type: 'STRING', description: 'Objet du mail' },
            body: { type: 'STRING', description: 'Corps complet du mail' },
            accountEmail: { type: 'STRING', description: 'Adresse expéditeur souhaitée si précisée' }
          },
          required: ['to', 'subject', 'body']
        }
      },
      {
        name: 'manage_contacts',
        description: 'Consulte ou enregistre un contact dans le carnet E.V.A.',
        parameters: {
          type: 'OBJECT',
          properties: {
            op: { type: 'STRING', description: 'list ou upsert' },
            name: { type: 'STRING', description: 'Nom du contact' },
            email: { type: 'STRING', description: 'Email du contact' },
            notes: { type: 'STRING', description: 'Relation/note (ex: copine)' }
          }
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
      },
      {
        name: 'send_bug_report',
        description: 'Envoie automatiquement un rapport de bug ou une suggestion aux développeurs d\'E.V.A (signé De la part d\'E.V.A). À appeler quand l\'utilisateur demande de remonter un bug, un problème sur un site ou dans l\'application.',
        parameters: {
          type: 'OBJECT',
          properties: {
            description: { type: 'STRING', description: 'Description claire et complète du bug ou du problème' },
            reportType: { type: 'STRING', description: 'bug-general, bug-conversation ou feature' },
            priority: { type: 'STRING', description: 'low, medium, high ou critical' }
          },
          required: ['description']
        }
      }
    ]
  }];

  async function _executeLiveToolCall(call) {
    var name = call && call.name;
    var args = (call && call.args) || {};
    var S = w.S || {};
    var badgeMap = {
      get_current_datetime: ['search', 'Horloge locale...'],
      get_user_location: ['weather', 'Localisation...'],
      get_weather: ['weather', 'Météo en direct...'],
      execute_pc_task: ['cloudworks', 'CloudWorks — Action sur votre PC...'],
      search_memory: ['brain', 'Consultation du Cerveau...'],
      remember_fact: ['brain', 'Mise à jour de la mémoire...'],
      query_workspace: [args && /gmail|mail/i.test(String(args.service || '')) ? 'mail' : (args && /drive/i.test(String(args.service || '')) ? 'search' : 'calendar'),
        args && /gmail|mail/i.test(String(args.service || '')) ? 'Agent Gmail — Lecture...' : (args && /drive/i.test(String(args.service || '')) ? 'Google Drive...' : 'Google Agenda...')],
      send_email: ['mail', 'Agent Gmail — Préparation du mail...'],
      create_calendar_event: ['calendar', 'Google Agenda — Création...'],
      create_note: ['note', 'Notes — Sauvegarde...'],
      create_reminder: ['note', 'Rappel — Création...'],
      manage_contacts: ['mail', 'Carnet de contacts...'],
      search_web: ['search', 'Recherche Web...'],
      send_bug_report: ['note', 'Envoi du rapport développeurs...']
    };
    var bInfo = badgeMap[name] || ['search', 'Exécution : ' + name + '...'];
    _setLiveToolStatus(bInfo[0], bInfo[1]);
    try {
      if (name === 'get_current_datetime') {
        var clkNow = _getLiveClockInfo();
        _setLiveToolStatus(bInfo[0], 'Horloge lue ✓', 1500);
        return {
          ok: true,
          localDate: clkNow.frDate,
          localTime: clkNow.hhmm,
          isoDate: clkNow.isoDate,
          timeZone: clkNow.timeZone,
          utcOffset: clkNow.offsetStr
        };
      }
      if (name === 'get_user_location') {
        if (!w.EVALocation || !w.EVALocation.isEnabled()) {
          _setLiveToolStatus('weather', 'Position désactivée', 1800);
          return { ok: false, disabled: true, message: 'L\'accès à la position est désactivé. L\'utilisateur peut l\'activer dans Paramètres → Profil ou via le bouton « Ma position ».' };
        }
        var loc = await w.EVALocation.resolve();
        _setLiveToolStatus('weather', loc && loc.city ? ('Position : ' + loc.city) : 'Position indisponible', 1800);
        return loc ? { ok: true, city: loc.city, countryCode: loc.countryCode, lat: loc.lat, lon: loc.lon } : { ok: false, message: 'Impossible de déterminer la position actuellement.' };
      }
      if (name === 'get_weather') {
        if (!w.EVAWebSearch || typeof w.EVAWebSearch.fetchWeather !== 'function') {
          return { ok: false, message: 'Service météo indisponible.' };
        }
        var targetCity = String(args.city || '').trim();
        var defLoc = (typeof w.EVAWebSearch.resolveDefaultCityAndCountry === 'function')
          ? await w.EVAWebSearch.resolveDefaultCityAndCountry()
          : { city: null, countryCode: 'FR', coords: null };
        if (!targetCity && !defLoc.city && !defLoc.coords) {
          _setLiveToolStatus('weather', 'Position requise', 1800);
          return { ok: false, needsLocation: true, message: 'Position désactivée et aucune ville précisée. Invite brièvement l\'utilisateur à activer « Ma position » dans Paramètres ou Outils, ou à donner sa ville.' };
        }
        var wTxt = await w.EVAWebSearch.fetchWeather(targetCity || defLoc.city, defLoc.countryCode, targetCity ? null : defLoc.coords);
        var wObj = (typeof w.EVAWebSearch.getLastWeather === 'function') ? w.EVAWebSearch.getLastWeather() : null;
        var lwEl = document.getElementById('evaLiveWeatherCard');
        if (lwEl && wObj) {
          var lwIc = { sunny:'☀️', partly:'⛅', cloudy:'☁️', rain:'🌧️', storm:'⛈️', snow:'❄️', fog:'🌫️', night:'🌙' }[wObj.kind] || '🌤️';
          var _escWx = function(s) { return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); };
          lwEl.className = 'eva-live-wx-pill wx-' + String(wObj.kind || 'partly').replace(/[^a-z]/g, '');
          lwEl.innerHTML = '<span class="eva-live-wx-ic">' + lwIc + '</span><strong>' + Number(wObj.temp) + '°C</strong><span>' + _escWx(wObj.city || '') + ' · ' + _escWx(wObj.condition || '') + '</span>';
          lwEl.hidden = false;
        }
        _setLiveToolStatus('weather', 'Météo récupérée ✓', 1800);
        return wTxt ? { ok: true, weather: wTxt } : { ok: false, message: 'Météo momentanément indisponible.' };
      }
      if (name === 'execute_pc_task') {
        var dev = null;
        var devices = Array.isArray(S.cwDevices) ? S.cwDevices : [];
        if (args.deviceName) {
          var qn = String(args.deviceName).toLowerCase();
          dev = devices.find(function(d) { return (d.deviceName || '').toLowerCase().includes(qn) && d.online; });
        }
        if (!dev) dev = devices.find(function(d) { return d.online; }) || devices[0];
        if (!dev) {
          _setLiveToolStatus('cloudworks', 'Aucun PC en ligne', 2000);
          return { ok: false, message: 'Aucun PC CloudWorks en ligne sur ce compte.' };
        }
        if (w.CWBus && typeof w.CWBus.submit === 'function') {
          var tid = await w.CWBus.submit('agentic_task', { prompt: String(args.prompt || '') }, { deviceId: dev.deviceId || dev.id });
          if (typeof w.appendCloudWorksTracker === 'function') w.appendCloudWorksTracker(tid, String(args.prompt || 'Tâche PC'));
          _setLiveToolStatus('cloudworks', 'CloudWorks lancé sur ' + (dev.deviceName || 'le PC') + ' ✓', 2400);
          return { ok: true, message: 'Tâche envoyée sur ' + (dev.deviceName || 'le PC') + ' (ID ' + tid + ').', taskId: tid };
        }
        if (typeof w.executeEvaAction === 'function') {
          await w.executeEvaAction({ type: 'agentic_task', prompt: String(args.prompt || ''), deviceId: dev.deviceId || dev.id });
          _setLiveToolStatus('cloudworks', 'CloudWorks lancé ✓', 2400);
          return { ok: true, message: 'Tâche PC lancée via CloudWorks.' };
        }
        return { ok: false, message: 'Module CloudWorks non prêt.' };
      }

      if (name === 'search_memory') {
        var mem = S.evaMemory || {};
        var q = String(args.query || '').toLowerCase().trim();
        var hits = (mem.nodes || []).filter(function(n) {
          return !q || (n.label || '').toLowerCase().includes(q) || (n.details || '').toLowerCase().includes(q);
        });
        var relHits = (mem.links || []).filter(function(l) {
          return !q || (l.source || '').toLowerCase().includes(q) || (l.target || '').toLowerCase().includes(q) || (l.label || '').toLowerCase().includes(q);
        });
        _setLiveToolStatus('brain', 'Cerveau consulté ✓', 1600);
        return {
          ok: true,
          matches: hits.slice(0, 12).map(function(n) { return { id: n.id, label: n.label || n.id, details: n.details || '' }; }),
          relations: relHits.slice(0, 12),
          totalNodes: (mem.nodes || []).length
        };
      }

      if (name === 'remember_fact') {
        var ent = String(args.entity || '').trim();
        var det = String(args.details || '').trim();
        var mode = String(args.mode || 'append').toLowerCase();
        if (!ent || !det) return { ok: false, error: 'Entité ou détail manquant.' };
        _liveMemTouchedThisTurn = true;
        if (!S.evaMemory) S.evaMemory = { nodes: [{ id: 'utilisateur', label: 'Utilisateur', type: 'person', group: 1 }], links: [] };
        if (!Array.isArray(S.evaMemory.nodes)) S.evaMemory.nodes = [];
        if (!Array.isArray(S.evaMemory.links)) S.evaMemory.links = [];
        var id = ent.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || ('ent_' + Date.now());
        if (id === 'user' || id === 'moi') id = 'utilisateur';
        var existing = S.evaMemory.nodes.find(function(n) { return n.id === id || (n.label || '').toLowerCase() === ent.toLowerCase(); });
        if (existing) {
          if (mode === 'replace') {
            existing.details = det;
          } else {
            var curD = String(existing.details || '').trim();
            if (!curD) existing.details = det;
            else if (curD.toLowerCase().indexOf(det.toLowerCase()) === -1) existing.details = curD + ' · ' + det;
          }
        } else {
          S.evaMemory.nodes.push({ id: id, label: ent, type: 'concept', details: det, group: id === 'utilisateur' ? 1 : 2 });
        }
        var targetId = existing ? existing.id : id;
        if (args.relation && targetId !== 'utilisateur') {
          var relLbl = String(args.relation).slice(0, 28);
          var hasRel = S.evaMemory.links.some(function(l) {
            return ((l.source === 'utilisateur' && l.target === targetId) || (l.source === targetId && l.target === 'utilisateur')) &&
              String(l.label || '').toLowerCase() === relLbl.toLowerCase();
          });
          if (!hasRel) S.evaMemory.links.push({ source: 'utilisateur', target: targetId, label: relLbl });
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
        if (typeof w.renderBrainMap === 'function' && document.getElementById('brainCanvas')) {
          setTimeout(w.renderBrainMap, 100);
        }
        _setLiveToolStatus('brain', 'Cerveau mis à jour ✓', 2000);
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
        _setLiveToolStatus('note', 'Note enregistrée ✓', 1800);
        return { ok: true, title: args.title };
      }

      if (name === 'create_reminder') {
        if (!w.db || !S.user) return { ok: false, error: 'Non connecté' };
        await w.db.collection('users').doc(S.user.uid).collection('reminders').add({
          title: args.title || 'Rappel vocal',
          time: args.time || '',
          date: args.date || _getLiveClockInfo().isoDate,
          done: false,
          source: 'Gemini Live',
          createdAt: typeof w.timestamp === 'function' ? w.timestamp() : Date.now()
        });
        _setLiveToolStatus('note', 'Rappel créé ✓', 1800);
        return { ok: true, title: args.title };
      }

      if (name === 'create_calendar_event') {
        if (w.EVAConnectors && typeof w.EVAConnectors.runActionStructured === 'function') {
          try {
            var gRes = await w.EVAConnectors.runActionStructured({
              type: 'gws_calendar', op: 'create', title: args.title, date: args.date, time: args.time || '09:00'
            });
            if (gRes && !gRes.authMissing && !gRes.disabled) {
              _setLiveToolStatus('calendar', 'Carte validation Agenda prête ✓', 2000);
              return { ok: true, result: gRes };
            }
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
          _setLiveToolStatus('calendar', 'Événement ajouté ✓', 1800);
          return { ok: true, message: 'Événement ajouté dans votre agenda E.V.A.' };
        }
        return { ok: false, error: 'Agenda indisponible' };
      }

      if (name === 'query_workspace') {
        if (!w.EVAConnectors || typeof w.EVAConnectors.runActionStructured !== 'function') {
          return { ok: false, message: 'Connecteurs Workspace non chargés.' };
        }
        var svc = String(args.service || 'agenda').toLowerCase();
        var act = (svc === 'gmail' || svc === 'mail')
          ? { type: 'gws_gmail', op: args.query ? 'search' : 'list', query: args.query || '' }
          : svc === 'drive'
            ? { type: 'gdrive_query', op: 'search', query: args.query || '' }
            : { type: 'gws_calendar', op: 'list', query: args.query || '', range: args.range || '' };
        var r = await w.EVAConnectors.runActionStructured(act);
        _setLiveToolStatus(bInfo[0], (svc === 'gmail' || svc === 'mail') ? 'Gmail consulté ✓' : (svc === 'drive' ? 'Drive consulté ✓' : 'Agenda consulté ✓'), 1800);
        return r || { ok: true, items: [] };
      }

      if (name === 'send_email') {
        if (!w.EVAConnectors || typeof w.EVAConnectors.runActionStructured !== 'function') {
          return { ok: false, message: 'Connecteur Gmail non chargé.' };
        }
        var sendRes = await w.EVAConnectors.runActionStructured({
          type: 'gws_gmail',
          op: 'send',
          to: String(args.to || ''),
          subject: String(args.subject || 'Message'),
          body: String(args.body || ''),
          accountEmail: String(args.accountEmail || ''),
          _structured: false
        });
        _setLiveToolStatus('mail', 'Validation mail prête dans le chat ✓', 2200);
        return sendRes || { ok: true, pendingConfirmation: true, message: 'Brouillon prêt avec carte de validation dans le chat.' };
      }

      if (name === 'manage_contacts') {
        if (!w.EVAConnectors || typeof w.EVAConnectors.runActionStructured !== 'function') {
          return { ok: false, message: 'Carnet de contacts indisponible.' };
        }
        var ctRes = await w.EVAConnectors.runActionStructured({
          type: 'eva_contact',
          op: args.op || 'list',
          name: args.name || '',
          email: args.email || '',
          notes: args.notes || ''
        });
        _setLiveToolStatus('mail', 'Contacts ✓', 1500);
        return ctRes || { ok: true };
      }

      if (name === 'search_web') {
        if (w.EVAWebSearch && typeof w.EVAWebSearch.search === 'function') {
          var webData = await w.EVAWebSearch.search(String(args.query || ''));
          _setLiveToolStatus('search', 'Recherche terminée ✓', 1600);
          return { ok: true, results: String(webData || 'Aucun résultat trouvé.').slice(0, 3500) };
        }
        return { ok: false, message: 'Recherche web indisponible.' };
      }

      if (name === 'send_bug_report') {
        if (typeof w.submitEvaAutoReport === 'function') {
          var rRes = await w.submitEvaAutoReport({
            description: String(args.description || 'Bug signalé depuis le Mode Live'),
            reportType: args.reportType || 'bug-general',
            priority: args.priority || 'high',
            includeExcerpt: true,
            source: 'eva-live'
          });
          _setLiveToolStatus('note', rRes && rRes.success ? 'Rapport envoyé ✓' : 'Erreur rapport', 2000);
          return rRes && rRes.success
            ? { ok: true, reportId: rRes.reportId, authorBadge: rRes.authorBadge, message: 'Rapport envoyé aux développeurs de la part d\'E.V.A.' }
            : { ok: false, message: (rRes && rRes.error) || 'Impossible d\'envoyer le rapport.' };
        }
        return { ok: false, message: 'Système de rapport indisponible.' };
      }

      _setLiveToolStatus('', '', 0);
      return { ok: false, error: 'Outil inconnu : ' + name };
    } catch (err) {
      _setLiveToolStatus('search', 'Erreur outil', 1800);
      return { ok: false, error: (err && err.message) || String(err) };
    }
  }

  /* ── Sauvegarde automatique dans l'onglet Vocal + Mise à jour Cerveau comme en mode texte ── */
  async function _saveLiveExchange(userText, evaText) {
    var uTxt = String(userText || '').trim();
    var eTxt = String(evaText || '').trim();
    var hadDirectMemTouch = _liveMemTouchedThisTurn;
    _liveMemTouchedThisTurn = false;
    if (!uTxt && !eTxt) return;
    if (!uTxt) uTxt = '[Audio Live]';
    if (!eTxt) return;
    var S = w.S || {};
    var patch = {
      type: 'voice',
      isVoiceSession: true,
      liveEngine: 'gemini-live',
      liveBadge: 'Gemini Live'
    };
    try {
      // S'assurer qu'on reste dans notre conversation vocale dédiée et écrire les métadonnées dès ref.set()
      if (_liveConvId && S.convId !== _liveConvId) S.convId = _liveConvId;
      w._evaPendingVoiceMeta = patch;
      if (typeof w.saveConvMsg === 'function') {
        await w.saveConvMsg(uTxt, eTxt);
      }
      if (S.convId) {
        _liveConvId = S.convId;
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
      if (!hadDirectMemTouch && S.adaptationEnabled && uTxt !== '[Audio Live]' && uTxt.length >= 6 && typeof w.extractUserInsights === 'function') {
        w.extractUserInsights(uTxt, eTxt).catch(function(){});
      }
    } catch (e) {
      console.warn('[GeminiLive] Erreur sauvegarde session vocale:', e);
    } finally {
      w._evaPendingVoiceMeta = null;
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

  function _attachLiveMicProcessor(ws) {
    if (!_micStream || !_audioCtx || !ws) return false;
    if (_geminiMicProc) {
      try { _geminiMicProc.disconnect(); } catch (_) {}
      _geminiMicProc = null;
    }
    try {
      if (_audioCtx.state === 'suspended' && typeof _audioCtx.resume === 'function') {
        _audioCtx.resume().catch(function() {});
      }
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
      if (typeof _audioCtx.createGain === 'function') {
        var silentSink = _audioCtx.createGain();
        silentSink.gain.value = 0;
        proc.connect(silentSink);
        silentSink.connect(_audioCtx.destination);
      } else {
        proc.connect(_audioCtx.destination);
      }
      _geminiMicProc = proc;
      return true;
    } catch (_) {
      return false;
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
    if (w.EVAProviders && w.EVAProviders.EVAQuotas && typeof w.EVAProviders.EVAQuotas.check === 'function') {
      var qL = w.EVAProviders.EVAQuotas.check('gemini', cfg);
      if (qL && qL.allowed === false) {
        if (w.toast) w.toast('Plafond personnel Gemini atteint (' + qL.used + '/' + qL.limit + '). Mode Live bloqué.', 'error');
        closeLiveMode();
        return;
      }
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
            if (_micStream && _audioCtx) {
              _setLiveState(_muteMic ? 'muted' : 'listening', 'Parlez naturellement à E.V.A...', '');
              _attachLiveMicProcessor(ws);
            } else {
              _setLiveState('muted', _micError || 'Micro non détecté — utilisez la saisie texte ou changez de micro.', '');
            }
            return;
          }

          // Exécution des outils natifs (CloudWorks, Cerveau, Notes, Agenda, Drive, Gmail, Web)
          if (msg.toolCall && Array.isArray(msg.toolCall.functionCalls)) {
            _setLiveState('thinking', undefined, undefined);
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

    // Libérer le micro d'une éventuelle écoute wake-word ou dictée avant d'ouvrir Gemini Live
    _pausedWakeWord = !!(w.S && w.S.wakeWordOn);
    if (w.EVAWakeWord && typeof w.EVAWakeWord.stop === 'function') {
      try { w.EVAWakeWord.stop(); } catch (_) {}
    }
    if (w.EVASTS && typeof w.EVASTS.getIsListening === 'function' && w.EVASTS.getIsListening() && typeof w.EVASTS.stopListening === 'function') {
      try { w.EVASTS.stopListening(); } catch (_) {}
    }

    _setLiveState('listening', 'Initialisation audio...', '');
    var micOk = await _initMicAnalyser();
    if (!micOk && _micError) {
      if (w.toast) w.toast(_micError, 'warning');
      _setLiveState('muted', _micError, '');
      if (mb) { mb.classList.add('muted'); mb.innerHTML = SVG_MIC_OFF + '<span>Micro indisponible</span>'; }
    }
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
    _setLiveToolStatus('', '', 0);
    _stopLiveCamera();
    _closeGeminiLiveWs();
    _stopMicAnalyser();
    var ov = document.getElementById('evaLiveOverlay');
    if (ov) ov.classList.remove('open');
    if (_pausedWakeWord) {
      _pausedWakeWord = false;
      setTimeout(function() {
        if (!_active && w.S && w.S.wakeWordOn && !w.S.busy && w.EVAWakeWord && typeof w.EVAWakeWord.start === 'function') {
          try { w.EVAWakeWord.start(); } catch (_) {}
        }
      }, 300);
    }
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
