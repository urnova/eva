/* ═══════════════════════════════════════════════════
   MÉMOIRE ÉVOLUTIVE — Extraction & Sauvegarde Fiables
   - Fonctionne sur TOUS les providers IA (Gemini, OpenAI, Claude,
     Pollinations, Puter, EVA Local, Qwen, LM Studio, Ollama)
   - Isolation stricte : JAMAIS d'injection dans l'historique de chat
   - Préservation stricte : ne détruit jamais les fiches existantes
   - Anti-hallucination : ignore adresses e-mail, outils, Drive, Agenda
═══════════════════════════════════════════════════ */

function _sanitizeMsgForMemory(raw) {
  if (!raw) return '';
  var s = String(raw);
  // Retirer documents, cartes connecteurs, analyses visuelles, blocs code et tags ACTION
  s = s.replace(/<document>[\s\S]*?<\/document>/gi, ' ');
  s = s.replace(/<instructions>[\s\S]*?<\/instructions>/gi, ' ');
  s = s.replace(/```(?:eva-[a-z-]+|json|html|css|js|python)?[\s\S]*?```/gi, ' ');
  s = s.replace(/\[ACTION:\s*\{[\s\S]*?\}\s*\]/gi, ' ');
  s = s.replace(/\[SUGGESTIONS:\s*\[[\s\S]*?\]\s*\]/gi, ' ');
  s = s.replace(/\[Image \d+[^\]]*\][\s\S]*?(?=\[Demande|$)/gi, ' ');
  return s.replace(/\s+/g, ' ').trim().slice(0, 1200);
}

function _looksLikePureToolCommand(text) {
  if (!text) return true;
  var t = String(text).trim();
  // Si contient une adresse e-mail ou commande d'outil pure sans affirmation personnelle ("je", "mon", "ma")
  var hasActionVerb = /\b(envoi(?:e|er)?|montre|affiche|ouvre|cherche|liste|consulte|regarde|supprime|ajoute|cr[ée]e)\b/i.test(t);
  var hasWorkspaceWord = /@|\b(mails?|e-?mails?|gmail|drive|agenda|calendrier|m[ée]t[ée]o|note|pdf|excel|pptx|capture)\b/i.test(t);
  var hasSelfDisclosure = /\b(j'habite|je vis|je suis|j'ai |je travaille|mon p[èe]re|ma m[èe]re|ma copine|mon copain|ma femme|mon mari|mon fr[èe]re|ma s[œo]ur|mon nom|mon pr[ée]nom|je m'appelle|j'aime|je d[ée]teste)\b/i.test(t);
  if ((hasActionVerb && hasWorkspaceWord) && !hasSelfDisclosure) return true;
  if (t.length < 6) return true;
  return false;
}

function _mergeNodeDetails(oldDetails, newDetails) {
  var o = String(oldDetails || '').trim();
  var n = String(newDetails || '').trim();
  if (!o) return n;
  if (!n) return o;
  var oLow = o.toLowerCase();
  var nLow = n.toLowerCase();
  if (nLow.includes(oLow)) return n;
  if (oLow.includes(nLow)) return o;
  // Conserver les détails existants et compléter avec le nouveau fait
  return o + ' · ' + n;
}

