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

/* ── Appel le bon engine selon la config ── */
function _getEngine(config) {
  var prov = (config && config.voiceProvider) ||
             (window.S && window.S.config && window.S.config.voiceProvider) ||
             'edge-neural';

  if (prov === 'edge-neural') {
    return {
      speak: function(text, cfg, onStart, onEnd) {
        var voice = (cfg && cfg.edgeVoice) || (window.S && window.S.config && window.S.config.edgeVoice) || 'fr-FR-DeniseNeural';
        var sr = parseFloat((cfg && cfg.speechRate) || (window.S && window.S.config && window.S.config.speechRate) || 1) || 1;
        var pct = Math.round((sr - 1) * 100);
        var rateStr = (pct >= 0 ? '+' : '') + pct + '%';
        _edgeAbort = false;
        if (onStart) onStart();
        fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: text, voice: voice, rate: rateStr })
        }).then(function(r) {
          if (!r.ok) throw new Error('Edge TTS HTTP ' + r.status);
          return r.blob();
        }).then(function(blob) {
          if (_edgeAbort) { if (onEnd) onEnd(); return; }
          var url = URL.createObjectURL(blob);
          _edgeAudio = new Audio(url);
          _edgeAudio.onended = function() {
            try { URL.revokeObjectURL(url); } catch(_) {}
            _edgeAudio = null;
            if (onEnd) onEnd();
          };
          _edgeAudio.onerror = function() {
            try { URL.revokeObjectURL(url); } catch(_) {}
            _edgeAudio = null;
            if (onEnd) onEnd();
          };
          _edgeAudio.play().catch(function() {
            try { URL.revokeObjectURL(url); } catch(_) {}
            _edgeAudio = null;
            if (window.EvaCustomTTS && typeof window.EvaCustomTTS.speak === 'function') {
              window.EvaCustomTTS.speak(text, cfg, null, onEnd);
            } else {
              _speakNative(text, cfg);
              if (onEnd) onEnd();
            }
          });
        }).catch(function(e) {
          console.warn('[EVA TTS Edge Web] Fallback:', e);
          _edgeAudio = null;
          if (window.EvaCustomTTS && typeof window.EvaCustomTTS.speak === 'function') {
            window.EvaCustomTTS.speak(text, cfg, null, onEnd);
          } else {
            _speakNative(text, cfg);
            if (onEnd) onEnd();
          }
        });
      },
      stop: function() {
        _edgeAbort = true;
        if (_edgeAudio) {
          try { _edgeAudio.pause(); } catch(_) {}
          _edgeAudio = null;
        }
      }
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
          console.warn('[EVA TTS] Gemini TTS : clé API manquante, fallback navigateur.');
          if (window.toast) try { window.toast('Clé Gemini manquante — Voix navigateur active', 'warning'); } catch(_) {}
          _speakNative(text, cfg);
          if (onEnd) onEnd();
          return;
        }
        _geminiAbort = false;
        if (onStart) onStart();
        fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=' + encodeURIComponent(key), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: text }] }],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceName } } }
            }
          })
        }).then(function(r) {
          return r.json().then(function(j) { return { ok: r.ok, status: r.status, data: j }; });
        }).then(function(res) {
          if (_geminiAbort) { _geminiAudio = null; if (onEnd) onEnd(); return; }
          if (!res.ok) throw new Error(res.data && res.data.error && res.data.error.message || ('Gemini TTS HTTP ' + res.status));
          var parts = (res.data && res.data.candidates && res.data.candidates[0] && res.data.candidates[0].content && res.data.candidates[0].content.parts) || [];
          var audioPart = parts.find(function(p) { return p && p.inlineData && p.inlineData.data; });
          if (!audioPart) throw new Error('Audio Gemini absent');
          var blob = _pcm16B64ToAudioBlob(audioPart.inlineData.data, audioPart.inlineData.mimeType);
          var url = URL.createObjectURL(blob);
          _geminiAudio = new Audio(url);
          var sr = parseFloat((cfg && cfg.speechRate) || (window.S && window.S.config && window.S.config.speechRate) || 1) || 1;
          try { _geminiAudio.playbackRate = Math.min(1.6, Math.max(0.7, sr)); } catch(_) {}
          _geminiAudio.onended = function() { try { URL.revokeObjectURL(url); } catch(_) {} _geminiAudio = null; if (onEnd) onEnd(); };
          _geminiAudio.onerror = function() { try { URL.revokeObjectURL(url); } catch(_) {} _geminiAudio = null; if (onEnd) onEnd(); };
          _geminiAudio.play().catch(function() {
            try { URL.revokeObjectURL(url); } catch(_) {}
            _geminiAudio = null;
            _speakNative(text, cfg);
            if (onEnd) onEnd();
          });
        }).catch(function(err) {
          console.warn('[EVA TTS Gemini] Fallback:', err);
          _geminiAudio = null;
          _speakNative(text, cfg);
          if (onEnd) onEnd();
        });
      },
      stop: function() {
        _geminiAbort = true;
        if (_geminiAudio) { try { _geminiAudio.pause(); _geminiAudio = null; } catch(_) {} }
      }
    };
  }
  if (prov === 'eva-custom' || prov === 'piper-vits') {
    return window.EvaCustomTTS || null;
  }
  if (prov === 'kokoro') {
    return window.KokoroTTS || window.EvaCustomTTS || null;
  }
  if (prov === 'piper') {
    return window.PiperTTS || window.EvaCustomTTS || null;
  }
  if (prov === 'elevenlabs') {
    /* Engine ElevenLabs inline */
    return {
      speak: function(text, cfg, onStart, onEnd) {
        var key     = cfg && cfg.elevenLabsApiKey;
        var voiceId = (cfg && cfg.elevenLabsVoiceId) || '21m00Tcm4TlvDq8ikWAM'; /* Rachel par défaut */
        if (!key) {
          /* Pas de clé → fallback natif silencieux */
          console.warn('[EVA TTS] ElevenLabs : clé API manquante, fallback navigateur.');
          if (typeof speechSynthesis !== 'undefined') {
            var utt = new SpeechSynthesisUtterance(text);
            utt.lang = 'fr-FR'; utt.rate = 0.92;
            utt.onend = function() { if (onEnd) onEnd(); };
            speechSynthesis.speak(utt);
          }
          return;
        }
        if (onStart) onStart();
        fetch('https://api.elevenlabs.io/v1/text-to-speech/' + voiceId + '/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'xi-api-key': key },
          body: JSON.stringify({
            text: text,
            model_id: 'eleven_multilingual_v2',
            voice_settings: { stability: 0.45, similarity_boost: 0.80 }
          })
        }).then(function(r) {
          if (!r.ok) throw new Error('ElevenLabs HTTP ' + r.status);
          return r.blob();
        }).then(function(blob) {
          var url = URL.createObjectURL(blob);
          _elevenlabsAudio = new Audio(url);
          _elevenlabsAudio.onended = function() {
            URL.revokeObjectURL(url);
            _elevenlabsAudio = null;
            if (onEnd) onEnd();
          };
          _elevenlabsAudio.onerror = function() {
            URL.revokeObjectURL(url);
            _elevenlabsAudio = null;
            if (onEnd) onEnd();
          };
          _elevenlabsAudio.play();
        }).catch(function(e) {
          console.error('[EVA TTS] ElevenLabs erreur:', e);
          _elevenlabsAudio = null;
          if (onEnd) onEnd();
        });
      }
    };
  }
  if (prov === 'openai') {
    return {
      speak: function(text, cfg, onStart, onEnd) {
        var key   = cfg && (cfg.openAITTSApiKey || cfg.openaiApiKey);
        var voice = (cfg && cfg.openAITTSVoice) || 'nova'; /* nova = voix féminine douce */
        if (!key) {
          /* Pas de clé → fallback natif */
          console.warn('[EVA TTS] OpenAI TTS : clé API manquante, fallback navigateur.');
          if (typeof speechSynthesis !== 'undefined') {
            var utt = new SpeechSynthesisUtterance(text);
            utt.lang = 'fr-FR'; utt.rate = 0.92;
            utt.onend = function() { if (onEnd) onEnd(); };
            speechSynthesis.speak(utt);
          }
          return;
        }
        if (onStart) onStart();
        fetch('https://api.openai.com/v1/audio/speech', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
          body: JSON.stringify({ model: 'tts-1', input: text, voice: voice, response_format: 'mp3' })
        }).then(function(r) {
          if (!r.ok) throw new Error('OpenAI TTS HTTP ' + r.status);
          return r.blob();
        }).then(function(blob) {
          var url = URL.createObjectURL(blob);
          window._openaiAudio = new Audio(url);
          window._openaiAudio.onended = function() { URL.revokeObjectURL(url); window._openaiAudio = null; if (onEnd) onEnd(); };
          window._openaiAudio.onerror = function() { URL.revokeObjectURL(url); window._openaiAudio = null; if (onEnd) onEnd(); };
          window._openaiAudio.play();
        }).catch(function(e) {
          console.error('[EVA TTS] OpenAI TTS erreur:', e);
          window._openaiAudio = null;
          if (onEnd) onEnd();
        });
      }
    };
  }
  /* 'native' / fallback */
  return null; /* on utilisera Web Speech directement */
}

