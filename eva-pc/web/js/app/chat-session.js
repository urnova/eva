/* ═══ CHAT SESSION ═══ */
function initChatSession() {
  var prov = (S.config && S.config.aiProvider) || 'pollinations';
  if (S.config && !S.config.aiProvider) S.config.aiProvider = prov;
  if (window.EVAChatHandler) {
    window.EVAChatHandler.initChatHandler(S.config || { aiProvider: prov });
  }
  updateProviderLabel(prov);
  updateModelSelectUI();
  if (typeof updateReasoningBarUI === 'function') updateReasoningBarUI();
  if (prov === 'eva' || prov === 'eva-uncensored' || prov === 'qwen') {
    if (window.EVAProviders && typeof window.EVAProviders.preloadLocalModel === 'function') {
      setTimeout(function() {
        var curProv = (S.config && S.config.aiProvider) || prov;
        if (curProv === 'eva' || curProv === 'eva-uncensored' || curProv === 'qwen') {
          window.EVAProviders.preloadLocalModel(curProv, S.config).catch(function() {});
        }
      }, 1200);
    }
  }
}

/* ═══ CAPACITÉS MULTIMODALES PAR PROVIDER + MODÈLE ═══
   Matrice stricte image / document pour chaque provider et modèle :
   - gemini       : Vision + Documents (y compris PDF scannés natifs)
   - claude       : Vision + Documents (Claude 3 / 3.5 / 4)
   - puter        : Vision + Documents (GPT-4o / 4o-mini)
   - openai       : Vision + Documents (sauf gpt-3.5-turbo = documents uniquement)
   - lmstudio     : Documents toujours ; Vision uniquement si modèle multimodal (llava, vl, vision, pixtral, minicpm, gemma3, moondream) ou non précisé
   - ollama       : Documents toujours ; Vision uniquement si modèle multimodal (llava, vl, vision, llama3.2-vision, gemma3, etc.)
   - pollinations : Documents texte uniquement (API texte, PAS de vision)
   - qwen / eva   : Documents texte uniquement (WebLLM / GGUF local texte, PAS de vision)
 */
var _PROV_LABELS_SHORT = {
  gemini: 'Google Gemini',
  pollinations: 'Pollinations',
  puter: 'Puter Cloud',
  openai: 'OpenAI',
  claude: 'Claude',
  qwen: 'Local Privé',
  eva: 'E.V.A Local',
  lmstudio: 'LM Studio',
  ollama: 'Ollama'
};

function getProviderCapabilities(prov, modelId) {
  var p = (prov || 'gemini').toLowerCase();
  var m = String(modelId || '').toLowerCase();
  var label = _PROV_LABELS_SHORT[p] || p;

  if (p === 'gemini' || p === 'claude' || p === 'puter') {
    return { image: true, document: true, label: label };
  }
  if (p === 'openai') {
    return { image: !m.includes('gpt-3.5'), document: true, label: label };
  }
  if (p === 'lmstudio' || p === 'ollama') {
    var cfgModel = m || String((window.S && S.config && (p === 'ollama' ? S.config.ollamaModel : S.config.customModel)) || '').toLowerCase();
    var hasVisionTag = /vision|vl|llava|pixtral|minicpm|gemma-?3|moondream|internvl|bakllava|granite-vision/.test(cfgModel);
    return { image: !cfgModel || hasVisionTag, document: true, label: label };
  }
  // pollinations, eva, qwen : texte uniquement -> documents extraits en texte OK, images OFF
  return { image: false, document: true, label: label };
}
window.getProviderCapabilities = getProviderCapabilities;

function _providerSupportsVision(prov, modelId) {
  return getProviderCapabilities(prov, modelId).image;
}
window._providerSupportsVision = _providerSupportsVision;