async function _callStatelessJsonProvider(activeProv, extractPrompt) {
  var cfg = S.config || {};
  var jsonSys = 'Tu es un archiviste JSON strict. Renvoie UNIQUEMENT un objet JSON valide sans aucun texte autour ni balise markdown.';

  // 1. Google Gemini (thinkingBudget: 0 pour éviter les milliers de tokens de réflexion sur l'extraction JSON)
  if (activeProv === 'gemini' && cfg.geminiApiKey) {
    var gModel = cfg.geminiModel || 'gemini-2.5-flash';
    var gUrl = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(gModel) + ':generateContent?key=' + encodeURIComponent(cfg.geminiApiKey.trim());
    var gBaseGen = { responseMimeType: 'application/json', temperature: 0.1 };
    var gResp = await fetch(gUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: jsonSys }] },
        contents: [{ role: 'user', parts: [{ text: extractPrompt }] }],
        generationConfig: Object.assign({}, gBaseGen, { thinkingConfig: { thinkingBudget: 0 } })
      })
    });
    if (gResp.status === 400) {
      gResp = await fetch(gUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: jsonSys }] },
          contents: [{ role: 'user', parts: [{ text: extractPrompt }] }],
          generationConfig: gBaseGen
        })
      });
    }
    if (gResp.ok) {
      var gData = await gResp.json();
      var gTxt = ((gData && gData.candidates && gData.candidates[0] && gData.candidates[0].content && gData.candidates[0].content.parts) || [])
        .filter(function(p) { return p && !p.thought; })
        .map(function(p) { return p.text || ''; }).join('').trim();
      if (gTxt) return { text: gTxt, label: 'Gemini' };
    }
    return null;
  }

  // 2. OpenAI
  if (activeProv === 'openai' && cfg.openaiApiKey) {
    var oaiResp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.openaiApiKey.trim() },
      body: JSON.stringify({
        model: (cfg.openaiModel && !cfg.openaiModel.includes('3.5')) ? cfg.openaiModel : 'gpt-4o-mini',
        messages: [
          { role: 'system', content: jsonSys },
          { role: 'user', content: extractPrompt }
        ],
        response_format: { type: 'json_object' },
        temperature: 0.1
      })
    });
    if (oaiResp.ok) {
      var oaiData = await oaiResp.json();
      var oTxt = (oaiData.choices && oaiData.choices[0] && oaiData.choices[0].message && oaiData.choices[0].message.content || '').trim();
      if (oTxt) return { text: oTxt, label: 'OpenAI' };
    }
    return null;
  }

  // 3. Claude (Anthropic)
  if (activeProv === 'claude' && cfg.claudeApiKey) {
    var clResp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.claudeApiKey.trim(),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({
        model: cfg.claudeModel || 'claude-3-5-haiku-20241022',
        system: jsonSys,
        max_tokens: 1200,
        messages: [{ role: 'user', content: extractPrompt }]
      })
    });
    if (clResp.ok) {
      var clData = await clResp.json();
      var clTxt = (clData && clData.content && clData.content[0] && clData.content[0].text || '').trim();
      if (clTxt) return { text: clTxt, label: 'Claude' };
    }
    return null;
  }

  // 4. Puter (uniquement si sélectionné)
  if (activeProv === 'puter' && window.puter && cfg.aiProvider === 'puter') {
    var puterResp = await puter.ai.chat([
      { role: 'system', content: jsonSys },
      { role: 'user', content: extractPrompt }
    ], { model: cfg.puterModel || 'gpt-4o-mini', max_tokens: 1200 });
    var puterContent = typeof puterResp === 'string' ? puterResp
      : (puterResp && puterResp.message && puterResp.message.content) || (puterResp && puterResp.content) || '';
    if (puterContent && puterContent.trim()) return { text: puterContent.trim(), label: 'Puter' };
    return null;
  }

  // 5. Tous les autres providers (pollinations, lmstudio, ollama, eva, qwen) via instance isolée SANS toucher EVAChatHandler
  if (window.EVAProviders && typeof window.EVAProviders.createProvider === 'function') {
    var provInst = window.EVAProviders.createProvider(activeProv, cfg);
    if (provInst && typeof provInst.sendMessage === 'function') {
      if (typeof provInst.initialize === 'function') {
        await provInst.initialize().catch(function() {});
      }
      var res = await provInst.sendMessage([{ role: 'user', content: extractPrompt }], jsonSys, { reasoningEnabled: false });
      if (res && res.success && res.content) {
        return { text: String(res.content).trim(), label: activeProv };
      }
    }
  }
  return null;
}

