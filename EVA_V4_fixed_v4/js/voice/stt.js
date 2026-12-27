/* =============================================================
   STT.JS — Moteur de Reconnaissance Vocale E.V.A (PC & Mobile/Web)
   - PC Electron : Faster-Whisper GPU IPC -> Vosk WASM -> Web Speech
   - Mobile / Web : SpeechRecognition natif (sans conflit getUserMedia)
     avec gestion mobile (continuous=false + relance fluide),
     Vosk WASM si modèle présent sur serveur, ou MediaRecorder + Gemini Audio.
   ============================================================= */

(function() {
'use strict';

var _onResultCallback = null;
var _onEndCallback = null;
var _isListening = false;
var _committed = '';
var _segFinal = '';
var _sttGen = 0;
var _dropNextVoskFinal = false;

// IPC Electron Whisper
var _ipcSttUnsub = null;
var _ipcSttReadyUnsub = null;
var _ipcSttActive = false;

// Audio context & stream
var _mediaStream = null;
var _audioCtx = null;
var _scriptProcessor = null;
var _voskBoostBuf = null;

// MediaRecorder fallback (ex: mobile sans SpeechRecognition + clé Gemini)
var _mediaRecorder = null;
var _recordedChunks = [];

// Vosk WebAssembly
var _voskModel = null;
var _voskRecognizer = null;
var _voskLoading = false;
var _voskAvailable = null; // null = non testé, true/false ensuite

// Web Speech API
var _webRecognition = null;
var _webRestartTimer = null;
var _shouldKeepListening = false;

/* ══════════════════════════════════════════════════════════
   DÉTECTION DU CONTEXTE
   ══════════════════════════════════════════════════════════ */
function _isElectron() {
  return !!(window.eva && window.eva.stt && typeof window.eva.stt.start === 'function');
}

function _isMobile() {
  try {
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent || '');
  } catch (e) { return false; }
}

function _hasSpeechRecognition() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

function prefersDirectSpeechRecognition() {
  return !_isElectron() && _hasSpeechRecognition();
}

function isSupported() {
  return _isElectron() || _hasSpeechRecognition() ||
    !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

function _stopStreamOnly() {
  if (_mediaStream) {
    try { _mediaStream.getTracks().forEach(function(t) { t.stop(); }); } catch (e) {}
    _mediaStream = null;
  }
}

/* ══════════════════════════════════════════════════════════
   MOTEUR VOSK WEBASSEMBLY (LOCAL SI MODÈLE PRÉSENT)
   ══════════════════════════════════════════════════════════ */
async function _checkVoskModelAvailable() {
  if (_voskAvailable !== null) return _voskAvailable;
  if (_isMobile()) { _voskAvailable = false; return false; }
  if (typeof window.Vosk === 'undefined' || !window.Vosk.createModel) {
    _voskAvailable = false;
    return false;
  }
  try {
    var head = await fetch('/models/vosk-model-small-fr.tar.gz', { method: 'HEAD' });
    _voskAvailable = !!head.ok;
  } catch (e) {
    _voskAvailable = false;
  }
  return _voskAvailable;
}

async function _initVoskModel() {
  if (_voskModel) return _voskModel;
  if (_voskLoading) {
    while (_voskLoading) {
      await new Promise(function(r) { setTimeout(r, 100); });
    }
    return _voskModel;
  }
  if (!(await _checkVoskModelAvailable())) return null;

  try {
    _voskLoading = true;
    console.log('[STT Vosk] Chargement du modèle acoustique français...');
    var modelUrl = '/models/vosk-model-small-fr.tar.gz';
    _voskModel = await window.Vosk.createModel(modelUrl);
    console.log('[STT Vosk] Modèle chargé avec succès !');
    return _voskModel;
  } catch (e) {
    console.warn('[STT Vosk] Impossible de charger le modèle Vosk:', e);
    _voskAvailable = false;
    return null;
  } finally {
    _voskLoading = false;
  }
}

// Auto-warm Vosk uniquement sur desktop quand le modèle existe
if (_isElectron() || !_isMobile()) {
  setTimeout(function() {
    _checkVoskModelAvailable().then(function(ok) {
      if (ok) _initVoskModel().catch(function() {});
    }).catch(function() {});
  }, 500);
}

async function _startVoskSTT(stream) {
  try {
    var model = await _initVoskModel();
    if (!model) return false;

    var AudioContextClass = window.AudioContext || window.webkitAudioContext;
    _audioCtx = new AudioContextClass({ sampleRate: 16000 });
    _voskRecognizer = new model.KaldiRecognizer(16000);

    _voskRecognizer.on('result', function(message) {
      if (_dropNextVoskFinal) { _dropNextVoskFinal = false; return; }
      if (!_isListening) return;
      var text = message && message.result && message.result.text;
      if (text && text.trim()) {
        _committed += (_committed ? ' ' : '') + text.trim();
        if (_onResultCallback) _onResultCallback(_committed, true);
      }
    });

    _voskRecognizer.on('partialresult', function(message) {
      if (_dropNextVoskFinal) return;
      if (!_isListening) return;
      var partial = message && message.result && message.result.partial;
      if (partial && partial.trim()) {
        var currentDisplay = _committed + (_committed ? ' ' : '') + partial.trim();
        if (_onResultCallback) _onResultCallback(currentDisplay, false);
      }
    });

    var source = _audioCtx.createMediaStreamSource(stream);
    _scriptProcessor = _audioCtx.createScriptProcessor(4096, 1, 1);
    _voskBoostBuf = null;
    var _voskNoise = 0.0015;
    var _voskHang = 0;
    _scriptProcessor.onaudioprocess = function(event) {
      if (!_isListening || !_voskRecognizer) return;
      try {
        var ch = event.inputBuffer.getChannelData(0);
        var sum = 0;
        var peak = 0;
        for (var k = 0; k < ch.length; k++) {
          var s = ch[k];
          var a = s < 0 ? -s : s;
          if (a > peak) peak = a;
          sum += s * s;
        }
        var rms = Math.sqrt(sum / (ch.length || 1));
        var thr = Math.max(0.0028, _voskNoise * 2.2);
        if (rms > thr || peak > 0.012) {
          _voskHang = 5;
        } else {
          _voskNoise = Math.min(0.025, Math.max(0.0005, _voskNoise * 0.98 + rms * 0.02));
          if (_voskHang > 0) _voskHang--;
          else return;
        }
        if (peak > 0.0008 && peak < 0.35 && _audioCtx) {
          var gain = Math.min(8.0, 0.35 / peak);
          if (!_voskBoostBuf || _voskBoostBuf.length !== ch.length || _voskBoostBuf.sampleRate !== event.inputBuffer.sampleRate) {
            _voskBoostBuf = _audioCtx.createBuffer(1, ch.length, event.inputBuffer.sampleRate);
          }
          var dst = _voskBoostBuf.getChannelData(0);
          for (var j = 0; j < ch.length; j++) {
            var v = ch[j] * gain;
            dst[j] = v > 0.92 ? 0.92 : (v < -0.92 ? -0.92 : v);
          }
          _voskRecognizer.acceptWaveform(_voskBoostBuf);
        } else {
          _voskRecognizer.acceptWaveform(event.inputBuffer);
        }
      } catch (e) {}
    };

    source.connect(_scriptProcessor);
    _scriptProcessor.connect(_audioCtx.destination);
    console.log('[STT Vosk] Reconnaissance locale démarrée ✓');
    return true;
  } catch (err) {
    console.warn('[STT Vosk] Erreur démarrage:', err);
    return false;
  }
}

/* ══════════════════════════════════════════════════════════
   MODE WEB / MOBILE — SpeechRecognition sans conflit micro
   ══════════════════════════════════════════════════════════ */
function _buildWebRecognition() {
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  try {
    var r = new SR();
    var isMob = _isMobile();
    r.lang = (window.S && window.S.config && window.S.config.voiceLang) ||
      (window.EVAI18n && typeof window.EVAI18n.getLang === 'function' && window.EVAI18n.getLang() === 'en' ? 'en-US' : 'fr-FR');
    // Mobile Android Chrome / iOS Safari : continuous=false évite les doublons & pertes de flux
    r.continuous = !isMob;
    r.interimResults = true;
    r.maxAlternatives = 1;

    r.onresult = function(event) {
      if (!_isListening) return;
      if (isMob) {
        var mobFinal = '';
        var mobInterim = '';
        for (var i = 0; i < event.results.length; i++) {
          var part = (event.results[i][0] && event.results[i][0].transcript) || '';
          if (event.results[i].isFinal) mobFinal += (mobFinal ? ' ' : '') + part.trim();
          else mobInterim += (mobInterim ? ' ' : '') + part.trim();
        }
        _segFinal = mobFinal.trim();
        var liveMob = [_committed, _segFinal, mobInterim.trim()].filter(Boolean).join(' ').trim();
        if (liveMob && _onResultCallback) _onResultCallback(liveMob, !mobInterim && !!_segFinal);
        return;
      }

      var interim = '', newFinal = '';
      for (var j = event.resultIndex; j < event.results.length; j++) {
        var t = (event.results[j][0] && event.results[j][0].transcript) || '';
        if (event.results[j].isFinal) newFinal += t;
        else interim += t;
      }
      if (newFinal) _committed += (_committed ? ' ' : '') + newFinal.trim();
      var display = _committed + (interim ? (_committed ? ' ' : '') + interim.trim() : '');
      if (display && _onResultCallback) _onResultCallback(display, !!(newFinal && !interim.trim()));
    };

    r.onstart = function() {
      _isListening = true;
      _segFinal = '';
    };

    r.onend = function() {
      if (isMob && _segFinal) {
        _committed = (_committed ? _committed + ' ' : '') + _segFinal;
        _segFinal = '';
        if (_onResultCallback && _committed) _onResultCallback(_committed, true);
      }
      if (_isListening && _shouldKeepListening) {
        if (_webRestartTimer) clearTimeout(_webRestartTimer);
        _webRestartTimer = setTimeout(function() {
          if (_isListening && _shouldKeepListening && _webRecognition) {
            try { _webRecognition.start(); } catch (e) {}
          }
        }, isMob ? 180 : 120);
      }
    };

    r.onerror = function(e) {
      var errCode = (e && e.error) || '';
      if (errCode === 'no-speech' || errCode === 'aborted') return;
      console.warn('[STT] Web Speech info:', errCode);
      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        _shouldKeepListening = false;
        if (errCode === 'service-not-allowed' && _canUseGeminiAudioFallback()) {
          try { if (_webRecognition) _webRecognition.stop(); } catch (_) {}
          _startGeminiRecorderFallback();
          return;
        }
        if (typeof window.toast === 'function') {
          window.toast('Permission microphone refusée ou reconnaissance vocale indisponible', 'error');
        }
        stopListening();
      }
    };

    return r;
  } catch (e) {
    return null;
  }
}

/* ══════════════════════════════════════════════════════════
   FALLBACK MEDIARECORDER + GEMINI AUDIO (navigateurs sans SpeechRecognition)
   ══════════════════════════════════════════════════════════ */
function _canUseGeminiAudioFallback() {
  var cfg = (window.S && window.S.config) || {};
  return !!(cfg.geminiApiKey && String(cfg.geminiApiKey).trim());
}

async function _transcribeBlobWithGemini(blob) {
  var cfg = (window.S && window.S.config) || {};
  var key = (cfg.geminiApiKey || '').trim();
  if (!key || !blob || blob.size < 600) return '';
  var dataUrl = await new Promise(function(resolve, reject) {
    var fr = new FileReader();
    fr.onload = function() { resolve(fr.result || ''); };
    fr.onerror = reject;
    fr.readAsDataURL(blob);
  });
  var m = String(dataUrl).match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return '';
  var mime = (m[1] || 'audio/webm').split(';')[0];
  var lang = (cfg.voiceLang || 'fr-FR');
  var r = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + encodeURIComponent(key),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          role: 'user',
          parts: [
            { text: 'Transcris exactement ce message vocal en langue ' + lang + '. Renvoie uniquement le texte dicté sans guillemets ni commentaire.' },
            { inline_data: { mime_type: mime, data: m[2] } }
          ]
        }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 512 }
      })
    }
  );
  if (!r.ok) return '';
  var data = await r.json().catch(function() { return {}; });
  var txt = (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts || [])
    .map(function(p) { return p.text || ''; }).join('').trim();
  return txt;
}

