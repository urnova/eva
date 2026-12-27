/**
 * ═══════════════════════════════════════════════════════════════
 * E.V.A TTS MANAGER — window.EVATTS
 * Manager central de la synthèse vocale d'EVA
 *
 * Priorité des engines (configurée via S.config.voiceProvider) :
 *   1. 'eva-custom'  → Piper VITS (qualité max, cross-browser)
 *   2. 'kokoro'      → Kokoro TTS (si disponible)
 *   3. 'piper'       → Piper direct
 *   4. 'native'      → Web Speech API (fallback universel)
 *
 * NB : tts.js est chargé AVANT les engines specifiques (eva-custom-tts.js etc.)
 *      donc il initialise EVATTS avec des méthodes qui délèguent dynamiquement
 *      vers window.EvaCustomTTS / window.KokoroTTS / etc. une fois chargés.
 * ═══════════════════════════════════════════════════════════════
 */
(function() {
'use strict';

/* ── État interne ── */
var _speaking    = false;
var _muted       = false;
var _currentText = '';
var _skipTtsBtn  = null; /* bouton "couper la voix" dans le header */
var _elevenlabsAudio = null; /* Audio en cours pour ElevenLabs */
var _edgeAudio = null; /* Audio en cours pour Edge Neural TTS */
var _edgeAbort = false;
var _geminiAudio = null; /* Audio en cours pour Google Gemini TTS */
var _geminiAbort = false;
var _pollinationsAudio = null; /* Audio en cours pour Pollinations Audio */
var _elevenAbort = false;
var _openaiAbort = false;
var _poliAbort = false;
var _abortCtrl = null;
var _ttsGen = 0;

function _newSignal() {
  if (_abortCtrl) { try { _abortCtrl.abort(); } catch(_) {} }
  _abortCtrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  return _abortCtrl ? _abortCtrl.signal : undefined;
}

function _pcm16B64ToAudioBlob(b64, mimeType) {
  var raw = atob(b64);
  var bytes = new Uint8Array(raw.length);
  for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  if (mimeType && /wav|mpeg|mp3|ogg|mp4|webm/i.test(mimeType)) {
    return new Blob([bytes], { type: mimeType.split(';')[0] });
  }
  var rateMatch = String(mimeType || '').match(/rate=(\d+)/i);
  var sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
  var header = new ArrayBuffer(44);
  var v = new DataView(header);
  var writeStr = function(off, s) { for (var j = 0; j < s.length; j++) v.setUint8(off + j, s.charCodeAt(j)); };
  writeStr(0, 'RIFF');
  v.setUint32(4, 36 + bytes.length, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  writeStr(36, 'data');
  v.setUint32(40, bytes.length, true);
  return new Blob([header, bytes], { type: 'audio/wav' });
}
var _streamTimer = null;

/* ── Notification sans fallback vers un autre moteur TTS (débloque simplement le cycle vocal) ── */
var _lastTtsWarningTime = 0;
function _failTtsNoFallback(toastMsg, reason, onEnd) {
  var now = Date.now();
  if (toastMsg && window.toast && (now - _lastTtsWarningTime > 15000)) {
    _lastTtsWarningTime = now;
    try { window.toast(toastMsg, 'warning'); } catch(_) {}
  }
  if (reason) console.warn('[EVA TTS] Aucun fallback TTS — échec:', reason);
  window._lastTtsEndTime = Date.now();
  if (onEnd) onEnd();
}

function _splitTtsChunks(text, firstMax, nextMax) {
  var clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  var sentences = clean.match(/[^.!?\n]+(?:[.!?]+|$)/g) || [clean];
  var chunks = [];
  var buf = '';
  for (var i = 0; i < sentences.length; i++) {
    var s = sentences[i].trim();
    if (!s) continue;
    var limit = chunks.length === 0 ? (firstMax || 150) : (nextMax || 240);
    if (!buf) {
      if (s.length <= limit) {
        buf = s;
      } else {
        // Couper aux espaces si une phrase dépasse la limite
        var words = s.split(' ');
        for (var w = 0; w < words.length; w++) {
          var wd = words[w];
          if ((buf ? buf.length + 1 : 0) + wd.length > limit && buf) {
            chunks.push(buf);
            buf = wd;
            limit = nextMax || 240;
          } else {
            buf = buf ? (buf + ' ' + wd) : wd;
          }
        }
      }
    } else if (buf.length + 1 + s.length <= limit) {
      buf += ' ' + s;
    } else {
      chunks.push(buf);
      buf = s;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

function _speakEdgeFallback(text, cfg, onStart, onEnd) {
  try {
    var edgeEng = _getEngine(Object.assign({}, cfg || {}, { voiceProvider: 'edge-neural' }));
    if (edgeEng && typeof edgeEng.speak === 'function') {
      edgeEng.speak(text, cfg, onStart, onEnd);
      return;
    }
  } catch (_) {}
  _speakFallback(text, cfg, onStart, onEnd);
}

function _speakFallback(text, config, onStart, onEnd) {
  if (onStart) onStart();

  // 1. Tenter le moteur neuronal gratuit Piper VITS (EvaCustomTTS)
  if (window.EvaCustomTTS && typeof window.EvaCustomTTS.speak === 'function') {
    try {
      window.EvaCustomTTS.speak(text, config,
        function() { if (onStart) onStart(); },
        function() {
          window._lastTtsEndTime = Date.now();
          if (onEnd) onEnd();
        }
      );
      return;
    } catch(e) {
      console.warn('[EVA TTS] Échec EvaCustomTTS fallback:', e);
    }
  }

  // 2. Tenter Web Speech API standard
  if (typeof speechSynthesis !== 'undefined') {
    try {
      var utt = new SpeechSynthesisUtterance(text);
      utt.lang = 'fr-FR';
      utt.rate = 0.95;
      utt.onend = function() {
        window._lastTtsEndTime = Date.now();
        if (onEnd) onEnd();
      };
      utt.onerror = function() {
        window._lastTtsEndTime = Date.now();
        if (onEnd) onEnd();
      };
      speechSynthesis.speak(utt);
      return;
    } catch(e) {}
  }

  // 3. Tenter SAPI Windows si disponible sur PC
  if (window.eva && window.eva.tts) {
    window.eva.tts.speak(text).then(function() {
      window._lastTtsEndTime = Date.now();
      if (onEnd) onEnd();
    }).catch(function() {
      window._lastTtsEndTime = Date.now();
      if (onEnd) onEnd();
    });
  } else {
    window._lastTtsEndTime = Date.now();
    if (onEnd) onEnd();
  }
}

/* ── Appel le bon engine selon la config (Respect absolu du provider choisi) ── */
function _getEngine(config) {
  var prov = (config && config.voiceProvider) ||
             (window.S && window.S.config && window.S.config.voiceProvider) ||
             'edge-neural';
  if (prov === 'eva-custom' || prov === 'piper-vits' || prov === 'piper') {
    prov = 'edge-neural';
  }

  if (prov === 'edge-neural') {
    return {
      speak: function(text, cfg, onStart, onEnd) {
        var _activeLang = (window.S && window.S.profile && window.S.profile.lang) ||
                          (window.EVAI18n && typeof window.EVAI18n.getLang === 'function' && window.EVAI18n.getLang()) || 'fr';
        var _defaultEdgeVoice = /^en/i.test(_activeLang) ? 'en-US-JennyNeural'
                              : (/^es/i.test(_activeLang) ? 'es-ES-ElviraNeural' : 'fr-FR-DeniseNeural');
        var voice = (cfg && cfg.edgeVoice) ||
                    (window.S && window.S.config && window.S.config.edgeVoice) ||
                    _defaultEdgeVoice;
        var sr = parseFloat((cfg && cfg.speechRate) || (window.S && window.S.config && window.S.config.speechRate) || 1) || 1;
        var pct = Math.round((sr - 1) * 100);
        var rateStr = (pct >= 0 ? '+' : '') + pct + '%';

        _edgeAbort = false;
        var myGen = _ttsGen;
        if (onStart) onStart();
        if (window.eva && window.eva.tts && window.eva.tts.setMicPaused) {
          try { window.eva.tts.setMicPaused(true); } catch(_) {}
        }

        var finishEdge = function(aborted) {
          _edgeAudio = null;
          if (window.eva && window.eva.tts && window.eva.tts.setMicPaused) {
            try { window.eva.tts.setMicPaused(false); } catch(_) {}
          }
          window._lastTtsEndTime = Date.now();
          if (!aborted && myGen === _ttsGen && onEnd) onEnd();
        };

        var fallbackEdge = function() {
          if (_edgeAbort || myGen !== _ttsGen) { finishEdge(true); return; }
          _edgeAudio = null;
          if (window.eva && window.eva.tts && typeof window.eva.tts.speak === 'function') {
            window.eva.tts.speak(text).then(function() {
              finishEdge(_edgeAbort || myGen !== _ttsGen);
            }).catch(function() {
              try { _speakNative(text, cfg); } catch(_) {}
              finishEdge(_edgeAbort || myGen !== _ttsGen);
            });
          } else {
            try { _speakNative(text, cfg); } catch(_) {}
            finishEdge(_edgeAbort || myGen !== _ttsGen);
          }
        };

        var playBlobOrB64 = function(src, isBlob) {
          if (_edgeAbort || myGen !== _ttsGen) {
            if (isBlob) try { URL.revokeObjectURL(src); } catch(_) {}
            finishEdge(true);
            return;
          }
          _edgeAudio = new Audio(src);
          _edgeAudio.onended = function() {
            if (isBlob) try { URL.revokeObjectURL(src); } catch(_) {}
            finishEdge(_edgeAbort || myGen !== _ttsGen);
          };
          _edgeAudio.onerror = function() {
            if (isBlob) try { URL.revokeObjectURL(src); } catch(_) {}
            fallbackEdge();
          };
          _edgeAudio.play().catch(function(err) {
            console.warn('[EVA TTS Edge] Lecture bloquée, repli vocal natif:', err);
            if (isBlob) try { URL.revokeObjectURL(src); } catch(_) {}
            fallbackEdge();
          });
        };

        if (window.eva && window.eva.tts && typeof window.eva.tts.edgeSpeak === 'function') {
          window.eva.tts.edgeSpeak(text, voice, rateStr).then(function(res) {
            if (_edgeAbort || myGen !== _ttsGen) { finishEdge(true); return; }
            if (res && res.success && res.audioBase64) {
              playBlobOrB64('data:audio/mpeg;base64,' + res.audioBase64, false);
            } else {
              throw new Error((res && res.error) || 'EDGE_IPC_FAILED');
            }
          }).catch(function(err) {
            if (_edgeAbort || myGen !== _ttsGen) { finishEdge(true); return; }
            console.warn('[EVA TTS Edge PC] Indisponible, repli SAPI/natif:', err);
            fallbackEdge();
          });
        } else {
          fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: _newSignal(),
            body: JSON.stringify({ text: text, voice: voice, rate: rateStr })
          }).then(function(r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.blob();
          }).then(function(blob) {
            if (_edgeAbort || myGen !== _ttsGen) { finishEdge(true); return; }
            playBlobOrB64(URL.createObjectURL(blob), true);
          }).catch(function(err) {
            if (_edgeAbort || myGen !== _ttsGen || (err && err.name === 'AbortError')) { finishEdge(true); return; }
            console.warn('[EVA TTS Edge API] Indisponible, repli natif:', err);
            fallbackEdge();
          });
        }
      },
      stop: function() {
        _edgeAbort = true;
        if (_edgeAudio) {
          try { _edgeAudio.pause(); } catch(_) {}
          _edgeAudio = null;
        }
        if (window.eva && window.eva.tts && window.eva.tts.setMicPaused) {
          try { window.eva.tts.setMicPaused(false); } catch(_) {}
        }
        window._lastTtsEndTime = Date.now();
      },
      isReady: function() { return true; }
    };
  }

  if (prov === 'gemini-tts') {
    return {
      speak: function(text, cfg, onStart, onEnd) {
        var key = ((cfg && (cfg.geminiTtsApiKey || cfg.geminiApiKey)) ||
                   (window.S && window.S.config && (window.S.config.geminiTtsApiKey || window.S.config.geminiApiKey)) || '').trim();
        var voiceName = (cfg && cfg.geminiTtsVoice) ||
                        (window.S && window.S.config && window.S.config.geminiTtsVoice) ||
                        'Aoede';
        if (!key) {
          _failTtsNoFallback('Clé Gemini manquante pour Gemini TTS', 'MISSING_GEMINI_KEY', onEnd);
          return;
        }
        var chunks = _splitTtsChunks(text, 180, 420);
        if (!chunks.length) { if (onEnd) onEnd(); return; }

        _geminiAbort = false;
        var myGen = _ttsGen;
        var sig = _newSignal();
        var started = false;
        var finishGem = function(aborted) {
          _geminiAudio = null;
          if (window.eva && window.eva.tts && window.eva.tts.setMicPaused) {
            try { window.eva.tts.setMicPaused(false); } catch(_) {}
          }
          window._lastTtsEndTime = Date.now();
          if (!aborted && myGen === _ttsGen && onEnd) onEnd();
        };

        var fetchChunk = function(chunkText, isFirstChunk) {
          var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
          var timedOut = false;
          var timeoutMs = isFirstChunk ? 15000 : 25000;
          var timer = ctrl ? setTimeout(function() { timedOut = true; try { ctrl.abort(); } catch(_) {} }, timeoutMs) : null;
          var onMasterAbort = function() { if (ctrl) try { ctrl.abort(); } catch(_) {} };
          if (sig && typeof sig.addEventListener === 'function') {
            if (sig.aborted) { if (timer) clearTimeout(timer); return Promise.reject(new Error('ABORTED')); }
            sig.addEventListener('abort', onMasterAbort, { once: true });
          }
          return fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=' + encodeURIComponent(key), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrl ? ctrl.signal : undefined,
            body: JSON.stringify({
              contents: [{ parts: [{ text: chunkText }] }],
              generationConfig: {
                responseModalities: ['AUDIO'],
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceName } } }
              }
            })
          }).then(function(r) {
            return r.json().catch(function() { return {}; }).then(function(j) { return { ok: r.ok, status: r.status, data: j }; });
          }).then(function(res) {
            if (timer) clearTimeout(timer);
            if (!res.ok) throw new Error((res.data && res.data.error && res.data.error.message) || ('Gemini TTS HTTP ' + res.status));
            var parts = (res.data && res.data.candidates && res.data.candidates[0] && res.data.candidates[0].content && res.data.candidates[0].content.parts) || [];
            var audioPart = parts.find(function(p) { return p && p.inlineData && p.inlineData.data; });
            if (!audioPart) throw new Error('Audio Gemini absent de la réponse');
            return _pcm16B64ToAudioBlob(audioPart.inlineData.data, audioPart.inlineData.mimeType);
          }).catch(function(err) {
            if (timer) clearTimeout(timer);
            if (timedOut) {
              var te = new Error('GEMINI_TTS_TIMEOUT');
              te.isTimeout = true;
              throw te;
            }
            throw err;
          });
        };

        var playBlob = function(blob) {
          return new Promise(function(resolve, reject) {
            if (_geminiAbort || myGen !== _ttsGen) { resolve(true); return; }
            var url = URL.createObjectURL(blob);
            var aud = new Audio(url);
            _geminiAudio = aud;
            var sr = parseFloat((cfg && cfg.speechRate) || (window.S && window.S.config && window.S.config.speechRate) || 1) || 1;
            try { aud.playbackRate = Math.min(1.6, Math.max(0.7, sr)); } catch(_) {}
            aud.onended = function() { try { URL.revokeObjectURL(url); } catch(_) {} resolve(false); };
            aud.onerror = function() { try { URL.revokeObjectURL(url); } catch(_) {} resolve(false); };
            aud.play().catch(function(err) {
              try { URL.revokeObjectURL(url); } catch(_) {}
              reject(err);
            });
          });
        };

        if (onStart) onStart();
        if (window.eva && window.eva.tts && window.eva.tts.setMicPaused) {
          try { window.eva.tts.setMicPaused(true); } catch(_) {}
        }

        (async function() {
          var nextPromise = fetchChunk(chunks[0], true);
          for (var ci = 0; ci < chunks.length; ci++) {
            if (_geminiAbort || myGen !== _ttsGen) { finishGem(true); return; }
            var curBlob = await nextPromise;
            if (_geminiAbort || myGen !== _ttsGen) { finishGem(true); return; }
            started = true;
            // Précharger le morceau suivant pendant la lecture du morceau courant
            nextPromise = (ci + 1 < chunks.length) ? fetchChunk(chunks[ci + 1], false).catch(function(e) { return { _err: e }; }) : null;
            await playBlob(curBlob);
            if (nextPromise) {
              var peek = await nextPromise;
              if (peek && peek._err) throw peek._err;
              nextPromise = Promise.resolve(peek);
            }
          }
          finishGem(false);
        })().catch(function(err) {
          if (_geminiAbort || myGen !== _ttsGen || (err && (err.name === 'AbortError' && !err.isTimeout))) {
            finishGem(true);
            return;
          }
          console.warn('[EVA TTS Gemini] Erreur (aucun fallback):', (err && err.message) || err);
          _geminiAudio = null;
          if (!started && window.toast) {
            try {
              window.toast(err && err.isTimeout ? 'Gemini TTS : délai dépassé' : 'Gemini TTS indisponible', 'warning');
            } catch(_) {}
          }
          finishGem(false);
        });
      },
      stop: function() {
        _geminiAbort = true;
        if (_geminiAudio) {
          try { _geminiAudio.pause(); _geminiAudio.src = ''; } catch(_) {}
          _geminiAudio = null;
        }
        if (window.eva && window.eva.tts && window.eva.tts.setMicPaused) {
          try { window.eva.tts.setMicPaused(false); } catch(_) {}
        }
        window._lastTtsEndTime = Date.now();
      },
      isReady: function() { return true; }
    };
  }

  if (prov === 'pollinations-audio') {
    return {
      speak: function(text, cfg, onStart, onEnd) {
        var voice = (cfg && cfg.pollinationsAudioVoice) || (window.S && window.S.config && window.S.config.pollinationsAudioVoice) || 'nova';
        var pKey = ((cfg && cfg.pollinationsApiKey) || (window.S && window.S.config && window.S.config.pollinationsApiKey) || '').trim();
        if (!pKey) {
          /* Classic text.pollinations.ai/?model=openai-audio n'existe plus (404). Sans clé Pollinations, basculer proprement sur Edge Neural gratuit. */
          var edgeFallback = _getEngine(Object.assign({}, cfg || {}, { voiceProvider: 'edge-neural' }));
          if (edgeFallback && edgeFallback.speak) {
            edgeFallback.speak(text, cfg, onStart, onEnd);
            return;
          }
          _failTtsNoFallback('Clé API Pollinations requise pour Pollinations Audio', 'MISSING_POLLINATIONS_KEY', onEnd);
          return;
        }
        _poliAbort = false;
        var myGen = _ttsGen;
        if (onStart) onStart();
        if (window.eva && window.eva.tts && window.eva.tts.setMicPaused) {
          try { window.eva.tts.setMicPaused(true); } catch(_) {}
        }
        var finishPoli = function(aborted) {
          _pollinationsAudio = null;
          if (window.eva && window.eva.tts && window.eva.tts.setMicPaused) {
            try { window.eva.tts.setMicPaused(false); } catch(_) {}
          }
          window._lastTtsEndTime = Date.now();
          if (!aborted && myGen === _ttsGen && onEnd) onEnd();
        };
        fetch('https://gen.pollinations.ai/v1/audio/speech', {
          method: 'POST',
          signal: _newSignal(),
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + pKey },
          body: JSON.stringify({ model: 'openai/tts-1', input: String(text || '').slice(0, 1500), voice: voice, response_format: 'mp3' })
        })
          .then(function(r) {
            var ct = String(r.headers.get('content-type') || '').toLowerCase();
            if (!r.ok || ct.includes('json') || ct.includes('text')) throw new Error('HTTP ' + r.status);
            return r.blob();
          })
          .then(function(blob) {
            if (_poliAbort || myGen !== _ttsGen) { finishPoli(true); return; }
            var bUrl = URL.createObjectURL(blob);
            _pollinationsAudio = new Audio(bUrl);
            _pollinationsAudio.onended = function() { try { URL.revokeObjectURL(bUrl); } catch(_) {} finishPoli(_poliAbort || myGen !== _ttsGen); };
            _pollinationsAudio.onerror = function() { try { URL.revokeObjectURL(bUrl); } catch(_) {} finishPoli(_poliAbort || myGen !== _ttsGen); };
            _pollinationsAudio.play().catch(function() {
              try { URL.revokeObjectURL(bUrl); } catch(_) {}
              finishPoli(_poliAbort || myGen !== _ttsGen);
            });
          })
          .catch(function(err) {
            if (_poliAbort || myGen !== _ttsGen || (err && err.name === 'AbortError')) { finishPoli(true); return; }
            console.warn('[EVA TTS Pollinations] Erreur:', err);
            finishPoli(false);
          });
      },
      stop: function() {
        _poliAbort = true;
        if (_pollinationsAudio) {
          try { _pollinationsAudio.pause(); _pollinationsAudio.src = ''; } catch(_) {}
          _pollinationsAudio = null;
        }
        window._lastTtsEndTime = Date.now();
      },
      isReady: function() { return true; }
    };
  }
  if (prov === 'kokoro' || prov === 'eva') {
    return window.KokoroTTS || null;
  }
  if (prov === 'sapi') {
    if (window.eva && window.eva.tts) {
      return {
        speak: function(text, cfg, onStart, onEnd) {
          if (onStart) onStart();
          window.eva.tts.speak(text).then(function() {
            window._lastTtsEndTime = Date.now();
            if (onEnd) onEnd();
          }).catch(function() {
            window._lastTtsEndTime = Date.now();
            if (onEnd) onEnd();
          });
        },
        stop: function() {
          window.eva.tts.stop();
          window._lastTtsEndTime = Date.now();
        },
        isReady: function() { return true; }
      };
    }
  }
  if (prov === 'elevenlabs') {
    /* Engine ElevenLabs inline — Haute fidélité audio */
    return {
      speak: function(text, cfg, onStart, onEnd) {
        var key = (cfg && cfg.elevenLabsApiKey) ||
                  (window.S && window.S.config && window.S.config.elevenLabsApiKey) ||
                  null;
        var voiceId = (cfg && cfg.elevenLabsVoiceId) ||
                      (window.S && window.S.config && window.S.config.elevenLabsVoiceId) ||
                      '21m00Tcm4TlvDq8ikWAM'; /* Rachel par défaut */

        if (!key) {
          _failTtsNoFallback("Clé ElevenLabs manquante", 'MISSING_ELEVENLABS_KEY', onEnd);
          return;
        }

        _elevenAbort = false;
        var myGenEleven = _ttsGen;
        if (onStart) onStart();

        fetch('https://api.elevenlabs.io/v1/text-to-speech/' + encodeURIComponent(voiceId) + '/stream', {
          method: 'POST',
          signal: _newSignal(),
          headers: {
            'Content-Type': 'application/json',
            'xi-api-key': key
          },
          body: JSON.stringify({
            text: text,
            model_id: 'eleven_multilingual_v2',
            voice_settings: { stability: 0.45, similarity_boost: 0.80 }
          })
        }).then(function(r) {
          if (r.status === 429) {
            throw new Error('QUOTA_EXCEEDED');
          }
          if (r.status === 401 || r.status === 403) {
            throw new Error('INVALID_KEY');
          }
          if (!r.ok) throw new Error('ElevenLabs HTTP ' + r.status);
          return r.blob();
        }).then(function(blob) {
          if (_elevenAbort || myGenEleven !== _ttsGen) { if (onEnd) onEnd(); return; }
          var url = URL.createObjectURL(blob);
          _elevenlabsAudio = new Audio(url);
          _elevenlabsAudio.onended = function() {
            try { URL.revokeObjectURL(url); } catch(e) {}
            _elevenlabsAudio = null;
            window._lastTtsEndTime = Date.now();
            if (myGenEleven === _ttsGen && onEnd) onEnd();
          };
          _elevenlabsAudio.onerror = function() {
            try { URL.revokeObjectURL(url); } catch(e) {}
            _elevenlabsAudio = null;
            window._lastTtsEndTime = Date.now();
            if (myGenEleven === _ttsGen && onEnd) onEnd();
          };
          _elevenlabsAudio.play().catch(function(e) {
            console.warn('[EVA TTS] Lecture audio ElevenLabs bloquée:', e);
            _elevenlabsAudio = null;
            window._lastTtsEndTime = Date.now();
            if (myGenEleven === _ttsGen && onEnd) onEnd();
          });
        }).catch(function(e) {
          if (_elevenAbort || myGenEleven !== _ttsGen || (e && e.name === 'AbortError')) return;
          console.error('[EVA TTS] ElevenLabs erreur:', e);
          _elevenlabsAudio = null;
          var msg = (e && e.message) ? e.message : String(e);
          if (msg.includes('QUOTA_EXCEEDED') || msg.includes('429') || msg.includes('quota') || msg.includes('credit')) {
            _failTtsNoFallback("Quota vocal ElevenLabs atteint", msg, function() { if (myGenEleven === _ttsGen && onEnd) onEnd(); });
          } else if (msg.includes('INVALID_KEY') || msg.includes('401') || msg.includes('403')) {
            _failTtsNoFallback("Clé ElevenLabs invalide", msg, function() { if (myGenEleven === _ttsGen && onEnd) onEnd(); });
          } else {
            _failTtsNoFallback("ElevenLabs indisponible", msg, function() { if (myGenEleven === _ttsGen && onEnd) onEnd(); });
          }
        });
      },
      stop: function() {
        _elevenAbort = true;
        if (_elevenlabsAudio) {
          try { _elevenlabsAudio.pause(); _elevenlabsAudio.src = ''; } catch(e) {}
          _elevenlabsAudio = null;
        }
        window._lastTtsEndTime = Date.now();
      },
      isReady: function() { return true; }
    };
  }
  if (prov === 'openai') {
    return {
      speak: function(text, cfg, onStart, onEnd) {
        var key = (cfg && (cfg.openAITTSApiKey || cfg.openaiApiKey)) ||
                  (window.S && window.S.config && (window.S.config.openAITTSApiKey || window.S.config.openaiApiKey));
        var voice = (cfg && cfg.openAITTSVoice) ||
                    (window.S && window.S.config && window.S.config.openAITTSVoice) || 'nova';
        if (!key) {
          _failTtsNoFallback("Clé OpenAI TTS manquante", 'MISSING_OPENAI_KEY', onEnd);
          return;
        }
        _openaiAbort = false;
        var myGenOai = _ttsGen;
        if (onStart) onStart();
        fetch('https://api.openai.com/v1/audio/speech', {
          method: 'POST',
          signal: _newSignal(),
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
          body: JSON.stringify({ model: 'tts-1', input: text, voice: voice, response_format: 'mp3' })
        }).then(function(r) {
          if (r.status === 429) throw new Error('QUOTA_EXCEEDED');
          if (r.status === 401 || r.status === 403) throw new Error('INVALID_KEY');
          if (!r.ok) throw new Error('OpenAI TTS HTTP ' + r.status);
          return r.blob();
        }).then(function(blob) {
          if (_openaiAbort || myGenOai !== _ttsGen) { if (onEnd) onEnd(); return; }
          var url = URL.createObjectURL(blob);
          window._openaiAudio = new Audio(url);
          window._openaiAudio.onended = function() {
            try { URL.revokeObjectURL(url); } catch(e) {}
            window._openaiAudio = null;
            window._lastTtsEndTime = Date.now();
            if (myGenOai === _ttsGen && onEnd) onEnd();
          };
          window._openaiAudio.onerror = function() {
            try { URL.revokeObjectURL(url); } catch(e) {}
            window._openaiAudio = null;
            window._lastTtsEndTime = Date.now();
            if (myGenOai === _ttsGen && onEnd) onEnd();
          };
          window._openaiAudio.play().catch(function() {
            window._openaiAudio = null;
            window._lastTtsEndTime = Date.now();
            if (myGenOai === _ttsGen && onEnd) onEnd();
          });
        }).catch(function(e) {
          if (_openaiAbort || myGenOai !== _ttsGen || (e && e.name === 'AbortError')) return;
          console.error('[EVA TTS] OpenAI TTS erreur:', e);
          window._openaiAudio = null;
          var msg = (e && e.message) ? e.message : String(e);
          if (msg.includes('QUOTA_EXCEEDED') || msg.includes('429') || msg.includes('quota')) {
            _failTtsNoFallback("Quota vocal OpenAI atteint", msg, function() { if (myGenOai === _ttsGen && onEnd) onEnd(); });
          } else {
            _failTtsNoFallback("OpenAI TTS indisponible", msg, function() { if (myGenOai === _ttsGen && onEnd) onEnd(); });
          }
        });
      },
      stop: function() {
        _openaiAbort = true;
        if (window._openaiAudio) {
          try { window._openaiAudio.pause(); window._openaiAudio.src = ''; } catch(e) {}
          window._openaiAudio = null;
        }
        window._lastTtsEndTime = Date.now();
      },
      isReady: function() { return true; }
    };
  }
  /* 'native' / fallback */
  return null; /* on utilisera Web Speech directement */
}

