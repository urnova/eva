/* ═══════════════════════════════════════════════════════════
   EVA V4 - CHAT-HANDLER.JS
   Gestion des messages et réponses IA
   Chargé comme script classique (pas ES6 module)
   ═══════════════════════════════════════════════════════════ */

(function() {

// Toast fallback (utilise window.showEvaToast si disponible)
function toast(msg, type) {
  if (window.showEvaToast) {
    window.showEvaToast(msg, type);
  } else {
    console.log('[EVA ' + (type || 'info') + ']', msg);
  }
}

// Variables privées
let currentProvider = null;
let currentConfig = null;
let conversationContext = [];
let _inFlightCount = 0;
let _activeMainPromise = null;
let _lastCloudReqAt = 0;

// ═══ SANITIZE LLM OUTPUT ═══
// Les petits modèles (Llama-3.2-3B, etc.) hallucinent parfois des préfixes parasites
// du genre "cyan actif", "[système : cyan actif]", "*cyan actif*", "outil cyan actif",
// "tool: ...", "assistant:", etc. avant la vraie réponse. On les retire défensivement.
function _stripLeakedPrefix(text) {
  if (!text || typeof text !== 'string') return text;
  let out = text;
  // Retirer jusqu'à 3 préfixes parasites (ex: "[système : cyan actif]", "assistant:") sans tronquer "Réponse claire..."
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
  return out.trim() || text; // si on a tout vidé par erreur, on rend l'original
}

// ═══ INIT CHAT HANDLER ═══
async function initChatHandler(config) {
  currentConfig = config;

  try {
    if (!window.EVAProviders) {
      throw new Error('EVAProviders not loaded');
    }

    // Créer le provider
    currentProvider = window.EVAProviders.createProvider(config.aiProvider, config);

    // Initialiser si nécessaire
    if (currentProvider.initialize) {
      const result = await currentProvider.initialize();
      if (!result.success) {
        console.warn('Provider init warning:', result.error);
        toast(`Provider ${config.aiProvider} : ${result.error}`, 'warning');
      }
    }

    return { success: true };
  } catch (error) {
    console.error('Chat handler init error:', error);
    return { success: false, error: error.message };
  }
}

// ═══ SEND MESSAGE ═══
async function sendMessage(userMessage, options) {
  options = options || {};

  if (!currentProvider) {
    toast('Provider IA non initialisé. Configurez-le dans Paramètres > IA', 'error');
    return { success: false, error: 'Provider not initialized' };
  }

  // Sérialiser les appels principaux pour éviter "Already processing" sans corrompre les appels skipHistory
  if (!options.skipHistory && _activeMainPromise) {
    await Promise.race([
      _activeMainPromise.catch(() => {}),
      new Promise(r => setTimeout(r, 15000))
    ]);
  }

  const runPromise = (async () => {
    _inFlightCount++;
    try {
      const liveCfg = (typeof window !== 'undefined' && window.S && window.S.config)
        ? Object.assign({}, currentConfig || {}, window.S.config)
        : (currentConfig || {});
      currentConfig = liveCfg;

      var msgPayload;
      if (options.skipHistory) {
        msgPayload = [{ role: 'user', content: userMessage }];
      } else {
        const storedUserMsg = (typeof options.historyUserMessage === 'string' && options.historyUserMessage.trim())
          ? options.historyUserMessage
          : userMessage;
        conversationContext.push({
          role: 'user',
          content: storedUserMsg
        });
        const contextLimit = (liveCfg && liveCfg.contextLength) || 10;
        if (conversationContext.length > contextLimit * 2) {
          conversationContext = conversationContext.slice(-contextLimit * 2);
        }
        msgPayload = storedUserMsg === userMessage
          ? conversationContext
          : conversationContext.slice(0, -1).concat([{ role: 'user', content: userMessage }]);
      }

      // Construire le prompt système
      let systemPrompt = options.systemPrompt || window.EVA_SYSTEM_PROMPT || 'Tu es Eva, une assistante IA bienveillante. Réponds en français.';

      // Ajouter le ton si spécifié (sauf si déjà intégré proprement par EVAPromptBuilder)
      const tones = window.CONVERSATION_TONES || {};
      if (!options.skipToneAppend && options.tone && tones[options.tone]) {
        systemPrompt += '\n\n' + tones[options.tone].prompt;
      }

      // Ajouter le contexte de rôle si applicable
      if (options.roleContext) {
        systemPrompt += '\n\n' + options.roleContext;
      }

      // Ajouter le surnom si disponible
      if (options.nickname) {
        systemPrompt += `\n\nL'utilisateur s'appelle ${options.nickname}.`;
      }

      // Vérifier les plafonds configurés (minute / heure / 24h) avant l'envoi principal
      const provName = (liveCfg && liveCfg.aiProvider) || 'pollinations';
      if (!options.skipHistory && window.EVAProviders?.EVAQuotas?.check) {
        const qCheck = window.EVAProviders.EVAQuotas.check(provName, liveCfg);
        if (qCheck && qCheck.allowed === false) {
          if (!options.skipHistory && conversationContext.length && conversationContext[conversationContext.length - 1]?.role === 'user') {
            conversationContext.pop();
          }
          const msgQuota = qCheck.blockedWindow === 'minute'
            ? `Plafond par minute atteint (${qCheck.usedMinute}/${qCheck.minute} req/min pour ${provName}). Ajustez votre limite dans Paramètres → Utilisation.`
            : (qCheck.blockedWindow === 'hour'
              ? `Plafond horaire atteint (${qCheck.usedHour}/${qCheck.hourly} req/h pour ${provName}). Ajustez votre limite dans Paramètres → Utilisation.`
              : `Plafond 24 heures atteint (${qCheck.usedDay}/${qCheck.daily} req/24h pour ${provName}). Ajustez votre limite dans Paramètres → Utilisation.`);
          return {
            success: false,
            isQuotaBlock: true,
            quotaInfo: qCheck,
            provider: provName,
            error: msgQuota
          };
        }
      }

      if (options.signal && options.signal.aborted) {
        return { success: false, aborted: true, error: 'Génération annulée' };
      }

      // Délai configurable pour protéger les endpoints anonymes partagés (pollinations/puter) sans ralentir les API clés directes
      const isLocal = ['eva', 'eva-uncensored', 'qwen', 'lmstudio', 'ollama'].includes(provName);
      const isSharedFree = (provName === 'pollinations' || provName === 'puter');
      const explicitDelay = liveCfg && liveCfg.requestDelayMs !== undefined ? Number(liveCfg.requestDelayMs) : NaN;
      const delayEnabled = liveCfg?.requestDelayEnabled !== false && !options.skipDelay && !options.skipHistory && (isSharedFree || (Number.isFinite(explicitDelay) && explicitDelay > 0));
      const delayMs = delayEnabled ? (Number.isFinite(explicitDelay) ? explicitDelay : 1200) : 0;
      if (!isLocal && delayMs > 0 && _lastCloudReqAt > 0) {
        const wait = delayMs - (Date.now() - _lastCloudReqAt);
        if (wait > 0) await new Promise(r => setTimeout(r, wait));
      }
      if (options.signal && options.signal.aborted) {
        return { success: false, aborted: true, error: 'Génération annulée' };
      }
      _lastCloudReqAt = Date.now();

      // Envoyer au provider principal
      if (currentProvider && liveCfg) {
        try { currentProvider.config = liveCfg; } catch (_) {}
      }
      const reqOpts = {
        signal: options.signal,
        reasoningEnabled: options.reasoningEnabled !== undefined ? options.reasoningEnabled : liveCfg.reasoningEnabled,
        reasoningEffort: options.reasoningEffort || liveCfg.reasoningEffort || 'high',
        onThinking: typeof options.onThinking === 'function' ? options.onThinking : undefined
      };
      let response = await currentProvider.sendMessage(msgPayload, systemPrompt, reqOpts);

      if (options.signal && options.signal.aborted) {
        return { success: false, aborted: true, error: 'Génération annulée' };
      }

      // Cascade fallback STRICTEMENT opt-in (jamais Puter silencieux pour éviter les popups quota)
      if (!response.success && !response.aborted && liveCfg && liveCfg.autoFallback === true) {
        const chain = ['pollinations', 'gemini', 'eva'].filter(x => x !== provName);
        for (const alt of chain) {
          if (options.signal && options.signal.aborted) {
            return { success: false, aborted: true, error: 'Génération annulée' };
          }
          if (alt === 'gemini' && !liveCfg.geminiApiKey) continue;
          try {
            toast('Bascule opt-in vers ' + alt + '...', 'warning');
            const altProv = window.EVAProviders.createProvider(alt, liveCfg);
            if (altProv.initialize) await altProv.initialize().catch(() => ({}));
            const altRes = await altProv.sendMessage(msgPayload, systemPrompt, reqOpts);
            if (altRes && altRes.success) { response = altRes; break; }
          } catch (_) {}
        }
      }

      if (options.signal && options.signal.aborted) {
        return { success: false, aborted: true, error: 'Génération annulée' };
      }
      if (!response.success) {
        throw new Error(response.error);
      }
      try { window.EVAProviders?.EVAQuotas?.record(provName, response.modelUsed || liveCfg?.[provName + 'Model'] || ''); } catch (_) {}

      // Nettoyage défensif des préfixes parasites genre "cyan actif"
      const cleaned = _stripLeakedPrefix(response.content);

      // Ajouter la réponse au contexte uniquement si ce n'est pas un appel interne
      if (!options.skipHistory) {
        conversationContext.push({
          role: 'assistant',
          content: cleaned
        });
      }

      return {
        success: true,
        content: cleaned,
        thinking: response.thinking || null,
        isReasoning: !!(response.thinking || response.isReasoning),
        reasoningEffortUsed: response.reasoningEffortUsed || null,
        modelUsed: response.modelUsed || null,
        provider: currentConfig ? currentConfig.aiProvider : 'unknown'
      };

    } catch (error) {
      console.error('Send message error:', error);

      // Message d'erreur personnalisé (jamais d'erreur réseau mensongère pour les modèles locaux)
      const _provErr = (currentConfig && currentConfig.aiProvider) || '';
      const _isLocalErr = ['eva', 'eva-uncensored', 'qwen', 'lmstudio', 'ollama'].includes(_provErr);
      let errorMessage = error.message || 'Erreur IA';

      if (_isLocalErr) {
        if (_provErr === 'lmstudio' || _provErr === 'ollama') {
          errorMessage = 'Serveur local (' + _provErr + ') inaccessible — vérifiez qu\'il est démarré.';
        } else if (error.message && (error.message.includes('fetch') || error.message.includes('network'))) {
          errorMessage = 'Modèle local non prêt hors-ligne — téléchargez ou préchargez le modèle en ligne une première fois.';
        } else {
          errorMessage = 'Moteur local : ' + (error.message || 'indisponible');
        }
      } else if (error.message && (error.message.includes('quota') || error.message.includes('rate limit'))) {
        errorMessage = 'Quota dépassé. Essayez un autre provider.';
      } else if (error.message && (error.message.includes('network') || error.message.includes('fetch'))) {
        errorMessage = 'Erreur réseau. Vérifiez votre connexion.';
      } else if (error.message && (error.message.includes('key') || error.message.includes('auth'))) {
        errorMessage = 'Clé API invalide ou manquante.';
      }

      if (!options.skipHistory) {
        toast(errorMessage, 'error');
      }

      return {
        success: false,
        error: error.message,
        fallbackMessage: "Désolée, je n'ai pas pu traiter votre message. Vérifiez la configuration IA dans les paramètres."
      };
    } finally {
      _inFlightCount = Math.max(0, _inFlightCount - 1);
    }
  })();

  if (!options.skipHistory) {
    _activeMainPromise = runPromise;
    runPromise.finally(() => {
      if (_activeMainPromise === runPromise) _activeMainPromise = null;
    });
  }
  return await runPromise;
}

// ═══ SWITCH PROVIDER ═══
async function switchProvider(providerName, config) {
  try {
    if (!window.EVAProviders) throw new Error('EVAProviders not loaded');
    currentConfig = config;
    currentProvider = window.EVAProviders.createProvider(providerName, config);

    if (currentProvider.initialize) {
      await currentProvider.initialize();
    }

    toast(`Provider changé : ${providerName}`, 'success');
    return { success: true };
  } catch (error) {
    console.error('Switch provider error:', error);
    toast('Erreur changement de provider', 'error');
    return { success: false, error: error.message };
  }
}

// ═══ CLEAR CONTEXT ═══
function clearContext() {
  conversationContext = [];
}

// ═══ GET CONTEXT ═══
function getContext() {
  return conversationContext.slice();
}

// ═══ SET CONTEXT ═══
function setContext(context) {
  conversationContext = context || [];
}

// ═══ ADD TO CONTEXT ═══
function addToContext(role, content) {
  conversationContext.push({ role, content });
}

// ═══ GET LAST MESSAGE ═══
function getLastMessage() {
  if (conversationContext.length === 0) return null;
  return conversationContext[conversationContext.length - 1];
}

// ═══ GET LAST USER MESSAGE ═══
function getLastUserMessage() {
  for (let i = conversationContext.length - 1; i >= 0; i--) {
    if (conversationContext[i].role === 'user') {
      return conversationContext[i];
    }
  }
  return null;
}

// ═══ GET LAST ASSISTANT MESSAGE ═══
function getLastAssistantMessage() {
  for (let i = conversationContext.length - 1; i >= 0; i--) {
    if (conversationContext[i].role === 'assistant') {
      return conversationContext[i];
    }
  }
  return null;
}

// ═══ GET CONVERSATION SUMMARY ═══
function getConversationSummary() {
  const userMessages = conversationContext.filter(m => m.role === 'user');
  const assistantMessages = conversationContext.filter(m => m.role === 'assistant');

  return {
    totalMessages: conversationContext.length,
    userMessages: userMessages.length,
    assistantMessages: assistantMessages.length,
    contextLength: conversationContext.length
  };
}

// ═══ IS PROCESSING ═══
function getIsProcessing() {
  return _inFlightCount > 0;
}

// ═══ RETRY LAST MESSAGE ═══
async function retryLastMessage(options) {
  options = options || {};
  const lastUserMessage = getLastUserMessage();

  if (!lastUserMessage) {
    return { success: false, error: 'No message to retry' };
  }

  // Retirer le dernier message assistant (s'il existe)
  if (getLastAssistantMessage()) {
    conversationContext.pop();
  }

  // Retirer le dernier message user
  conversationContext.pop();

  // Renvoyer
  return await sendMessage(lastUserMessage.content, options);
}

// Expose globally
window.EVAChatHandler = {
  initChatHandler,
  sendMessage,
  switchProvider,
  clearContext,
  getContext,
  setContext,
  addToContext,
  getLastMessage,
  getLastUserMessage,
  getLastAssistantMessage,
  getConversationSummary,
  getIsProcessing,
  retryLastMessage
};

})();
