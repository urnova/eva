/* =============================================================
   WAKE-WORD.JS — Détecteur de Mot de Réveil E.V.A (PC & Web)
   - Moteur principal : Vosk WebAssembly local (100% offline & gratuit)
   - Support hybride : Premier plan (Chat) & Arrière-plan (Mode Jarvis Overlay)
   - Filtrage acoustique & VAD pour 0 charge CPU inutile
   - Prévention d'écho / auto-écoute pendant la parole TTS
   ============================================================= */

(function() {
'use strict';

var isActive = false;
var state = 'idle'; // 'idle' | 'triggered' | 'busy'
var wakeWords = ['eva', 'éva', 'hey eva', 'e.v.a', 'eh va', 'eva,', 'éva,'];
var onCommandCallback = null;
var onWakeCallback = null;
var triggerTimer = null;
var currentUtterance = '';
var _silenceTimer = null;
var _lastDispatchTime = 0;
var _ignoreTranscriptUntil = 0;
var _dropNextVoskFinal = false;

function _flushActiveRecognizer() {
  if (_recognizer) {
    if (typeof _recognizer.reset === 'function') {
      try { _recognizer.reset(); } catch(_) {}
    } else if (typeof _recognizer.retrieveFinalResult === 'function') {
      _dropNextVoskFinal = true;
      try { _recognizer.retrieveFinalResult(); } catch(_) {}
      setTimeout(function() { _dropNextVoskFinal = false; }, 650);
    }
  }
  if (window.eva && window.eva.stt && typeof window.eva.stt.reset === 'function') {
    try { window.eva.stt.reset(); } catch(_) {}
  }
}

// Web Audio & Vosk
var _audioStream = null;
var _audioCtx = null;
var _scriptNode = null;
var _recognizer = null;
var _boostBuf = null;
var _isStarting = false;
var _ipcWhisperUnsub = null;
var _ipcReadyUnsub = null;
var _usingWhisperGPU = false;

// Fallback Web Speech (utilisé seulement si Vosk est indisponible dans un navigateur standard)
var _webRecognition = null;
var _webRestartTimer = null;

/* ══════════════════════════════════════════════════════════
   INITIALISATION
   ══════════════════════════════════════════════════════════ */
function init(config) {
  config = config || {};
  if (config.wakeWords && config.wakeWords.length) {
    wakeWords = config.wakeWords.map(function(w) { return w.toLowerCase().trim(); });
  }
  if (config.onCommand) onCommandCallback = config.onCommand;
  if (config.onWake) onWakeCallback = config.onWake;
}

function isSupported() {
  return true;
}

function isRunning() {
  return isActive;
}

/* ══════════════════════════════════════════════════════════
   VÉRIFICATION PREMIER PLAN VS ARRIÈRE-PLAN
   ══════════════════════════════════════════════════════════ */
var _isWindowVisibleOnScreen = true; // Par défaut au chargement dans le chat, la fenêtre principale est affichée

if (!window.eva && typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', function() {
    _isWindowVisibleOnScreen = !document.hidden;
  });
}

  // Suivi direct et précis de la visibilité de la fenêtre Electron (non minimisée, non masquée)
  if (typeof window !== 'undefined' && window.eva) {
  if (typeof window.eva.onWindowVisibility === 'function') {
    window.eva.onWindowVisibility(function(visible) {
      _isWindowVisibleOnScreen = !!visible;
      if (_isWindowVisibleOnScreen && window._isJarvisActive) {
        if (typeof window.closeJarvisConversation === 'function') window.closeJarvisConversation();
        else { window._isJarvisActive = false; window._jarvisListener = null; }
      }
      console.log('[WakeWord] Visibilité fenêtre mise à jour via Electron :', _isWindowVisibleOnScreen);
    });
  } else if (window.eva.window && typeof window.eva.window.onVisibility === 'function') {
    window.eva.window.onVisibility(function(visible) {
      _isWindowVisibleOnScreen = !!visible;
      if (_isWindowVisibleOnScreen && window._isJarvisActive) {
        if (typeof window.closeJarvisConversation === 'function') window.closeJarvisConversation();
        else { window._isJarvisActive = false; window._jarvisListener = null; }
      }
      console.log('[WakeWord] Visibilité fenêtre mise à jour via Electron window :', _isWindowVisibleOnScreen);
    });
  }

  // Interrogation initiale
  if (window.eva.window && typeof window.eva.window.isVisible === 'function') {
    window.eva.window.isVisible().then(function(v) {
      _isWindowVisibleOnScreen = !!v;
    }).catch(function() {});
  }
}