/* ── Fallback Web Speech — optimisé pour Electron (voix chargées en async) ── */
var _voicesReady = false;
var _voicesCache = null;

function _ensureVoices(cb) {
  if (_voicesReady && _voicesCache) { cb(_voicesCache); return; }
  if (typeof speechSynthesis === 'undefined') { cb([]); return; }

  var voices = speechSynthesis.getVoices();
  if (voices && voices.length > 0) {
    _voicesCache = voices; _voicesReady = true; cb(voices); return;
  }
  /* Electron / Chromium charge les voix de manière asynchrone */
  speechSynthesis.onvoiceschanged = function() {
    _voicesCache = speechSynthesis.getVoices() || [];
    _voicesReady = true;
    cb(_voicesCache);
  };
  /* Timeout de sécurité 2s */
  setTimeout(function() {
    if (!_voicesReady) {
      _voicesCache = speechSynthesis.getVoices() || [];
      _voicesReady = true;
      cb(_voicesCache);
    }
  }, 2000);
}

function _speakNative(text, config) {
  var myGen = _ttsGen;
  var wantedUri = (config && config.nativeVoiceURI) || (window.S && window.S.config && window.S.config.nativeVoiceURI) || '';
  if (wantedUri && wantedUri !== '__sapi__' && typeof speechSynthesis !== 'undefined') {
    _speakWebSpeech(text, config);
    return;
  }
  if (window.eva && window.eva.tts && typeof window.eva.tts.speak === 'function') {
    _speaking = true;
    _updateSkipBtn();
    window.eva.tts.speak(text)
      .then(function() { _speaking = false; _updateSkipBtn(); if (myGen === _ttsGen) _onSpeakEnd(); })
      .catch(function() { _speaking = false; _updateSkipBtn(); if (myGen === _ttsGen) _speakWebSpeech(text, config); });
    return;
  }
  if (window.eva && window.eva.system && window.eva.system.exec) {
    _speakPowerShell(text, config);
    return;
  }
  _speakWebSpeech(text, config);
}