async function _startGeminiRecorderFallback() {
  try {
    _stopStreamOnly();
    _mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
    _recordedChunks = [];
    var mimeOpts = (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported)
      ? (MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? { mimeType: 'audio/webm;codecs=opus' }
        : MediaRecorder.isTypeSupported('audio/mp4') ? { mimeType: 'audio/mp4' } : {})
      : {};
    _mediaRecorder = new MediaRecorder(_mediaStream, mimeOpts);
    _mediaRecorder.ondataavailable = function(ev) {
      if (ev.data && ev.data.size > 0) _recordedChunks.push(ev.data);
    };
    _mediaRecorder.start(250);
    if (typeof window.toast === 'function') {
      window.toast('🎙️ Enregistrement vocal actif — appuyez à nouveau pour transcrire', 'info');
    }
    return true;
  } catch (e) {
    console.warn('[STT Fallback Recorder]', e);
    return false;
  }
}

/* ══════════════════════════════════════════════════════════
   API PUBLIQUE
   ══════════════════════════════════════════════════════════ */
function _stopTempFallbackForWhisper() {
  if (_scriptProcessor) { try { _scriptProcessor.disconnect(); } catch (e) {} _scriptProcessor = null; }
  _voskBoostBuf = null;
  if (_audioCtx) { try { _audioCtx.close(); } catch (e) {} _audioCtx = null; }
  if (_voskRecognizer) { try { _voskRecognizer.remove(); } catch (e) {} _voskRecognizer = null; }
  if (_webRecognition) { try { _webRecognition.stop(); } catch (e) {} _webRecognition = null; }
  _stopStreamOnly();
}