function _isBackgroundSync() {
  // 1. Sur Electron PC : faire confiance exclusivement à l'état réel de la fenêtre mainWindow
  if (typeof window !== 'undefined' && window.eva) {
    return !_isWindowVisibleOnScreen;
  }
  // 2. Sur navigateur standard : utiliser document.hidden
  if (typeof document !== 'undefined') {
    return !!document.hidden || document.visibilityState === 'hidden';
  }
  return false;
}

async function _isBackground() {
  return _isBackgroundSync();
}

/* ══════════════════════════════════════════════════════════
   ANALYSE DU TEXTE & DÉTECTION DU MOT-CLÉ
   ══════════════════════════════════════════════════════════ */
var _WAKE_PHONETIC_RE = /(?:^|[\s,;.!?:'"«»()])(?:(?:hey|ok|okay|oh|eh|hé|he|dis|dites|salut|bonjour|bonsoir|all[oô]|coucou)\s+)?(?:[eéèê]va|eva|e\.?\s*v\.?\s*a\.?|évas|evas|ivas?|et\s+vas?|est\s+vas?|eh\s+vas?|h[eé]\s+vas?|ais\s+vas?)(?=$|[\s,;.!?:'"«»()])/i;

function _findWakeMatch(transcript) {
  if (!transcript) return null;
  var t = String(transcript);
  var m = _WAKE_PHONETIC_RE.exec(t);
  if (m) {
    var raw = m[0];
    var lead = raw.match(/^[\s,;.!?:'"«»()]+/);
    var start = m.index + (lead ? lead[0].length : 0);
    var end = m.index + raw.length;
    return { index: start, length: end - start };
  }
  var lower = t.toLowerCase();
  var best = null;
  for (var i = 0; i < wakeWords.length; i++) {
    var w = wakeWords[i].replace(/^[\s,;.!?]+|[\s,;.!?]+$/g, '');
    if (!w) continue;
    var esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var re = new RegExp('(?:^|[\\s,;.!?:\'"«»()])(' + esc + ')(?=$|[\\s,;.!?:\'"«»()])', 'i');
    var wm = re.exec(lower);
    if (wm && (!best || wm[1].length > best.length)) {
      var l2 = wm[0].match(/^[\s,;.!?:'"«»()]+/);
      best = { index: wm.index + (l2 ? l2[0].length : 0), length: wm[1].length };
    }
  }
  return best;
}

function hasWakeWord(transcript) {
  return !!_findWakeMatch(transcript);
}

function extractCommand(transcript) {
  var match = _findWakeMatch(transcript);
  if (!match) return null;
  var after = String(transcript).substring(match.index + match.length).replace(/^[\s,;.!?:\-]+/, '').trim();
  return after || null;
}

/* ══════════════════════════════════════════════════════════
   DISPATCH DE LA COMMANDE
   ══════════════════════════════════════════════════════════ */
function _dispatchCommand(cmd) {
  if (!cmd || !cmd.trim()) return;
  var cleanCmd = cmd.trim();
  console.log('[WakeWord] Commande extraite :', cleanCmd);

  var inBackground = _isBackgroundSync();
  if (inBackground) {
    // Mode Jarvis en arrière-plan : bulle overlay + exécution + TTS forcé
    if (typeof window.handleJarvisWakeWord === 'function') {
      window.handleJarvisWakeWord(cleanCmd, cleanCmd);
    } else if (typeof window.handleJarvisVoiceCommand === 'function') {
      window.handleJarvisVoiceCommand(cleanCmd);
    } else if (onCommandCallback) {
      onCommandCallback(cleanCmd);
    }
  } else {
    // Premier plan : affichage et envoi direct dans le chat (jamais de ré-écoute auto type Jarvis)
    if (window._isJarvisActive) {
      if (typeof window.closeJarvisConversation === 'function') window.closeJarvisConversation();
      else { window._isJarvisActive = false; window._jarvisListener = null; }
    }
    if (window.setEvaStatusHeader) window.setEvaStatusHeader(null);
    if (typeof window.sendVoiceCommand === 'function') {
      window.sendVoiceCommand(cleanCmd);
    } else if (onCommandCallback) {
      onCommandCallback(cleanCmd);
    }
  }
}

/* ══════════════════════════════════════════════════════════
   TRAITEMENT DU FLUX RECONNU
   ══════════════════════════════════════════════════════════ */
function _handleTranscript(text, isFinal) {
  if (!isActive || !text || !text.trim()) return;
  if (_ignoreTranscriptUntil && Date.now() < _ignoreTranscriptUntil) return;

  // Anti-écho : ne pas écouter pendant qu'EVA parle ni dans les 800ms suivant l'arrêt de parole
  if (window.EVATTS && typeof window.EVATTS.isSpeaking === 'function' && window.EVATTS.isSpeaking()) {
    return;
  }
  if (window._lastTtsEndTime && (Date.now() - window._lastTtsEndTime < 800)) {
    return;
  }
  // Ne pas interférer avec l'enregistrement manuel au micro
  if (window.EVASTS && typeof window.EVASTS.getIsListening === 'function' && window.EVASTS.getIsListening()) {
    return;
  }

  // Hook prioritaire pour la boucle interactive du Mode Jarvis
  if (typeof window._jarvisListener === 'function') {
    try {
      var handled = window._jarvisListener(text, isFinal);
      if (handled) return;
    } catch(e) {
      console.warn('[WakeWord] Erreur listener Jarvis:', e);
    }
  }

  // Interruption vocale prioritaire d'une tâche CloudWorks ou génération en cours
  var isJarvisWorking = window._isJarvisActive && (window._jarvisState === 'processing' || window._jarvisState === 'answering');
  if ((window.S && (window.S.cwRunning || window.S.busy)) || isJarvisWorking) {
    var checkInterruption = text.toLowerCase().trim();
    if (/\b(stop|annule|annuler|arrête|arrete|interromps|interrompre|chut|tais-toi|tais toi|annule tout)\b/i.test(checkInterruption)) {
      if (window._isVoiceInterrupting) return;
      window._isVoiceInterrupting = true;
      setTimeout(function() { window._isVoiceInterrupting = false; }, 3000);
      console.log('[WakeWord] Interruption vocale détectée :', checkInterruption);
      if (typeof window.cancelCurrentCloudWorksTask === 'function') {
        window.cancelCurrentCloudWorksTask();
      }
      if (typeof window.stopGeneration === 'function') {
        window.stopGeneration();
      }
      if (window.EVATTS && typeof window.EVATTS.stopTTS === 'function') {
        window.EVATTS.stopTTS();
      }
      if (window.eva && window.eva.overlay) {
        window.eva.overlay.setState('thinking', 'Tâche interrompue.');
      }
      var now = Date.now();
      if (!window._lastInterruptionSpokenTime || (now - window._lastInterruptionSpokenTime > 4000)) {
        window._lastInterruptionSpokenTime = now;
        if (window.EVATTS && typeof window.EVATTS.speakText === 'function') {
          window.EVATTS.speakText("J'ai tout interrompu.", window.S ? window.S.config : {});
        }
      }
      state = 'idle';
      currentUtterance = '';
      setTimeout(function() {
        if (window.eva && window.eva.overlay) window.eva.overlay.hide();
        if (typeof window.closeJarvisConversation === 'function') window.closeJarvisConversation();
      }, 1500);
      return;
    }
    // Pendant que Jarvis traite ou qu'EVA parle, ignorer toute nouvelle entrée audio
    if (isJarvisWorking) {
      return;
    }
  }

  function _dispatchFinalCommand(cmdText) {
    if (!cmdText || !cmdText.trim()) return;
    if (triggerTimer) { clearTimeout(triggerTimer); triggerTimer = null; }
    if (_silenceTimer) { clearTimeout(_silenceTimer); _silenceTimer = null; }
    var finalCmd = cmdText.trim();
    console.log('[WakeWord] Commande finalisée et validée :', finalCmd);
    state = 'idle';
    _lastDispatchTime = Date.now();
    _ignoreTranscriptUntil = Date.now() + 750;
    currentUtterance = '';
    _flushActiveRecognizer();
    if (window.setEvaStatusHeader) window.setEvaStatusHeader(null);
    _dispatchCommand(finalCmd);
  }

  function _resetTriggerTimeout(ms) {
    if (triggerTimer) clearTimeout(triggerTimer);
    triggerTimer = setTimeout(function() {
      if (state === 'triggered') {
        console.log('[WakeWord] Timeout attente commande -> retour en veille');
        state = 'idle';
        currentUtterance = '';
        if (_silenceTimer) { clearTimeout(_silenceTimer); _silenceTimer = null; }
        if (window.setEvaStatusHeader) window.setEvaStatusHeader(null);
        if (_isBackgroundSync() && window.eva && window.eva.overlay) {
          window.eva.overlay.hide();
        }
      }
    }, ms || 8000);
  }

  var lower = text.toLowerCase().trim();

  // Vérifier si le segment ne contient STRICTEMENT rien d'autre qu'un wake-word (ex: "éva", "eva", "hey eva", "et va")
  function _isOnlyWakeWord(str) {
    if (!str) return true;
    var s = str.toLowerCase().trim().replace(/^[\s,\.!?]+|[\s,\.!?]+$/g, '');
    if (!s) return true;
    if (hasWakeWord(s) && !extractCommand(s)) return true;
    return wakeWords.some(function(w) { return s === w.replace(/^[\s,\.!?]+|[\s,\.!?]+$/g, ''); });
  }

  if (state === 'idle') {
    if (hasWakeWord(lower)) {
      console.log('[WakeWord] Mot-clé détecté dans :', lower);
      var cmd = extractCommand(lower);

      state = 'triggered';
      currentUtterance = (cmd && cmd.trim() && !_isOnlyWakeWord(cmd)) ? cmd.trim() : '';
      if (onWakeCallback) onWakeCallback();

      var isBg = _isBackgroundSync();
      if (isBg) {
        if (currentUtterance) {
          if (window.eva && window.eva.overlay) {
            window.eva.overlay.setState('listening', currentUtterance);
            window.eva.overlay.show('listening', currentUtterance);
          }
        } else {
          if (typeof window.handleJarvisWakeWord === 'function') {
            window.handleJarvisWakeWord(text, null);
          } else if (window.eva && window.eva.overlay) {
            window.eva.overlay.setState('listening', 'Je vous écoute... Posez votre question.');
            window.eva.overlay.show('listening', 'Je vous écoute... Posez votre question.');
          }
        }
      } else {
        if (window.setEvaStatusHeader) {
          window.setEvaStatusHeader('🎤 ' + (currentUtterance || 'PARLEZ MAINTENANT...'), 'listening');
        }
      }

      // Si Vosk a déjà finalisé avec une consigne valide (autre que juste le wake-word)
      if (isFinal && currentUtterance && currentUtterance.length > 1 && !_isOnlyWakeWord(currentUtterance)) {
        _dispatchFinalCommand(currentUtterance);
        return;
      }

      // Si consigne déjà partiellement prononcée dans le premier flux
      if (currentUtterance && currentUtterance.length > 1 && !_isOnlyWakeWord(currentUtterance)) {
        if (_silenceTimer) clearTimeout(_silenceTimer);
        _silenceTimer = setTimeout(function() {
          if (state === 'triggered' && currentUtterance && currentUtterance.length > 1 && !_isOnlyWakeWord(currentUtterance)) {
            _dispatchFinalCommand(currentUtterance);
          }
        }, 1100);
      }

      _resetTriggerTimeout(8000);
    }
  } else if (state === 'triggered') {
    // Dans l'état triggered, toute parole suivante constitue la consigne
    var candidateCmd = extractCommand(lower) || lower;
    candidateCmd = candidateCmd.trim();

    // Si le résultat est uniquement le mot-clé ("éva"), ignorer et rester en écoute
    if (_isOnlyWakeWord(candidateCmd)) {
      _resetTriggerTimeout(8000);
      return;
    }

    if (candidateCmd.length > 1) {
      currentUtterance = candidateCmd;

      // 1. Retour visuel temps réel sur la bulle
      var isBg = _isBackgroundSync();
      if (isBg && window.eva && window.eva.overlay) {
        window.eva.overlay.setState('listening', currentUtterance);
      } else if (window.setEvaStatusHeader) {
        window.setEvaStatusHeader('🎤 ' + currentUtterance, 'listening');
      }

      // 2. Repousser le timeout d'inactivité global car l'utilisateur parle
      _resetTriggerTimeout(8000);

      // 3. Détection de fin de parole :
      // A. Si Vosk donne isFinal -> dispatch immédiat
      if (isFinal) {
        _dispatchFinalCommand(currentUtterance);
        return;
      }

      // B. VAD silence : 1.1s de silence après la parole -> validation automatique
      if (_silenceTimer) clearTimeout(_silenceTimer);
      _silenceTimer = setTimeout(function() {
        if (state === 'triggered' && currentUtterance && currentUtterance.length > 1 && !_isOnlyWakeWord(currentUtterance)) {
          console.log('[WakeWord] Silence détecté (1.1s) -> validation commande :', currentUtterance);
          _dispatchFinalCommand(currentUtterance);
        }
      }, 1100);
    }
  }
}

/* ══════════════════════════════════════════════════════════
   MOTEUR VOSK WEBASSEMBLY (LOCAL)
   ══════════════════════════════════════════════════════════ */
async function _startVoskRecognizer() {
  try {
    if (!window.EVASTS || typeof window.EVASTS.createRecognizer !== 'function') {
      return false;
    }

    _recognizer = await window.EVASTS.createRecognizer(16000);
    if (!_recognizer) return false;

    var AudioContextClass = window.AudioContext || window.webkitAudioContext;
    _audioCtx = new AudioContextClass({ sampleRate: 16000 });

    _audioStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        sampleRate: 16000,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    });

    _recognizer.on('result', function(msg) {
      if (_dropNextVoskFinal) { _dropNextVoskFinal = false; return; }
      var txt = msg && msg.result && msg.result.text;
      if (txt) _handleTranscript(txt, true);
    });

    _recognizer.on('partialresult', function(msg) {
      if (_dropNextVoskFinal) return;
      var part = msg && msg.result && msg.result.partial;
      if (part) _handleTranscript(part, false);
    });

    var source = _audioCtx.createMediaStreamSource(_audioStream);
    _scriptNode = _audioCtx.createScriptProcessor(4096, 1, 1);
    _boostBuf = null;
    var _wwNoise = 0.0015;
    var _wwHang = 0;
    _scriptNode.onaudioprocess = function(ev) {
      if (!isActive || !_recognizer) return;
      if (_audioCtx && _audioCtx.state === 'suspended') {
        try { _audioCtx.resume(); } catch(e) {}
      }
      if (window.EVATTS && typeof window.EVATTS.isSpeaking === 'function' && window.EVATTS.isSpeaking()) return;
      try {
        var ch = ev.inputBuffer.getChannelData(0);
        var sum = 0;
        var peak = 0;
        for (var k = 0; k < ch.length; k++) {
          var s = ch[k];
          var a = s < 0 ? -s : s;
          if (a > peak) peak = a;
          sum += s * s;
        }
        var rms = Math.sqrt(sum / (ch.length || 1));
        var thr = Math.max(0.0028, _wwNoise * 2.2);
        if (rms > thr || peak > 0.012) {
          _wwHang = 5;
        } else {
          _wwNoise = Math.min(0.025, Math.max(0.0005, _wwNoise * 0.98 + rms * 0.02));
          if (_wwHang > 0) _wwHang--;
          else return;
        }
        if (peak > 0.0008 && peak < 0.35 && _audioCtx) {
          var gain = Math.min(8.0, 0.35 / peak);
          if (!_boostBuf || _boostBuf.length !== ch.length || _boostBuf.sampleRate !== ev.inputBuffer.sampleRate) {
            _boostBuf = _audioCtx.createBuffer(1, ch.length, ev.inputBuffer.sampleRate);
          }
          var dst = _boostBuf.getChannelData(0);
          for (var j = 0; j < ch.length; j++) {
            var v = ch[j] * gain;
            dst[j] = v > 0.92 ? 0.92 : (v < -0.92 ? -0.92 : v);
          }
          _recognizer.acceptWaveform(_boostBuf);
        } else {
          _recognizer.acceptWaveform(ev.inputBuffer);
        }
      } catch(e) {}
    };

    source.connect(_scriptNode);
    _scriptNode.connect(_audioCtx.destination);
    console.log('[WakeWord] Écoute locale Vosk active ✓');
    return true;
  } catch(err) {
    console.warn('[WakeWord] Échec démarrage Vosk:', err);
    return false;
  }
}

/* ══════════════════════════════════════════════════════════
   FALLBACK WEB SPEECH (POUR NAVIGATEURS CHROME/EDGE PURS)
   ══════════════════════════════════════════════════════════ */
function _startWebFallback() {
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return;

  try {
    if (!_webRecognition) {
      _webRecognition = new SR();
      _webRecognition.lang = 'fr-FR';
      _webRecognition.continuous = true;
      _webRecognition.interimResults = true;

      _webRecognition.onresult = function(ev) {
        for (var i = ev.resultIndex; i < ev.results.length; i++) {
          var item = ev.results[i];
          var t = item[0].transcript;
          _handleTranscript(t, item.isFinal);
        }
      };

      _webRecognition.onend = function() {
        if (isActive) {
          if (_webRestartTimer) clearTimeout(_webRestartTimer);
          _webRestartTimer = setTimeout(function() {
            if (isActive && _webRecognition) {
              try { _webRecognition.start(); } catch(e) {}
            }
          }, 400);
        }
      };

      _webRecognition.onerror = function(e) {
        if (e.error === 'network') {
          console.warn('[WakeWord] Fallback Web Speech indisponible en environnement Electron.');
          return;
        }
        if (isActive) {
          if (_webRestartTimer) clearTimeout(_webRestartTimer);
          _webRestartTimer = setTimeout(function() {
            if (isActive && _webRecognition) {
              try { _webRecognition.start(); } catch(e2) {}
            }
          }, 1000);
        }
      };
    }

    _webRecognition.start();
  } catch(e) {}
}

/* ══════════════════════════════════════════════════════════
   CONTRÔLE MARCHE / ARRÊT
   ══════════════════════════════════════════════════════════ */
function _stopVoskAndWeb() {
  if (_webRestartTimer) { clearTimeout(_webRestartTimer); _webRestartTimer = null; }
  if (_scriptNode) {
    try { _scriptNode.disconnect(); } catch(e) {}
    _scriptNode = null;
  }
  _boostBuf = null;
  if (_audioCtx) {
    try { _audioCtx.close(); } catch(e) {}
    _audioCtx = null;
  }
  if (_recognizer) {
    try { _recognizer.remove(); } catch(e) {}
    _recognizer = null;
  }
  if (_audioStream) {
    try {
      _audioStream.getTracks().forEach(function(t) { t.stop(); });
    } catch(e) {}
    _audioStream = null;
  }
  if (_webRecognition) {
    try { _webRecognition.stop(); } catch(e) {}
    _webRecognition = null;
  }
}

function _activateWhisperListener() {
  if (!isActive || !(window.eva && window.eva.stt)) return;
  if (_usingWhisperGPU && _ipcWhisperUnsub) return;
  _stopVoskAndWeb();
  _usingWhisperGPU = true;
  if (_ipcWhisperUnsub) { try { _ipcWhisperUnsub(); } catch(_) {} _ipcWhisperUnsub = null; }
  _ipcWhisperUnsub = window.eva.stt.onResult(function(ev) {
    if (!isActive || !ev || !ev.text) return;
    _handleTranscript(ev.text, !!ev.isFinal);
  });
  console.log('[WakeWord] Faster-Whisper GPU actif ✓');
}

async function start() {
  if (isActive || _isStarting) return;
  _isStarting = true;
  isActive = true;
  state = 'idle';
  currentUtterance = '';
  if (_audioCtx && _audioCtx.state === 'suspended') {
    try { await _audioCtx.resume(); } catch(e) {}
  }

  try {
    if (window.eva && window.eva.stt && typeof window.eva.stt.start === 'function') {
      if (_ipcReadyUnsub) { try { _ipcReadyUnsub(); } catch(_) {} _ipcReadyUnsub = null; }
      if (typeof window.eva.stt.onReady === 'function') {
        _ipcReadyUnsub = window.eva.stt.onReady(function(info) {
          if (isActive && info && info.engine === 'whisper-gpu' && !_usingWhisperGPU) {
            console.log('[WakeWord] Faster-Whisper prêt en arrière-plan -> bascule GPU ✓');
            _activateWhisperListener();
          }
        });
      }

      try {
        var startPromise = window.eva.stt.start().catch(function(err) {
          return { success: false, error: err && err.message ? err.message : 'STT_START_ERR' };
        });
        // Si Whisper met plus de 2.5s à booter (ex: chargement modèle/CUDA), démarrer Vosk tout de suite sans bloquer
        startPromise.then(function(lateRes) {
          if (isActive && !_usingWhisperGPU && lateRes && lateRes.success && lateRes.engine === 'whisper-gpu') {
            _activateWhisperListener();
          }
        });
        var fastRace = await Promise.race([
          startPromise,
          new Promise(function(resolve) {
            setTimeout(function() { resolve({ timeout: true }); }, 2500);
          })
        ]);
        if (fastRace && fastRace.success && fastRace.engine === 'whisper-gpu') {
          _activateWhisperListener();
          return;
        }
        if (fastRace && fastRace.timeout) {
          console.log('[WakeWord] Whisper en cours de démarrage (>2.5s) -> activation Vosk immédiate');
        }
      } catch(we) {
        console.warn('[WakeWord] Whisper GPU indisponible, repli Vosk:', we);
      }
    }
    if (!isActive || _usingWhisperGPU) return;
    var voskOk = await _startVoskRecognizer();
    if (!voskOk && isActive && !_usingWhisperGPU) {
      _startWebFallback();
    }
  } finally {
    _isStarting = false;
  }
}

function stop() {
  isActive = false;
  state = 'idle';
  currentUtterance = '';

  if (_ipcReadyUnsub) {
    try { _ipcReadyUnsub(); } catch(e) {}
    _ipcReadyUnsub = null;
  }
  if (_ipcWhisperUnsub) {
    try { _ipcWhisperUnsub(); } catch(e) {}
    _ipcWhisperUnsub = null;
  }
  if (_usingWhisperGPU) {
    _usingWhisperGPU = false;
    if (window.eva && window.eva.stt && typeof window.eva.stt.stop === 'function') {
      try { window.eva.stt.stop(); } catch(e) {}
    }
  }

  if (triggerTimer) { clearTimeout(triggerTimer); triggerTimer = null; }
  if (_silenceTimer) { clearTimeout(_silenceTimer); _silenceTimer = null; }
  _stopVoskAndWeb();

  if (window.setEvaStatusHeader) window.setEvaStatusHeader(null);
  console.log('[WakeWord] Veille vocale arrêtée.');
}

window.evaResetWakeWordState = function() {
  state = 'idle';
  currentUtterance = '';
  _lastDispatchTime = 0;
  _ignoreTranscriptUntil = Date.now() + 500;
  if (triggerTimer) { clearTimeout(triggerTimer); triggerTimer = null; }
  if (_silenceTimer) { clearTimeout(_silenceTimer); _silenceTimer = null; }
  _flushActiveRecognizer();
};

window.EVAWakeWord = {
  init: init,
  start: start,
  stop: stop,
  isRunning: isRunning,
  isSupported: isSupported,
  resetState: window.evaResetWakeWordState
};

})();