// TTS via PowerShell Windows Speech API — fonctionne toujours sur Windows
function _speakPowerShell(text, config) {
  if (!window.eva || !window.eva.system || !window.eva.system.exec) return;
  // Échapper les guillemets simples pour PowerShell
  var safe = text.replace(/'/g, "''").replace(/[\r\n]+/g, ' ').substring(0, 800);
  var rate = parseFloat(config && config.speechRate);
  // Rate PowerShell: -10 (lent) à +10 (rapide), 0 = normal, 2 = légèrement plus rapide
  var psRate = (rate && rate !== 1.0) ? Math.round((rate - 1.0) * 5) : 1;
  var cmd = [
    'Add-Type -AssemblyName System.Speech;',
    '$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;',
    'try { $s.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::Female,[System.Speech.Synthesis.VoiceAge]::Adult,0,[System.Globalization.CultureInfo]::new("fr-FR")) } catch {};',
    '$s.Rate=' + psRate + ';',
    "$s.Speak('" + safe + "');"
  ].join(' ');

  _speaking = true;
  _updateSkipBtn();
  if (window.eva && window.eva.tts && window.eva.tts.setMicPaused) {
    try { window.eva.tts.setMicPaused(true); } catch(_) {}
  }
  window.eva.system.exec('powershell -Command "' + cmd + '"')
    .then(function() {
      if (window.eva && window.eva.tts && window.eva.tts.setMicPaused) {
        try { window.eva.tts.setMicPaused(false); } catch(_) {}
      }
      _speaking = false; _updateSkipBtn(); _onSpeakEnd();
    })
    .catch(function(e) {
      if (window.eva && window.eva.tts && window.eva.tts.setMicPaused) {
        try { window.eva.tts.setMicPaused(false); } catch(_) {}
      }
      console.warn('[EVA TTS] PowerShell TTS échoué:', e && e.message);
      // Fallback Web Speech API
      _speakWebSpeech(text, config);
    });
}

// TTS via Web Speech API (navigateur standard)
function _speakWebSpeech(text, config) {
  if (typeof speechSynthesis === 'undefined') { _speaking = false; return; }
  try { speechSynthesis.cancel(); } catch(e) {}

  _ensureVoices(function(voices) {
    var utt = new SpeechSynthesisUtterance(text);
    var reqLang = (config && config.voiceLang) || 'fr-FR';
    utt.lang = reqLang;
    var rate = parseFloat(config && config.speechRate);
    utt.rate  = (rate && rate !== 1.0) ? Math.min(1.5, Math.max(0.7, rate)) : 0.96;
    utt.pitch = 1.05;
    utt.volume = 1.0;

    /* Respecter la voix explicitement sélectionnée dans Paramètres -> Voix si disponible */
    try {
      var wantedUri = (config && config.nativeVoiceURI) || (window.S && window.S.config && window.S.config.nativeVoiceURI) || '';
      var best = wantedUri ? voices.find(function(v) { return v && (v.voiceURI === wantedUri || v.name === wantedUri); }) : null;
      if (!best) {
        var langPrefix = String(reqLang).split('-')[0].toLowerCase();
        var langVoices = voices.filter(function(v) { return v.lang && v.lang.toLowerCase().startsWith(langPrefix); });
        /* Prioriser les voix Natural / Neural / Google plus humaines si le navigateur en fournit */
        best = langVoices.find(function(v) { return /natural|neural|online|google\s+fran[çc]ais|vivienne|denise/i.test(v.name || ''); }) || null;
        if (!best) {
          var femKeys = ['Denise','Vivienne','Amelie','Amélie','Audrey','Marie','Virginie','Léa','Lea','Julie','Hortense'];
          for (var i = 0; i < femKeys.length; i++) {
            best = langVoices.find(function(v) { return v.name && v.name.includes(femKeys[i]); });
            if (best) break;
          }
        }
        if (!best && langVoices.length) best = langVoices[0];
      }
      if (best) { utt.voice = best; utt.lang = best.lang || reqLang; }
    } catch(e) {}

    utt.onend   = function() {
      if (window.eva && window.eva.tts && window.eva.tts.setMicPaused) { try { window.eva.tts.setMicPaused(false); } catch(_) {} }
      _speaking = false; _updateSkipBtn(); _onSpeakEnd();
    };
    utt.onerror = function(err) {
      if (window.eva && window.eva.tts && window.eva.tts.setMicPaused) { try { window.eva.tts.setMicPaused(false); } catch(_) {} }
      console.warn('[EVA TTS] SpeechSynthesis error:', err);
      _speaking = false; _updateSkipBtn(); _onSpeakEnd();
    };
    _speaking = true;
    _updateSkipBtn();
    if (window.eva && window.eva.tts && window.eva.tts.setMicPaused) { try { window.eva.tts.setMicPaused(true); } catch(_) {} }
    try { speechSynthesis.speak(utt); } catch(e) {
      if (window.eva && window.eva.tts && window.eva.tts.setMicPaused) { try { window.eva.tts.setMicPaused(false); } catch(_) {} }
      _speaking = false; _updateSkipBtn();
    }
  });
}


/* ── Extrait le texte lisible (enlève markdown, actions, code) ── */
function _cleanForTts(text) {
  if (!text) return '';
  return text
    .replace(/```[\w]*\n[\s\S]*?```/g, '') /* blocs code/actions */
    .replace(/\[ACTION:\{[^}]*\}\]/g, '')  /* actions inline */
    .replace(/#{1,6}\s*/g, '')             /* titres markdown */
    .replace(/\*{1,3}([^*]+)\*{1,3}/g, '$1') /* gras/italique */
    .replace(/`[^`]+`/g, '')              /* code inline */
    .replace(/!\[.*?\]\(.*?\)/g, '')      /* images */
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') /* liens */
    .replace(/>\s*/gm, '')                /* blockquotes */
    .replace(/---+/g, '')                 /* séparateurs */
    .replace(/\n{3,}/g, '\n')            /* sauts multiples */
    .trim();
}

function _onSpeakEnd() {
  /* Remettre l'orbe en idle après la voix */
  if (window.setEvaStatusHeader) {
    try { window.setEvaStatusHeader(null); } catch(e) {}
  }
  window._lastTtsEndTime = Date.now();
  if (typeof window.evaResetWakeWordState === 'function') {
    window.evaResetWakeWordState();
  }
  if (window._isJarvisActive && window.eva) {
    if (window._jarvisCloseAfterSpeak) {
      window._jarvisCloseAfterSpeak = false;
      console.log('[Jarvis TTS] Clôture vocale demandée -> mise en veille sans relance');
      setTimeout(function() {
        if (window.eva && window.eva.overlay) window.eva.overlay.hide();
        if (typeof window.closeJarvisConversation === 'function') window.closeJarvisConversation();
      }, 400);
      return;
    }
    // Si une tâche CloudWorks est en cours d'exécution sur le PC, NE PAS lancer le follow-up maintenant !
    // Le follow-up sera déclenché après le compte-rendu vocal final de CloudWorks.
    if (window.S && window.S.cwRunning) {
      console.log('[Jarvis TTS] Tâche CloudWorks en cours sur le PC, report de la relance');
      return;
    }
    // Mode Jarvis interactif : déclencher le suivi UNIQUEMENT après la réponse vocale de l'assistant
    if (window._jarvisState === 'answering' && typeof window.handleJarvisFollowUp === 'function') {
      window.handleJarvisFollowUp();
    }
  }
}

function _updateSkipBtn() {
  if (!_skipTtsBtn) _skipTtsBtn = document.getElementById('skipTtsBtn');
  if (_skipTtsBtn) _skipTtsBtn.style.display = _speaking ? 'inline-flex' : 'none';
  /* Synchroniser aussi le bouton carre #stopBtn du composer tant qu'EVA parle */
  if (typeof window._evaSyncTtsStopUI === 'function') {
    try { window._evaSyncTtsStopUI(_speaking); } catch(_) {}
  }
}

/* ════════════════════════════════════════════════════════════════
   API PUBLIQUE — window.EVATTS
   ════════════════════════════════════════════════════════════════ */

window.EVATTS = {

  /**
   * speakText(text, config)
   * Lecture simple d'un texte (nettoyé automatiquement)
   */
  speakText: function(text, config) {
    if ((_muted && !window._isJarvisActive) || !text) return;
    var clean = _cleanForTts(text);
    if (!clean) return;
    _currentText = clean;
    var myGen = _ttsGen;

    var prov = (config && config.voiceProvider) ||
               (window.S && window.S.config && window.S.config.voiceProvider) ||
               'edge-neural';
    var engine = _getEngine(config);
    if (engine && typeof engine.speak === 'function') {
      _speaking = true;
      _updateSkipBtn();
      if (window.setEvaStatusHeader) try { window.setEvaStatusHeader('EVA PARLE...', 'speaking'); } catch(_) {}
      try {
        var ret = engine.speak(clean, config,
          function onStart() {
            if (myGen !== _ttsGen) return;
            _speaking = true;
            _updateSkipBtn();
          },
          function onEnd() {
            if (myGen !== _ttsGen) return;
            _speaking = false;
            _updateSkipBtn();
            _onSpeakEnd();
          }
        );
        if (ret && typeof ret.catch === 'function') {
          ret.catch(function(asyncErr) {
            console.warn('[EVA TTS] Engine async error (aucun fallback):', asyncErr);
            if (myGen !== _ttsGen) return;
            _speaking = false;
            _updateSkipBtn();
            _onSpeakEnd();
          });
        }
      } catch(engineErr) {
        console.warn('[EVA TTS] Engine custom error (aucun fallback):', engineErr);
        _speaking = false;
        _updateSkipBtn();
        _onSpeakEnd();
      }
    } else if (prov === 'native' || prov === 'webspeech' || prov === 'browser') {
      _speakNative(clean, config);
    } else {
      console.warn('[EVA TTS] Moteur vocal indisponible (aucun fallback):', prov);
      _speaking = false;
      _updateSkipBtn();
      _onSpeakEnd();
    }
  },

  /**
   * speakTextStreaming(text, config)
   * Alias de speakText — compatibilité avec le code existant
   * Stoppe la voix en cours avant de démarrer la nouvelle
   */
  speakTextStreaming: function(text, config) {
    this.stopTTS();
    var self = this;
    var myGen = _ttsGen;
    /* Petit délai pour laisser l'arrêt prendre effet */
    _streamTimer = setTimeout(function() {
      _streamTimer = null;
      if (myGen !== _ttsGen) return;
      self.speakText(text, config);
    }, 120);
  },

  /**
   * stopTTS()
   * Stoppe toute lecture vocale en cours
   */
  stopTTS: function() {
    _ttsGen++;
    if (_streamTimer) { clearTimeout(_streamTimer); _streamTimer = null; }
    if (_abortCtrl) { try { _abortCtrl.abort(); } catch(_) {} _abortCtrl = null; }
    _speaking = false;
    _updateSkipBtn();
    if (window.setEvaStatusHeader) try { window.setEvaStatusHeader(null); } catch(_) {}
    /* Stopper la voix native Windows SAPI si active */
    if (window.eva && window.eva.tts && typeof window.eva.tts.stop === 'function') {
      try { window.eva.tts.stop(); } catch(e) {}
    }
    /* Stopper tous les engines chargés */
    if (window.EvaCustomTTS && typeof window.EvaCustomTTS.stop === 'function') {
      try { window.EvaCustomTTS.stop(); } catch(e) {}
    }
    if (window.KokoroTTS && typeof window.KokoroTTS.stop === 'function') {
      try { window.KokoroTTS.stop(); } catch(e) {}
    }
    if (window.PiperTTS && typeof window.PiperTTS.stop === 'function') {
      try { window.PiperTTS.stop(); } catch(e) {}
    }
    _edgeAbort = true;
    if (_edgeAudio) {
      try { _edgeAudio.pause(); _edgeAudio.currentTime = 0; _edgeAudio.src = ''; _edgeAudio = null; } catch(e) { _edgeAudio = null; }
    }
    _geminiAbort = true;
    if (_geminiAudio) {
      try { _geminiAudio.pause(); _geminiAudio.currentTime = 0; _geminiAudio.src = ''; _geminiAudio = null; } catch(e) { _geminiAudio = null; }
    }
    _poliAbort = true;
    if (_pollinationsAudio) {
      try { _pollinationsAudio.pause(); _pollinationsAudio.currentTime = 0; _pollinationsAudio.src = ''; _pollinationsAudio = null; } catch(e) { _pollinationsAudio = null; }
    }
    _elevenAbort = true;
    if (_elevenlabsAudio) {
      try { _elevenlabsAudio.pause(); _elevenlabsAudio.currentTime = 0; _elevenlabsAudio.src = ''; _elevenlabsAudio = null; } catch(e) { _elevenlabsAudio = null; }
    }
    _openaiAbort = true;
    if (window._openaiAudio) {
      try { window._openaiAudio.pause(); window._openaiAudio.currentTime = 0; window._openaiAudio.src = ''; window._openaiAudio = null; } catch(e) { window._openaiAudio = null; }
    }
    if (window.eva && window.eva.tts && window.eva.tts.setMicPaused) {
      try { window.eva.tts.setMicPaused(false); } catch(e) {}
    }
    if (typeof speechSynthesis !== 'undefined') {
      try { speechSynthesis.cancel(); } catch(e) {}
    }
    window._lastTtsEndTime = Date.now();
    if (typeof window.evaResetWakeWordState === 'function') {
      window.evaResetWakeWordState();
    }
  },
  stopAll: function() { this.stopTTS(); },

  /**
   * isSpeaking()
   * Retourne true si une voix est en cours
   */
  isSpeaking: function() {
    if (_speaking) return true;
    if (_edgeAudio && !_edgeAudio.paused) return true;
    if (_geminiAudio && !_geminiAudio.paused) return true;
    if (_pollinationsAudio && !_pollinationsAudio.paused) return true;
    if (_elevenlabsAudio && !_elevenlabsAudio.paused) return true;
    if (window._openaiAudio && !window._openaiAudio.paused) return true;
    if (window.EvaCustomTTS && typeof window.EvaCustomTTS.isPlaying === 'function') {
      try { if (window.EvaCustomTTS.isPlaying()) return true; } catch(e) {}
    }
    if (window.KokoroTTS && typeof window.KokoroTTS.isPlaying === 'function') {
      try { if (window.KokoroTTS.isPlaying()) return true; } catch(e) {}
    }
    if (typeof speechSynthesis !== 'undefined') {
      try { if (speechSynthesis.speaking) return true; } catch(e) {}
    }
    return false;
  },

  /** getMuted() / setMuted() — compatibilité ui-setup.js */
  getMuted:  function() { return _muted; },
  setMuted:  function(val) { _muted = !!val; if (_muted) this.stopTTS(); },

  /** skipTTS() — couper la voix actuelle (bouton header) */
  skipTTS: function() { this.stopTTS(); }
};

/* Exposer skipTTS en global pour le bouton HTML */
window.skipTTS = function() { window.EVATTS.stopTTS(); };

/* Fermer la voix quand l'onglet perd le focus (évite les conflits) */
document.addEventListener('visibilitychange', function() {
  // Sur Electron PC, préserver la voix en arrière-plan pour le Mode Jarvis
  if (window.eva) return;
  if (document.hidden && window.EVATTS) {
    try { window.EVATTS.stopTTS(); } catch(e) {}
  }
});

})();