/* Met à jour #attachBtn, #fileInput.accept, #dropOverlayText et #liveModeBtn */
function updateAttachCapabilities(prov, modelId) {
  var caps = getProviderCapabilities(prov, modelId);
  var fi   = document.getElementById('fileInput');
  var btn  = document.getElementById('attachBtn');
  var dropTxt = document.getElementById('dropOverlayText');

  if (fi && btn) {
    var DOC_EXT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv';
    if (!caps.image && !caps.document) {
      fi.accept = '';
      btn.disabled = true;
      btn.style.opacity = '0.35';
      btn.style.cursor  = 'not-allowed';
      btn.title = 'Pièces jointes non supportées par ' + caps.label;
      btn.setAttribute('data-vision', 'false');
      btn.setAttribute('data-docs', 'false');
    } else if (caps.image && caps.document) {
      fi.accept = 'image/*,' + DOC_EXT;
      btn.disabled = false;
      btn.style.opacity = '';
      btn.style.cursor  = '';
      btn.title = 'Joindre une image ou un document (PDF, Word, Excel, PowerPoint, CSV, TXT) — ' + caps.label;
      btn.setAttribute('data-vision', 'true');
      btn.setAttribute('data-docs', 'true');
    } else if (caps.image) {
      fi.accept = 'image/*';
      btn.disabled = false;
      btn.style.opacity = '';
      btn.style.cursor  = '';
      btn.title = 'Joindre une image (' + caps.label + ' — documents non disponibles)';
      btn.setAttribute('data-vision', 'true');
      btn.setAttribute('data-docs', 'false');
    } else {
      fi.accept = DOC_EXT;
      btn.disabled = false;
      btn.style.opacity = '';
      btn.style.cursor  = '';
      btn.title = 'Joindre un document (PDF, Word, Excel, TXT…) — Images non disponibles avec ' + caps.label;
      btn.setAttribute('data-vision', 'false');
      btn.setAttribute('data-docs', 'true');
    }
  }

  if (dropTxt) {
    dropTxt.textContent = caps.image
      ? 'Déposer une image ou un document'
      : (caps.document ? 'Déposer un document (images désactivées sur ' + caps.label + ')' : 'Dépôt désactivé pour ce modèle');
  }

  /* Si des images sont en attente mais que le modèle actif ne supporte pas les images, prévenir & nettoyer */
  if (!caps.image && window.S && Array.isArray(S.images) && S.images.length) {
    S.images = [];
    S.image = null;
    if (typeof window._refreshFilePreviewBars === 'function') window._refreshFilePreviewBars();
    if (typeof window.toast === 'function') {
      window.toast(caps.label + ' ne supporte pas l\'analyse d\'images — pièce jointe photo retirée.', 'warning');
    }
  }

  /* Mode Live exclusivement disponible avec Google Gemini */
  var liveBtn = document.getElementById('liveModeBtn');
  if (liveBtn) {
    liveBtn.style.display = (prov === 'gemini') ? '' : 'none';
  }
}
window.updateAttachCapabilities = updateAttachCapabilities;

function updateProviderLabel(p) {
  var labels = {eva:'E.V.A Local',puter:'Puter (Gratuit)',pollinations:'Pollinations (Gratuit)',gemini:'Google Gemini',qwen:'Local Privé',openai:'OpenAI GPT',claude:'Claude',lmstudio:'LM Studio',ollama:'Ollama'};
  var el = document.getElementById('providerName');
  if (el) el.textContent = labels[p] || p;
  /* Bannière mode local supprimée (interface épurée) */
  var banner = document.getElementById('localModeBanner');
  if (banner) banner.style.display = 'none';
  /* Bouton pièce jointe — toujours actif (les documents fonctionnent partout) */
  var btn = document.getElementById('attachBtn');
  if (btn) { btn.disabled = false; btn.style.opacity = ''; btn.style.cursor = ''; }
  /* Mettre à jour les capacités d'attachement selon le modèle actif */
  var modelId = getActiveModel ? getActiveModel() : '';
  updateAttachCapabilities(p, modelId);
}