/* ── Fallback Web Speech ── */
function _speakNative(text, config) {
  if (typeof speechSynthesis === 'undefined') return;
  try { speechSynthesis.cancel(); } catch(e) {}
  var utt = new SpeechSynthesisUtterance(text);
  utt.lang = 'fr-FR';
  var rate = parseFloat(config && config.speechRate);
  utt.rate  = (rate && rate !== 1.0) ? Math.min(1.2, Math.max(0.75, rate)) : 0.92;
  utt.pitch = 1.15;
  utt.volume = 1.0;

  /* Chercher voix féminine française */
  try {
    var voices = speechSynthesis.getVoices() || [];
    var frVoices = voices.filter(function(v) { return v.lang && v.lang.startsWith('fr'); });
    var femKeys = ['Denise','Amelie','Amélie','Audrey','Marie','Virginie','Léa','Lea','Julie'];
    var best = null;
    for (var i = 0; i < femKeys.length; i++) {
      var k = femKeys[i];
      best = frVoices.find(function(v) { return v.name && v.name.includes(k); });
      if (best) break;
    }
    if (!best && frVoices.length) best = frVoices[0];
    if (best) { utt.voice = best; utt.lang = best.lang; }
  } catch(e) {}

  utt.onend   = function() { _speaking = false; _updateSkipBtn(); _onSpeakEnd(); };
  utt.onerror = function() { _speaking = false; _updateSkipBtn(); _onSpeakEnd(); };
  _speaking = true;
  _updateSkipBtn();
  try { speechSynthesis.speak(utt); } catch(e) { _speaking = false; _updateSkipBtn(); }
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
}

