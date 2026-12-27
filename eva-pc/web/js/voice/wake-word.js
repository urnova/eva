(function() {
'use strict';

var recognition = null;
var isActive = false;
var state = 'idle';
var wakeWords = ['eva', 'éva', 'hey eva', 'e.v.a', 'eh va', 'ok eva', 'dis eva', 'salut eva'];
var onCommandCallback = null;
var restartTimer = null;
var commandBuffer = '';
var ipcUnsub = null;
var ipcStoppedUnsub = null;
var _INTERRUPT_RE = /\b(stop|annule|annuler|arr[eê]te|chut|tais[- ]toi)\b/i;

function _isElectronStt() {
  return !!(window.eva && window.eva.stt && typeof window.eva.stt.start === 'function' && typeof window.eva.stt.onResult === 'function');
}

function init(config) {
  config = config || {};
  if (config.wakeWords && config.wakeWords.length) wakeWords = config.wakeWords;
  if (config.onCommand) onCommandCallback = config.onCommand;
}

function hasWakeWord(transcript) {
  var t = String(transcript || '').toLowerCase().trim();
  if (!t) return false;
  return wakeWords.some(function(w) { return t.includes(w); });
}

function extractCommand(transcript) {
  var s = String(transcript || '');
  var t = s.toLowerCase();
  var best = -1, bestLen = 0;
  for (var i = 0; i < wakeWords.length; i++) {
    var ww = String(wakeWords[i] || '').toLowerCase();
    var idx = ww ? t.indexOf(ww) : -1;
    if (idx !== -1 && ww.length > bestLen) {
      best = idx;
      bestLen = ww.length;
    }
  }
  if (best === -1) return null;
  var after = s.substring(best + bestLen).replace(/^[\s,.!?;:]+/, '').trim();
  return after || null;
}

function fireCommand(cmd) {
  var clean = String(cmd || '').trim();
  if (!clean) return;
  if (onCommandCallback) {
    onCommandCallback(clean);
  } else if (typeof window.sendVoiceCommand === 'function') {
    window.sendVoiceCommand(clean);
  }
}

function _handleInterrupt() {
  if (window.EVATTS && typeof window.EVATTS.stopTTS === 'function') {
    try { window.EVATTS.stopTTS(); } catch(_) {}
  }
  if (typeof window.stopGeneration === 'function') {
    try { window.stopGeneration(); } catch(_) {}
  }
  if (window.eva && window.eva.overlay && typeof window.eva.overlay.hide === 'function') {
    try { window.eva.overlay.hide(); } catch(_) {}
  }
  if (window._isJarvisActive && typeof window.closeJarvisConversation === 'function') {
    try { window.closeJarvisConversation(); } catch(_) {}
  }
}

function _handleElectronResult(result) {
  if (!isActive || !result || !result.text) return;
  var text = String(result.text || '').trim();
  var isFinal = !!result.isFinal;
  if (!text) return;

  // Priorité 1 : laisser le listener Jarvis (validation oui/non ou follow-up) consommer l'énoncé
  if (typeof window._jarvisListener === 'function') {
    try {
      var consumed = window._jarvisListener(text, isFinal);
      if (consumed) return;
    } catch(e) {
      console.warn('[WakeWord] Erreur _jarvisListener:', e);
    }
  }

  // Protection contre l'écho TTS (sauf mots d'interruption explicites)
  var isTtsActive = !!(window.EVATTS && typeof window.EVATTS.isSpeaking === 'function' && window.EVATTS.isSpeaking());
  var justEndedTts = !!(window._lastTtsEndTime && (Date.now() - window._lastTtsEndTime < 700));
  if (_INTERRUPT_RE.test(text) && (isTtsActive || window._isJarvisActive)) {
    _handleInterrupt();
    state = 'idle';
    commandBuffer = '';
    return;
  }
  if (isTtsActive || justEndedTts) return;

  // En arrière-plan PC, main.ts gère déjà wakeword:command -> jarvis:voiceCommand
  // Ne traiter ici que si le mode Jarvis n'est pas déjà en attente ou si l'utilisateur est au premier plan
  if (window.EVASTS && typeof window.EVASTS.getIsListening === 'function' && window.EVASTS.getIsListening()) return;

  if (state === 'idle') {
    if (hasWakeWord(text) && isFinal) {
      var cmd = extractCommand(text);
      if (cmd && cmd.length > 1) {
        fireCommand(cmd);
      } else {
        state = 'triggered';
        commandBuffer = '';
        if (window.setEvaStatusHeader) window.setEvaStatusHeader('🎤 PARLEZ...', 'listening');
      }
    }
  } else if (state === 'triggered') {
    commandBuffer = text;
    if (isFinal && commandBuffer.trim().length > 1) {
      var finalCmd = commandBuffer.trim();
      state = 'idle';
      commandBuffer = '';
      if (window.setEvaStatusHeader) window.setEvaStatusHeader(null);
      fireCommand(finalCmd);
    }
  }
}

function buildRecognition() {
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  var r = new SR();
  r.lang = (window.S && window.S.config && window.S.config.voiceLang) ||
    (window.EVAI18n && typeof window.EVAI18n.getLang === 'function' && window.EVAI18n.getLang() === 'en' ? 'en-US' : 'fr-FR');
  r.continuous = true;
  r.interimResults = true;
  r.maxAlternatives = 1;

  r.onresult = function(event) {
    for (var i = event.resultIndex; i < event.results.length; i++) {
      var result = event.results[i];
      var transcript = result[0].transcript;
      var isFinal = result.isFinal;

      if (state === 'idle') {
        if (hasWakeWord(transcript)) {
          if (isFinal) {
            var cmd = extractCommand(transcript);
            if (cmd && cmd.length > 1) {
              fireCommand(cmd);
            } else {
              state = 'triggered';
              commandBuffer = '';
              if (window.setEvaStatusHeader) window.setEvaStatusHeader('🎤 PARLEZ...', 'listening');
            }
          }
        }
      } else if (state === 'triggered') {
        commandBuffer = transcript;
        if (isFinal && commandBuffer.trim().length > 1) {
          var finalCmd = commandBuffer.trim();
          state = 'idle';
          commandBuffer = '';
          if (window.setEvaStatusHeader) window.setEvaStatusHeader(null);
          fireCommand(finalCmd);
        }
      }
    }
  };

  r.onend = function() {
    if (state === 'triggered' && commandBuffer.trim().length > 1) {
      var cmd = commandBuffer.trim();
      state = 'idle';
      commandBuffer = '';
      if (window.setEvaStatusHeader) window.setEvaStatusHeader(null);
      fireCommand(cmd);
      return;
    }
    state = 'idle';
    commandBuffer = '';
    if (!isActive) return;
    if (restartTimer) clearTimeout(restartTimer);
    restartTimer = setTimeout(function() {
      if (isActive && recognition) {
        try { recognition.start(); } catch(e) {}
      }
    }, 350);
  };

  r.onerror = function(e) {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      console.warn('[WakeWord] Microphone non autorisé.');
      isActive = false;
      state = 'idle';
      return;
    }
    state = 'idle';
    commandBuffer = '';
    if (!isActive) return;
    if (restartTimer) clearTimeout(restartTimer);
    restartTimer = setTimeout(function() {
      if (isActive && recognition) {
        try { recognition.start(); } catch(e2) {}
      }
    }, 1000);
  };

  return r;
}

function isSupported() {
  return _isElectronStt() || !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

function start() {
  if (!isSupported()) { console.warn('[WakeWord] Non supporté sur cette plateforme.'); return; }
  if (isActive) return;
  isActive = true;
  state = 'idle';
  commandBuffer = '';

  // Mode natif Electron PC : Faster-Whisper GPU / CPU / SAPI (fiable en arrière-plan)
  if (_isElectronStt()) {
    if (ipcUnsub) { try { ipcUnsub(); } catch(_) {} ipcUnsub = null; }
    if (ipcStoppedUnsub) { try { ipcStoppedUnsub(); } catch(_) {} ipcStoppedUnsub = null; }
    ipcUnsub = window.eva.stt.onResult(_handleElectronResult);
    if (typeof window.eva.stt.onStopped === 'function') {
      ipcStoppedUnsub = window.eva.stt.onStopped(function() {
        if (isActive && _isElectronStt()) {
          if (restartTimer) clearTimeout(restartTimer);
          restartTimer = setTimeout(function() {
            if (isActive && _isElectronStt()) {
              window.eva.stt.start().catch(function() {});
            }
          }, 1200);
        }
      });
    }
    window.eva.stt.start().catch(function(e) {
      console.warn('[WakeWord Electron] Erreur démarrage STT natif:', e);
    });
    return;
  }

  // Fallback navigateur Web Speech
  if (!recognition) recognition = buildRecognition();
  try {
    recognition.start();
  } catch(e) {
    if (restartTimer) clearTimeout(restartTimer);
    restartTimer = setTimeout(function() {
      if (isActive && recognition) {
        try { recognition.start(); } catch(e2) {}
      }
    }, 500);
  }
}

function stop() {
  isActive = false;
  state = 'idle';
  commandBuffer = '';
  if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; }
  if (ipcUnsub) { try { ipcUnsub(); } catch(_) {} ipcUnsub = null; }
  if (ipcStoppedUnsub) { try { ipcStoppedUnsub(); } catch(_) {} ipcStoppedUnsub = null; }
  if (_isElectronStt()) {
    var dictating = !!(window.EVASTS && typeof window.EVASTS.getIsListening === 'function' && window.EVASTS.getIsListening());
    if (!dictating && typeof window.eva.stt.stop === 'function') {
      try { window.eva.stt.stop(); } catch(_) {}
    }
  }
  if (recognition) {
    try { recognition.stop(); } catch(e) {}
    recognition = null;
  }
  if (window.setEvaStatusHeader) window.setEvaStatusHeader(null);
}

function resetState() {
  state = 'idle';
  commandBuffer = '';
  if (_isElectronStt() && typeof window.eva.stt.reset === 'function') {
    try { window.eva.stt.reset(); } catch(_) {}
  }
}

function isRunning() { return isActive; }

window.evaResetWakeWordState = resetState;
window.EVAWakeWord = {
  init: init,
  start: start,
  stop: stop,
  resetState: resetState,
  isRunning: isRunning,
  isSupported: isSupported
};
})();