/* ═══════════════════════════════════════════════════
   GESTION MODÈLE PAR CONVERSATION
═══════════════════════════════════════════════════ */
var CONV_MODELS = {
  eva: [
    { id:'EVA-Lyria-1', label:'EVA Lyria 1 — E2B · Local (Prochainement)' },
    { id:'EVA-Vega-1',  label:'EVA Vega 1 — E4B · Recommandé (Prochainement)' }
  ],
  'eva-uncensored': [
    { id:'EVA-Lyria-1-Uncensored', label:'EVA Lyria 1 Uncensored — E2B · Sans filtre (Prochainement)' },
    { id:'EVA-Vega-1-Uncensored',  label:'EVA Vega 1 Uncensored — E4B · Sans filtre (Prochainement)' }
  ],
  puter: [
    { id:'gpt-4o-mini', label:'GPT-4o Mini — Rapide' },
    { id:'gpt-4o', label:'GPT-4o — Expert' }
  ],
  gemini: [
    { id:'gemini-2.5-flash',      label:'Gemini 2.5 Flash — Rapide & Gratuit' },
    { id:'gemini-3.8-flash',      label:'Gemini 3.8 Flash — Nouvelle génération' },
    { id:'gemini-2.5-flash-lite', label:'Gemini 2.5 Flash-Lite — Ultra-rapide' },
    { id:'gemini-2.5-pro',        label:'Gemini 2.5 Pro — Raisonnement' }
  ],
  pollinations: [
    { id:'openai-fast',     label:'GPT-5 Nano — Rapide & Sans clé' },
    { id:'openai',          label:'GPT-5.4 Nano — Polyvalent' },
    { id:'deepseek-v4',     label:'DeepSeek V4 (Clé Pollinations)' },
    { id:'grok',            label:'Grok 4.20 (Clé Pollinations)' },
    { id:'llama',           label:'Llama 3.3 70B (Clé Pollinations)' },
    { id:'mistral-large-3', label:'Mistral Large 3 (Clé Pollinations)' }
  ],
  openai: [
    { id:'gpt-4o-mini', label:'GPT-4o Mini — Rapide' },
    { id:'gpt-4o',      label:'GPT-4o — Expert' },
    { id:'gpt-4.1',     label:'GPT-4.1 — Avancé' },
    { id:'gpt-4.1-mini',label:'GPT-4.1 Mini — Économique' },
    { id:'o4-mini',     label:'o4-mini — Raisonnement' }
  ],
  claude: [
    { id:'claude-sonnet-5-5', label:'Claude Sonnet 5.5 — Équilibré' },
    { id:'claude-haiku-5-5',  label:'Claude Haiku 5.5 — Ultra-rapide' },
    { id:'claude-opus-5-5',   label:'Claude Opus 5.5 — Expert' },
    { id:'claude-sonnet-4-6', label:'Claude Sonnet 4.6 — Stable' }
  ],
  qwen: [
    { id:'Qwen3.5-4B-q4f16_1-MLC',                    label:'Qwen 3.5 4B — Recommandé · Raisonnement (~3.9 GB)' },
    { id:'Qwen3.5-2B-q4f16_1-MLC',                    label:'Qwen 3.5 2B — Équilibré · Raisonnement (~2.2 GB)' },
    { id:'Qwen3.5-0.8B-q4f16_1-MLC',                  label:'Qwen 3.5 0.8B — Ultra-rapide (~1.6 GB)' },
    { id:'Qwen3-8B-q4f16_1-MLC',                      label:'Qwen 3 8B — Puissant · Raisonnement (~5.7 GB)' },
    { id:'DeepSeek-R1-Distill-Qwen-1.5B-q4f16_1-MLC', label:'DeepSeek-R1 1.5B — Raisonnement léger (~1.6 GB)' },
    { id:'DeepSeek-R1-Distill-Qwen-7B-q4f16_1-MLC',   label:'DeepSeek-R1 7B — Raisonnement avancé (~5.1 GB)' },
    { id:'Llama-3.2-3B-Instruct-q4f16_1-MLC',         label:'Llama 3.2 3B — Rapide classique (~2.3 GB)' },
    { id:'Qwen2.5-Coder-3B-Instruct-q4f16_1-MLC',     label:'Qwen 2.5 Coder 3B — Code (~2.5 GB)' }
  ]
};

function getActiveProvider() {
  return (S.conv && S.conv.provider) ? S.conv.provider : (S.config.aiProvider || 'pollinations');
}
window.getActiveProvider = getActiveProvider;