var _MEM_PHATIC_RE = /^(?:(?:salut|bonjour|bonsoir|coucou|hello|hey|merci(?:\s+beaucoup)?|ok(?:ay)?|d['’]accord|oui|non|super|parfait|g[eé]nial|nickel|continue|vas[-\s]?y|top|cool|bon|allez|c['’]est\s+bon|[cç]a\s+va)[\s,!?.…]*){1,3}$/i;
var _MEM_SELF_CUE_RE = /\b(je|j['’]|mon|ma|mes|moi|nous|notre|nos|m['’]appelle|habite|vis|travaille|bosse|[eé]tudie|copine|copain|femme|mari|fianc[eé]\w*|p[eè]re|m[eè]re|fr[eè]re|s[oœ]ur|ami\w*|famille|aime|adore|d[eé]teste|pr[eé]f[eè]re|passion\w*|projet\w*|anniversaire|[aâ]ge|ans|oublie|supprime|souviens|m[eé]moire|cerveau)\b/i;

async function extractUserInsights(lastUserMsg, lastEvaMsg) {
  if (!S.user || !S.adaptationEnabled) return;

  var cleanLastUser = _sanitizeMsgForMemory(lastUserMsg);
  if (_looksLikePureToolCommand(cleanLastUser)) {
    return;
  }
  if (!cleanLastUser || cleanLastUser.length < 8 || _MEM_PHATIC_RE.test(cleanLastUser.trim())) {
    return;
  }
  var activeProv = (window.getActiveProvider && window.getActiveProvider()) || (S.config && S.config.aiProvider) || 'gemini';
  var isLocalMonoGpu = ['eva', 'eva-uncensored', 'qwen', 'lmstudio', 'ollama'].indexOf(activeProv) !== -1;
  if (isLocalMonoGpu && !_MEM_SELF_CUE_RE.test(cleanLastUser)) {
    return;
  }

  if (window.addFinalThinkingStep) window.addFinalThinkingStep('Cerveau...', 'Analyse des nouveaux souvenirs...');
  try {
    /* Construire l'extrait nettoyé (4 derniers échanges max sans contenu de documents ni outils) */
    var rawSlice = (S.messages || []).slice(-4);
    var recentMsgs = rawSlice.map(function(m) {
      var role = (m.role === 'eva' || m.role === 'assistant') ? 'EVA' : 'Utilisateur';
      var cleanM = _sanitizeMsgForMemory(m.content || '');
      return cleanM ? (role + ' : ' + cleanM) : '';
    }).filter(Boolean).join('\n');

    if (!recentMsgs && (cleanLastUser || lastEvaMsg)) {
      recentMsgs = 'Utilisateur : ' + cleanLastUser + '\nEVA : ' + _sanitizeMsgForMemory(lastEvaMsg || '');
    }
    if (!recentMsgs.trim()) return;

    var existingMemory = '';
    if (S.evaMemory && S.evaMemory.nodes) {
      var txt = 'Entités:\n';
      var memNodeMap = {};
      (S.evaMemory.nodes || []).forEach(function(n) {
        var lbl = (n.id === 'utilisateur' ? 'Utilisateur' : (n.label || n.id));
        memNodeMap[n.id] = lbl;
        txt += '- [' + lbl + '] (ID: ' + n.id + ')' + (n.details ? ' : ' + n.details : '') + '\n';
      });
      txt += '\nRelations:\n';
      (S.evaMemory.links || []).forEach(function(l) {
        txt += '[' + (memNodeMap[l.source] || l.source) + '] -> ' + (l.label || 'lié à') + ' -> [' + (memNodeMap[l.target] || l.target) + ']\n';
      });
      existingMemory = txt;
    } else {
      existingMemory = 'Aucune donnée. Le graphe est vide.';
    }

    var nick = (S.profile && (S.profile.nickname || S.profile.displayName)) || 'l\'utilisateur';

    var extractPrompt =
      'Tu es l\'ARCHIVISTE PRUDENT du Cerveau Neuronal de l\'IA EVA pour ' + nick + '.\n' +
      'À partir UNIQUEMENT des faits personnels EXPLICITEMENT affirmés par l\'Utilisateur ci-dessous, renvoie UNIQUEMENT un JSON représentant les **AJOUTS OU ENRICHISSEMENTS** sûrs à apporter au graphe.\n' +
      'RÈGLES STRICTES (À RESPECTER IMPÉRATIVEMENT) :\n' +
      '0. N\'enregistre QUE des faits personnels intimes et durables affirmés à la 1ère personne (famille, couple, amis, lieu de vie, métier, études, projets de vie, goûts). En cas de doute, renvoie des tableaux VIDES.\n' +
      '1. INTERDICTION FORMELLE d\'enregistrer : adresses e-mail, destinataires de mails, contenus d\'e-mails/Agenda/Drive, commandes système, URLs, recherches web, tutos, recettes ou discussions générales.\n' +
      '2. INTERDICTION D\'INVENTER OU DÉDUIRE des relations familiales : n\'associe JAMAIS une adresse e-mail ou un prénom inconnu à un proche (père, mère, copine, etc.) si l\'Utilisateur ne l\'a pas dit textuellement.\n' +
      '3. AJOUT vs CORRECTION : si le fait complète un nœud existant sans le contredire, utilise "update_nodes". Si l\'Utilisateur CORRIGE explicitement une info erronée ou périmée d\'un nœud existant (ex: "elle a les yeux bleus, pas bruns" ou changement de ville), utilise "correct_nodes" avec le texte corrigé complet du nœud en conservant ses autres attributs encore vrais. Si l\'info est déjà connue à l\'identique, ne renvoie rien.\n' +
      '4. Laisse "remove_nodes": [] TOUJOURS VIDE sauf si l\'Utilisateur demande explicitement d\'oublier ou supprimer un souvenir précis.\n' +
      '5. Structure exacte : {"_etape1_analyse": "...", "add_nodes": [{"id":"slug_simple", "label":"Nom", "type":"person|concept|project|preference", "details":"..."}], "update_nodes": [{"id":"id_existant", "details":"Complément à conserver"}], "correct_nodes": [{"id":"id_existant", "details":"Fiche corrigée complète"}], "remove_nodes": [], "add_links": [{"source":"id1", "target":"id2", "label":"1 à 3 mots"}]}\n' +
      '6. NŒUD CENTRAL : L\'utilisateur a TOUJOURS l\'id "utilisateur". Crée des liens naturels (ex: [mère] -> habite à -> [Paris]) mais uniquement si explicitement mentionnés.\n\n' +
      'GRAPHE ACTUEL :\n' + existingMemory + '\n\n' +
      'EXTRAIT RÉCENT :\n' + recentMsgs;

    var activeProv = (window.getActiveProvider && window.getActiveProvider()) || (S.config && S.config.aiProvider) || 'gemini';
    var resObj = await _callStatelessJsonProvider(activeProv, extractPrompt);
    if (!resObj || !resObj.text) {
      return;
    }

    var jsonMatch = resObj.text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return;
    var patch = JSON.parse(jsonMatch[0]);

    var currentMem = S.evaMemory || { nodes: [], links: [] };
    if (!Array.isArray(currentMem.nodes)) currentMem.nodes = [];
    if (!Array.isArray(currentMem.links)) currentMem.links = [];

    var updated = false;
    var emailPattern = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
    var explicitForget = /(?:oublie|supprime|efface|retire).*(?:m[ée]moire|cerveau|de ta t[êe]te|fiche)/i.test(cleanLastUser);

    var _nowNodeIso = new Date().toISOString();
    // 1. Ajouter nouveaux nœuds (filtrés anti-email)
    if (Array.isArray(patch.add_nodes)) {
      patch.add_nodes.forEach(function(n) {
        if (!n || !n.id) return;
        var cleanId = String(n.id).trim();
        var lbl = String(n.label || cleanId).trim();
        var det = String(n.details || '').trim();
        if (emailPattern.test(cleanId) || emailPattern.test(lbl)) return;
        if (emailPattern.test(det) && !explicitForget) det = det.replace(emailPattern, '').trim();
        if (!currentMem.nodes.find(function(ex) { return ex.id === cleanId || (ex.label || '').toLowerCase() === lbl.toLowerCase(); })) {
          currentMem.nodes.push({
            id: cleanId,
            label: lbl,
            type: n.type || 'concept',
            details: det,
            group: n.group || 2,
            updatedAt: _nowNodeIso
          });
          updated = true;
        }
      });
    }

    // 2. Enrichir nœuds existants SANS JAMAIS EFFACER l'historique existant
    if (Array.isArray(patch.update_nodes)) {
      patch.update_nodes.forEach(function(un) {
        if (!un || !un.id) return;
        var target = currentMem.nodes.find(function(ex) { return ex.id === un.id; });
        if (!target) return;
        if (un.details) {
          var cleanDet = String(un.details).trim();
          if (emailPattern.test(cleanDet)) cleanDet = cleanDet.replace(emailPattern, '').trim();
          if (cleanDet) {
            var merged = _mergeNodeDetails(target.details, cleanDet);
            if (merged !== target.details) {
              target.details = merged;
              target.updatedAt = _nowNodeIso;
              updated = true;
            }
          }
        }
      });
    }

    // 2b. Corriger explicitement un attribut contredit d'un nœud existant
    if (Array.isArray(patch.correct_nodes)) {
      patch.correct_nodes.forEach(function(cn) {
        if (!cn || !cn.id) return;
        var target = currentMem.nodes.find(function(ex) { return ex.id === cn.id; });
        if (!target || !cn.details) return;
        var cleanCor = String(cn.details).trim();
        if (emailPattern.test(cleanCor)) cleanCor = cleanCor.replace(emailPattern, '').trim();
        if (cleanCor && cleanCor !== target.details) {
          target.details = cleanCor;
          target.updatedAt = _nowNodeIso;
          updated = true;
        }
      });
    }

    // 3. Suppression uniquement sur demande explicite de l'utilisateur
    if (explicitForget && Array.isArray(patch.remove_nodes)) {
      patch.remove_nodes.forEach(function(delId) {
        if (delId && typeof delId === 'string' && delId !== 'utilisateur') {
          var initialLen = currentMem.nodes.length;
          currentMem.nodes = currentMem.nodes.filter(function(ex) { return ex.id !== delId; });
          if (currentMem.nodes.length < initialLen) {
            currentMem.links = currentMem.links.filter(function(l) {
              return l.source !== delId && l.target !== delId;
            });
            updated = true;
          }
        }
      });
    }

    // 4. Ajouter les liens valides entre nœuds existants
    if (Array.isArray(patch.add_links)) {
      patch.add_links.forEach(function(l) {
        if (!l || !l.source || !l.target || l.source === l.target) return;
        if (emailPattern.test(l.source) || emailPattern.test(l.target) || emailPattern.test(l.label || '')) return;
        var hasSrc = currentMem.nodes.some(function(ex) { return ex.id === l.source; });
        var hasTgt = currentMem.nodes.some(function(ex) { return ex.id === l.target; });
        if (!hasSrc || !hasTgt) return;
        var exists = currentMem.links.find(function(ex) {
          var sameNodes = (ex.source === l.source && ex.target === l.target) ||
                          (ex.source === l.target && ex.target === l.source);
          var sameLabel = (ex.label || '').toLowerCase().trim() === (l.label || '').toLowerCase().trim();
          return sameNodes && sameLabel;
        });
        if (!exists) {
          currentMem.links.push({ source: l.source, target: l.target, label: String(l.label || 'lié à').slice(0, 32) });
          updated = true;
        }
      });
    }

    if (!updated) {
      if (window.addFinalThinkingStep) window.addFinalThinkingStep('Cerveau inchangé', 'Aucune nouvelle donnée personnelle.');
      return;
    }

    var memoryData = {
      nodes: currentMem.nodes,
      links: currentMem.links,
      lastUpdated: new Date().toISOString(),
      version: ((S.evaMemory && S.evaMemory.version) || 0) + 1
    };

    await db.collection('users').doc(S.user.uid).set({ evaMemory: memoryData }, { merge: true });
    S.evaMemory = memoryData;
    if (S.profile) S.profile.evaMemory = memoryData;

    if (window.addFinalThinkingStep) {
      window.addFinalThinkingStep('Cerveau mis à jour', 'v' + memoryData.version + ' (' + resObj.label + ')');
    }
    if (window.renderBrainMap && document.getElementById('brainCanvas')) {
      setTimeout(window.renderBrainMap, 100);
    }
  } catch (e) {
    console.warn('[Mémoire Évolutive]', e);
  }
}
window.extractUserInsights = extractUserInsights;