function _bindWhisperIpc(myGen) {
  if (!_isListening || myGen !== _sttGen || !_isElectron()) return;
  if (_ipcSttActive && _ipcSttUnsub) return;
  _stopTempFallbackForWhisper();
  _ipcSttActive = true;
  if (_ipcSttUnsub) { try { _ipcSttUnsub(); } catch (_) {} _ipcSttUnsub = null; }
  _ipcSttUnsub = window.eva.stt.onResult(function(result) {
    if (!_isListening || myGen !== _sttGen || !result || !result.text) return;
    if (result.isFinal) {
      _committed += (_committed ? ' ' : '') + result.text.trim();
      if (_onResultCallback) _onResultCallback(_committed, true);
    } else {
      var interim = _committed + (_committed ? ' ' : '') + result.text.trim();
      if (_onResultCallback) _onResultCallback(interim, false);
    }
  });
  console.log('[STT] Faster-Whisper GPU actif ✓');
}

async function startListening(onResult, onEnd, opts) {
  if (_isListening) {
    stopListening();
    if (!(opts && (opts.force || opts.forceRestart))) {
      return true;
    }
  }

  _onResultCallback = onResult || null;
  _onEndCallback = onEnd || null;
  _committed = '';
  _segFinal = '';
  _sttGen++;
  var myGen = _sttGen;
  _isListening = true;
  _shouldKeepListening = true;

  try {
    // 1. Sur Electron PC : privilégier Faster-Whisper GPU sans jamais bloquer plus de 2.5s
    if (_isElectron()) {
      try {
        if (window.eva.stt && typeof window.eva.stt.reset === 'function') {
          try { await window.eva.stt.reset(); } catch (_) {}
        }
        if (_ipcSttReadyUnsub) { try { _ipcSttReadyUnsub(); } catch (_) {} _ipcSttReadyUnsub = null; }
        if (typeof window.eva.stt.onReady === 'function') {
          _ipcSttReadyUnsub = window.eva.stt.onReady(function(info) {
            if (_isListening && myGen === _sttGen && info && info.engine === 'whisper-gpu' && !_ipcSttActive) {
              console.log('[STT] Faster-Whisper prêt en arrière-plan -> bascule GPU ✓');
              _bindWhisperIpc(myGen);
            }
          });
        }
        var startPromise = window.eva.stt.start().catch(function(err) {
          return { success: false, error: err && err.message ? err.message : 'STT_START_ERR' };
        });
        startPromise.then(function(lateRes) {
          if (_isListening && myGen === _sttGen && !_ipcSttActive && lateRes && lateRes.success && lateRes.engine === 'whisper-gpu') {
            _bindWhisperIpc(myGen);
          }
        });
        var fastRace = await Promise.race([
          startPromise,
          new Promise(function(resolve) {
            setTimeout(function() { resolve({ timeout: true }); }, 2500);
          })
        ]);
        if (!_isListening || myGen !== _sttGen) return false;
        if (fastRace && fastRace.success && fastRace.engine === 'whisper-gpu') {
          _bindWhisperIpc(myGen);
          return true;
        }
        if (fastRace && fastRace.timeout) {
          console.log('[STT] Whisper en cours de démarrage (>2.5s) -> activation Vosk immédiate');
        }
      } catch (wErr) {
        console.warn('[STT] Whisper GPU indisponible, repli Vosk:', wErr);
      }
    }

    // 2. Sur Web / Mobile : libérer toute piste micro avant SpeechRecognition (sinon Android/iOS bloque le micro)
    if (prefersDirectSpeechRecognition()) {
      _stopStreamOnly();
      _webRecognition = _buildWebRecognition();
      if (_webRecognition) {
        _webRecognition.start();
        return true;
      }
    }

    // 3. Desktop Web (ou sans SpeechRecognition) : Vosk local si le modèle existe
    if (await _checkVoskModelAvailable()) {
      _mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      var voskStarted = await _startVoskSTT(_mediaStream);
      if (voskStarted) return true;
      // IMPORTANT : libérer _mediaStream si Vosk échoue avant Web Speech / Recorder !
      _stopStreamOnly();
    }

    // 4. Web Speech API générique
    if (_hasSpeechRecognition()) {
      _webRecognition = _buildWebRecognition();
      if (_webRecognition) {
        _webRecognition.start();
        return true;
      }
    }

    // 5. Fallback MediaRecorder + Gemini Audio (mobile Safari/Firefox sans SpeechRecognition)
    if (_canUseGeminiAudioFallback() && await _startGeminiRecorderFallback()) {
      return true;
    }

    throw new Error('Dictée vocale non supportée sur ce navigateur.');
  } catch (err) {
    console.error('[STT] Impossible de démarrer l\'écoute:', err);
    _isListening = false;
    _shouldKeepListening = false;
    _stopStreamOnly();
    if (typeof window.toast === 'function') window.toast('Erreur micro : ' + (err.message || err), 'error');
    if (_onEndCallback) {
      var cb = _onEndCallback;
      _onEndCallback = null;
      cb('');
    }
    return false;
  }
}