function getActiveModel() {
  if (S.conv && S.conv.model) return S.conv.model;
  var prov = getActiveProvider();
  var mk = {eva:'evaModel','eva-uncensored':'evaUncensoredModel',puter:'puterModel',pollinations:'pollinationsModel',gemini:'geminiModel',openai:'openaiModel',claude:'claudeModel',qwen:'qwenModel'}[prov];
  var fromCfg = mk && S.config[mk];
  var models = CONV_MODELS[prov];
  return fromCfg || (models && models[0] && models[0].id) || '';
}
window.getActiveModel = getActiveModel;

/* Icônes SVG minimalistes par provider pour le sélecteur de modèle */
var _PROV_COLORS = {
  eva:'#a855f7', 'eva-uncensored':'#ef4444', puter:'#94a3b8', pollinations:'#f472b6', gemini:'#60a5fa',
  openai:'#34d399', claude:'#c084fc', qwen:'#fbbf24', lmstudio:'#a78bfa', ollama:'#cbd5e1'
};

function syncUncensoredChatNotice(provOverride, modelOverride) {
  var prov = provOverride !== undefined ? provOverride : getActiveProvider();
  var modelId = modelOverride !== undefined ? modelOverride : getActiveModel();
  var isUnc = (prov === 'eva-uncensored') || /uncensored/i.test(String(modelId || ''));
  var viewChat = document.getElementById('viewChat');
  var bgNotice = document.getElementById('evaUncensoredBgNotice');
  var topBar = document.getElementById('evaUncensoredTopBar');
  if (viewChat) viewChat.classList.toggle('eva-uncensored-active', isUnc);
  if (bgNotice) bgNotice.hidden = !isUnc;
  if (topBar) topBar.hidden = !isUnc;
  return isUnc;
}
window.syncUncensoredChatNotice = syncUncensoredChatNotice;
function _getModelSvgIcon(prov) {
  var c = _PROV_COLORS[prov] || '#94a3b8';
  return '<svg viewBox="0 0 16 16" width="13" height="13" style="display:block;flex-shrink:0;"><circle cx="8" cy="8" r="4.5" fill="' + c + '" opacity="0.22"/><circle cx="8" cy="8" r="2.4" fill="' + c + '"/></svg>';
}

function updateModelSelectUI() {
  var wrap    = document.getElementById('convModelWrap');
  var sel     = document.getElementById('convModelSelect'); // caché, pour compat
  var btn     = document.getElementById('convModelBtn');
  var iconEl  = document.getElementById('convModelIcon');
  var labelEl = document.getElementById('convModelLabel');
  var dropdown= document.getElementById('modelDropdown');
  if (!sel || !dropdown) return;
  var prov   = getActiveProvider();
  var models = CONV_MODELS[prov];
  if (!models || models.length === 0) {
    if (wrap) wrap.style.display = 'none';
    return;
  }
  if (wrap) wrap.style.display = '';
  var cur = getActiveModel();
  var iconSvg = _getModelSvgIcon(prov);

  /* Peupler le <select> caché */
  sel.innerHTML = models.map(function(m) {
    return '<option value="'+m.id+'"'+(m.id===cur?' selected':'')+'>'+m.label+'</option>';
  }).join('');

  /* Peupler le dropdown stylisé */
  dropdown.innerHTML = models.map(function(m) {
    var active = (m.id === cur);
    return '<button class="tone-option'+(active?' active':'')+'" data-model="'+m.id+'"'
      +' onclick="selectModelOption(this)" role="menuitem">'
      +'<span class="tone-opt-icon">'+iconSvg+'</span>'
      +'<span class="tone-opt-label">'+m.label+'</span>'
      +'</button>';
  }).join('');

  /* Mettre à jour le bouton */
  var curModel = models.find(function(m){ return m.id === cur; }) || models[0];
  if (iconEl)  iconEl.innerHTML  = iconSvg;
  if (labelEl) labelEl.textContent = curModel ? curModel.label : '';

  /* Mettre à jour les capacités d'attachement, raisonnement & le bandeau légal Uncensored permanent */
  updateAttachCapabilities(prov, cur);
  syncUncensoredChatNotice(prov, cur);
  if (typeof updateReasoningBarUI === 'function') updateReasoningBarUI(prov, cur);
}

