/* ═══════════════════════════════════════════════════════════
   EVA V4 - PROVIDERS.JS
   Gestion des providers IA (Qwen, Puter, OpenAI, Claude, etc.)
   Chargé comme script classique (pas ES6 module)
   ═══════════════════════════════════════════════════════════ */

(function() {

// ═══ SANITIZE LLM OUTPUT (préfixes parasites style "cyan actif") ═══
function _stripLeakedPrefix(text) {
  if (!text || typeof text !== 'string') return text;
  let out = text;
  for (let i = 0; i < 3; i++) {
    const before = out;
    out = out.replace(
      /^[\s>*_`]*[\[\(]?\s*(cyan\s*actif|système\s*:\s*cyan\s*actif|outil\s*[:\-]?\s*cyan\s*actif|tool\s*[:\-]?\s*cyan\s*actif|cyan|tool_call|tool\s*call|system|assistant|réponse|response)\s*[\]\)]?\s*[:\-–.]?[\s*_`]*/i,
      ''
    );
    out = out.replace(/^\s*\n+/, '');
    if (out === before) break;
  }
  return out.trim() || text;
}

// ═══ SHARED LOCAL ENGINE CACHE & BACKGROUND PRELOADER (PC NATIVE + WEB WEBGPU) ═══
const _webLlmEngines = new Map();
const _webLlmPending = new Map();

let _cachedWebLlmMod = null;
async function _importWebLLM() {
  if (_cachedWebLlmMod) return _cachedWebLlmMod;
  const urls = [
    'https://esm.run/@mlc-ai/web-llm@0.2.87',
    'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.87/+esm'
  ];
  let lastErr = null;
  for (const u of urls) {
    try {
      _cachedWebLlmMod = await import(u);
      return _cachedWebLlmMod;
    } catch (e) { lastErr = e; }
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Moteur WebGPU local non mis en cache pour le mode hors-ligne. Rechargez une fois en ligne pour le préparer.');
  }
  throw lastErr || new Error('Impossible de charger le moteur WebLLM.');
}

async function _ensureWebGPU() {
  if (typeof navigator === 'undefined' || !navigator.gpu) {
    throw new Error('WebGPU non supporté par ce navigateur (utilisez Chrome/Edge récent ou l\'application EVA PC).');
  }
  const adapter = await navigator.gpu.requestAdapter().catch(() => null);
  if (!adapter) {
    throw new Error('Aucun adaptateur GPU WebGPU détecté sur cet appareil.');
  }
  return adapter;
}

async function _getOrCreateWebLLMEngine(modelId, label, opts = {}) {
  if (typeof window !== 'undefined' && (window.eva?.isElectron || (window.location && window.location.protocol === 'file:'))) {
    throw new Error('Sur EVA Desktop PC, utilisez le moteur natif GPU (EVA 3B GGUF) depuis Paramètres → IA.');
  }
  if (_webLlmEngines.has(modelId)) return _webLlmEngines.get(modelId);
  if (_webLlmPending.has(modelId)) return _webLlmPending.get(modelId);

  const task = (async () => {
    try {
      await _ensureWebGPU();
      if (!opts.silent && window.showQwenDownloadModal) {
        window.showQwenDownloadModal(label || modelId);
      }
      const mod = await _importWebLLM();
      const CreateMLCEngine = mod.CreateMLCEngine;
      const prebuilt = mod.prebuiltAppConfig || {};
      const modelList = Array.isArray(prebuilt.model_list) ? prebuilt.model_list : [];
      // Vérifier si l'ID demandé existe exactement, sinon trouver l'équivalent exact WebLLM actif
      let resolvedId = modelId;
      if (modelList.length && !modelList.some(m => m.model_id === modelId)) {
        const key = String(modelId || '').toLowerCase();
        const hit = modelList.find(m => key.includes('1b') && /1b/i.test(m.model_id) && /q4f/i.test(m.model_id))
          || modelList.find(m => key.includes('coder') && /coder/i.test(m.model_id) && /q4f/i.test(m.model_id))
          || modelList.find(m => /llama-3\.2-3b|qwen2\.5-3b|phi-3\.5/i.test(m.model_id) && /q4f/i.test(m.model_id))
          || modelList[0];
        if (hit && hit.model_id) resolvedId = hit.model_id;
      }

      // IMPORTANT (@mlc-ai/web-llm >= 0.2.72): cacheBackend: 'indexeddb' évite CacheStorage.add() (CORS/opaque/quota)
      const appConfig = Object.assign({}, prebuilt, {
        cacheBackend: 'indexeddb',
        useIndexedDBCache: true
      });

      if (typeof window !== 'undefined') window._evaDownloadingLocalModel = true;
      let engine;
      try {
        engine = await CreateMLCEngine(resolvedId, {
          appConfig,
          initProgressCallback: (progress) => {
            if (window.updateQwenDownloadProgress) window.updateQwenDownloadProgress(progress, label || resolvedId);
          }
        });
      } catch (firstErr) {
        const msg1 = String(firstErr && firstErr.message || firstErr || '');
        const fallback1B = 'Llama-3.2-1B-Instruct-q4f16_1-MLC';
        if (resolvedId !== fallback1B && /vram|memory|oom|device lost|binding|allocation|quota|cache|network/i.test(msg1)) {
          console.warn('[EVA WebLLM] Échec chargement ' + resolvedId + ' (' + msg1 + '), bascule automatique sur ' + fallback1B);
          engine = await CreateMLCEngine(fallback1B, {
            appConfig: Object.assign({}, prebuilt, { cacheBackend: 'indexeddb', useIndexedDBCache: true }),
            initProgressCallback: (progress) => {
              if (window.updateQwenDownloadProgress) window.updateQwenDownloadProgress(progress, 'EVA Rapide (1B · WebGPU)');
            }
          });
        } else {
          throw firstErr;
        }
      }
      _webLlmEngines.set(modelId, engine);
      _webLlmEngines.set(resolvedId, engine);
      try { localStorage.setItem('eva_webllm_cached_' + modelId, '1'); } catch (_) {}
      if (window.hideQwenDownloadModal) window.hideQwenDownloadModal(label || modelId);
      return engine;
    } catch (error) {
      if (window.hideQwenDownloadModal) window.hideQwenDownloadModal();
      const rawMsg = (error && error.message) ? error.message : String(error || '');
      if (/Cache\.add|CacheStorage/i.test(rawMsg)) {
        throw new Error('Cache navigateur bloqué pour WebLLM (' + rawMsg + '). Essayez EVA Rapide (1B) ou basculez sur Google Gemini / Pollinations.');
      }
      throw error;
    } finally {
      if (typeof window !== 'undefined') window._evaDownloadingLocalModel = false;
      _webLlmPending.delete(modelId);
    }
  })();

  _webLlmPending.set(modelId, task);
  return task;
}

function _formatNativeMessages(messages, systemPrompt) {
  const sys = String(systemPrompt || 'Tu es EVA, assistante IA bienveillante créée par Astral Technologie.').slice(0, 7500);
  const raw = (Array.isArray(messages) ? messages : [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant'))
    .slice(-8)
    .map(m => ({
      role: m.role,
      content: typeof m.content === 'string' ? m.content.slice(0, 4000) : String(m.content || '').slice(0, 4000)
    }));
  if (!raw.length || raw[raw.length - 1].role !== 'user') {
    raw.push({ role: 'user', content: 'Bonjour' });
  }
  const sysMsg = { role: 'system', content: sys };
  let out = [sysMsg, ...raw];
  while (out.length > 2 && JSON.stringify(out).length > 46000) {
    out.splice(1, 1);
  }
  return out;
}

// ═══ QWEN 3 (PC Natif GPU + WebLLM WebGPU) ═══
class QwenProvider {
  constructor(config) {
    this.config = config || {};
    this.engine = null;
    this.ready = false;
    this._initializing = false;
    this._useNativePC = false;
  }

  async initialize() {
    return { success: true };
  }

  async _ensureReady(silent = false) {
    if (this.ready && (this._useNativePC || this.engine)) return;
    if (window.eva?.system?.llmChat && window.eva?.system?.llmCheck) {
      const chk = await window.eva.system.llmCheck();
      if (chk && chk.exists) {
        this._useNativePC = true;
        this.ready = true;
        window.eva.system.llmStart?.().catch(() => {});
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error('Modèle local PC non encore téléchargé. Téléchargez-le une fois en ligne dans Paramètres → IA.');
      }
      if (!silent && window.eva.system.llmDownload) {
        if (window.showQwenDownloadModal) window.showQwenDownloadModal('EVA / Qwen 3B (GPU PC)');
        const offProg = window.eva.onLLMDownloadProgress?.(d => {
          if (d && typeof d.progress === 'number' && window.updateQwenDownloadProgress) {
            window.updateQwenDownloadProgress({
              progress: d.progress / 100,
              text: `Téléchargement modèle PC (${Math.round((d.downloadedBytes||0)/1048576)} / ${Math.round((d.totalBytes||2097152000)/1048576)} Mo)…`
            }, 'Modèle local PC');
          }
        });
        try {
          window._evaDownloadingLocalModel = true;
          const dl = await window.eva.system.llmDownload();
          if (dl && dl.success) {
            await window.eva.system.llmStart?.().catch(() => {});
            this._useNativePC = true;
            this.ready = true;
            if (window.hideQwenDownloadModal) window.hideQwenDownloadModal('Modèle local PC');
            return;
          }
          throw new Error((dl && dl.error) || 'Téléchargement modèle PC interrompu.');
        } finally {
          window._evaDownloadingLocalModel = false;
          if (window.hideQwenDownloadModal) window.hideQwenDownloadModal('Modèle local PC');
          if (typeof offProg === 'function') offProg();
        }
      }
      throw new Error('Modèle local PC (Qwen/EVA 3B) non téléchargé. Lancez le téléchargement dans Paramètres → IA.');
    }
    const selectedModel = this.config.qwenModel || 'Llama-3.2-3B-Instruct-q4f16_1-MLC';
    this.engine = await _getOrCreateWebLLMEngine(selectedModel, selectedModel, { silent });
    this.ready = true;
  }

  async _doDownload() {
    return this._ensureReady(false);
  }

  async sendMessage(messages, systemPrompt) {
    if (systemPrompt === undefined) {
      systemPrompt = window.EVA_SYSTEM_PROMPT ||
        'Tu es Eva, une assistante IA bienveillante créée par Astral Technologie. Réponds en français de manière naturelle et bienveillante.';
    }
    try {
      await this._ensureReady(false);
      if (this._useNativePC && window.eva?.system?.llmChat) {
        const nativeMsgs = _formatNativeMessages(messages, systemPrompt);
        const r = await window.eva.system.llmChat(nativeMsgs, {
          sessionId: 'local-qwen-chat',
          maxTokens: 2048,
          temperature: 0.7,
          stopTriggers: [],
          timeoutMs: 90000
        });
        const txt = r?.choices?.[0]?.message?.content || '';
        return { success: true, content: _stripLeakedPrefix(txt) };
      }

      const formattedMessages = [{ role: 'system', content: systemPrompt }, ...messages];
      const response = await this.engine.chat.completions.create({
        messages: formattedMessages,
        temperature: 0.7,
        max_tokens: 2048
      });
      return { success: true, content: _stripLeakedPrefix(response.choices[0].message.content) };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}

// ═══ PUTER (Cloud) ═══
  class PuterProvider {
    constructor(config) {
      this.config = config;
      this.ready = false;
      this._isEdge = /Edg\//.test(navigator.userAgent);
    }

    // Attend que puter soit dispo (SDK chargé en script externe)
    _waitForPuter(timeoutMs) {
      timeoutMs = timeoutMs || 8000;
      return new Promise(function(resolve, reject) {
        if (typeof puter !== 'undefined') { resolve(); return; }
        var waited = 0;
        var iv = setInterval(function() {
          waited += 200;
          if (typeof puter !== 'undefined') { clearInterval(iv); resolve(); return; }
          if (waited >= timeoutMs) {
            clearInterval(iv);
            reject(new Error('Puter SDK non disponible (timeout)'));
          }
        }, 200);
      });
    }

    async initialize() {
      try {
        await this._waitForPuter();
      } catch (err) {
        return { success: false, error: 'Puter SDK non chargé. Vérifiez votre connexion.' };
      }

      try {
        const user = await puter.auth.getUser();
        if (user) {
          this.ready = true;
          return { success: true };
        }
      } catch (_) {
        // Pas connecté — on tente un appel direct pour voir si ça passe quand même
      }

      // Fallback : on marque ready et on tente l'appel IA directement
      // Si l'utilisateur n'est pas connecté, cela échouera proprement plus tard
      // au lieu de déclencher une popup intempestive (bloquée par Edge).
      this.ready = true;
      return { success: true };
    }

    async sendMessage(messages, systemPrompt) {
      if (systemPrompt === undefined) systemPrompt = window.EVA_SYSTEM_PROMPT || 'Tu es Eva, une assistante IA bienveillante.';

      if (!this.ready) {
        const init = await this.initialize();
        if (!init.success) return init;
      }

      // Vérification SDK au moment de l'appel (Edge peut décharger les contextes)
      if (typeof puter === 'undefined') {
        return { success: false, error: 'Puter non disponible. Rechargez la page.' };
      }

      try {
        const model = this.config.puterModel || 'gpt-4o-mini';
        const maxTokens = Number(this.config.maxTokens) || 2048;

        const formattedMessages = [
          { role: 'system', content: systemPrompt },
          ...messages
        ];

        const response = await puter.ai.chat(formattedMessages, { model, max_tokens: maxTokens });

        // Gestion des différents formats de réponse Puter
        let content = '';
        if (typeof response === 'string') {
          content = response;
        } else if (response && response.message && response.message.content) {
          content = response.message.content;
        } else if (response && response.choices && response.choices[0]) {
          content = response.choices[0].message.content;
        } else {
          content = String(response);
        }

        return { success: true, content };
      } catch (error) {
        const msg = (error && (error.message || (error.error && error.error.message) || (typeof error === 'string' ? error : JSON.stringify(error)))) || '';
        const msgLow = msg.toLowerCase();

        if (msgLow.includes('low balance') || msgLow.includes('insufficient') || msgLow.includes('quota') ||
            msgLow.includes('usage limit') || msgLow.includes('rate limit') || msgLow.includes('credit') ||
            msgLow.includes('funding') || msgLow.includes('402') || msgLow.includes('payment')) {
          return {
            success: false,
            error: 'PUTER_QUOTA_EXCEEDED',
            details: msg
          };
        }

        

        // Non authentifié ou session expirée
        if (msgLow.includes('auth') || msgLow.includes('login') || msgLow.includes('sign') ||
            msgLow.includes('unauthorized') || msgLow.includes('403')) {
          this.ready = false;
          /* Enregistrer l'action de reconnexion pour qu'elle puisse être déclenchée par un bouton */
          window._puterReconnectAction = async function() {
            try {
              await window.evaSafePuterSignIn();
              window._puterReconnectAction = null;
              if (window.toast) window.toast('Reconnecté à Puter !', 'success');
              return true;
            } catch(e) {
              if (window.toast) window.toast('Connexion Puter échouée : ' + e.message, 'error');
              return false;
            }
          };
          return {
            success: false,
            error: 'SESSION_PUTER_EXPIRED'
          };
        }

        // Edge : popup bloquée ou cookies tiers
        if (this._isEdge) {
          return {
            success: false,
            error: 'PuterEdgeBlock'
          };
        }

        return { success: false, error: msg || 'Erreur Puter inconnue' };
      }
    }
  }

  // ═══ OPENAI API ═══
class OpenAIProvider {
  constructor(config) {
    this.config = config;
    this.apiKey = config.openaiApiKey;
    this.ready = !!this.apiKey;
  }

  async sendMessage(messages, systemPrompt) {
    if (systemPrompt === undefined) systemPrompt = window.EVA_SYSTEM_PROMPT || 'Tu es Eva, une assistante IA bienveillante.';
    if (!this.ready) {
      return { success: false, error: 'OpenAI API key not configured' };
    }

    try {
      const model = this.config.openaiModel || 'gpt-4o-mini';

      const formattedMessages = [
        { role: 'system', content: systemPrompt },
        ...messages
      ];

      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`
        },
        body: JSON.stringify({
          model,
          messages: formattedMessages,
          temperature: 0.7,
          max_tokens: 8000
        })
      });

      const data = await response.json();

      if (data.error) {
        throw new Error(data.error.message);
      }

      return {
        success: true,
        content: data.choices[0].message.content
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}

// ═══ CLAUDE (Anthropic) ═══
class ClaudeProvider {
  constructor(config) {
    this.config = config;
    this.apiKey = config.claudeApiKey;
    this.ready = !!this.apiKey;
  }

  async sendMessage(messages, systemPrompt) {
    if (systemPrompt === undefined) systemPrompt = window.EVA_SYSTEM_PROMPT || 'Tu es Eva, une assistante IA bienveillante.';
    if (!this.ready) {
      return { success: false, error: 'Claude API key not configured' };
    }

    try {
      const model = this.config.claudeModel || 'claude-3-5-sonnet-20241022';

      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true'
        },
        body: JSON.stringify({
          model,
          system: systemPrompt,
          messages,
          max_tokens: 8000
        })
      });

      const data = await response.json();

      if (data.error) {
        throw new Error(data.error.message);
      }

      return {
        success: true,
        content: data.content[0].text
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}

// ═══ LM STUDIO (Local Server) ═══
class LMStudioProvider {
  constructor(config) {
    this.config = config;
    this.endpoint = config.lmstudioEndpoint || 'http://localhost:1234';
    this.ready = false;
  }

  async initialize() {
    try {
      const response = await fetch(`${this.endpoint}/v1/models`);
      if (response.ok) {
        this.ready = true;
        return { success: true };
      }
      return { success: false, error: 'LM Studio not running' };
    } catch (error) {
      return { success: false, error: 'Cannot connect to LM Studio' };
    }
  }

  async sendMessage(messages, systemPrompt) {
    if (systemPrompt === undefined) systemPrompt = window.EVA_SYSTEM_PROMPT || 'Tu es Eva, une assistante IA bienveillante.';
    if (!this.ready) {
      const init = await this.initialize();
      if (!init.success) return init;
    }

    try {
      const formattedMessages = [
        { role: 'system', content: systemPrompt },
        ...messages
      ];

      const response = await fetch(`${this.endpoint}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: formattedMessages,
          temperature: 0.7,
          max_tokens: 8000
        })
      });

      const data = await response.json();

      return {
        success: true,
        content: data.choices[0].message.content
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}

// ═══ OLLAMA (Local Server) ═══
class OllamaProvider {
  constructor(config) {
    this.config = config;
    this.endpoint = config.ollamaEndpoint || 'http://localhost:11434';
    this.model = config.customModel || 'llama2';
    this.ready = false;
  }

  async initialize() {
    try {
      const response = await fetch(`${this.endpoint}/api/tags`);
      if (response.ok) {
        this.ready = true;
        return { success: true };
      }
      return { success: false, error: 'Ollama not running' };
    } catch (error) {
      return { success: false, error: 'Cannot connect to Ollama' };
    }
  }

  async sendMessage(messages, systemPrompt) {
    if (systemPrompt === undefined) systemPrompt = window.EVA_SYSTEM_PROMPT || 'Tu es Eva, une assistante IA bienveillante.';
    if (!this.ready) {
      const init = await this.initialize();
      if (!init.success) return init;
    }

    try {
      let prompt = systemPrompt + '\n\n';
      messages.forEach(msg => {
        prompt += `${msg.role === 'user' ? 'User' : 'Assistant'}: ${msg.content}\n`;
      });
      prompt += 'Assistant:';

      const response = await fetch(`${this.endpoint}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          prompt,
          stream: false
        })
      });

      const data = await response.json();

      return {
        success: true,
        content: data.response
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}

// ═══════════════════════════════════════════════════════════════
// EVA.IA — Modèles officiels Astral Technologie (WebLLM local)
//
// TÉLÉCHARGEMENT DES MODÈLES OFFICIELS EVA (Google Drive) :
// ──────────────────────────────────────────────────────────
// EVA Rapide (LLM 1B)  : https://drive.google.com/file/d/1S5PIWb7ehEr5rSoSGZ8BkLeHfJLPokT_/view?usp=drive_link
// EVA Expert (LLM 3B)  : https://drive.google.com/file/d/1-zgEshLjZ4v8Y5wM75TPeLpc3Mvl0l8j/view?usp=drive_link
// EVA Codeur (LLM 1.5B): https://drive.google.com/file/d/12uEifm03SX_c8Z_2V5PhlqTPL430wtdm/view?usp=drive_link
// EVA Voice (TTS)      : https://drive.google.com/file/d/1MgN6ZaJQF60qSNLfgAMa7cJAQuAXdT_U/view?usp=drive_link
//
// NOTICE D'INSTALLATION — À LIRE AVANT DÉPLOIEMENT :
// ──────────────────────────────────────────────────
// 1. Téléchargez les fichiers modèles depuis les liens Google Drive ci-dessus.
// 2. Décompressez chaque archive.
// 3. Placez les fichiers dans le dossier /models/eva/ à la racine du site.
//
// Structure attendue :
//
//   public/
//   └── models/
//       └── eva/
//           ├── eva-rapide/          ← EVA Rapide (modèle 1B, ~700 MB)
//           │   ├── mlc-chat-config.json
//           │   ├── tokenizer.model
//           │   ├── tokenizer.json
//           │   ├── params_shard_0.bin
//           │   └── eva-rapide-webgpu.wasm
//           ├── eva-expert/          ← EVA Expert (modèle 3B, ~2.2 GB)
//           │   ├── mlc-chat-config.json
//           │   ├── tokenizer.model
//           │   ├── tokenizer.json
//           │   ├── params_shard_*.bin
//           │   └── eva-expert-webgpu.wasm
//           ├── eva-codeur/          ← EVA Codeur (modèle 1.5B, ~1 GB)
//           │   ├── mlc-chat-config.json
//           │   ├── tokenizer.model
//           │   ├── tokenizer.json
//           │   ├── params_shard_0.bin
//           │   └── eva-codeur-webgpu.wasm
//           └── eva-voice/           ← EVA Voice (modèle TTS)
//               └── (fichiers modèle TTS)
//
// ═══════════════════════════════════════════════════════════════

class EvaProvider {
  constructor(config) {
    this.config = config || {};
    this.engine = null;
    this.ready = false;
    this._initializing = false;
    this._useNativePC = false;
  }

  async initialize() {
    return { success: true };
  }

  _getModelConfig(modelKey) {
    const models = {
      'EVA-Rapide': {
        id:    'Llama-3.2-1B-Instruct-q4f16_1-MLC',
        label: 'EVA Rapide (1B · WebGPU)',
      },
      'EVA-Codeur': {
        id:    'Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC',
        label: 'EVA Codeur (1.5B · Code)',
      },
      'EVA-Expert': {
        id:    'Llama-3.2-3B-Instruct-q4f16_1-MLC',
        label: 'EVA Expert (3B · Recommandé)',
      },
    };
    return models[modelKey] || models['EVA-Expert'];
  }

  async _ensureReady(silent = false) {
    if (this.ready && (this._useNativePC || this.engine)) return;
    // Sur EVA Desktop PC : privilégier le moteur natif CUDA/Vulkan (node-llama-cpp) ultra-rapide !
    if (window.eva?.system?.llmChat && window.eva?.system?.llmCheck) {
      const chk = await window.eva.system.llmCheck();
      if (chk && chk.exists) {
        this._useNativePC = true;
        this.ready = true;
        window.eva.system.llmStart?.().catch(() => {});
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error('Modèle local PC (EVA 3B) non encore téléchargé. Téléchargez-le une fois en ligne dans Paramètres → IA.');
      }
      if (!silent && window.eva.system.llmDownload) {
        if (window.showQwenDownloadModal) window.showQwenDownloadModal('EVA Officiel 3B (GPU PC)');
        const offProg = window.eva.onLLMDownloadProgress?.(d => {
          if (d && typeof d.progress === 'number' && window.updateQwenDownloadProgress) {
            window.updateQwenDownloadProgress({
              progress: d.progress / 100,
              text: `Téléchargement EVA 3B (${Math.round((d.downloadedBytes||0)/1048576)} / ${Math.round((d.totalBytes||2097152000)/1048576)} Mo)…`
            }, 'EVA Officiel 3B');
          }
        });
        try {
          window._evaDownloadingLocalModel = true;
          const dl = await window.eva.system.llmDownload();
          if (dl && dl.success) {
            await window.eva.system.llmStart?.().catch(() => {});
            this._useNativePC = true;
            this.ready = true;
            if (window.hideQwenDownloadModal) window.hideQwenDownloadModal('EVA Officiel 3B');
            return;
          }
          throw new Error((dl && dl.error) || 'Téléchargement EVA 3B interrompu ou annulé.');
        } finally {
          window._evaDownloadingLocalModel = false;
          if (window.hideQwenDownloadModal) window.hideQwenDownloadModal('EVA Officiel 3B');
          if (typeof offProg === 'function') offProg();
        }
      }
      throw new Error('Modèle local PC (EVA 3B) non téléchargé. Lancez le téléchargement depuis Paramètres → IA.');
    }
    const selectedModelKey = this.config.evaModel || 'EVA-Expert';
    const modelInfo = this._getModelConfig(selectedModelKey);
    this.engine = await _getOrCreateWebLLMEngine(modelInfo.id, modelInfo.label, { silent });
    this.ready = true;
  }

  async _doDownload() {
    return this._ensureReady(false);
  }

  async sendMessage(messages, systemPrompt) {
    if (systemPrompt === undefined) {
      systemPrompt = window.EVA_SYSTEM_PROMPT ||
        'Tu es EVA — Evolutionary Virtual Assistant — créée par Astral Technologie. ' +
        'Tu es un assistant IA bienveillant, élégant et proactif. ' +
        'IMPORTANT : Tu es EVA, PAS l\'utilisateur. Réponds toujours en tant qu\'EVA. ' +
        'Réponds en français de manière naturelle et structurée.';
    }
    try {
      await this._ensureReady(false);
      if (this._useNativePC && window.eva?.system?.llmChat) {
        const nativeMsgs = _formatNativeMessages(messages, systemPrompt);
        const r = await window.eva.system.llmChat(nativeMsgs, {
          sessionId: 'local-eva-chat',
          maxTokens: 2048,
          temperature: 0.7,
          stopTriggers: [],
          timeoutMs: 90000
        });
        return { success: true, content: _stripLeakedPrefix(r?.choices?.[0]?.message?.content || '') };
      }
      const formattedMessages = [{ role: 'system', content: systemPrompt }, ...messages];
      const response = await this.engine.chat.completions.create({
        messages: formattedMessages,
        temperature: 0.7,
        max_tokens: 2048
      });
      return { success: true, content: _stripLeakedPrefix(response.choices[0].message.content) };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}

async function preloadLocalModel(providerName, config = {}) {
  try {
    if (!['eva', 'qwen'].includes(providerName)) return { success: false, reason: 'not-local-provider' };
    if (window.eva?.system?.llmCheck) {
      const chk = await window.eva.system.llmCheck();
      if (chk && chk.exists) {
        await window.eva.system.llmStart?.();
        return { success: true, backend: 'native-pc' };
      }
      return { success: false, reason: 'native-not-downloaded' };
    }
    const inst = providerName === 'eva' ? new EvaProvider(config) : new QwenProvider(config);
    await inst._ensureReady(true);
    return { success: true, backend: 'webgpu' };
  } catch (e) {
    return { success: false, error: e?.message || String(e) };
  }
}

// ═══ POLLINATIONS.AI (Gratuit — Sans compte ni clé API) ═══
// Endpoint principal  : https://api.pollinations.ai/v1/chat/completions (nouveau domaine stable)
// Endpoint secondaire : https://text.pollinations.ai/openai (legacy, peut avoir ENOSPC)
class PollinationsProvider {
  constructor(config) {
    this.config = config;
    this.ready = true;
  }

  async initialize() {
    return { success: true };
  }

  async sendMessage(messages, systemPrompt) {
    if (systemPrompt === undefined) systemPrompt = window.EVA_SYSTEM_PROMPT || 'Tu es Eva, une assistante IA bienveillante.';
    const model = this.config.pollinationsModel || 'openai-fast';
    const allMessages = [{ role: 'system', content: systemPrompt }, ...messages];

    /* Modèles de raisonnement (exposent leurs vraies pensées) */
    const isReasoningModel = (model === 'gemini-thinking' || model === 'deepseek-reasoning' ||
                              model === 'deepseek-r1' || model.includes('thinking') || model.includes('-r1'));

    /* Endpoints Pollinations compatibles CORS navigateur */
    const ENDPOINTS = [
      'https://text.pollinations.ai/openai',
      'https://gen.pollinations.ai/v1/chat/completions'
    ];

    /* Fonction d'appel avec timeout via AbortController */
    const _fetchEndpoint = async (url, mdl, timeoutMs) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({ model: mdl, messages: allMessages, stream: false })
        });
        clearTimeout(timer);
        return response;
      } catch(e) {
        clearTimeout(timer);
        throw e;
      }
    };

    /* ── Tentative 1 & 2 : nouveau domaine puis legacy ── */
    let response = null;
    let lastError = null;

    for (const endpoint of ENDPOINTS) {
      try {
        const r = await _fetchEndpoint(endpoint, model, 40000);
        /* Succès HTTP ou erreur récupérable */
        if (r.ok) { response = r; break; }

        /* Erreur serveur (500, ENOSPC, etc.) → essayer l'endpoint suivant */
        const errText = await r.text().catch(() => '');
        const isServerErr = r.status >= 500;
        const isEnospc    = errText.includes('ENOSPC') || errText.includes('no space left');

        if (r.status === 429) {
          return { success: false, error: 'Pollinations — trop de requêtes. Réessaie dans quelques secondes.' };
        }
        if (isServerErr && endpoint === ENDPOINTS[ENDPOINTS.length - 1]) {
          /* Dernier endpoint aussi en erreur */
          lastError = isEnospc
            ? 'Serveurs Pollinations saturés (ENOSPC). Bascule automatique en cours...'
            : 'Pollinations erreur ' + r.status + '. Nouvelle tentative...';
          break;
        }
        if (isServerErr) {
          console.warn('[EVA Pollinations] ' + endpoint + ' → ' + r.status + (isEnospc ? ' (ENOSPC)' : '') + ' — essai endpoint suivant…');
          continue; /* Essayer l'endpoint suivant */
        }
        /* Autre erreur HTTP non-5xx */
        lastError = 'Pollinations erreur ' + r.status;
        break;
      } catch(e) {
        if (e.name === 'AbortError') {
          console.warn('[EVA Pollinations] Timeout sur ' + endpoint + ' — essai suivant…');
          lastError = 'Délai dépassé';
        } else {
          lastError = e.message;
        }
      }
    }

    /* ── Aucune réponse Pollinations (jamais d'appel Puter silencieux ici) ── */
    if (!response) {
      return { success: false, error: lastError || 'Pollinations inaccessible. Vérifiez votre connexion ou changez de provider IA.' };
    }

    /* ── Lecture de la réponse ── */
    let data;
    try {
      data = await response.json();
    } catch(e) {
      return { success: false, error: 'Réponse Pollinations invalide (JSON malformé)' };
    }

    if (!data || !data.choices || !data.choices[0] || !data.choices[0].message) {
      return { success: false, error: 'Réponse invalide de Pollinations' };
    }

    let rawContent = data.choices[0].message.content || '';
    let thinkingContent = null;

    /* Extraire le vrai bloc <think>...</think> des modèles de raisonnement */
    if (isReasoningModel) {
      const thinkMatch = rawContent.match(/<think>([\s\S]*?)<\/think>/i);
      if (thinkMatch) {
        thinkingContent = thinkMatch[1].trim();
        rawContent = rawContent.replace(/<think>[\s\S]*?<\/think>/i, '').trim();
      }
      if (!thinkingContent && data.choices[0].message.thinking) {
        thinkingContent = data.choices[0].message.thinking;
      }
    }

    return {
      success: true,
      content: rawContent.trim(),
      thinking: thinkingContent,
      isReasoning: !!thinkingContent
    };
  }
}


// ═══ COMPTEUR D'USAGE LOCAL (sans blocage — modifiable par l'utilisateur) ═══
const _PROVIDER_META = {
  pollinations: { label: 'Pollinations' },
  puter:        { label: 'Puter Cloud' },
  gemini:       { label: 'Google Gemini' },
  openai:       { label: 'OpenAI API' },
  claude:       { label: 'Anthropic Claude' },
  eva:          { label: 'E.V.A Local' },
  qwen:         { label: 'WebGPU Local' },
  lmstudio:     { label: 'LM Studio' },
  ollama:       { label: 'Ollama' }
};

function _todayKey() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

const EVAQuotas = {
  _memCache: null,
  _uid() {
    return (typeof window !== 'undefined' && window.S && window.S.user && window.S.user.uid) || 'anon';
  },
  _resetMemory() {
    this._memCache = null;
  },
  _pruneTs(arr, now) {
    const cutoff = now - 86400000;
    const list = Array.isArray(arr) ? arr.filter(t => typeof t === 'number' && Number.isFinite(t) && t >= cutoff && t <= now + 60000) : [];
    return list.length > 2500 ? list.slice(-2500) : list;
  },
  _load() {
    const today = _todayKey();
    const uid = this._uid();
    const now = Date.now();
    try {
      const pQuotas = typeof window !== 'undefined' && window.S && window.S.profile && window.S.profile.quotas;
      if (pQuotas && (pQuotas.date === today || pQuotas.timestamps)) {
        const counts = pQuotas.date === today ? Object.assign({}, pQuotas.counts || {}) : {};
        const timestamps = {};
        if (pQuotas.timestamps && typeof pQuotas.timestamps === 'object') {
          Object.keys(pQuotas.timestamps).forEach(k => {
            timestamps[k] = this._pruneTs(pQuotas.timestamps[k], now);
          });
        }
        const clone = { date: today, counts, timestamps };
        this._memCache = { uid, date: today, counts: clone.counts, timestamps: clone.timestamps };
        return clone;
      }
      if (this._memCache && this._memCache.uid === uid) {
        const counts = this._memCache.date === today ? Object.assign({}, this._memCache.counts || {}) : {};
        const timestamps = {};
        if (this._memCache.timestamps && typeof this._memCache.timestamps === 'object') {
          Object.keys(this._memCache.timestamps).forEach(k => {
            timestamps[k] = this._pruneTs(this._memCache.timestamps[k], now);
          });
        }
        return { date: today, counts, timestamps };
      }
    } catch (_) {}
    return { date: today, counts: {}, timestamps: {} };
  },
  reset() {
    const empty = { date: _todayKey(), counts: {}, timestamps: {} };
    this._memCache = { uid: this._uid(), date: empty.date, counts: {}, timestamps: {} };
    if (typeof window !== 'undefined' && window.S && window.S.profile) {
      window.S.profile.quotas = empty;
    }
    if (typeof window !== 'undefined' && window.S?.user?.uid && window.db) {
      try {
        window.db.collection('users').doc(window.S.user.uid)
          .set({ quotas: empty }, { merge: true }).catch(() => {});
      } catch (_) {}
    }
    return empty;
  },
  record(provider, model) {
    const store = this._load();
    const p = String(provider || 'unknown');
    const now = Date.now();
    store.counts[p] = (store.counts[p] || 0) + 1;
    if (model) {
      const mk = p + ':' + model;
      store.counts[mk] = (store.counts[mk] || 0) + 1;
    }
    if (!store.timestamps || typeof store.timestamps !== 'object') store.timestamps = {};
    const list = this._pruneTs(store.timestamps[p], now);
    list.push(now);
    store.timestamps[p] = list;
    const payload = { date: store.date, counts: Object.assign({}, store.counts), timestamps: store.timestamps };
    this._memCache = { uid: this._uid(), date: store.date, counts: Object.assign({}, store.counts), timestamps: store.timestamps };
    if (typeof window !== 'undefined' && window.S && window.S.profile) {
      window.S.profile.quotas = payload;
    }
    if (typeof window !== 'undefined' && window.S?.user?.uid && window.db) {
      try {
        window.db.collection('users').doc(window.S.user.uid)
          .set({ quotas: payload }, { merge: true }).catch(() => {});
      } catch (_) {}
    }
    return store;
  },
  _readLimitField(field, cfgOverride) {
    const liveCfg = (typeof window !== 'undefined' && window.S && window.S.config) ? window.S.config : null;
    const raw = (liveCfg && liveCfg[field] !== undefined)
      ? liveCfg[field]
      : (cfgOverride && cfgOverride[field] !== undefined ? cfgOverride[field] : 0);
    return Math.max(0, Number(raw) || 0);
  },
  getLimits(cfgOverride) {
    return {
      daily: this._readLimitField('dailyQuotaLimit', cfgOverride),
      hourly: this._readLimitField('hourlyQuotaLimit', cfgOverride),
      minute: this._readLimitField('minuteQuotaLimit', cfgOverride)
    };
  },
  getUserLimit(cfgOverride) {
    return this._readLimitField('dailyQuotaLimit', cfgOverride);
  },
  setUserLimit(val) {
    const v = Math.max(0, parseInt(val, 10) || 0);
    if (typeof window !== 'undefined' && window.S) {
      if (!window.S.config) window.S.config = {};
      window.S.config.dailyQuotaLimit = v;
    }
    return v;
  },
  setLimits(obj) {
    if (!obj || typeof obj !== 'object') return this.getLimits();
    if (typeof window !== 'undefined' && window.S) {
      if (!window.S.config) window.S.config = {};
      if (obj.dailyQuotaLimit !== undefined) window.S.config.dailyQuotaLimit = Math.max(0, parseInt(obj.dailyQuotaLimit, 10) || 0);
      if (obj.hourlyQuotaLimit !== undefined) window.S.config.hourlyQuotaLimit = Math.max(0, parseInt(obj.hourlyQuotaLimit, 10) || 0);
      if (obj.minuteQuotaLimit !== undefined) window.S.config.minuteQuotaLimit = Math.max(0, parseInt(obj.minuteQuotaLimit, 10) || 0);
    }
    return this.getLimits();
  },
  _windowUsage(store, provider, now) {
    const p = String(provider || 'unknown');
    const ts = this._pruneTs(store.timestamps && store.timestamps[p], now);
    const usedMinute = ts.filter(t => (now - t) < 60000).length;
    const usedHour = ts.filter(t => (now - t) < 3600000).length;
    const usedDay = Math.max(store.counts[p] || 0, ts.length);
    return { usedDay, usedHour, usedMinute };
  },
  check(provider, cfgOverride) {
    const store = this._load();
    const now = Date.now();
    const { usedDay, usedHour, usedMinute } = this._windowUsage(store, provider, now);
    const lim = this.getLimits(cfgOverride);
    const daily = lim.daily > 0 ? lim.daily : Infinity;
    const hourly = lim.hourly > 0 ? lim.hourly : Infinity;
    const minute = lim.minute > 0 ? lim.minute : Infinity;

    if (Number.isFinite(minute) && usedMinute >= minute) {
      return { allowed: false, blockedWindow: 'minute', used: usedMinute, limit: minute, usedDay, usedHour, usedMinute, daily, hourly, minute };
    }
    if (Number.isFinite(hourly) && usedHour >= hourly) {
      return { allowed: false, blockedWindow: 'hour', used: usedHour, limit: hourly, usedDay, usedHour, usedMinute, daily, hourly, minute };
    }
    if (Number.isFinite(daily) && usedDay >= daily) {
      return { allowed: false, blockedWindow: 'day', used: usedDay, limit: daily, usedDay, usedHour, usedMinute, daily, hourly, minute };
    }
    return { allowed: true, blockedWindow: null, used: usedDay, limit: daily, usedDay, usedHour, usedMinute, daily, hourly, minute };
  },
  getAll() {
    const store = this._load();
    const now = Date.now();
    const lim = this.getLimits();
    return Object.keys(_PROVIDER_META).map(k => {
      const meta = _PROVIDER_META[k];
      const u = this._windowUsage(store, k, now);
      const limit = lim.daily > 0 ? lim.daily : Infinity;
      const pct = Number.isFinite(limit) ? Math.min(100, Math.round((u.usedDay / limit) * 100)) : 0;
      return {
        key: k,
        label: meta.label,
        used: u.usedDay,
        usedDay: u.usedDay,
        usedHour: u.usedHour,
        usedMinute: u.usedMinute,
        daily: limit,
        hourly: lim.hourly > 0 ? lim.hourly : Infinity,
        minute: lim.minute > 0 ? lim.minute : Infinity,
        pct
      };
    });
  }
};

// ═══ GOOGLE GEMINI PROVIDER ═══
class GeminiProvider {
  constructor(config) {
    this.config = config || {};
    this.ready = true;
  }
  async initialize() {
    if (!this.config.geminiApiKey) {
      return { success: false, error: 'Clé API Google Gemini manquante (Paramètres → IA)' };
    }
    return { success: true };
  }
  async sendMessage(messages, systemPrompt) {
    const apiKey = (this.config.geminiApiKey || '').trim();
    if (!apiKey) return { success: false, error: 'Clé API Google Gemini manquante.' };
    const rawPrimary = this.config.geminiModel || 'gemini-2.5-flash';
    const primaryModel = /^gemini-2\.0-flash/i.test(rawPrimary) ? 'gemini-2.5-flash' : rawPrimary;
    const fallbackPool = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];
    const modelsToTry = [primaryModel].concat(fallbackPool.filter(m => m !== primaryModel));
    const contents = (messages || []).map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '') }]
    }));
    const body = {
      contents,
      generationConfig: { temperature: 0.7, maxOutputTokens: 4096 }
    };
    if (systemPrompt) {
      body.systemInstruction = { parts: [{ text: systemPrompt }] };
    }

    const isTransientStatus = (st, msg) =>
      st === 429 || st === 500 || st === 502 || st === 503 || st === 504 ||
      /high demand|overloaded|temporarily unavailable|resource_exhausted|try again/i.test(String(msg || ''));

    let lastError = 'Serveurs Google Gemini temporairement indisponibles.';
    for (let mi = 0; mi < modelsToTry.length; mi++) {
      const mName = modelsToTry[mi];
      const maxAttempts = mi === 0 ? 2 : 1;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (attempt > 0) {
          await new Promise(res => setTimeout(res, 500 * attempt));
        }
        try {
          const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(mName) + ':generateContent?key=' + encodeURIComponent(apiKey);
          const r = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
          });
          const data = await r.json().catch(() => ({}));
          if (!r.ok) {
            const rawMsg = data?.error?.message || ('Gemini HTTP ' + r.status);
            lastError = isTransientStatus(r.status, rawMsg)
              ? 'Serveurs Google Gemini temporairement saturés (HTTP ' + r.status + ').'
              : rawMsg;
            if (!isTransientStatus(r.status, rawMsg)) {
              return { success: false, error: lastError };
            }
            console.warn('[GeminiProvider] ' + mName + ' HTTP ' + r.status + ', tentative fallback...');
            continue;
          }
          const txt = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
          if (!txt) {
            lastError = 'Réponse Gemini vide.';
            continue;
          }
          return { success: true, content: _stripLeakedPrefix(txt), modelUsed: mName };
        } catch (e) {
          lastError = e.message || 'Erreur réseau Gemini';
        }
      }
    }
    return { success: false, error: lastError };
  }
}

// ═══ MEDIA GENERATION (IMAGE / AUDIO / VIDEO — DISABLED BY DEFAULT) ═══
const EVAMedia = {
  POLLINATIONS_COOLDOWN_MS: 45000,
  _cooldownByUid: {},
  isImageEnabled(cfg) {
    const c = cfg || (typeof window !== 'undefined' && window.S && window.S.config) || {};
    if (c.mediaImageEnabled !== undefined) return c.mediaImageEnabled === true;
    return c.mediaEnabled === true;
  },
  isAudioEnabled(cfg) {
    const c = cfg || (typeof window !== 'undefined' && window.S && window.S.config) || {};
    return c.mediaAudioEnabled === true;
  },
  isVideoEnabled(cfg) {
    const c = cfg || (typeof window !== 'undefined' && window.S && window.S.config) || {};
    return c.mediaVideoEnabled === true;
  },
  isEnabled(cfg) {
    return this.isImageEnabled(cfg) || this.isAudioEnabled(cfg) || this.isVideoEnabled(cfg);
  },
  getPollinationsRemainingSec() {
    try {
      const uid = (window.S && window.S.user && window.S.user.uid) || 'anon';
      const last = this._cooldownByUid[uid] || 0;
      const diff = Date.now() - last;
      if (diff >= 0 && diff < this.POLLINATIONS_COOLDOWN_MS) {
        return Math.ceil((this.POLLINATIONS_COOLDOWN_MS - diff) / 1000);
      }
    } catch (_) {}
    return 0;
  },
  _markPollinationsUsed() {
    try {
      const uid = (window.S && window.S.user && window.S.user.uid) || 'anon';
      this._cooldownByUid[uid] = Date.now();
    } catch (_) {}
  },
  async _blobToDataUrl(blob) {
    return await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
  },
  async compressImageForFirestore(url) {
    if (!url || typeof document === 'undefined') return url;
    try {
      let src = String(url);
      if (!src.startsWith('data:')) {
        if (/^[A-Za-z0-9+/=]{120,}$/.test(src.replace(/\s+/g, ''))) {
          src = 'data:image/webp;base64,' + src.replace(/\s+/g, '');
        } else {
          try {
            const res = await fetch(src);
            if (res.ok) {
              const ct = String(res.headers.get('content-type') || '').toLowerCase();
              const blob = await res.blob();
              if (!ct || ct.startsWith('image/') || String(blob.type || '').startsWith('image/')) {
                src = await this._blobToDataUrl(blob);
              }
            }
          } catch (_) {
            /* Si CORS bloque fetch(), tenter via canvas <img> crossOrigin avant de conserver l'URL image directe */
          }
        }
      }
      if (!src.startsWith('data:')) {
        try {
          const loaded = await new Promise((resolve, reject) => {
            const im = new Image();
            im.crossOrigin = 'anonymous';
            im.onload = () => resolve(im);
            im.onerror = reject;
            im.src = src;
          });
          const maxDim0 = 896;
          const sc0 = Math.min(1, maxDim0 / Math.max(loaded.width || maxDim0, loaded.height || maxDim0));
          const c0 = document.createElement('canvas');
          c0.width = Math.max(64, Math.round((loaded.width || maxDim0) * sc0));
          c0.height = Math.max(64, Math.round((loaded.height || maxDim0) * sc0));
          c0.getContext('2d').drawImage(loaded, 0, 0, c0.width, c0.height);
          const dataOut = c0.toDataURL('image/jpeg', 0.84);
          if (dataOut && dataOut.startsWith('data:image/')) return dataOut;
        } catch (_) {
          return src;
        }
      }
      if (src.startsWith('data:') && src.length <= 320000) return src;
      const img = await new Promise((resolve, reject) => {
        const im = new Image();
        im.crossOrigin = 'anonymous';
        im.onload = () => resolve(im);
        im.onerror = reject;
        im.src = src;
      });
      const maxDim = 896;
      const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
      const w = Math.max(64, Math.round((img.width || maxDim) * scale));
      const h = Math.max(64, Math.round((img.height || maxDim) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx2d = canvas.getContext('2d');
      ctx2d.drawImage(img, 0, 0, w, h);
      const out = canvas.toDataURL('image/jpeg', 0.84);
      return (out && out.length < src.length) ? out : src;
    } catch (_) {
      return url;
    }
  },
  async generateImage(prompt, cfg) {
    const c = cfg || (window.S && window.S.config) || {};
    if (!this.isImageEnabled(c)) {
      return { success: false, disabled: true, error: 'Génération d\'images désactivée par défaut. Activez-la dans Paramètres → IA.' };
    }
    const prov = c.mediaImageProvider || 'pollinations-flux';
    if (prov === 'gemini-imagen') {
      const gKey = (c.geminiApiKey || '').trim();
      if (!gKey) return { success: false, error: 'Clé Google Gemini manquante dans Paramètres → IA.' };
      let lastErr = '';
      /* 1. Imagen 4 / 3 (comptes facturés) */
      for (const mdl of ['imagen-4.0-generate-001', 'imagen-3.0-generate-002']) {
        try {
          const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + mdl + ':predict?key=' + encodeURIComponent(gKey), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ instances: [{ prompt }], parameters: { sampleCount: 1 } })
          });
          const j = await r.json().catch(() => ({}));
          const b64 = j?.predictions?.[0]?.bytesBase64Encoded;
          if (b64) {
            const compressed = await this.compressImageForFirestore('data:image/png;base64,' + b64);
            return { success: true, type: 'image', url: compressed, provider: 'Google Imagen' };
          }
          lastErr = j?.error?.message || ('Imagen HTTP ' + r.status);
        } catch (e) { lastErr = e.message; }
      }
      /* 2. Gemini native image generation (compatible clés gratuites AI Studio) */
      for (const gMdl of ['gemini-2.5-flash-image', 'gemini-2.0-flash-exp-image-generation']) {
        try {
          const r2 = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + gMdl + ':generateContent?key=' + encodeURIComponent(gKey), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { responseModalities: ['IMAGE', 'TEXT'] }
            })
          });
          const j2 = await r2.json().catch(() => ({}));
          const parts = j2?.candidates?.[0]?.content?.parts || [];
          const imgPart = parts.find(p => p?.inlineData?.data);
          if (imgPart) {
            const mime = imgPart.inlineData.mimeType || 'image/png';
            const compressed = await this.compressImageForFirestore('data:' + mime + ';base64,' + imgPart.inlineData.data);
            return { success: true, type: 'image', url: compressed, provider: 'Google Gemini Image' };
          }
          if (j2?.error?.message) lastErr = j2.error.message;
        } catch (e2) { lastErr = e2.message; }
      }
      return { success: false, error: lastErr || 'Google Imagen indisponible pour cette clé API.' };
    }
    if (prov === 'openai-image') {
      const oKey = (c.openaiApiKey || '').trim();
      if (!oKey) return { success: false, error: 'Clé API OpenAI manquante dans Paramètres → IA.' };
      try {
        const r = await fetch('https://api.openai.com/v1/images/generations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + oKey },
          body: JSON.stringify({ model: 'gpt-image-1', prompt, size: '1024x1024' })
        });
        const j = await r.json().catch(() => ({}));
        const b64 = j?.data?.[0]?.b64_json;
        const imgUrl = j?.data?.[0]?.url;
        if (b64) {
          const compressed = await this.compressImageForFirestore('data:image/png;base64,' + b64);
          return { success: true, type: 'image', url: compressed, provider: 'OpenAI Image' };
        }
        if (imgUrl) {
          const compressed = await this.compressImageForFirestore(imgUrl);
          return { success: true, type: 'image', url: compressed, provider: 'OpenAI Image' };
        }
        return { success: false, error: j?.error?.message || ('OpenAI HTTP ' + r.status) };
      } catch (e) { return { success: false, error: e.message }; }
    }
    if (prov === 'huggingface-flux') {
      const hfKey = (c.hfApiKey || '').trim();
      if (!hfKey) return { success: false, error: 'Clé Hugging Face (hf_...) manquante dans Paramètres → IA.' };
      const hfModels = ['black-forest-labs/FLUX.1-schnell', 'stabilityai/stable-diffusion-xl-base-1.0'];
      let lastHfErr = 'Erreur Hugging Face';
      for (const hfModel of hfModels) {
        try {
          const r = await fetch('https://router.huggingface.co/hf-inference/models/' + hfModel, {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + hfKey, 'Content-Type': 'application/json', 'Accept': 'image/png,image/jpeg,application/json' },
            body: JSON.stringify({ inputs: prompt })
          });
          const ct = String(r.headers.get('content-type') || '').toLowerCase();
          if (!r.ok || (!ct.startsWith('image/') && ct.includes('json'))) {
            const errJson = await r.json().catch(() => ({}));
            lastHfErr = errJson?.error || ('Hugging Face HTTP ' + r.status);
            continue;
          }
          const blob = await r.blob();
          if (!blob || blob.size < 256 || (blob.type && !String(blob.type).startsWith('image/'))) {
            lastHfErr = 'Réponse Hugging Face non valide pour cette image.';
            continue;
          }
          const dataUrl = await this._blobToDataUrl(blob);
          const compressed = await this.compressImageForFirestore(dataUrl);
          return { success: true, type: 'image', url: compressed, provider: 'Hugging Face FLUX' };
        } catch (e) { lastHfErr = e.message; }
      }
      return { success: false, error: lastHfErr };
    }
    if (prov === 'ai-horde') {
      try {
        /* r2: false retourne du base64 WebP embarqué directement -> aucun lien R2 expiré ni blocage CORS */
        const sub = await fetch('https://aihorde.net/api/v2/generate/async', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'apikey': '0000000000', 'Client-Agent': 'EVA:5.6:astral' },
          body: JSON.stringify({ prompt, params: { width: 512, height: 512, steps: 20, n: 1 }, r2: false, nsfw: false })
        });
        const sj = await sub.json().catch(() => ({}));
        if (!sub.ok || !sj.id) return { success: false, error: sj.message || ('AI Horde HTTP ' + sub.status) };
        for (let i = 0; i < 30; i++) {
          await new Promise(r => setTimeout(r, 2400));
          const chk = await fetch('https://aihorde.net/api/v2/generate/check/' + sj.id);
          const cj = await chk.json().catch(() => ({}));
          if (cj.done) {
            const st = await fetch('https://aihorde.net/api/v2/generate/status/' + sj.id);
            const stj = await st.json().catch(() => ({}));
            const gen = stj?.generations?.[0];
            if (gen && gen.img) {
              const rawImg = String(gen.img).trim();
              const normalized = (rawImg.startsWith('http') || rawImg.startsWith('data:'))
                ? rawImg
                : ('data:image/webp;base64,' + rawImg);
              const out = await this.compressImageForFirestore(normalized);
              return { success: true, type: 'image', url: out, provider: 'AI Horde' };
            }
          }
          if (cj.faulted) break;
        }
        return { success: false, error: 'Délai AI Horde dépassé — réessayez.' };
      } catch (e) { return { success: false, error: e.message }; }
    }
    /* Pollinations Flux / Turbo / ZImage — régulation stricte 1 image / 45s */
    const remSec = this.getPollinationsRemainingSec();
    if (remSec > 0) {
      return {
        success: false,
        cooldownSec: remSec,
        error: 'Régulation Pollinations (1 image gratuite / 45s) : patientez encore ' + remSec + ' seconde' + (remSec > 1 ? 's' : '') + ' ou sélectionnez AI Horde dans Paramètres → IA.'
      };
    }
    this._markPollinationsUsed();
    const pModel = prov === 'pollinations-turbo' ? 'turbo' : (prov === 'pollinations-zimage' ? 'zimage' : 'flux');
    const seed = Date.now() % 999999;
    const candidates = [
      'https://image.pollinations.ai/prompt/' + encodeURIComponent(prompt) + '?model=' + pModel + '&width=1024&height=1024&nologo=true&seed=' + seed,
      'https://image.pollinations.ai/prompt/' + encodeURIComponent(prompt) + '?model=flux&width=1024&height=1024&nologo=true&seed=' + seed
    ];
    for (const rawUrl of candidates) {
      try {
        const res = await fetch(rawUrl);
        const ct = String(res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && (!ct || ct.startsWith('image/'))) {
          const blob = await res.blob();
          if (blob && blob.size > 512) {
            const dataUrl = await this._blobToDataUrl(blob);
            const savedUrl = await this.compressImageForFirestore(dataUrl);
            return { success: true, type: 'image', url: savedUrl, provider: prov === 'pollinations-turbo' ? 'Pollinations Turbo' : 'Pollinations Flux' };
          }
        }
      } catch (_) {}
    }
    const fallbackUrl = await this.compressImageForFirestore(candidates[0]);
    return { success: true, type: 'image', url: fallbackUrl, provider: prov === 'pollinations-turbo' ? 'Pollinations Turbo' : 'Pollinations Flux' };
  },
  async generateAudio(prompt, cfg) {
    const c = cfg || (window.S && window.S.config) || {};
    if (!this.isAudioEnabled(c)) {
      return { success: false, disabled: true, error: 'Génération audio désactivée par défaut. Activez-la dans Paramètres → IA → Génération Audio.' };
    }
    const aProv = c.mediaAudioProvider || 'pollinations-audio';
    if (aProv === 'openai-audio') {
      const oKey = (c.openaiApiKey || '').trim();
      if (!oKey) return { success: false, error: 'Clé OpenAI manquante dans Paramètres → IA.' };
      try {
        const r = await fetch('https://api.openai.com/v1/audio/speech', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + oKey },
          body: JSON.stringify({ model: 'tts-1', input: String(prompt).slice(0, 4000), voice: c.mediaAudioVoice || 'nova', response_format: 'mp3' })
        });
        if (!r.ok) return { success: false, error: 'OpenAI Audio HTTP ' + r.status };
        const dataUrl = await this._blobToDataUrl(await r.blob());
        return { success: true, type: 'audio', url: dataUrl, provider: 'OpenAI Audio' };
      } catch (e) { return { success: false, error: e.message }; }
    }
    if (aProv === 'gemini-audio') {
      const gKey = (c.geminiApiKey || '').trim();
      if (!gKey) return { success: false, error: 'Clé Google Gemini manquante dans Paramètres → IA.' };
      try {
        const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=' + encodeURIComponent(gKey), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: String(prompt).slice(0, 2000) }] }],
            generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: c.geminiTtsVoice || 'Aoede' } } } }
          })
        });
        const j = await r.json().catch(() => ({}));
        const aPart = (j?.candidates?.[0]?.content?.parts || []).find(p => p?.inlineData?.data);
        if (!aPart) return { success: false, error: j?.error?.message || 'Audio Gemini indisponible.' };
        return { success: true, type: 'audio', url: 'data:audio/wav;base64,' + aPart.inlineData.data, provider: 'Gemini Audio' };
      } catch (e) { return { success: false, error: e.message }; }
    }
    if (aProv === 'elevenlabs-audio') {
      const elKey = (c.elevenLabsApiKey || '').trim();
      if (!elKey) return { success: false, error: 'Clé ElevenLabs manquante dans Paramètres → Voix.' };
      try {
        const r = await fetch('https://api.elevenlabs.io/v1/sound-generation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'xi-api-key': elKey },
          body: JSON.stringify({ text: String(prompt).slice(0, 450), duration_seconds: 8 })
        });
        if (!r.ok) return { success: false, error: 'ElevenLabs Sound HTTP ' + r.status };
        const dataUrl = await this._blobToDataUrl(await r.blob());
        return { success: true, type: 'audio', url: dataUrl, provider: 'ElevenLabs SFX' };
      } catch (e) { return { success: false, error: e.message }; }
    }
    const remSec = this.getPollinationsRemainingSec();
    if (remSec > 0) {
      return {
        success: false,
        cooldownSec: remSec,
        error: 'Régulation Pollinations : patientez encore ' + remSec + ' seconde' + (remSec > 1 ? 's' : '') + '.'
      };
    }
    this._markPollinationsUsed();
    const voice = c.mediaAudioVoice || 'nova';
    const rawUrl = 'https://text.pollinations.ai/' + encodeURIComponent(prompt) + '?model=openai-audio&voice=' + encodeURIComponent(voice);
    try {
      const r = await fetch(rawUrl);
      if (r.ok) {
        const dataUrl = await this._blobToDataUrl(await r.blob());
        if (dataUrl && dataUrl.length <= 450000) return { success: true, type: 'audio', url: dataUrl, provider: 'Pollinations Audio' };
      }
    } catch (_) {}
    return { success: true, type: 'audio', url: rawUrl, provider: 'Pollinations Audio' };
  },
  async generateVideo(prompt, cfg) {
    const c = cfg || (window.S && window.S.config) || {};
    if (!this.isVideoEnabled(c)) {
      return { success: false, disabled: true, error: 'Génération vidéo désactivée par défaut. Activez-la dans Paramètres → IA → Génération Vidéo.' };
    }
    const vProv = c.mediaVideoProvider || 'pollinations-seedance';
    if (vProv === 'gemini-veo') {
      const gKey = (c.geminiApiKey || '').trim();
      if (!gKey) return { success: false, error: 'Clé Google Gemini requise pour Veo (Paramètres → IA).' };
      try {
        const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/veo-2.0-generate-001:predictLongRunning?key=' + encodeURIComponent(gKey), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ instances: [{ prompt }], parameters: { aspectRatio: '16:9', durationSeconds: 5 } })
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.name) return { success: false, error: j?.error?.message || ('Google Veo HTTP ' + r.status + ' (facturation Gemini requise)') };
        for (let i = 0; i < 24; i++) {
          await new Promise(res => setTimeout(res, 5000));
          const p = await fetch('https://generativelanguage.googleapis.com/v1beta/' + j.name + '?key=' + encodeURIComponent(gKey));
          const pj = await p.json().catch(() => ({}));
          if (pj.done) {
            const vidUri = pj?.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri;
            if (vidUri) return { success: true, type: 'video', url: vidUri + (vidUri.includes('?') ? '&' : '?') + 'key=' + encodeURIComponent(gKey), provider: 'Google Veo' };
            return { success: false, error: pj?.error?.message || 'Vidéo Veo vide.' };
          }
        }
        return { success: false, error: 'Délai Google Veo dépassé.' };
      } catch (e) { return { success: false, error: e.message }; }
    }
    if (vProv === 'huggingface-wan') {
      const hfKey = (c.hfApiKey || '').trim();
      if (!hfKey) return { success: false, error: 'Token Hugging Face (hf_...) requis pour Wan 2.1 (Paramètres → IA).' };
      try {
        const r = await fetch('https://router.huggingface.co/hf-inference/models/Wan-AI/Wan2.1-T2V-14B', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + hfKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ inputs: prompt })
        });
        const ct = String(r.headers.get('content-type') || '').toLowerCase();
        if (!r.ok || ct.includes('json')) {
          const ej = await r.json().catch(() => ({}));
          return { success: false, error: ej?.error || ('Hugging Face Vidéo HTTP ' + r.status) };
        }
        const blob = await r.blob();
        const url = URL.createObjectURL(blob);
        return { success: true, type: 'video', url, provider: 'Hugging Face Wan 2.1' };
      } catch (e) { return { success: false, error: e.message }; }
    }
    if (vProv === 'openai-sora') {
      const oKey = (c.openaiApiKey || '').trim();
      if (!oKey) return { success: false, error: 'Clé API OpenAI requise pour Sora (Paramètres → IA).' };
      try {
        const r = await fetch('https://api.openai.com/v1/videos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + oKey },
          body: JSON.stringify({ model: 'sora-2', prompt, seconds: '4' })
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.id) return { success: false, error: j?.error?.message || ('OpenAI Sora HTTP ' + r.status) };
        for (let i = 0; i < 24; i++) {
          await new Promise(res => setTimeout(res, 5000));
          const chk = await fetch('https://api.openai.com/v1/videos/' + j.id, { headers: { 'Authorization': 'Bearer ' + oKey } });
          const cj = await chk.json().catch(() => ({}));
          if (cj.status === 'completed') {
            const vid = await fetch('https://api.openai.com/v1/videos/' + j.id + '/content', { headers: { 'Authorization': 'Bearer ' + oKey } });
            if (vid.ok) {
              const url = URL.createObjectURL(await vid.blob());
              return { success: true, type: 'video', url, provider: 'OpenAI Sora' };
            }
          }
          if (cj.status === 'failed') return { success: false, error: cj?.error?.message || 'Échec Sora' };
        }
        return { success: false, error: 'Délai OpenAI Sora dépassé.' };
      } catch (e) { return { success: false, error: e.message }; }
    }
    /* Pollinations Seedance / Veo */
    const remSec = this.getPollinationsRemainingSec();
    if (remSec > 0) {
      return { success: false, cooldownSec: remSec, error: 'Régulation Pollinations : patientez encore ' + remSec + ' seconde' + (remSec > 1 ? 's' : '') + '.' };
    }
    this._markPollinationsUsed();
    const pv = vProv === 'pollinations-veo' ? 'veo' : 'seedance';
    const vUrl = 'https://gen.pollinations.ai/image/' + encodeURIComponent(prompt) + '?model=' + pv + '&duration=4&seed=' + (Date.now() % 999999);
    try {
      const r = await fetch(vUrl);
      if (!r.ok) {
        const ej = await r.json().catch(() => ({}));
        return { success: false, error: ej?.error?.message || ('Vidéo ' + pv + ' HTTP ' + r.status + ' (clé/crédits requis sur ce modèle)') };
      }
      const url = URL.createObjectURL(await r.blob());
      return { success: true, type: 'video', url, provider: 'Pollinations ' + pv };
    } catch (e) { return { success: false, error: e.message }; }
  }
};

// ═══ PROVIDER FACTORY ═══
function createProvider(providerName, config) {
  switch (providerName) {
    case 'eva':
      return new EvaProvider(config);
    case 'qwen':
      return new QwenProvider(config);
    case 'puter':
      return new PuterProvider(config);
    case 'pollinations':
      return new PollinationsProvider(config);
    case 'gemini':
      return new GeminiProvider(config);
    case 'openai':
      return new OpenAIProvider(config);
    case 'claude':
      return new ClaudeProvider(config);
    case 'lmstudio':
      return new LMStudioProvider(config);
    case 'ollama':
      return new OllamaProvider(config);
    default:
      throw new Error(`Unknown provider: ${providerName}`);
  }
}

// Expose globally
window.EVAProviders = {
  EvaProvider,
  QwenProvider,
  PuterProvider,
  PollinationsProvider,
  OpenAIProvider,
  ClaudeProvider,
  LMStudioProvider,
  OllamaProvider,
  GeminiProvider,
  EVAQuotas,
  EVAMedia,
  createProvider,
  preloadLocalModel
};

})();