function stopListening() {
  if (!_isListening) return;
  _isListening = false;
  _shouldKeepListening = false;
  if (_webRestartTimer) { clearTimeout(_webRestartTimer); _webRestartTimer = null; }
  if (_segFinal) {
    _committed = (_committed ? _committed + ' ' : '') + _segFinal;
    _segFinal = '';
  }
  var savedFinal = _committed;
  var activeResultCb = _onResultCallback;
  var activeEndCb = _onEndCallback;
  _onResultCallback = null;
  _onEndCallback = null;

  // Si enregistrement MediaRecorder (fallback mobile sans SpeechRecognition)
  if (_mediaRecorder && _mediaRecorder.state !== 'inactive') {
    var rec = _mediaRecorder;
    var chunksRef = _recordedChunks;
    _mediaRecorder = null;
    _recordedChunks = [];
    rec.onstop = function() {
      _stopStreamOnly();
      var blob = new Blob(chunksRef, { type: rec.mimeType || 'audio/webm' });
      _transcribeBlobWithGemini(blob).then(function(txt) {
        var out = (txt || '').trim();
        if (out && activeResultCb) activeResultCb(out, true);
        if (activeEndCb) activeEndCb(out);
      }).catch(function() {
        if (activeEndCb) activeEndCb(savedFinal);
      });
    };
    try { rec.stop(); } catch (e) { _stopStreamOnly(); if (activeEndCb) activeEndCb(savedFinal); }
    _sttGen++;
    _committed = '';
    return;
  }

  // Nettoyage Vosk
  if (_scriptProcessor) { try { _scriptProcessor.disconnect(); } catch (e) {} _scriptProcessor = null; }
  _voskBoostBuf = null;
  if (_audioCtx) { try { _audioCtx.close(); } catch (e) {} _audioCtx = null; }
  if (_voskRecognizer) { try { _voskRecognizer.remove(); } catch (e) {} _voskRecognizer = null; }

  // Nettoyage Web Speech
  if (_webRecognition) { try { _webRecognition.stop(); } catch (e) {} }

  // Nettoyage flux micro
  _stopStreamOnly();

  // Nettoyage Electron IPC
  _sttGen++;
  _committed = '';
  if (_ipcSttReadyUnsub) { try { _ipcSttReadyUnsub(); } catch (e) {} _ipcSttReadyUnsub = null; }
  if (_ipcSttUnsub) { try { _ipcSttUnsub(); } catch (e) {} _ipcSttUnsub = null; }
  if (_ipcSttActive && _isElectron()) {
    _ipcSttActive = false;
    if (window.eva.stt && typeof window.eva.stt.reset === 'function') {
      try { window.eva.stt.reset(); } catch (e) {}
    }
    if (!(window.S && window.S.wakeWordOn)) {
      try { window.eva.stt.stop(); } catch (e) {}
    }
  }

  if (activeEndCb) activeEndCb(savedFinal);
}