function selectModelOption(el) {
  var modelId = el.getAttribute('data-model');
  /* Mettre à jour l'UI du bouton */
  var dropdown = document.getElementById('modelDropdown');
  if (dropdown) {
    dropdown.querySelectorAll('.tone-option').forEach(function(b){ b.classList.remove('active'); });
    el.classList.add('active');
    var iconEl  = document.getElementById('convModelIcon');
    var labelEl = document.getElementById('convModelLabel');
    var prov    = getActiveProvider();
    if (iconEl)  iconEl.innerHTML  = _getModelSvgIcon(prov);
    if (labelEl) labelEl.textContent = el.querySelector('.tone-opt-label').textContent;
  }
  /* Sync le <select> caché */
  var sel = document.getElementById('convModelSelect');
  if (sel) sel.value = modelId;
  /* Fermer le dropdown */
  var btn = document.getElementById('convModelBtn');
  if (btn) { btn.classList.remove('open'); btn.setAttribute('aria-expanded','false'); }
  dropdown.classList.remove('open');
  /* Appliquer le modèle */
  changeConvModel(modelId);
}
window.selectModelOption = selectModelOption;

function toggleModelMenu(e) {
  e.stopPropagation();
  var btn      = document.getElementById('convModelBtn');
  var dropdown = document.getElementById('modelDropdown');
  var isOpen   = btn && btn.classList.contains('open');
  if (typeof window.closeAllComposerMenus === 'function') {
    window.closeAllComposerMenus();
  } else {
    var toneBtn  = document.getElementById('toneSelectBtn');
    var toneDd   = document.getElementById('toneDropdown');
    if (toneBtn) { toneBtn.classList.remove('open'); toneBtn.setAttribute('aria-expanded','false'); }
    if (toneDd)  toneDd.classList.remove('open');
    if (typeof window.closeChatToolsMenu === 'function') window.closeChatToolsMenu();
  }
  if (!isOpen && btn && dropdown) {
    if (typeof updateModelSelectUI === 'function') updateModelSelectUI();
    btn.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');
    dropdown.classList.add('open');
  }
}
window.toggleModelMenu = toggleModelMenu;

function changeConvModel(modelId) {
  if (!S.conv) S.conv = {};
  S.conv.model = modelId;
  var prov = getActiveProvider();
  var mk = {eva:'evaModel','eva-uncensored':'evaUncensoredModel',puter:'puterModel',pollinations:'pollinationsModel',gemini:'geminiModel',openai:'openaiModel',claude:'claudeModel',qwen:'qwenModel'}[prov];
  if (mk) S.config[mk] = modelId;
  if (window.EVAChatHandler) {
    window.EVAChatHandler.initChatHandler(S.config);
  }
  /* Mettre à jour les capacités d'attachement, raisonnement & l'avertissement légal Uncensored */
  updateAttachCapabilities(prov, modelId);
  syncUncensoredChatNotice(prov, modelId);
  if (typeof updateReasoningBarUI === 'function') updateReasoningBarUI(prov, modelId);
  if (S.convId && S.user) {
    db.collection('users').doc(S.user.uid).collection('conversations').doc(S.convId)
      .update({ aiProvider: prov, aiModel: modelId }).catch(function(e){ console.warn('[CONV] model save:',e); });
    var c = S.convs.find(function(x){return x.id===S.convId;});
    if (c) { c.aiProvider = prov; c.aiModel = modelId; }
  }
}
window.changeConvModel = changeConvModel;