/* ── Récupération / Reconstruction complète depuis Firestore (collections + historique conversations) ── */
async function recoverEvaMemoryFromHistory(opts) {
  opts = opts || {};
  if (!S.user || typeof db === 'undefined') {
    return { success: false, error: 'Utilisateur non connecté' };
  }
  var uid = S.user.uid;
  var currentMem = (S.evaMemory && typeof S.evaMemory === 'object')
    ? { nodes: Array.isArray(S.evaMemory.nodes) ? S.evaMemory.nodes.slice() : [], links: Array.isArray(S.evaMemory.links) ? S.evaMemory.links.slice() : [] }
    : { nodes: [], links: [] };
  var initialCount = currentMem.nodes.length;
  var sourcesFound = [];
  var permErrors = [];

  var addOrMergeNode = function(nid, label, details, type) {
    if (!nid) return false;
    var cleanId = String(nid).trim();
    var lbl = String(label || cleanId).trim();
    var det = String(details || '').trim();
    var ex = currentMem.nodes.find(function(n) { return n.id === cleanId || (n.label && lbl && n.label.toLowerCase() === lbl.toLowerCase()); });
    if (!ex) {
      currentMem.nodes.push({ id: cleanId, label: lbl, type: type || 'concept', details: det, group: cleanId === 'utilisateur' ? 1 : 2 });
      return true;
    }
    var isPlace = function(s) {
      var low = String(s || '').trim().toLowerCase();
      return !low || low === "l'utilisateur du compte." || low === 'profil principal.' || low === 'aucune information.';
    };
    if (isPlace(ex.details) && det && !isPlace(det)) { ex.details = det; return true; }
    if (det && !isPlace(det)) {
      var m = _mergeNodeDetails(ex.details, det);
      if (m !== ex.details) { ex.details = m; return true; }
    }
    return false;
  };
  var addOrMergeLink = function(src, tgt, label) {
    if (!src || !tgt || src === tgt) return false;
    var hasSrc = currentMem.nodes.some(function(n) { return n.id === src; });
    var hasTgt = currentMem.nodes.some(function(n) { return n.id === tgt; });
    if (!hasSrc || !hasTgt) return false;
    var lbl = String(label || 'lié à').trim().slice(0, 32);
    var ex = currentMem.links.some(function(l) {
      return ((l.source === src && l.target === tgt) || (l.source === tgt && l.target === src)) &&
        String(l.label || '').toLowerCase().trim() === lbl.toLowerCase();
    });
    if (!ex) {
      currentMem.links.push({ source: src, target: tgt, label: lbl });
      return true;
    }
    return false;
  };

  /* 1. Re-scanner le doc utilisateur + sous-collections brain/* et memory/* */
  try {
    var uSnap = await db.collection('users').doc(uid).get();
    var uData = (uSnap && uSnap.exists) ? (uSnap.data() || {}) : {};
    S.profile = Object.assign(S.profile || {}, uData);
    ['evaMemory', 'brain', 'memory', 'brainMap', 'knowledgeGraph'].forEach(function(k) {
      var v = uData[k];
      if (!v || typeof v !== 'object') return;
      var ns = Array.isArray(v.nodes) ? v.nodes : (v.nodes && typeof v.nodes === 'object' ? Object.values(v.nodes) : []);
      var ls = Array.isArray(v.links) ? v.links : (v.links && typeof v.links === 'object' ? Object.values(v.links) : []);
      if (ns.length) sourcesFound.push('users/{uid}.' + k + ' (' + ns.length + ')');
      ns.forEach(function(n) { if (n) addOrMergeNode(n.id || n.label, n.label, n.details, n.type); });
      ls.forEach(function(l) {
        if (!l) return;
        addOrMergeLink(typeof l.source === 'object' ? l.source.id : l.source, typeof l.target === 'object' ? l.target.id : l.target, l.label);
      });
      if (typeof v.resume === 'string' && v.resume.trim()) {
        addOrMergeNode('utilisateur', uData.nickname || uData.displayName || 'Utilisateur', v.resume.trim(), 'person');
        sourcesFound.push('users/{uid}.' + k + '.resume');
      }
    });
    if (uData.bio && String(uData.bio).trim()) {
      addOrMergeNode('utilisateur', uData.nickname || uData.displayName || 'Utilisateur', String(uData.bio).trim(), 'person');
      sourcesFound.push('users/{uid}.bio');
    }
    if (uData.city) {
      addOrMergeNode('ville_' + String(uData.city).toLowerCase().replace(/[^a-z0-9]+/g, '_'), uData.city, "Ville enregistrée de l'utilisateur.", 'concept');
      addOrMergeLink('utilisateur', 'ville_' + String(uData.city).toLowerCase().replace(/[^a-z0-9]+/g, '_'), 'habite à');
    }
  } catch (e1) { console.warn('[Brain Recover] user doc:', e1); }

  for (var colIdx = 0; colIdx < 2; colIdx++) {
    var colName = colIdx === 0 ? 'brain' : 'memory';
    try {
      var cSnap = await db.collection('users').doc(uid).collection(colName).get();
      if (cSnap && !cSnap.empty) {
        cSnap.forEach(function(docSnap) {
          var d = docSnap.data() || {};
          var ns = Array.isArray(d.nodes) ? d.nodes : (d.nodes && typeof d.nodes === 'object' ? Object.values(d.nodes) : []);
          var ls = Array.isArray(d.links) ? d.links : (d.links && typeof d.links === 'object' ? Object.values(d.links) : []);
          if (ns.length) sourcesFound.push(colName + '/' + docSnap.id + ' (' + ns.length + ')');
          ns.forEach(function(n) { if (n) addOrMergeNode(n.id || n.label, n.label, n.details, n.type); });
          ls.forEach(function(l) { if (l) addOrMergeLink(typeof l.source === 'object' ? l.source.id : l.source, typeof l.target === 'object' ? l.target.id : l.target, l.label); });
          if (d.entity || d.fact) {
            addOrMergeNode(d.id || docSnap.id, d.label || d.entity || docSnap.id, d.details || d.fact || '', d.type || 'concept');
          }
        });
      }
    } catch (cErr) {
      if (cErr && (cErr.code === 'permission-denied' || String(cErr.message || '').includes('permission'))) {
        permErrors.push(colName);
      }
    }
  }

  /* 2. Scanner les conversations récentes de l'utilisateur pour reconstruire les souvenirs perdus */
  var convSnippets = [];
  if (opts.scanConversations !== false) {
    try {
      var convSnap = await db.collection('users').doc(uid).collection('conversations').limit(25).get();
      var convDocs = [];
      if (convSnap && !convSnap.empty) {
        convSnap.forEach(function(cd) { convDocs.push({ id: cd.id, data: cd.data() || {} }); });
      }
      for (var ci = 0; ci < Math.min(15, convDocs.length); ci++) {
        try {
          var mSnap = await db.collection('users').doc(uid).collection('conversations').doc(convDocs[ci].id).collection('messages').limit(30).get();
          mSnap.forEach(function(md) {
            var m = md.data() || {};
            if (m.role === 'user' && m.content) {
              var cleanU = _sanitizeMsgForMemory(m.content);
              if (cleanU && !_looksLikePureToolCommand(cleanU) && cleanU.length >= 10) {
                convSnippets.push(cleanU.slice(0, 260));
              }
            }
          });
        } catch (_) {}
        if (convSnippets.length >= 60) break;
      }
    } catch (ce) {
      console.warn('[Brain Recover] conversations:', ce);
    }
  }

  /* 3. Extraire nœuds et relations depuis l'ensemble des messages + bio + résumé via l'Archiviste */
  if (convSnippets.length || (S.profile && S.profile.bio) || (S.profile && S.profile.keyPersonality)) {
    try {
      var activeProv = (window.getActiveProvider && window.getActiveProvider()) || (S.config && S.config.aiProvider) || 'gemini';
      var seedBio = [
        S.profile && S.profile.bio ? ('Bio : ' + S.profile.bio) : '',
        S.profile && S.profile.keyPersonality ? ('Profil : ' + S.profile.keyPersonality) : '',
        convSnippets.length ? ('Extraits de conversations de l\'utilisateur :\n- ' + convSnippets.slice(0, 45).join('\n- ')) : ''
      ].filter(Boolean).join('\n\n');
      var recPrompt =
        'Tu es l\'ARCHIVISTE de récupération mémoire pour ' + ((S.profile && (S.profile.nickname || S.profile.displayName)) || 'l\'utilisateur') + '.\n' +
        'Reconstruis TOUTES les entités personnelles durables (proches, copine/conjointe et ses attributs ex: couleur des yeux, famille, amis, animaux, ville, études/travail, projets, goûts) à partir des données ci-dessous.\n' +
        'N\'enregistre JAMAIS d\'adresses e-mail, de commandes système ou de recherches web ponctuelles.\n' +
        'RENVOIE UNIQUEMENT un JSON exact : {"add_nodes":[{"id":"slug","label":"Nom","type":"person|concept|project|preference","details":"..."}],"update_nodes":[{"id":"id_existant","details":"..."}],"add_links":[{"source":"id1","target":"id2","label":"1-3 mots"}]}.\n' +
        'Nœud utilisateur central = "utilisateur".\n\nDONNÉES DISPONIBLES :\n' + seedBio.slice(0, 9000);
      var rJson = await _callStatelessJsonProvider(activeProv, recPrompt);
      if (rJson && rJson.text) {
        var jm = rJson.text.match(/\{[\s\S]*\}/);
        if (jm) {
          var recPatch = JSON.parse(jm[0]);
          if (Array.isArray(recPatch.add_nodes)) {
            recPatch.add_nodes.forEach(function(n) {
              if (n && (n.id || n.label)) addOrMergeNode(n.id || n.label, n.label, n.details, n.type);
            });
          }
          if (Array.isArray(recPatch.update_nodes)) {
            recPatch.update_nodes.forEach(function(u) {
              if (u && u.id && u.details) addOrMergeNode(u.id, u.id, u.details, 'concept');
            });
          }
          if (Array.isArray(recPatch.add_links)) {
            recPatch.add_links.forEach(function(l) {
              if (l) addOrMergeLink(l.source, l.target, l.label);
            });
          }
          sourcesFound.push('historique conversations (' + convSnippets.length + ' msg)');
        }
      }
    } catch (re) {
      console.warn('[Brain Recover] IA reconstruction:', re);
    }
  }

  var finalMem = {
    nodes: currentMem.nodes,
    links: currentMem.links,
    lastUpdated: new Date().toISOString(),
    version: ((S.evaMemory && S.evaMemory.version) || 0) + 1
  };
  try {
    await db.collection('users').doc(uid).set({ evaMemory: finalMem }, { merge: true });
  } catch (_) {}
  S.evaMemory = finalMem;
  if (S.profile) S.profile.evaMemory = finalMem;
  window._evaBrainDiagnostics = Object.assign(window._evaBrainDiagnostics || {}, {
    foundSources: sourcesFound,
    permissionDeniedPaths: permErrors,
    nodeCount: finalMem.nodes.length,
    linkCount: finalMem.links.length
  });
  if (window.renderBrainMap && document.getElementById('brainCanvas')) {
    setTimeout(window.renderBrainMap, 80);
  }
  return {
    success: true,
    addedNodes: Math.max(0, finalMem.nodes.length - initialCount),
    totalNodes: finalMem.nodes.length,
    totalLinks: finalMem.links.length,
    sourcesFound: sourcesFound,
    permissionDenied: permErrors
  };
}
window.recoverEvaMemoryFromHistory = recoverEvaMemoryFromHistory;