function getIsListening() { return _isListening; }
function getCommitted() { return _committed; }
function resetCommitted() {
  _committed = '';
  _segFinal = '';
  _sttGen++;
  if (_voskRecognizer) {
    if (typeof _voskRecognizer.reset === 'function') {
      try { _voskRecognizer.reset(); } catch (e) {}
    } else if (typeof _voskRecognizer.retrieveFinalResult === 'function') {
      _dropNextVoskFinal = true;
      try { _voskRecognizer.retrieveFinalResult(); } catch (e) {}
      setTimeout(function() { _dropNextVoskFinal = false; }, 650);
    }
  }
  if (_isElectron() && window.eva.stt && typeof window.eva.stt.reset === 'function') {
    try { window.eva.stt.reset(); } catch (e) {}
  }
}

async function requestMicPermission() {
  if (prefersDirectSpeechRecognition()) return true;
  try {
    var s = await navigator.mediaDevices.getUserMedia({
      audio: { autoGainControl: true, echoCancellation: true, noiseSuppression: true }
    });
    s.getTracks().forEach(function(t) { t.stop(); });
    return true;
  } catch (e) { return false; }
}

function initSTT() { return true; }

window.EVASTS = {
  isSupported: isSupported,
  prefersDirectSpeechRecognition: prefersDirectSpeechRecognition,
  initSTT: initSTT,
  startListening: startListening,
  stopListening: stopListening,
  getIsListening: getIsListening,
  getCommitted: getCommitted,
  resetCommitted: resetCommitted,
  requestMicPermission: requestMicPermission,
  initVosk: _initVoskModel,
  getModel: function() { return _voskModel; },
  createRecognizer: async function(sr) {
    var m = await _initVoskModel();
    return m ? new m.KaldiRecognizer(sr || 16000) : null;
  }
};

})();