/* ═══════════════════════════════════════════════════
   CONTRÔLE RAISONNEMENT & EFFORT DANS LA BARRE DE CHAT
   (Synchronisé avec Paramètres → IA & Firestore)
═══════════════════════════════════════════════════ */
function _persistReasoningPrefs() {
  if (S.profile) {
    S.profile.preferences = Object.assign({}, S.profile.preferences || {}, {
      reasoningEnabled: S.config.reasoningEnabled,
      reasoningEffort: S.config.reasoningEffort
    });
  }
  if (typeof saveCfg === 'function') { try { saveCfg(); } catch(_) {} }
  if (S.user && S.user.uid && typeof db !== 'undefined') {
    try {
      db.collection('users').doc(S.user.uid).set(
        { preferences: { reasoningEnabled: S.config.reasoningEnabled, reasoningEffort: S.config.reasoningEffort } },
        { merge: true }
      ).catch(function() {});
    } catch(_) {}
  }
  if (window._refreshReasoningControls) {
    try { window._refreshReasoningControls(); } catch(_) {}
  }
}

function updateReasoningBarUI(provOverride, modelOverride) {
  var btn = document.getElementById('reasoningBtn');
  var lbl = document.getElementById('reasoningBtnLabel');
  var dd  = document.getElementById('reasoningDropdown');
  if (!btn && !dd) return;

  var prov = provOverride !== undefined ? provOverride : getActiveProvider();
  var modelId = modelOverride !== undefined ? modelOverride : getActiveModel();
  var caps = (window.EVAProviders && typeof window.EVAProviders.getReasoningCapabilities === 'function')
    ? window.EVAProviders.getReasoningCapabilities(prov, modelId)
    : { supportsToggle: false, forcedEnabled: false, defaultEnabled: false, supportsEffort: false, defaultEffort: 'high', note: 'Mode par défaut.' };

  var _tr = (window.EVAI18n && typeof window.EVAI18n.t === 'function') ? window.EVAI18n.t : function(k, f) { return f; };
  var effCfg = (S.config && S.config.reasoningEffort) || caps.defaultEffort || 'high';
  if (['low', 'medium', 'high'].indexOf(effCfg) === -1) effCfg = 'high';
  var effLabels = {
    low: _tr('reasoning.low', 'Faible'),
    medium: _tr('reasoning.medium', 'Moyen'),
    high: _tr('reasoning.high', 'Élevé')
  };

  var rawOn = (S.config && S.config.reasoningEnabled !== undefined) ? S.config.reasoningEnabled : caps.defaultEnabled;
  var effectiveOn = caps.forcedEnabled ? true : (caps.supportsToggle ? !!rawOn : false);
  var effortEnabled = !!(caps.supportsEffort && effectiveOn);

  if (btn) {
    btn.classList.toggle('is-active', effectiveOn);
    btn.classList.toggle('is-unavailable', !caps.supportsToggle && !caps.forcedEnabled);
    btn.title = caps.forcedEnabled
      ? (_tr('reasoning.tooltipForced', 'Raisonnement obligatoire') + ' · ' + (caps.supportsEffort ? (_tr('reasoning.effort', 'Effort') + ' : ' + effLabels[effCfg]) : _tr('reasoning.defaultMode', 'Mode par défaut')))
      : (!caps.supportsToggle
        ? _tr('reasoning.tooltipUnavailable', 'Raisonnement non disponible sur ce modèle')
        : (_tr('reasoning.title', 'Raisonnement') + ' : ' + (effectiveOn ? (_tr('reasoning.on', 'Activé') + ' · ' + (caps.supportsEffort ? effLabels[effCfg] : _tr('reasoning.auto', 'Auto'))) : _tr('reasoning.offFull', 'Désactivé'))));
  }
  if (lbl) {
    if (!caps.supportsToggle && !caps.forcedEnabled) lbl.textContent = _tr('reasoning.default', 'Défaut');
    else if (!effectiveOn) lbl.textContent = _tr('reasoning.off', 'Off');
    else if (caps.supportsEffort) lbl.textContent = effLabels[effCfg];
    else lbl.textContent = _tr('reasoning.auto', 'Auto');
  }

  if (dd) {
    var swDisabled = (!caps.supportsToggle || caps.forcedEnabled) ? ' disabled' : '';
    var swChecked = effectiveOn ? ' checked' : '';
    var statusText = caps.forcedEnabled
      ? '<span style="color:#38bdf8;font-weight:600;">' + _tr('reasoning.forcedOn', 'Activé par défaut (obligatoire)') + '</span>'
      : (!caps.supportsToggle
        ? '<span style="color:var(--text-dim);">' + _tr('reasoning.unavailable', 'Désactivé (non disponible)') + '</span>'
        : (effectiveOn ? _tr('reasoning.on', 'Activé') : _tr('reasoning.offFull', 'Désactivé')));
    var effortStatus = (!caps.supportsEffort || !effectiveOn)
      ? _tr('reasoning.defaultMode', 'Mode par défaut') + ' · ' + (!caps.supportsEffort ? _tr('reasoning.notAdjustable', 'non réglable') : _tr('reasoning.turnedOff', 'coupé'))
      : (_tr('reasoning.level', 'Niveau') + ' : ' + effLabels[effCfg] + (effCfg === 'high' ? ' ' + _tr('reasoning.defaultSuffix', '(défaut)') : ''));

    dd.innerHTML =
      '<div class="reasoning-dd-head">' +
        '<div>' +
          '<div class="reasoning-dd-title">' + _tr('reasoning.title', 'Raisonnement') + '</div>' +
          '<div class="reasoning-dd-sub">' + statusText + '</div>' +
        '</div>' +
        '<label class="eva-switch" style="opacity:' + (caps.forcedEnabled ? '0.62' : (!caps.supportsToggle ? '0.45' : '1')) + ';">' +
          '<input type="checkbox" id="barReasoningToggle"' + swChecked + swDisabled + ' onchange="setBarReasoningEnabled(this.checked)">' +
          '<span class="eva-switch-track"></span>' +
        '</label>' +
      '</div>' +
      '<div class="reasoning-dd-sep"></div>' +
      '<div class="reasoning-dd-effort-head">' +
        '<span class="reasoning-dd-label">' + _tr('reasoning.effort', 'Effort') + '</span>' +
        '<span class="reasoning-dd-sub">' + effortStatus + '</span>' +
      '</div>' +
      '<div class="reasoning-dd-seg" style="opacity:' + (effortEnabled ? '1' : '0.45') + ';">' +
        ['low', 'medium', 'high'].map(function(k) {
          var active = effortEnabled && k === effCfg;
          return '<button type="button" class="eva-effort-btn' + (active ? ' active' : '') + '"' +
            (!effortEnabled ? ' disabled' : '') +
            ' onclick="setBarReasoningEffort(\'' + k + '\')">' + effLabels[k] + '</button>';
        }).join('') +
      '</div>' +
      (caps.note ? '<div class="reasoning-dd-note">' + esc(caps.note) + '</div>' : '');
  }
}
window.updateReasoningBarUI = updateReasoningBarUI;