function _updateSkipBtn() {
  if (!_skipTtsBtn) _skipTtsBtn = document.getElementById('skipTtsBtn');
  if (_skipTtsBtn) _skipTtsBtn.style.display = _speaking ? 'inline-flex' : 'none';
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
    if (_muted || !text) return;
    var clean = _cleanForTts(text);
    if (!clean) return;
    _currentText = clean;

    var engine = _getEngine(config);
    if (engine && typeof engine.speak === 'function') {
      _speaking = true;
      _updateSkipBtn();
      /* Utiliser l'Orbe si disponible */
      engine.speak(clean, config,
        function onStart() { _speaking = true; _updateSkipBtn(); },
        function onEnd()   { _speaking = false; _updateSkipBtn(); _onSpeakEnd(); }
      );
    } else {
      /* Fallback Web Speech */
      _speakNative(clean, config);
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
    /* Petit délai pour laisser l'arrêt prendre effet */
    setTimeout(function() { self.speakText(text, config); }, 120);
  },

  /**
   * stopTTS()
   * Stoppe toute lecture vocale en cours
   */
  stopTTS: function() {
    _speaking = false;
    _updateSkipBtn();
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
      try { _edgeAudio.pause(); _edgeAudio = null; } catch(e) {}
    }
    _geminiAbort = true;
    if (_geminiAudio) {
      try { _geminiAudio.pause(); _geminiAudio = null; } catch(e) {}
    }
    if (_elevenlabsAudio) {
      try { _elevenlabsAudio.pause(); _elevenlabsAudio = null; } catch(e) {}
    }
    if (window._openaiAudio) {
      try { window._openaiAudio.pause(); window._openaiAudio = null; } catch(e) {}
    }
    if (typeof speechSynthesis !== 'undefined') {
      try { speechSynthesis.cancel(); } catch(e) {}
    }
  },

  /**
   * isSpeaking()
   * Retourne true si une voix est en cours
   */
  isSpeaking: function() {
    if (_speaking) return true;
    if (_edgeAudio && !_edgeAudio.paused) return true;
    if (_geminiAudio && !_geminiAudio.paused) return true;
    if (_elevenlabsAudio && !_elevenlabsAudio.paused) return true;
    if (window.EvaCustomTTS && typeof window.EvaCustomTTS.isPlaying === 'function') {
      try { if (window.EvaCustomTTS.isPlaying()) return true; } catch(e) {}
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
  if (document.hidden && window.EVATTS) {
    try { window.EVATTS.stopTTS(); } catch(e) {}
  }
});

})();
