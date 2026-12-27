/* ═══════════════════════════════════════════════════════════
   EVA V4 - PROVIDERS.JS
   Gestion des providers IA (Qwen, Puter, OpenAI, Claude, etc.)
   Chargé comme script classique (pas ES6 module)
   ═══════════════════════════════════════════════════════════ */

(function() {

// ═══ REASONING CAPABILITY MATRIX & SHARED EXTRACTION HELPERS ═══
const REASONING_EFFORTS = ['low', 'medium', 'high'];

function _normalizeEffort(v) {
  const s = String(v || '').toLowerCase().trim();
  return REASONING_EFFORTS.includes(s) ? s : 'high';
}

function getReasoningCapabilities(provider, modelId) {
  const p = String(provider || 'pollinations').toLowerCase();
  const m = String(modelId || '').toLowerCase();

  // EVA IA & EVA IA Uncensored (Gamme officielle EVA Origin v1 — Lyria 1 E2B & Vega 1 E4B)
  if (p === 'eva' || p === 'eva-uncensored') {
    return {
      supportsToggle: true, forcedEnabled: false, defaultEnabled: true,
      supportsEffort: true, defaultEffort: 'high', mode: 'both',
      note: 'Raisonnement local EVA Origin (<think>) : Off (0) / Faible (256) / Moyen (768) / Élevé (1536 tok).'
    };
  }

  // Google Gemini
  if (p === 'gemini') {
    if (/gemini-2\.5-pro|gemini-3.*pro/.test(m)) {
      return {
        supportsToggle: false, forcedEnabled: true, defaultEnabled: true,
        supportsEffort: true, defaultEffort: 'high', mode: 'forced',
        note: 'Gemini Pro raisonne toujours (activé par défaut). Effort ajustable.'
      };
    }
    if (/gemini-2\.5|gemini-3|thinking/.test(m) || !m) {
      return {
        supportsToggle: true, forcedEnabled: false, defaultEnabled: true,
        supportsEffort: true, defaultEffort: 'high', mode: 'both',
        note: 'Google thinkingConfig (budget dynamique : faible / moyen / élevé ou désactivé).'
      };
    }
    return {
      supportsToggle: false, forcedEnabled: false, defaultEnabled: false,
      supportsEffort: false, defaultEffort: 'high', mode: 'none',
      note: 'Ce modèle Gemini ne supporte pas le mode raisonnement.'
    };
  }

  // OpenAI API
  if (p === 'openai') {
    if (/^(o1|o3|o4)/.test(m)) {
      return {
        supportsToggle: false, forcedEnabled: true, defaultEnabled: true,
        supportsEffort: true, defaultEffort: 'high', mode: 'forced',
        note: 'Modèle série o : raisonnement obligatoire, effort ajustable.'
      };
    }
    if (/^gpt-5/.test(m)) {
      return {
        supportsToggle: true, forcedEnabled: false, defaultEnabled: true,
        supportsEffort: true, defaultEffort: 'high', mode: 'both',
        note: 'OpenAI reasoning_effort (faible / moyen / élevé).'
      };
    }
    return {
      supportsToggle: false, forcedEnabled: false, defaultEnabled: false,
      supportsEffort: false, defaultEffort: 'high', mode: 'none',
      note: 'Modèle standard sans raisonnement configurable.'
    };
  }

  // Anthropic Claude
  if (p === 'claude') {
    if (/claude-(?:sonnet|opus|haiku)-[45]|claude-3-7/.test(m) || !m) {
      return {
        supportsToggle: true, forcedEnabled: false, defaultEnabled: true,
        supportsEffort: true, defaultEffort: 'high', mode: 'both',
        note: 'Extended Thinking Anthropic (budget de réflexion : faible / moyen / élevé).'
      };
    }
    return {
      supportsToggle: false, forcedEnabled: false, defaultEnabled: false,
      supportsEffort: false, defaultEffort: 'high', mode: 'none',
      note: 'Ce modèle Claude ne supporte pas le mode raisonnement étendu.'
    };
  }

  // Pollinations
  if (p === 'pollinations') {
    if (/deepseek-r1|deepseek-reasoning|gemini-thinking|-r1\b|thinking/.test(m)) {
      return {
        supportsToggle: false, forcedEnabled: true, defaultEnabled: true,
        supportsEffort: true, defaultEffort: 'high', mode: 'forced',
        note: 'Modèle de raisonnement : toujours actif (effort transmis si clé API active).'
      };
    }
    if (/deepseek-v4|grok|openai-fast|^openai$|^gpt-5/.test(m) || !m) {
      return {
        supportsToggle: true, forcedEnabled: false, defaultEnabled: true,
        supportsEffort: true, defaultEffort: 'high', mode: 'both',
        note: 'Effort de raisonnement transmis au endpoint Pollinations si supporté.'
      };
    }
    return {
      supportsToggle: false, forcedEnabled: false, defaultEnabled: false,
      supportsEffort: false, defaultEffort: 'high', mode: 'none',
      note: 'Ce modèle Pollinations n\'expose pas de mode raisonnement.'
    };
  }

  // Puter Cloud
  if (p === 'puter') {
    if (/^(o1|o3|o4)|r1|thinking|deepseek-reasoner/.test(m)) {
      return {
        supportsToggle: false, forcedEnabled: true, defaultEnabled: true,
        supportsEffort: true, defaultEffort: 'high', mode: 'forced',
        note: 'Raisonnement obligatoire sur ce modèle Puter.'
      };
    }
    if (/gpt-5|sonnet-4|opus-4|claude-.*5/.test(m)) {
      return {
        supportsToggle: true, forcedEnabled: false, defaultEnabled: true,
        supportsEffort: true, defaultEffort: 'high', mode: 'both',
        note: 'Paramètre reasoning_effort transmis à Puter.'
      };
    }
    return {
      supportsToggle: false, forcedEnabled: false, defaultEnabled: false,
      supportsEffort: false, defaultEffort: 'high', mode: 'none',
      note: 'GPT-4o / GPT-4o Mini sur Puter n\'exposent pas de raisonnement configurable.'
    };
  }

  // Local Privé (WebLLM 0.2.87)
  if (p === 'qwen') {
    if (/deepseek-r1/.test(m)) {
      return {
        supportsToggle: false, forcedEnabled: true, defaultEnabled: true,
        supportsEffort: false, defaultEffort: 'high', mode: 'forced',
        note: 'DeepSeek-R1 raisonne toujours (<think>) ; niveau d\'effort fixe.'
      };
    }
    if (/qwen3\.5-0\.8b|qwen3-0\.6b/.test(m)) {
      return {
        supportsToggle: true, forcedEnabled: false, defaultEnabled: false,
        supportsEffort: false, defaultEffort: 'high', mode: 'toggle',
        note: 'Activable (/think ou /no_think). Effort fixe sur ce modèle compact.'
      };
    }
    if (/qwen3/.test(m) || !m) {
      return {
        supportsToggle: true, forcedEnabled: false, defaultEnabled: true,
        supportsEffort: true, defaultEffort: 'high', mode: 'both',
        note: 'Qwen 3 / 3.5 : raisonnement <think> activable et profondeur guidée.'
      };
    }
    return {
      supportsToggle: false, forcedEnabled: false, defaultEnabled: false,
      supportsEffort: false, defaultEffort: 'high', mode: 'none',
      note: 'Modèle local Instruct classique sans mode raisonnement.'
    };
  }

  // LM Studio (local OpenAI-compatible server)
  if (p === 'lmstudio') {
    return {
      supportsToggle: true, forcedEnabled: false, defaultEnabled: true,
      supportsEffort: true, defaultEffort: 'high', mode: 'both',
      note: 'Capture <think> et reasoning_content ; l\'effort dépend du modèle chargé.'
    };
  }

  // Ollama (/api/chat avec think)
  if (p === 'ollama') {
    if (/gpt-oss/.test(m)) {
      return {
        supportsToggle: false, forcedEnabled: true, defaultEnabled: true,
        supportsEffort: true, defaultEffort: 'high', mode: 'forced',
        note: 'gpt-oss sur Ollama : raisonnement obligatoire, effort low / medium / high.'
      };
    }
    if (/r1|qwq|deepseek-r1/.test(m)) {
      return {
        supportsToggle: false, forcedEnabled: true, defaultEnabled: true,
        supportsEffort: false, defaultEffort: 'high', mode: 'forced',
        note: 'Modèle Ollama de raisonnement : toujours actif (effort fixe).'
      };
    }
    return {
      supportsToggle: true, forcedEnabled: false, defaultEnabled: true,
      supportsEffort: false, defaultEffort: 'high', mode: 'toggle',
      note: 'Envoie think: true/false via /api/chat (ignoré sans erreur si non supporté).'
    };
  }

  return {
    supportsToggle: false, forcedEnabled: false, defaultEnabled: false,
    supportsEffort: false, defaultEffort: 'high', mode: 'none',
    note: 'Mode par défaut du fournisseur.'
  };
}

function _resolveReasoningPrefs(provider, modelId, config, reqOpts) {
  const caps = getReasoningCapabilities(provider, modelId);
  const cfg = config || {};
  const ro = reqOpts || {};
  const rawEnabled = ro.reasoningEnabled !== undefined
    ? ro.reasoningEnabled
    : (cfg.reasoningEnabled !== undefined ? cfg.reasoningEnabled : caps.defaultEnabled);
  const enabled = caps.forcedEnabled ? true : (caps.supportsToggle ? !!rawEnabled : false);
  const rawEffort = ro.reasoningEffort !== undefined ? ro.reasoningEffort : cfg.reasoningEffort;
  const effort = _normalizeEffort(rawEffort || caps.defaultEffort || 'high');
  return { caps, enabled, effort };
}

function _extractThinking(rawText, apiThinking) {
  let content = typeof rawText === 'string' ? rawText : String(rawText || '');
  const parts = [];
  if (apiThinking && String(apiThinking).trim()) {
    parts.push(String(apiThinking).trim());
  }
  const blockRe = /<(think|thought|reasoning)>([\s\S]*?)<\/\1>/gi;
  let match;
  while ((match = blockRe.exec(content)) !== null) {
    if (match[2] && match[2].trim()) parts.push(match[2].trim());
  }
  if (/<(think|thought|reasoning)>/i.test(content)) {
    content = content.replace(/<(think|thought|reasoning)>([\s\S]*?)<\/\1>/gi, '');
    const unclosed = content.match(/<(think|thought|reasoning)>([\s\S]*)$/i);
    if (unclosed) {
      if (unclosed[2] && unclosed[2].trim()) parts.push(unclosed[2].trim());
      content = content.replace(/<(think|thought|reasoning)>([\s\S]*)$/i, '');
    }
  }
  const thinking = parts.length ? parts.join('\n\n') : null;
  return { content: content.trim(), thinking, isReasoning: !!thinking };
}

function _geminiBudgetForEffort(effort) {
  if (effort === 'low') return 1024;
  if (effort === 'medium') return 8192;
  return 24576;
}

function _claudeBudgetForEffort(effort) {
  if (effort === 'low') return 1024;
  if (effort === 'medium') return 4096;
  return 10240;
}

function _evaLocalBudgetForEffort(effort) {
  if (effort === 'low') return 256;
  if (effort === 'medium') return 768;
  return 1536;
}

// ═══ SANITIZE LLM OUTPUT (préfixes parasites style "cyan actif") ═══
function _stripLeakedPrefix(text) {
  if (!text || typeof text !== 'string') return text;
  let out = text;
  for (let i = 0; i < 3; i++) {
    const before = out;
    out = out.replace(
      /^[\s>*_`]*[\[\(]?\s*(cyan\s*actif|système\s*:\s*cyan\s*actif|outil\s*[:\-]?\s*cyan\s*actif|tool\s*[:\-]?\s*cyan\s*actif|tool_call|tool\s*call)\s*[\]\)]?\s*[:\-–.]?[\s*_`]*/i,
      ''
    );
    out = out.replace(
      /^[\s>*_`]*(?:[\[\(]\s*(?:cyan|system|assistant|réponse|response)\s*[\]\)]\s*[:\-–.]?|(?:cyan|system|assistant|réponse|response)\s*[:\-–])[\s*_`]*/i,
      ''
    );
    out = out.replace(/^\s*\n+/, '');
    if (out === before) break;
  }
  return out.trim() || text;
}

// ═══ LAZY-LOAD PUTER SDK (UNIQUEMENT SI UTILISÉ) ═══
let _puterSdkPromise = null;
function ensurePuterSDK(timeoutMs = 10000) {
  if (typeof puter !== 'undefined') return Promise.resolve(puter);
  if (_puterSdkPromise) return _puterSdkPromise;
  if (typeof document === 'undefined') return Promise.reject(new Error('Puter SDK indisponible hors navigateur'));
  _puterSdkPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      _puterSdkPromise = null;
      reject(new Error('Puter SDK non disponible (timeout)'));
    }, timeoutMs);
    const existing = document.querySelector('script[src*="js.puter.com"]');
    if (existing) {
      const iv = setInterval(() => {
        if (typeof puter !== 'undefined') { clearInterval(iv); clearTimeout(timer); resolve(puter); }
      }, 150);
      return;
    }
    const sc = document.createElement('script');
    sc.src = 'https://js.puter.com/v2/';
    sc.async = true;
    sc.onload = () => {
      clearTimeout(timer);
      if (typeof puter !== 'undefined') resolve(puter);
      else { _puterSdkPromise = null; reject(new Error('Puter SDK chargé mais indisponible')); }
    };
    sc.onerror = () => {
      clearTimeout(timer);
      _puterSdkPromise = null;
      reject(new Error('Impossible de charger Puter SDK'));
    };
    (document.head || document.documentElement).appendChild(sc);
  });
  return _puterSdkPromise;
}
if (typeof window !== 'undefined') window.ensurePuterSDK = ensurePuterSDK;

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
        const hit = modelList.find(m => key.includes('0.8b') && /qwen3\.5-0\.8b/i.test(m.model_id) && /q4f16/i.test(m.model_id))
          || modelList.find(m => key.includes('1b') && /1b/i.test(m.model_id) && /q4f/i.test(m.model_id))
          || modelList.find(m => key.includes('coder') && /coder/i.test(m.model_id) && /q4f/i.test(m.model_id))
          || modelList.find(m => /qwen3\.5-4b|qwen3\.5-2b|llama-3\.2-3b|qwen2\.5-3b/i.test(m.model_id) && /q4f16/i.test(m.model_id))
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
        const fallbackSmall = 'Qwen3.5-0.8B-q4f16_1-MLC';
        if (resolvedId !== fallbackSmall && /vram|memory|oom|device lost|binding|allocation|quota|cache|network/i.test(msg1)) {
          console.warn('[EVA WebLLM] Échec chargement ' + resolvedId + ' (' + msg1 + '), bascule automatique sur ' + fallbackSmall);
          engine = await CreateMLCEngine(fallbackSmall, {
            appConfig: Object.assign({}, prebuilt, { cacheBackend: 'indexeddb', useIndexedDBCache: true }),
            initProgressCallback: (progress) => {
              if (window.updateQwenDownloadProgress) window.updateQwenDownloadProgress(progress, 'Qwen 3.5 0.8B (Ultra-rapide · WebGPU)');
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
  const sys = String(systemPrompt || 'Tu es EVA, assistante IA bienveillante créée par Astral Technologie.').slice(0, 12000);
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
    const selectedModel = this.config.qwenModel || 'Qwen3.5-4B-q4f16_1-MLC';
    this.engine = await _getOrCreateWebLLMEngine(selectedModel, selectedModel, { silent });
    this.ready = true;
  }

  async _doDownload() {
    return this._ensureReady(false);
  }

  async sendMessage(messages, systemPrompt, reqOpts) {
    if (systemPrompt === undefined) {
      systemPrompt = window.EVA_SYSTEM_PROMPT ||
        'Tu es Eva, une assistante IA bienveillante créée par Astral Technologie. Réponds en français de manière naturelle et bienveillante.';
    }
    const selectedModel = this.config.qwenModel || 'Qwen3.5-4B-q4f16_1-MLC';
    const rPrefs = _resolveReasoningPrefs('qwen', selectedModel, this.config, reqOpts);
    try {
      await this._ensureReady(false);
      if (this._useNativePC && window.eva?.system?.llmChat) {
        const nativeMsgs = _formatNativeMessages(messages, systemPrompt);
        const r = await window.eva.system.llmChat(nativeMsgs, {
          sessionId: 'local-qwen-chat',
          maxTokens: 2048,
          temperature: 0.7,
          stopTriggers: [],
          timeoutMs: 90000,
          reasoning: { enabled: rPrefs.enabled, effort: rPrefs.effort }
        });
        const msgObj = r?.choices?.[0]?.message || {};
        const ext = _extractThinking(msgObj.content || '', msgObj.reasoning_content || msgObj.thinking || '');
        if (ext.thinking && reqOpts && typeof reqOpts.onThinking === 'function') reqOpts.onThinking(ext.thinking);
        return {
          success: true,
          content: _stripLeakedPrefix(ext.content),
          thinking: ext.thinking,
          isReasoning: ext.isReasoning,
          reasoningEffortUsed: rPrefs.caps.supportsEffort && rPrefs.enabled ? rPrefs.effort : null
        };
      }

      // Soft toggle /think vs /no_think pour Qwen 3 / 3.5 sur WebLLM
      let sysToUse = systemPrompt;
      if (/qwen3/i.test(selectedModel) && rPrefs.caps.supportsToggle) {
        sysToUse = (rPrefs.enabled ? '/think\n' : '/no_think\n') + systemPrompt;
      }
      const formattedMessages = [{ role: 'system', content: sysToUse }, ...messages];
      const payload = {
        messages: formattedMessages,
        temperature: rPrefs.enabled ? 0.6 : 0.7,
        max_tokens: rPrefs.enabled ? (rPrefs.effort === 'low' ? 1536 : rPrefs.effort === 'medium' ? 2560 : 3584) : 2048
      };
      if (/qwen3/i.test(selectedModel)) {
        payload.extra_body = { enable_thinking: rPrefs.enabled };
      }
      const response = await this.engine.chat.completions.create(payload);
      const msgObj = response?.choices?.[0]?.message || {};
      const ext = _extractThinking(msgObj.content || '', msgObj.reasoning_content || msgObj.thinking || '');
      if (ext.thinking && reqOpts && typeof reqOpts.onThinking === 'function') reqOpts.onThinking(ext.thinking);
      return {
        success: true,
        content: _stripLeakedPrefix(ext.content),
        thinking: ext.thinking,
        isReasoning: ext.isReasoning,
        modelUsed: selectedModel,
        reasoningEffortUsed: rPrefs.caps.supportsEffort && rPrefs.enabled ? rPrefs.effort : null
      };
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

    // Charge le SDK Puter à la demande (jamais au démarrage si Puter n'est pas actif)
    async _waitForPuter(timeoutMs) {
      return await ensurePuterSDK(timeoutMs || 10000);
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

    async sendMessage(messages, systemPrompt, reqOpts) {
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
        const rPrefs = _resolveReasoningPrefs('puter', model, this.config, reqOpts);

        const formattedMessages = [
          { role: 'system', content: systemPrompt },
          ...messages
        ];

        const opts = { model, max_tokens: maxTokens };
        if (rPrefs.enabled && rPrefs.caps.supportsEffort) {
          opts.reasoning_effort = rPrefs.effort;
        }
        const response = await puter.ai.chat(formattedMessages, opts);

        // Gestion des différents formats de réponse Puter
        let rawContent = '';
        let apiThinking = '';
        if (typeof response === 'string') {
          rawContent = response;
        } else if (response && response.message) {
          rawContent = response.message.content || '';
          apiThinking = response.message.reasoning_content || response.message.reasoning || response.message.thinking || '';
        } else if (response && response.choices && response.choices[0] && response.choices[0].message) {
          const m = response.choices[0].message;
          rawContent = m.content || '';
          apiThinking = m.reasoning_content || m.reasoning || m.thinking || '';
        } else {
          rawContent = String(response);
        }
        const ext = _extractThinking(rawContent, apiThinking);
        if (ext.thinking && reqOpts && typeof reqOpts.onThinking === 'function') reqOpts.onThinking(ext.thinking);

        return {
          success: true,
          content: ext.content,
          thinking: ext.thinking,
          isReasoning: ext.isReasoning,
          modelUsed: model,
          reasoningEffortUsed: rPrefs.caps.supportsEffort && rPrefs.enabled ? rPrefs.effort : null
        };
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

  async sendMessage(messages, systemPrompt, reqOpts) {
    if (systemPrompt === undefined) systemPrompt = window.EVA_SYSTEM_PROMPT || 'Tu es Eva, une assistante IA bienveillante.';
    if (!this.ready) {
      return { success: false, error: 'OpenAI API key not configured' };
    }
    const signal = reqOpts && reqOpts.signal;
    if (signal && signal.aborted) return { success: false, aborted: true, error: 'Génération annulée' };

    try {
      const model = this.config.openaiModel || 'gpt-4o-mini';
      const rPrefs = _resolveReasoningPrefs('openai', model, this.config, reqOpts);
      const isOSeries = /^(o1|o3|o4)/i.test(model);

      const formattedMessages = [
        { role: 'system', content: systemPrompt },
        ...messages
      ];

      const body = { model, messages: formattedMessages };
      if (isOSeries) {
        body.max_completion_tokens = 12000;
        body.reasoning_effort = rPrefs.effort;
      } else {
        body.max_tokens = 8000;
        body.temperature = 0.7;
        if (rPrefs.enabled && rPrefs.caps.supportsEffort) {
          body.reasoning_effort = rPrefs.effort;
        }
      }

      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`
        },
        signal,
        body: JSON.stringify(body)
      });

      const data = await response.json();

      if (data.error) {
        throw new Error(data.error.message);
      }

      const msgObj = data.choices[0].message || {};
      const ext = _extractThinking(msgObj.content || '', msgObj.reasoning_content || msgObj.reasoning || '');
      if (ext.thinking && reqOpts && typeof reqOpts.onThinking === 'function') reqOpts.onThinking(ext.thinking);

      return {
        success: true,
        content: ext.content,
        thinking: ext.thinking,
        isReasoning: ext.isReasoning,
        modelUsed: model,
        reasoningEffortUsed: rPrefs.caps.supportsEffort && rPrefs.enabled ? rPrefs.effort : null
      };
    } catch (error) {
      if (error && error.name === 'AbortError') return { success: false, aborted: true, error: 'Génération annulée' };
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

  async sendMessage(messages, systemPrompt, reqOpts) {
    if (systemPrompt === undefined) systemPrompt = window.EVA_SYSTEM_PROMPT || 'Tu es Eva, une assistante IA bienveillante.';
    if (!this.ready) {
      return { success: false, error: 'Claude API key not configured' };
    }
    const signal = reqOpts && reqOpts.signal;

    const legacyMap = {
      'claude-3-opus-20240229': 'claude-opus-5-5',
      'claude-3-5-sonnet-20241022': 'claude-sonnet-5-5',
      'claude-3-5-haiku-20241022': 'claude-haiku-5-5'
    };
    const rawM = this.config.claudeModel || 'claude-sonnet-5-5';
    const primary = legacyMap[rawM] || rawM;
    const pool = [primary].concat(['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-3-5-sonnet-20241022'].filter(m => m !== primary));

    let lastErr = 'Erreur Claude';
    for (const model of pool) {
      if (signal && signal.aborted) return { success: false, aborted: true, error: 'Génération annulée' };
      const rPrefs = _resolveReasoningPrefs('claude', model, this.config, reqOpts);
      const tryThinking = rPrefs.enabled && rPrefs.caps.supportsToggle;
      for (const useThinking of (tryThinking ? [true, false] : [false])) {
        try {
          const budget = _claudeBudgetForEffort(rPrefs.effort);
          const payload = {
            model,
            system: systemPrompt,
            messages,
            max_tokens: useThinking ? Math.max(8000, budget + 2048) : 8000
          };
          if (useThinking) {
            payload.thinking = { type: 'enabled', budget_tokens: budget };
          }
          const response = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': this.apiKey,
              'anthropic-version': '2023-06-01',
              'anthropic-dangerous-direct-browser-access': 'true'
            },
            signal,
            body: JSON.stringify(payload)
          });

          const data = await response.json();
          if (data.error) {
            lastErr = data.error.message || ('Claude HTTP ' + response.status);
            if (useThinking && response.status === 400 && /thinking|budget_tokens/i.test(lastErr)) {
              console.warn('[ClaudeProvider] Thinking non supporté pour ' + model + ', repli sans thinking.');
              continue;
            }
            if (response.status === 404 || /not_found|model/i.test(lastErr)) break;
            throw new Error(lastErr);
          }

          const blocks = Array.isArray(data.content) ? data.content : [];
          const thinkingParts = blocks.filter(b => b && b.type === 'thinking' && b.thinking).map(b => b.thinking);
          const textParts = blocks.filter(b => b && b.type === 'text' && b.text).map(b => b.text);
          const ext = _extractThinking(textParts.join(''), thinkingParts.join('\n\n'));
          if (ext.thinking && reqOpts && typeof reqOpts.onThinking === 'function') reqOpts.onThinking(ext.thinking);

          return {
            success: true,
            content: ext.content,
            thinking: ext.thinking,
            isReasoning: ext.isReasoning,
            modelUsed: model,
            reasoningEffortUsed: useThinking ? rPrefs.effort : null
          };
        } catch (error) {
          if (error && error.name === 'AbortError') return { success: false, aborted: true, error: 'Génération annulée' };
          return { success: false, error: error.message };
        }
      }
    }
    return { success: false, error: lastErr };
  }
}

// ═══ LM STUDIO (Local Server) ═══
class LMStudioProvider {
  constructor(config) {
    this.config = config || {};
    this.endpoint = String(this.config.lmstudioUrl || this.config.lmstudioEndpoint || 'http://localhost:1234').replace(/\/+$/, '');
    this.ready = false;
  }

  async initialize() {
    this.endpoint = String(this.config.lmstudioUrl || this.config.lmstudioEndpoint || 'http://localhost:1234').replace(/\/+$/, '');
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

  async sendMessage(messages, systemPrompt, reqOpts) {
    if (systemPrompt === undefined) systemPrompt = window.EVA_SYSTEM_PROMPT || 'Tu es Eva, une assistante IA bienveillante.';
    if (!this.ready) {
      const init = await this.initialize();
      if (!init.success) return init;
    }
    const signal = reqOpts && reqOpts.signal;
    const model = this.config.customModel || '';
    const rPrefs = _resolveReasoningPrefs('lmstudio', model, this.config, reqOpts);

    try {
      const formattedMessages = [
        { role: 'system', content: systemPrompt },
        ...messages
      ];
      const baseBody = {
        messages: formattedMessages,
        temperature: rPrefs.enabled ? 0.6 : 0.7,
        max_tokens: rPrefs.enabled ? 4096 : 2048
      };
      if (model) baseBody.model = model;

      const bodyNoMax = Object.assign({}, baseBody);
      delete bodyNoMax.max_tokens;
      const tryBodies = rPrefs.enabled
        ? [Object.assign({}, baseBody, { reasoning_effort: rPrefs.effort }), baseBody, bodyNoMax]
        : [baseBody, bodyNoMax];

      let data = null;
      for (let i = 0; i < tryBodies.length; i++) {
        const response = await fetch(`${this.endpoint}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify(tryBodies[i])
        });
        data = await response.json().catch(() => ({}));
        if (response.ok && data?.choices?.[0]?.message) break;
        if (response.status === 400 && i < tryBodies.length - 1) continue;
        if (!response.ok) throw new Error(data?.error?.message || ('LM Studio HTTP ' + response.status));
      }

      const msgObj = data?.choices?.[0]?.message || {};
      const ext = _extractThinking(msgObj.content || '', msgObj.reasoning_content || msgObj.reasoning || msgObj.thinking || '');
      if (ext.thinking && reqOpts && typeof reqOpts.onThinking === 'function') reqOpts.onThinking(ext.thinking);

      return {
        success: true,
        content: ext.content,
        thinking: ext.thinking,
        isReasoning: ext.isReasoning,
        modelUsed: model || 'lmstudio-local',
        reasoningEffortUsed: rPrefs.enabled && rPrefs.caps.supportsEffort ? rPrefs.effort : null
      };
    } catch (error) {
      if (error && error.name === 'AbortError') return { success: false, aborted: true, error: 'Génération annulée' };
      return { success: false, error: error.message };
    }
  }
}

// ═══ OLLAMA (Local Server — /api/chat avec think & reasoning) ═══
class OllamaProvider {
  constructor(config) {
    this.config = config || {};
    this.endpoint = String(this.config.ollamaUrl || this.config.ollamaEndpoint || 'http://localhost:11434').replace(/\/+$/, '');
    this.model = this.config.ollamaModel || this.config.customModel || 'qwen3:4b';
    this.ready = false;
  }

  async initialize() {
    this.endpoint = String(this.config.ollamaUrl || this.config.ollamaEndpoint || 'http://localhost:11434').replace(/\/+$/, '');
    this.model = this.config.ollamaModel || this.config.customModel || 'qwen3:4b';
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

  async sendMessage(messages, systemPrompt, reqOpts) {
    if (systemPrompt === undefined) systemPrompt = window.EVA_SYSTEM_PROMPT || 'Tu es Eva, une assistante IA bienveillante.';
    this.model = this.config.ollamaModel || this.config.customModel || this.model || 'qwen3:4b';
    if (!this.ready) {
      const init = await this.initialize();
      if (!init.success) return init;
    }
    const signal = reqOpts && reqOpts.signal;
    const rPrefs = _resolveReasoningPrefs('ollama', this.model, this.config, reqOpts);

    try {
      const chatMsgs = [{ role: 'system', content: systemPrompt }, ...messages];
      const baseBody = {
        model: this.model,
        messages: chatMsgs,
        stream: false,
        options: { temperature: rPrefs.enabled ? 0.6 : 0.7, repeat_penalty: 1.08 }
      };
      const thinkVal = /gpt-oss/i.test(this.model) ? rPrefs.effort : rPrefs.enabled;
      const tryBodies = (rPrefs.caps.supportsToggle || rPrefs.caps.forcedEnabled)
        ? [Object.assign({}, baseBody, { think: thinkVal }), baseBody]
        : [baseBody];

      let data = null;
      for (let i = 0; i < tryBodies.length; i++) {
        const response = await fetch(`${this.endpoint}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify(tryBodies[i])
        });
        data = await response.json().catch(() => ({}));
        if (response.ok && (data?.message || data?.response !== undefined)) break;
        if (i === 0 && response.status === 400 && tryBodies.length > 1) continue;
        if (!response.ok) throw new Error(data?.error || ('Ollama HTTP ' + response.status));
      }

      const rawText = (data && data.message && data.message.content) || data?.response || '';
      const apiThink = (data && data.message && (data.message.thinking || data.message.reasoning_content)) || '';
      const ext = _extractThinking(rawText, apiThink);
      if (ext.thinking && reqOpts && typeof reqOpts.onThinking === 'function') reqOpts.onThinking(ext.thinking);

      return {
        success: true,
        content: ext.content,
        thinking: ext.thinking,
        isReasoning: ext.isReasoning,
        modelUsed: this.model,
        reasoningEffortUsed: (rPrefs.enabled && rPrefs.caps.supportsEffort) ? rPrefs.effort : null
      };
    } catch (error) {
      if (error && error.name === 'AbortError') return { success: false, aborted: true, error: 'Génération annulée' };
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

// ═══ EVA ORIGIN V1 LOCAL CATALOG (GGUF Q4_K_M — statut Prochainement) ═══
const EVA_LOCAL_CATALOG = {
  standard: [
    {
      id: 'EVA-Lyria-1',
      name: 'EVA Lyria 1',
      size: 'E2B',
      repoId: 'astraltech/eva-lyria-1',
      ggufFile: 'EVA-Lyria-1-Q4_K_M.gguf',
      downloadEndpoint: '/api/models/astraltech/eva-lyria-1/EVA-Lyria-1-Q4_K_M.gguf',
      ggufQuant: 'Q4_K_M',
      ggufBytes: 3416124992,
      ggufSha256: '274f1e322400d81a6490a226a7e8c4f3a116a94806416ed627a9da727855d3e1',
      uncensored: false,
      comingSoon: true,
      label: 'EVA Lyria 1 — E2B · Rapide & équilibré (Prochainement)'
    },
    {
      id: 'EVA-Vega-1',
      name: 'EVA Vega 1',
      size: 'E4B',
      repoId: 'astraltech/eva-vega-1',
      ggufFile: 'EVA-Vega-1-Q4_K_M.gguf',
      downloadEndpoint: '/api/models/astraltech/eva-vega-1/EVA-Vega-1-Q4_K_M.gguf',
      ggufQuant: 'Q4_K_M',
      ggufBytes: 5302281824,
      ggufSha256: '283da03f56b0e7b05aa7930b099ed596b0be20a466b3ced286b8edcf010d2548',
      uncensored: false,
      comingSoon: true,
      label: 'EVA Vega 1 — E4B · Recommandé (Prochainement)'
    }
  ],
  uncensored: [
    {
      id: 'EVA-Lyria-1-Uncensored',
      name: 'EVA Lyria 1 Uncensored',
      size: 'E2B',
      repoId: 'astraltech/eva-lyria-1-uncensored',
      ggufFile: 'EVA-Lyria-1-Uncensored-Q4_K_M.gguf',
      downloadEndpoint: '/api/models/astraltech/eva-lyria-1-uncensored/EVA-Lyria-1-Uncensored-Q4_K_M.gguf',
      ggufQuant: 'Q4_K_M',
      ggufBytes: 3416129280,
      ggufSha256: '274a824ad30581ab93a32053e951d16d5f00f14c3c90acc60f7c585239f948fa',
      uncensored: true,
      comingSoon: true,
      label: 'EVA Lyria 1 Uncensored — E2B · Sans filtre (Prochainement)'
    },
    {
      id: 'EVA-Vega-1-Uncensored',
      name: 'EVA Vega 1 Uncensored',
      size: 'E4B',
      repoId: 'astraltech/eva-vega-1-uncensored',
      ggufFile: 'EVA-Vega-1-Uncensored-Q4_K_M.gguf',
      downloadEndpoint: '/api/models/astraltech/eva-vega-1-uncensored/EVA-Vega-1-Uncensored-Q4_K_M.gguf',
      ggufQuant: 'Q4_K_M',
      ggufBytes: 5302285440,
      ggufSha256: 'f549f3082796823c7337f6263ba113bdc8f24f865ef9c851061ec9694e589fb7',
      uncensored: true,
      comingSoon: true,
      label: 'EVA Vega 1 Uncensored — E4B · Sans filtre (Prochainement)'
    }
  ]
};

function isUncensoredModel(providerName, modelId) {
  if (providerName === 'eva-uncensored') return true;
  return /uncensored/i.test(String(modelId || ''));
}

class EvaProvider {
  constructor(config, opts) {
    this.config = config || {};
    this.isUncensored = !!(opts && opts.uncensored);
    this.engine = null;
    this.ready = false;
    this._initializing = false;
    this._useNativePC = false;
  }

  async initialize() {
    return { success: true };
  }

  _getModelConfig(modelKey) {
    const list = this.isUncensored ? EVA_LOCAL_CATALOG.uncensored : EVA_LOCAL_CATALOG.standard;
    return list.find((m) => m.id === modelKey) || list[0];
  }

  async _ensureReady(silent = false) {
    const selectedModelKey = this.isUncensored
      ? (this.config.evaUncensoredModel || 'EVA-Vega-1-Uncensored')
      : (this.config.evaModel || 'EVA-Vega-1');
    const modelInfo = this._getModelConfig(selectedModelKey);
    if (modelInfo && modelInfo.comingSoon) {
      throw new Error(
        `Le modèle local « ${modelInfo.id} » (${modelInfo.size}) arrive prochainement. ` +
        `La gamme EVA Origin v1 sera disponible après validation finale.`
      );
    }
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
      throw new Error('Modèle local PC (EVA IA) non téléchargé. Lancez le téléchargement depuis Paramètres → IA.');
    }
    this.engine = await _getOrCreateWebLLMEngine(modelInfo.id, modelInfo.label, { silent });
    this.ready = true;
  }

  async _doDownload() {
    return this._ensureReady(false);
  }

  async sendMessage(messages, systemPrompt, reqOpts) {
    if (systemPrompt === undefined) {
      systemPrompt = window.EVA_SYSTEM_PROMPT ||
        'Tu es EVA — Evolutionary Virtual Assistant — créée par Astral Technologie. ' +
        'Tu es un assistant IA bienveillant, élégant et proactif. ' +
        'IMPORTANT : Tu es EVA, PAS l\'utilisateur. Réponds toujours en tant qu\'EVA. ' +
        'Réponds en français de manière naturelle et structurée.';
    }
    const provKey = this.isUncensored ? 'eva-uncensored' : 'eva';
    const selectedModelKey = this.isUncensored
      ? (this.config.evaUncensoredModel || 'EVA-Vega-1-Uncensored')
      : (this.config.evaModel || 'EVA-Vega-1');
    const rPrefs = _resolveReasoningPrefs(provKey, selectedModelKey, this.config, reqOpts);
    const localBudget = rPrefs.enabled ? _evaLocalBudgetForEffort(rPrefs.effort) : 0;
    try {
      await this._ensureReady(false);
      if (this._useNativePC && window.eva?.system?.llmChat) {
        const nativeMsgs = _formatNativeMessages(messages, systemPrompt);
        const r = await window.eva.system.llmChat(nativeMsgs, {
          sessionId: 'local-eva-chat',
          maxTokens: rPrefs.enabled ? Math.max(2048, localBudget + 1024) : 2048,
          temperature: rPrefs.enabled ? 0.6 : 0.7,
          repeatPenalty: 1.05,
          stopTriggers: [],
          timeoutMs: 90000,
          reasoning: { enabled: rPrefs.enabled, effort: rPrefs.effort, budgetTokens: localBudget }
        });
        const msgObj = r?.choices?.[0]?.message || {};
        const ext = _extractThinking(msgObj.content || '', msgObj.reasoning_content || msgObj.thinking || '');
        if (ext.thinking && reqOpts && typeof reqOpts.onThinking === 'function') reqOpts.onThinking(ext.thinking);
        return {
          success: true,
          content: _stripLeakedPrefix(ext.content),
          thinking: ext.thinking,
          isReasoning: ext.isReasoning,
          modelUsed: selectedModelKey,
          reasoningEffortUsed: rPrefs.caps.supportsEffort && rPrefs.enabled ? rPrefs.effort : null
        };
      }
      const formattedMessages = [{ role: 'system', content: systemPrompt }, ...messages];
      const payload = {
        messages: formattedMessages,
        temperature: rPrefs.enabled ? 0.6 : 0.7,
        max_tokens: rPrefs.enabled ? Math.max(2048, localBudget + 1024) : 2048
      };
      if (rPrefs.caps.supportsToggle) {
        payload.extra_body = { enable_thinking: rPrefs.enabled, reasoning_effort: rPrefs.effort, thinking_budget: localBudget };
      }
      const response = await this.engine.chat.completions.create(payload);
      const msgObj = response?.choices?.[0]?.message || {};
      const ext = _extractThinking(msgObj.content || '', msgObj.reasoning_content || msgObj.thinking || '');
      if (ext.thinking && reqOpts && typeof reqOpts.onThinking === 'function') reqOpts.onThinking(ext.thinking);
      return {
        success: true,
        content: _stripLeakedPrefix(ext.content),
        thinking: ext.thinking,
        isReasoning: ext.isReasoning,
        modelUsed: selectedModelKey,
        reasoningEffortUsed: rPrefs.caps.supportsEffort && rPrefs.enabled ? rPrefs.effort : null
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}

async function preloadLocalModel(providerName, config = {}) {
  try {
    if (providerName === 'eva' || providerName === 'eva-uncensored') {
      const list = providerName === 'eva-uncensored' ? EVA_LOCAL_CATALOG.uncensored : EVA_LOCAL_CATALOG.standard;
      const key = providerName === 'eva-uncensored' ? (config.evaUncensoredModel || 'EVA-Vega-1-Uncensored') : (config.evaModel || 'EVA-Vega-1');
      const info = list.find((m) => m.id === key) || list[0];
      if (info && info.comingSoon) return { success: false, reason: 'coming-soon' };
    }
    if (!['eva', 'eva-uncensored', 'qwen'].includes(providerName)) return { success: false, reason: 'not-local-provider' };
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

  async sendMessage(messages, systemPrompt, reqOpts) {
    if (systemPrompt === undefined) systemPrompt = window.EVA_SYSTEM_PROMPT || 'Tu es Eva, une assistante IA bienveillante.';
    const extSignal = reqOpts && reqOpts.signal;
    if (extSignal && extSignal.aborted) return { success: false, aborted: true, error: 'Génération annulée' };
    const model = this.config.pollinationsModel || 'openai-fast';
    const pKey = (this.config.pollinationsApiKey || '').trim();
    const allMessages = [{ role: 'system', content: systemPrompt }, ...messages];
    const rPrefs = _resolveReasoningPrefs('pollinations', model, this.config, reqOpts);

    const attempts = pKey
      ? [
          { url: 'https://gen.pollinations.ai/v1/chat/completions', model, key: pKey },
          { url: 'https://text.pollinations.ai/openai', model: 'openai-fast', key: '' }
        ]
      : (model === 'openai-fast' || model === 'openai')
        ? [{ url: 'https://text.pollinations.ai/openai', model, key: '' }]
        : [
            { url: 'https://text.pollinations.ai/openai', model, key: '' },
            { url: 'https://text.pollinations.ai/openai', model: 'openai-fast', key: '' }
          ];

    const _fetchEndpoint = async (att, timeoutMs) => {
      const ctrl = new AbortController();
      const onExtAbort = () => ctrl.abort();
      if (extSignal) extSignal.addEventListener('abort', onExtAbort, { once: true });
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const headers = { 'Content-Type': 'application/json' };
        if (att.key) headers['Authorization'] = 'Bearer ' + att.key;
        const bodyObj = { model: att.model, messages: allMessages, stream: false };
        if (rPrefs.enabled && rPrefs.caps.supportsEffort && att.key) {
          bodyObj.reasoning_effort = rPrefs.effort;
        }
        const response = await fetch(att.url, {
          method: 'POST',
          headers,
          signal: ctrl.signal,
          body: JSON.stringify(bodyObj)
        });
        clearTimeout(timer);
        if (extSignal) extSignal.removeEventListener('abort', onExtAbort);
        return response;
      } catch(e) {
        clearTimeout(timer);
        if (extSignal) extSignal.removeEventListener('abort', onExtAbort);
        throw e;
      }
    };

    let response = null;
    let modelUsed = model;
    let lastError = null;

    for (let ai = 0; ai < attempts.length; ai++) {
      if (extSignal && extSignal.aborted) return { success: false, aborted: true, error: 'Génération annulée' };
      const att = attempts[ai];
      const hasNext = ai < attempts.length - 1;
      try {
        const r = await _fetchEndpoint(att, hasNext ? 22000 : 40000);
        if (r.ok) { response = r; modelUsed = att.model; break; }

        const errText = await r.text().catch(() => '');
        const isServerErr = r.status >= 500;
        const isFreeLimit = r.status === 402 || r.status === 401 || r.status === 404;

        if ((isFreeLimit || isServerErr) && hasNext) {
          console.warn('[EVA Pollinations] ' + att.url + ' (' + att.model + ') → HTTP ' + r.status + ' — tentative repli...');
          continue;
        }
        if (r.status === 429) {
          return { success: false, error: 'Pollinations — trop de requêtes. Réessayez dans quelques secondes.' };
        }
        if (r.status === 402) {
          return { success: false, error: 'Ce modèle Pollinations est limité sans clé API (ajoutez une clé Pollinations ou utilisez openai-fast).' };
        }
        lastError = 'Pollinations erreur ' + r.status + (errText ? ' : ' + errText.slice(0, 120) : '');
        break;
      } catch(e) {
        if (extSignal && extSignal.aborted) return { success: false, aborted: true, error: 'Génération annulée' };
        if (e.name === 'AbortError') {
          lastError = 'Délai dépassé';
        } else {
          lastError = e.message;
        }
      }
    }

    if (!response) {
      return { success: false, error: lastError || 'Pollinations inaccessible. Vérifiez votre connexion ou changez de provider IA.' };
    }

    let data;
    try {
      data = await response.json();
    } catch(e) {
      return { success: false, error: 'Réponse Pollinations invalide (JSON malformé)' };
    }

    if (!data || !data.choices || !data.choices[0] || !data.choices[0].message) {
      return { success: false, error: 'Réponse invalide de Pollinations' };
    }

    const msgObj = data.choices[0].message;
    const ext = _extractThinking(
      msgObj.content || '',
      msgObj.reasoning_content || msgObj.reasoning || msgObj.thinking || ''
    );
    if (ext.thinking && reqOpts && typeof reqOpts.onThinking === 'function') reqOpts.onThinking(ext.thinking);

    return {
      success: true,
      content: ext.content,
      thinking: ext.thinking,
      isReasoning: ext.isReasoning,
      modelUsed,
      reasoningEffortUsed: (rPrefs.enabled && rPrefs.caps.supportsEffort && pKey) ? rPrefs.effort : null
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
  'eva-uncensored': { label: 'E.V.A Uncensored' },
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
  async sendMessage(messages, systemPrompt, reqOpts) {
    const apiKey = (this.config.geminiApiKey || '').trim();
    if (!apiKey) return { success: false, error: 'Clé API Google Gemini manquante.' };
    const extSignal = reqOpts && reqOpts.signal;
    if (extSignal && extSignal.aborted) return { success: false, aborted: true, error: 'Génération annulée' };
    const rawPrimary = this.config.geminiModel || 'gemini-2.5-flash';
    const primaryModel = /^gemini-2\.0-flash/i.test(rawPrimary) ? 'gemini-3.8-flash' : rawPrimary;
    const fallbackPool = ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'];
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
    const isModelGone = (st, msg) =>
      (st === 404 || st === 400) && /no longer available|not found|not supported|deprecated|unknown model/i.test(String(msg || ''));

    let lastError = 'Serveurs Google Gemini temporairement indisponibles.';
    for (let mi = 0; mi < modelsToTry.length; mi++) {
      if (extSignal && extSignal.aborted) return { success: false, aborted: true, error: 'Génération annulée' };
      const mName = modelsToTry[mi];
      const rPrefs = _resolveReasoningPrefs('gemini', mName, this.config, reqOpts);
      const maxAttempts = mi === 0 ? 2 : 1;
      let skipThinkingConfig = false;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (extSignal && extSignal.aborted) return { success: false, aborted: true, error: 'Génération annulée' };
        if (attempt > 0) {
          await new Promise(res => setTimeout(res, 500 * attempt));
          if (extSignal && extSignal.aborted) return { success: false, aborted: true, error: 'Génération annulée' };
        }
        try {
          const reqBody = {
            contents,
            generationConfig: { temperature: 0.7, maxOutputTokens: 4096 }
          };
          if (systemPrompt) {
            reqBody.systemInstruction = { parts: [{ text: systemPrompt }] };
          }
          if (!skipThinkingConfig && (rPrefs.caps.supportsToggle || rPrefs.caps.forcedEnabled)) {
            if (rPrefs.enabled) {
              reqBody.generationConfig.thinkingConfig = {
                thinkingBudget: _geminiBudgetForEffort(rPrefs.effort),
                includeThoughts: true
              };
            } else if (!rPrefs.caps.forcedEnabled) {
              reqBody.generationConfig.thinkingConfig = {
                thinkingBudget: 0
              };
            }
          }
          const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(mName) + ':generateContent?key=' + encodeURIComponent(apiKey);
          const r = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: extSignal,
            body: JSON.stringify(reqBody)
          });
          const data = await r.json().catch(() => ({}));
          if (!r.ok) {
            const rawMsg = data?.error?.message || ('Gemini HTTP ' + r.status);
            if (!skipThinkingConfig && r.status === 400 && /thinkingConfig|thinkingBudget|includeThoughts|thinking/i.test(rawMsg)) {
              skipThinkingConfig = true;
              attempt = -1;
              continue;
            }
            lastError = isTransientStatus(r.status, rawMsg)
              ? 'Serveurs Google Gemini temporairement saturés (HTTP ' + r.status + ').'
              : rawMsg;
            if (isModelGone(r.status, rawMsg)) {
              console.warn('[GeminiProvider] ' + mName + ' indisponible (' + r.status + '), repli vers modèle suivant...');
              break;
            }
            if (!isTransientStatus(r.status, rawMsg)) {
              return { success: false, error: lastError };
            }
            console.warn('[GeminiProvider] ' + mName + ' HTTP ' + r.status + ', tentative fallback...');
            if (r.status === 429) break;
            continue;
          }
          const parts = data?.candidates?.[0]?.content?.parts || [];
          const thoughtParts = parts.filter(p => p && p.thought === true && p.text).map(p => p.text);
          const answerParts = parts.filter(p => p && p.thought !== true && p.text).map(p => p.text);
          const ext = _extractThinking(answerParts.join(''), thoughtParts.join('\n\n'));
          if (!ext.content) {
            lastError = 'Réponse Gemini vide.';
            continue;
          }
          if (ext.thinking && reqOpts && typeof reqOpts.onThinking === 'function') reqOpts.onThinking(ext.thinking);
          return {
            success: true,
            content: _stripLeakedPrefix(ext.content),
            thinking: ext.thinking,
            isReasoning: ext.isReasoning,
            modelUsed: mName,
            reasoningEffortUsed: (!skipThinkingConfig && rPrefs.enabled && rPrefs.caps.supportsEffort) ? rPrefs.effort : null
          };
        } catch (e) {
          if ((e && e.name === 'AbortError') || (extSignal && extSignal.aborted)) {
            return { success: false, aborted: true, error: 'Génération annulée' };
          }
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
  getPollinationsRemainingSec(modality) {
    try {
      const uid = ((window.S && window.S.user && window.S.user.uid) || 'anon') + ':' + (modality || 'image');
      const last = this._cooldownByUid[uid] || 0;
      const diff = Date.now() - last;
      if (diff >= 0 && diff < this.POLLINATIONS_COOLDOWN_MS) {
        return Math.ceil((this.POLLINATIONS_COOLDOWN_MS - diff) / 1000);
      }
    } catch (_) {}
    return 0;
  },
  _markPollinationsUsed(modality) {
    try {
      const uid = ((window.S && window.S.user && window.S.user.uid) || 'anon') + ':' + (modality || 'image');
      this._cooldownByUid[uid] = Date.now();
    } catch (_) {}
  },
  _pcmBase64ToWavDataUrl(b64, sampleRate = 24000, channels = 1) {
    const bin = atob(b64);
    const pcmLen = bin.length;
    if (pcmLen >= 4 && bin.slice(0, 4) === 'RIFF') {
      return 'data:audio/wav;base64,' + b64;
    }
    const header = new ArrayBuffer(44);
    const v = new DataView(header);
    const ws = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
    ws(0, 'RIFF');
    v.setUint32(4, 36 + pcmLen, true);
    ws(8, 'WAVE');
    ws(12, 'fmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, channels, true);
    v.setUint32(24, sampleRate, true);
    v.setUint32(28, sampleRate * channels * 2, true);
    v.setUint16(32, channels * 2, true);
    v.setUint16(34, 16, true);
    ws(36, 'data');
    v.setUint32(40, pcmLen, true);
    const out = new Uint8Array(44 + pcmLen);
    out.set(new Uint8Array(header), 0);
    for (let i = 0; i < pcmLen; i++) out[44 + i] = bin.charCodeAt(i);
    let b = '';
    for (let i = 0; i < out.length; i += 8192) {
      b += String.fromCharCode.apply(null, out.subarray(i, i + 8192));
    }
    return 'data:audio/wav;base64,' + btoa(b);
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
    if (prov === 'puter-image') {
      try { await ensurePuterSDK(); } catch (_) {}
      if (typeof puter === 'undefined' || !puter?.ai?.txt2img) {
        return { success: false, error: 'SDK Puter non disponible. Connectez-vous à Puter dans Paramètres → IA.' };
      }
      try {
        const imgEl = await puter.ai.txt2img(prompt);
        const rawSrc = imgEl && (imgEl.src || imgEl.url || (typeof imgEl === 'string' ? imgEl : ''));
        if (!rawSrc) return { success: false, error: 'Aucune image retournée par Puter.' };
        const compressed = await this.compressImageForFirestore(rawSrc);
        return { success: true, type: 'image', url: compressed, provider: 'Puter Image' };
      } catch (e) { return { success: false, error: e?.message || 'Erreur Puter Image' }; }
    }
    if (prov === 'gemini-imagen') {
      const gKey = (c.geminiApiKey || '').trim();
      if (!gKey) return { success: false, error: 'Clé Google Gemini manquante dans Paramètres → IA.' };
      let lastErr = '';
      /* 1. Gemini native image generation (compatible clés AI Studio standard) */
      for (const gMdl of ['gemini-3.1-flash-image', 'gemini-2.5-flash-image']) {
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
      /* 2. Imagen 4 / 3 (comptes facturés Vertex / Gemini) */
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
          if (j?.error?.message) lastErr = j.error.message;
        } catch (e) { lastErr = e.message; }
      }
      return { success: false, error: lastErr || 'Google Gemini Image / Imagen indisponible pour cette clé API.' };
    }
    if (prov === 'openai-image') {
      const oKey = (c.openaiApiKey || '').trim();
      if (!oKey) return { success: false, error: 'Clé API OpenAI manquante dans Paramètres → IA.' };
      let lastOaiErr = '';
      for (const om of ['gpt-image-1', 'dall-e-3']) {
        try {
          const r = await fetch('https://api.openai.com/v1/images/generations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + oKey },
            body: JSON.stringify({ model: om, prompt, size: '1024x1024' })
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
          lastOaiErr = j?.error?.message || ('OpenAI HTTP ' + r.status);
          if (r.status === 401) break;
        } catch (e) { lastOaiErr = e.message; }
      }
      return { success: false, error: lastOaiErr || 'OpenAI Image indisponible.' };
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
    /* Pollinations Image : avec clé Pollinations -> gen.pollinations.ai (zimage/flux), sans clé -> image.pollinations.ai (sana/flux) */
    const pKey = (c.pollinationsApiKey || '').trim();
    if (!pKey) {
      const remSec = this.getPollinationsRemainingSec('image');
      if (remSec > 0) {
        return {
          success: false,
          cooldownSec: remSec,
          error: 'Régulation Pollinations Image (1 image / 45s) : patientez encore ' + remSec + ' seconde' + (remSec > 1 ? 's' : '') + ' ou sélectionnez AI Horde.'
        };
      }
      this._markPollinationsUsed('image');
    }
    const seed = Date.now() % 999999;
    const pModel = prov === 'pollinations-zimage' ? 'zimage' : (prov === 'pollinations-turbo' ? 'sana' : 'flux');
    const attempts = [];
    if (pKey) {
      attempts.push({ url: 'https://gen.pollinations.ai/image/' + encodeURIComponent(prompt) + '?model=' + encodeURIComponent(pModel) + '&width=1024&height=1024&nologo=true&seed=' + seed, key: pKey });
    }
    attempts.push({ url: 'https://image.pollinations.ai/prompt/' + encodeURIComponent(prompt) + '?model=flux&width=1024&height=1024&nologo=true&seed=' + seed, key: '' });
    attempts.push({ url: 'https://image.pollinations.ai/prompt/' + encodeURIComponent(prompt) + '?model=sana&width=1024&height=1024&nologo=true&seed=' + seed, key: '' });

    let lastImgErr = 'Pollinations Image momentanément indisponible.';
    for (const att of attempts) {
      try {
        const headers = att.key ? { 'Authorization': 'Bearer ' + att.key } : {};
        const res = await fetch(att.url, { headers });
        const ct = String(res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ct.startsWith('image/')) {
          const blob = await res.blob();
          if (blob && blob.size > 512) {
            const dataUrl = await this._blobToDataUrl(blob);
            const savedUrl = await this.compressImageForFirestore(dataUrl);
            return { success: true, type: 'image', url: savedUrl, provider: 'Pollinations' };
          }
        } else {
          lastImgErr = 'Pollinations HTTP ' + res.status;
        }
      } catch (e) { lastImgErr = e.message; }
    }
    return { success: false, error: lastImgErr };
  },
  async generateAudio(prompt, cfg) {
    const c = cfg || (window.S && window.S.config) || {};
    if (!this.isAudioEnabled(c)) {
      return { success: false, disabled: true, error: 'Génération audio désactivée par défaut. Activez-la dans Paramètres → IA → Génération Audio.' };
    }
    const aProv = c.mediaAudioProvider || 'eva-edge-audio';
    if (aProv === 'eva-edge-audio') {
      try {
        if (typeof window !== 'undefined' && window.eva?.tts?.edgeSpeak) {
          const rPc = await window.eva.tts.edgeSpeak(String(prompt).slice(0, 1500), c.edgeVoice || 'fr-FR-DeniseNeural');
          if (rPc && rPc.success && rPc.audioBase64) {
            return { success: true, type: 'audio', url: 'data:audio/mpeg;base64,' + rPc.audioBase64, provider: 'E.V.A Audio HD' };
          }
        }
        const rWeb = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: String(prompt).slice(0, 1500), voice: c.edgeVoice || 'fr-FR-DeniseNeural' })
        });
        const ctWeb = String(rWeb.headers.get('content-type') || '').toLowerCase();
        if (!rWeb.ok || (!ctWeb.startsWith('audio/') && ctWeb.includes('json'))) {
          const ej = await rWeb.json().catch(() => ({}));
          return { success: false, error: ej?.error || ('Service Edge Audio indisponible (HTTP ' + rWeb.status + ').') };
        }
        const blob = await rWeb.blob();
        if (!blob || blob.size < 128) return { success: false, error: 'Flux audio vide.' };
        const dataUrl = await this._blobToDataUrl(blob);
        return { success: true, type: 'audio', url: dataUrl, provider: 'E.V.A Audio HD' };
      } catch (e) { return { success: false, error: e.message }; }
    }
    if (aProv === 'puter-audio') {
      try { await ensurePuterSDK(); } catch (_) {}
      if (typeof puter === 'undefined' || !puter?.ai?.txt2speech) {
        return { success: false, error: 'SDK Puter non disponible. Connectez-vous à Puter dans Paramètres → IA.' };
      }
      try {
        const aud = await puter.ai.txt2speech(String(prompt).slice(0, 1500));
        const rawSrc = aud && (aud.src || aud.url || '');
        if (!rawSrc) return { success: false, error: 'Aucun flux audio retourné par Puter.' };
        return { success: true, type: 'audio', url: rawSrc, provider: 'Puter Audio' };
      } catch (e) { return { success: false, error: e?.message || 'Erreur Puter Audio' }; }
    }
    if (aProv === 'openai-audio') {
      const oKey = (c.openaiApiKey || '').trim();
      if (!oKey) return { success: false, error: 'Clé OpenAI manquante dans Paramètres → IA.' };
      try {
        const r = await fetch('https://api.openai.com/v1/audio/speech', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + oKey },
          body: JSON.stringify({ model: 'tts-1', input: String(prompt).slice(0, 4000), voice: c.openAITTSVoice || 'nova', response_format: 'mp3' })
        });
        const ct = String(r.headers.get('content-type') || '').toLowerCase();
        if (!r.ok || ct.includes('json')) {
          const ej = await r.json().catch(() => ({}));
          return { success: false, error: ej?.error?.message || ('OpenAI Audio HTTP ' + r.status) };
        }
        const dataUrl = await this._blobToDataUrl(await r.blob());
        return { success: true, type: 'audio', url: dataUrl, provider: 'OpenAI Audio' };
      } catch (e) { return { success: false, error: e.message }; }
    }
    if (aProv === 'gemini-audio') {
      const gKey = (c.geminiApiKey || '').trim();
      if (!gKey) return { success: false, error: 'Clé Google Gemini manquante dans Paramètres → IA.' };
      let lastGemErr = 'Audio Gemini indisponible.';
      for (const gm of ['gemini-2.5-flash-preview-tts', 'gemini-3.8-flash-tts']) {
        try {
          const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + gm + ':generateContent?key=' + encodeURIComponent(gKey), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: String(prompt).slice(0, 2000) }] }],
              generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: c.geminiTtsVoice || 'Aoede' } } } }
            })
          });
          const j = await r.json().catch(() => ({}));
          const aPart = (j?.candidates?.[0]?.content?.parts || []).find(p => p?.inlineData?.data);
          if (aPart) {
            const mime = String(aPart.inlineData.mimeType || '').toLowerCase();
            const audioUrl = (mime.includes('mp3') || mime.includes('mpeg'))
              ? ('data:' + mime + ';base64,' + aPart.inlineData.data)
              : this._pcmBase64ToWavDataUrl(aPart.inlineData.data, 24000, 1);
            return { success: true, type: 'audio', url: audioUrl, provider: 'Gemini Audio' };
          }
          if (j?.error?.message) lastGemErr = j.error.message;
        } catch (e) { lastGemErr = e.message; }
      }
      return { success: false, error: lastGemErr };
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
        if (!r.ok) {
          const ej = await r.json().catch(() => ({}));
          return { success: false, error: ej?.detail?.message || ('ElevenLabs Sound HTTP ' + r.status) };
        }
        const dataUrl = await this._blobToDataUrl(await r.blob());
        return { success: true, type: 'audio', url: dataUrl, provider: 'ElevenLabs SFX' };
      } catch (e) { return { success: false, error: e.message }; }
    }
    if (aProv === 'huggingface-music') {
      const hfKey = (c.hfApiKey || '').trim();
      if (!hfKey) return { success: false, error: 'Token Hugging Face (hf_...) requis pour MusicGen dans Paramètres → IA.' };
      let lastHfErr = 'Erreur Hugging Face MusicGen';
      for (const hm of ['facebook/musicgen-small', 'facebook/musicgen-medium']) {
        try {
          const r = await fetch('https://router.huggingface.co/hf-inference/models/' + hm, {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + hfKey, 'Content-Type': 'application/json' },
            body: JSON.stringify({ inputs: String(prompt).slice(0, 300) })
          });
          const ct = String(r.headers.get('content-type') || '').toLowerCase();
          if (!r.ok || ct.includes('json')) {
            const ej = await r.json().catch(() => ({}));
            lastHfErr = ej?.error || ('Hugging Face Audio HTTP ' + r.status);
            continue;
          }
          const blob = await r.blob();
          if (!blob || blob.size < 256) continue;
          const dataUrl = await this._blobToDataUrl(blob);
          return { success: true, type: 'audio', url: dataUrl, provider: 'Hugging Face MusicGen' };
        } catch (e) { lastHfErr = e.message; }
      }
      return { success: false, error: lastHfErr };
    }
    /* Pollinations Audio / Musique / Lyria (gen.pollinations.ai — nécessite une clé Pollinations enter.pollinations.ai) */
    const pKey = (c.pollinationsApiKey || '').trim();
    if (!pKey) {
      return {
        success: false,
        error: 'Ce modèle audio/musique Pollinations nécessite une clé API Pollinations (enter.pollinations.ai/keys) dans Paramètres → IA, ou utilisez « Parole HD E.V.A (Gratuit sans clé) ».'
      };
    }
    try {
      let r;
      if (aProv === 'pollinations-music' || aProv === 'pollinations-lyria') {
        const pm = aProv === 'pollinations-lyria' ? 'lyria' : 'music';
        r = await fetch('https://gen.pollinations.ai/audio/' + encodeURIComponent(String(prompt).slice(0, 500)) + '?model=' + pm, {
          headers: { 'Authorization': 'Bearer ' + pKey }
        });
      } else {
        r = await fetch('https://gen.pollinations.ai/v1/audio/speech', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + pKey },
          body: JSON.stringify({ model: 'openai/tts-1', input: String(prompt).slice(0, 1500), voice: c.pollinationsAudioVoice || 'nova', response_format: 'mp3' })
        });
      }
      const ct = String(r.headers.get('content-type') || '').toLowerCase();
      if (!r.ok || (!ct.startsWith('audio/') && ct.includes('json'))) {
        const ej = await r.json().catch(() => ({}));
        return { success: false, error: ej?.error?.message || ej?.message || ('Pollinations Audio HTTP ' + r.status) };
      }
      const blob = await r.blob();
      if (!blob || blob.size < 256) return { success: false, error: 'Fichier audio vide retourné par Pollinations.' };
      const dataUrl = await this._blobToDataUrl(blob);
      return { success: true, type: 'audio', url: dataUrl, provider: 'Pollinations Audio' };
    } catch (e) { return { success: false, error: e.message }; }
  },
  async generateVideo(prompt, cfg) {
    const c = cfg || (window.S && window.S.config) || {};
    if (!this.isVideoEnabled(c)) {
      return { success: false, disabled: true, error: 'Génération vidéo désactivée par défaut. Activez-la dans Paramètres → IA → Génération Vidéo.' };
    }
    const rawProv = c.mediaVideoProvider || 'pollinations-seedance';
    const vProv = rawProv === 'pollinations-veo' ? 'pollinations-seedance' : rawProv;
    if (vProv === 'puter-video') {
      try { await ensurePuterSDK(); } catch (_) {}
      if (typeof puter === 'undefined' || !puter?.ai?.txt2vid) {
        return { success: false, error: 'SDK Puter Vidéo non disponible. Connectez-vous à Puter dans Paramètres → IA.' };
      }
      try {
        const vEl = await puter.ai.txt2vid(prompt, { model: 'wan-ai/wan2.7-i2v' });
        const vUrl = vEl && (vEl.src || vEl.url || (typeof vEl === 'string' ? vEl : ''));
        if (!vUrl) return { success: false, error: 'Aucune vidéo retournée par Puter.' };
        return { success: true, type: 'video', url: vUrl, provider: 'Puter Wan 2.7' };
      } catch (e) { return { success: false, error: e?.message || 'Erreur Puter Vidéo' }; }
    }
    if (vProv === 'gemini-veo') {
      const gKey = (c.geminiApiKey || '').trim();
      if (!gKey) return { success: false, error: 'Clé Google Gemini requise pour Veo (Paramètres → IA).' };
      let lastVeoErr = '';
      for (const vm of ['veo-3.0-generate-001', 'veo-2.0-generate-001']) {
        try {
          const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + vm + ':predictLongRunning?key=' + encodeURIComponent(gKey), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ instances: [{ prompt }], parameters: { aspectRatio: '16:9', durationSeconds: 5 } })
          });
          const j = await r.json().catch(() => ({}));
          if (!r.ok || !j.name) {
            lastVeoErr = j?.error?.message || ('Google Veo HTTP ' + r.status + ' (facturation Gemini requise)');
            if (r.status === 404) continue;
            return { success: false, error: lastVeoErr };
          }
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
        } catch (e) { lastVeoErr = e.message; }
      }
      return { success: false, error: lastVeoErr || 'Google Veo indisponible.' };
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
        if (!blob || blob.size < 1024) return { success: false, error: 'Vidéo Hugging Face vide.' };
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
    /* Pollinations Seedance 2.0 / Wan 2.7 / P-Video / Grok Imagine Video — nécessite clé Pollinations */
    const pKey = (c.pollinationsApiKey || '').trim();
    const aliasMap = {
      'pollinations-seedance': 'seedance-2.0',
      'pollinations-wan': 'wan2.7',
      'pollinations-pvideo': 'p-video',
      'pollinations-grok': 'grok-imagine-video'
    };
    const pv = aliasMap[vProv] || 'seedance-2.0';
    if (!pKey) {
      return {
        success: false,
        error: 'La génération vidéo (' + pv + ') nécessite une clé API Pollinations (enter.pollinations.ai/keys) dans Paramètres → IA, ou un compte Puter / OpenAI Sora / Google Veo.'
      };
    }
    const vUrl = 'https://gen.pollinations.ai/video/' + encodeURIComponent(prompt) + '?model=' + encodeURIComponent(pv) + '&duration=4&seed=' + (Date.now() % 999999);
    try {
      const r = await fetch(vUrl, { headers: { 'Authorization': 'Bearer ' + pKey } });
      const ct = String(r.headers.get('content-type') || '').toLowerCase();
      if (!r.ok || (!ct.startsWith('video/') && ct.includes('json'))) {
        const ej = await r.json().catch(() => ({}));
        return { success: false, error: ej?.error?.message || ej?.message || ('Vidéo ' + pv + ' HTTP ' + r.status) };
      }
      const blob = await r.blob();
      if (!blob || blob.size < 1024) return { success: false, error: 'Flux vidéo vide retourné par Pollinations.' };
      const url = URL.createObjectURL(blob);
      return { success: true, type: 'video', url, provider: 'Pollinations ' + pv };
    } catch (e) { return { success: false, error: e.message }; }
  }
};

class EvaUncensoredProvider extends EvaProvider {
  constructor(config) {
    super(config, { uncensored: true });
  }
}

// ═══ PROVIDER FACTORY ═══
function createProvider(providerName, config) {
  switch (providerName) {
    case 'eva':
      return new EvaProvider(config, { uncensored: false });
    case 'eva-uncensored':
      return new EvaUncensoredProvider(config);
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
  EvaUncensoredProvider,
  EVA_LOCAL_CATALOG,
  isUncensoredModel,
  getReasoningCapabilities,
  extractThinking: _extractThinking,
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
window.getReasoningCapabilities = getReasoningCapabilities;

})();