function toggleReasoningMenu(e) {
  if (e) e.stopPropagation();
  var btn = document.getElementById('reasoningBtn');
  var dd  = document.getElementById('reasoningDropdown');
  var isOpen = dd && dd.classList.contains('open');
  if (typeof window.closeAllComposerMenus === 'function') window.closeAllComposerMenus();
  if (!isOpen && btn && dd) {
    updateReasoningBarUI();
    btn.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');
    dd.classList.add('open');
  }
}
window.toggleReasoningMenu = toggleReasoningMenu;

function setBarReasoningEnabled(val) {
  if (!S.config) S.config = {};
  var prov = getActiveProvider();
  var modelId = getActiveModel();
  var caps = (window.EVAProviders && typeof window.EVAProviders.getReasoningCapabilities === 'function')
    ? window.EVAProviders.getReasoningCapabilities(prov, modelId) : null;
  if (caps && (!caps.supportsToggle || caps.forcedEnabled)) return;
  S.config.reasoningEnabled = !!val;
  _persistReasoningPrefs();
  updateReasoningBarUI(prov, modelId);
}
window.setBarReasoningEnabled = setBarReasoningEnabled;

function setBarReasoningEffort(eff) {
  if (['low', 'medium', 'high'].indexOf(eff) === -1) return;
  if (!S.config) S.config = {};
  S.config.reasoningEffort = eff;
  _persistReasoningPrefs();
  updateReasoningBarUI();
}
window.setBarReasoningEffort = setBarReasoningEffort;
