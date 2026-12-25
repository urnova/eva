/* ═══════════════════════════════════════════════════
   EVA ACTION PARSER — Création notes/alarmes/events par IA
═══════════════════════════════════════════════════ */
/* ── Extraction JSON robuste : compte les accolades pour trouver le vrai }  ──
   Contrairement au regex \{...\} non-greedy, cette fonction gère les objets
   imbriqués (slides:[{...},{...}], rows:[[...],[...]], etc.)                */
function _extractJsonObject(str, startIdx) {
  if (!str || str[startIdx] !== '{') return null;
  var depth = 0, inStr = false, esc = false;
  for (var i = startIdx; i < str.length; i++) {
    var ch = str[i];
    if (esc)       { esc = false; continue; }
    if (ch === '\\' && inStr) { esc = true; continue; }
    if (ch === '"') { inStr = !inStr; continue; }
    if (inStr)     continue;
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return str.slice(startIdx, i + 1); }
  }
  return null;
}

/* Tentative de réparation JSON souple (virgules en trop, retours à la ligne, guillemets) */
function _lenientParse(jsonStr) {
  if (!jsonStr) return null;
  /* Passe 1 : JSON valide */
  try { return JSON.parse(jsonStr); } catch(e) {}
  /* Passe 2 : virgules en trop avant } ou ] */
  try { return JSON.parse(jsonStr.replace(/,\s*([}\]])/g, '$1')); } catch(e) {}
  /* Passe 3 : retours à la ligne / tabs littéraux dans les valeurs string */
  function _escapeControlChars(s) {
    return s.replace(/[\n\r\t]/g, function(ch) {
      if (ch === '\n') return '\\n';
      if (ch === '\r') return '\\r';
      return '\\t';
    });
  }
  try { return JSON.parse(_escapeControlChars(jsonStr)); } catch(e) {}
  try { return JSON.parse(_escapeControlChars(jsonStr).replace(/,\s*([}\]])/g, '$1')); } catch(e) {}
  /* Passe 4 : extraction partielle — tenter de récupérer les champs clés par regex
     utile quand le champ "content" long a des guillemets non échappés */
  try {
    var typeM    = jsonStr.match(/"type"\s*:\s*"([^"]+)"/);
    var fileM    = jsonStr.match(/"filename"\s*:\s*"([^"]+)"/);
    var titleM   = jsonStr.match(/"title"\s*:\s*"([^"]+)"/);
    if (typeM) {
      var partial = { type: typeM[1] };
      if (fileM)  partial.filename = fileM[1];
      if (titleM) partial.title    = titleM[1];
      /* Essayer d'extraire "content" entre première et dernière occurrence de ","content": */
      var cStart = jsonStr.indexOf('"content"');
      if (cStart !== -1) {
        var qStart = jsonStr.indexOf('"', cStart + 9);
        if (qStart !== -1) {
          /* Prendre tout jusqu'à la dernière " avant } */
          var qEnd = jsonStr.lastIndexOf('"');
          if (qEnd > qStart) {
            partial.content = jsonStr.slice(qStart + 1, qEnd)
              .replace(/\\n/g, '\n').replace(/\\t/g, '\t');
          }
        }
      }
      return partial;
    }
  } catch(e) {}
  return null;
}

function parseEvaActions(content, opts) {
  window._lastParsedConnectorActions = [];
  if (!content || !S.user) return content;
  /* Garde absolue : tronquer les réponses anormalement longues AVANT tout traitement */
  if (content.length > 40000) content = content.slice(0, 40000);
  var actions = [];
  var removeRanges = []; /* [start, end] à effacer du texte affiché */

  /* ── 1. Blocs [ACTION:{...}] — extraction par comptage d'accolades ── */
  var pos = 0;
  while (true) {
    var aStart = content.indexOf('[ACTION:', pos);
    if (aStart === -1) break;
    /* Trouver le { (peut y avoir des espaces/sauts après [ACTION:) */
    var braceStart = aStart + 8;
    while (braceStart < content.length && /[\s]/.test(content[braceStart])) braceStart++;
    if (content[braceStart] !== '{') { pos = aStart + 1; continue; }
    var jsonStr = _extractJsonObject(content, braceStart);
    if (!jsonStr) { pos = aStart + 1; continue; }
    /* Vérifier que le bloc se ferme bien par ] — accepter tout espace/saut entre } et ] */
    var closeIdx = braceStart + jsonStr.length;
    while (closeIdx < content.length && /[\s]/.test(content[closeIdx])) closeIdx++;
    if (content[closeIdx] !== ']') { pos = aStart + 1; continue; }
    var blockEnd = closeIdx + 1;
    var action = _lenientParse(jsonStr);
    if (action && typeof action === 'object') {
      actions.push(action);
    } else {
      console.warn('[EVA] action parse error sur :', jsonStr.slice(0, 120));
    }
    removeRanges.push([aStart, blockEnd]);
    pos = blockEnd;
  }

  /* ── 2. Blocs ```pdf / ```pptx / ```excel / ```csv / ```txt ── */
  var fileCodeRe = /```(pdf|pptx?|xlsx?|excel|csv|txt)\s*\n([\s\S]*?)```/gi;
  var fcMatch;
  while ((fcMatch = fileCodeRe.exec(content)) !== null) {
    /* Éviter les doublons si ce bloc était déjà dans une plage ACTION */
    var skip = false;
    for (var k = 0; k < removeRanges.length; k++) {
      if (fcMatch.index >= removeRanges[k][0] && fcMatch.index < removeRanges[k][1]) { skip = true; break; }
    }
    if (skip) continue;
    var fLang = fcMatch[1].toLowerCase();
    var fBody = (fcMatch[2] || '').trim();
    var blockRange = [fcMatch.index, fcMatch.index + fcMatch[0].length];
    /* Essai 1 : corps = JSON pur */
    var fAct = _lenientParse(fBody);
    if (fAct && typeof fAct === 'object') { actions.push(fAct); removeRanges.push(blockRange); continue; }
    /* Essai 2 : corps contient [ACTION:{...}] */
    var innerPos = fBody.indexOf('[ACTION:');
    if (innerPos !== -1) {
      var innerBrace = fBody.indexOf('{', innerPos + 8);
      if (innerBrace !== -1) {
        var innerJson = _extractJsonObject(fBody, innerBrace);
        if (innerJson) { var act2 = _lenientParse(innerJson); if (act2) { actions.push(act2); removeRanges.push(blockRange); continue; } }
      }
    }
    /* Essai 3 : synthétiser depuis le texte brut */
    var typeMap = { pdf:'pdf', pptx:'pptx', ppt:'pptx', xlsx:'excel', xls:'excel', excel:'excel', csv:'csv', txt:'txt' };
    var synType = typeMap[fLang] || 'txt';
    if (synType === 'txt' || synType === 'pdf') {
      actions.push({ type: synType, filename: 'eva_document.' + (synType === 'pdf' ? 'pdf' : 'txt'), title: 'Document EVA', content: fBody });
      removeRanges.push(blockRange);
    }
  }

  /* ── Exécuter les actions détectées ── */
  var _fileActionTypes = ['pdf','excel','pptx','txt','csv','pdf_repair'];
  var _connectorActionTypes = ['gws_calendar','gws_gmail','astral_mail','gdrive_query','gdrive_send','eva_contact','github_query','mcp_call','codemod_call','slack_query','generate_image','generate_audio','generate_video','generate_media','send_report'];
  /* Actions CloudWorks nécessitant confirmation avant exécution */
  var _cwActionTypes = ['agentic_task','screenshot','sysinfo','run_script','lock','sleep','shutdown','open_ide_file'];
  var _collectedConnectors = [];
  actions.forEach(function(action) {
    if (opts && opts.collectConnectorActions && action && _connectorActionTypes.indexOf(action.type) !== -1) {
      _collectedConnectors.push(action);
    } else if (action && _fileActionTypes.indexOf(action.type) !== -1) {
      /* Capturer _evaFileTarget maintenant (avant qu'il soit remis à null) */
      var _capturedTarget = window._evaFileTarget || null;
      /* Différer la création de la carte fichier pour qu'elle s'affiche APRÈS le texte */
      setTimeout(function(){
        var _prev = window._evaFileTarget;
        if (_capturedTarget) window._evaFileTarget = _capturedTarget;
        executeEvaAction(action);
        window._evaFileTarget = _prev;
      }, 0);
    } else if (action && _cwActionTypes.indexOf(action.type) !== -1) {
      /* Actions CloudWorks : différer légèrement pour laisser le temps au message d'introduction d'EVA de s'afficher */
      console.log('[file-gen] Action CloudWorks détectée:', action.type, action.prompt || '');
      setTimeout(function() {
        if (typeof window.cwConfirmAndExecute === 'function') {
          window.cwConfirmAndExecute(action);
        } else {
          console.error('[file-gen] cwConfirmAndExecute non défini — exécution directe');
          executeEvaAction(action);
        }
      }, 80);
    } else {
      executeEvaAction(action);
    }
  });


  /* ── Extraction des suggestions de suivi ── */
  var suggestions = null;
  var sugRe = /\[SUGGESTIONS:\s*(\[[^\]]+\])\s*\]/g;
  var sm;
  while ((sm = sugRe.exec(content)) !== null) {
    try {
      suggestions = JSON.parse(sm[1]);
      removeRanges.push([sm.index, sm.index + sm[0].length]);
    } catch(e) {}
  }
  
  /* ── Nettoyage du texte affiché — supprimer les plages (du dernier au premier) ── */
  removeRanges.sort(function(a, b) { return b[0] - a[0]; });
  var clean = content;
  removeRanges.forEach(function(r) { clean = clean.slice(0, r[0]) + clean.slice(r[1]); });
  /* Filet de sécurité : blocs code fichier restants */
  clean = clean.replace(/```(pdf|pptx?|xlsx?|excel|csv|txt)\s*\n[\s\S]*?```/gi, '');
  /* Supprimer tout bloc ```eva-(agenda|mail|drive) halluciné directement par le LLM s'il ne contient pas du JSON valide */
  clean = clean.replace(/```eva-(agenda|mail|drive)\s*\n([\s\S]*?)```/gi, function(full, _k, inner) {
    try {
      JSON.parse(String(inner || '').trim());
      return full;
    } catch(_) {
      return '';
    }
  });
  /* Faux liens sandbox:/file:// générés par certains modèles */
  clean = clean.replace(/\[([^\]]+)\]\((sandbox:|file:\/\/)[^\)]*\)/gi, function(m, label) { return '**' + label + '**'; });
  clean = clean.replace(/sandbox:\/[^\s\)"]*/gi, '').replace(/file:\/\/[^\s\)"]*/gi, '');
  /* Filet final : retire tout [ACTION:{...}] résiduel même si JSON non parsé
     Utilise \s* entre } et ] pour gérer les sauts de ligne entre les deux */
  clean = clean.replace(/\[ACTION:\s*\{[\s\S]*?\}\s*\]/g, '');
  /* Filet agressif : si [ACTION:{ reste sans fermeture valide, effacer jusqu'à la fin */
  clean = clean.replace(/\[ACTION:\s*\{[\s\S]*/g, '');
  /* Retire les blocs trop volumineux (> 12000 chars = réponse anormale) */
  if (clean.length > 12000) {
    clean = clean.slice(0, 12000) + '\n\n_[Réponse tronquée pour des raisons de performance]_';
  }

  /* ── Si une tâche agentique CloudWorks est présente, NE PAS tronquer l'introduction d'EVA ── */
  var hasCWAction = actions.some(function(a) { return a && a.type === 'agentic_task'; });
  if (hasCWAction) {
    window._lastEvaSuggestions = suggestions;
    return clean.trim();
  }

  /* ── Si des fichiers ont été générés, réduire le texte à 1 phrase courte ── */
  var FILE_TYPES = ['pdf', 'excel', 'pptx', 'txt', 'csv'];
  var hasFileAction = actions.some(function(a) { return a && FILE_TYPES.indexOf(a.type) !== -1; });
  if (hasFileAction) {
    var trimmed = clean.trim();
    /* Chercher la première fin de phrase (. ! ?) */
    var stopIdx = trimmed.search(/[.!?](\s|$)/);
    if (stopIdx !== -1 && stopIdx < 250) {
      trimmed = trimmed.slice(0, stopIdx + 1).trim();
    } else if (trimmed.length > 180) {
      /* Texte trop long sans fin de phrase → supprimer */
      trimmed = '';
    }
    return trimmed;
  }

    window._lastEvaSuggestions = suggestions;
    window._lastParsedConnectorActions = _collectedConnectors;
  return clean.trim();
}

window.evaProcessConnectorActions = async function(userText, cleanContent) {
  var actions = Array.isArray(window._lastParsedConnectorActions) ? window._lastParsedConnectorActions.slice() : [];
  window._lastParsedConnectorActions = [];
  window._evaPendingConfirmCards = [];
  if (!window.EVAConnectors || typeof window.EVAConnectors.runActionStructured !== 'function') return cleanContent;

  /* Nettoyer un éventuel JSON mémoire accidentellement renvoyé par le modèle */
  var _rawOut = String(cleanContent || '').trim();
  if (/^[\s`json]*\{[\s\S]*"_etape1_analyse"[\s\S]*\}/i.test(_rawOut)) {
    _rawOut = '';
  }

  /* Secours d'intention lecture + écriture si l'IA a répondu sans générer le tag [ACTION:...] */
  var uTxt = String(userText || '').trim();
  var _truncateWord = function(str, max) {
    var s = String(str || '').replace(/\s+/g, ' ').trim();
    if (s.length <= max) return s;
    var cut = s.slice(0, max);
    var sp = cut.lastIndexOf(' ');
    return (sp > max * 0.5 ? cut.slice(0, sp) : cut).trim();
  };
  var _MAIL_STOPWORDS = /^(refuser|accepter|dire|demander|expliquer|annoncer|rappeler|r[ée]pondre|voir|faire|envoyer|[ée]crire|r[ée]diger|trouver|prendre|obtenir|annuler|confirmer|relancer|remercier|pr[ée]venir|informer|avertir|contacter|l['’]?envoyer|moi|toi|lui|elle|nous|vous|eux|mon|ma|mes|ton|ta|tes|son|sa|ses|notre|nos|votre|vos|leur|leurs|un|une|des|le|la|les|ce|cette|ces|cet|exemple|mod[eè]le|template|brouillon|texte|mail|e-?mail|message|client|patron|coll[eè]gue|manager|quelqu|personne|tests?|essais?|d[ée]mos?|projets?|travail|boulot|pro|suite|demain|hier|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|confirmation|validation|v[ée]rification|infos?|informations?|factures?|devis|commandes?|rdv|r[ée]unions?|comptes?|dossiers?|fichiers?|documents?|r[ée]cup[ée]ration|partage|envoi)$/i;
  var _extractMailRecipient = function(txt) {
    var em = txt.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    if (em) return em[0];
    var re = /(?:^|\s)(?:à|au|pour)\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9'_-]{1,38})(?=$|[\s,.!?])/gi;
    var m;
    while ((m = re.exec(txt)) !== null) {
      var cand = (m[1] || '').trim();
      var prep = (m[0] || '').trim().split(/\s+/)[0].toLowerCase();
      if (!cand || _MAIL_STOPWORDS.test(cand)) continue;
      if (prep === 'pour' && /(?:er|ir|re)$/i.test(cand) && cand[0] === cand[0].toLowerCase()) continue;
      return cand;
    }
    return '';
  };
  var _stripEmailMarkdown = function(raw) {
    var lines = String(raw || '').replace(/\r\n/g, '\n').split('\n');
    var cleaned = [];
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      // Retirer les chevrons de citation Markdown "> ..." et lignes ">" seules
      ln = ln.replace(/^\s*>\s?/, '');
      // Retirer les marqueurs d'en-tête Markdown / métadonnées dupliquées
      if (/^\s*\*{0,2}(?:destinataire|à|a|to|de|from|exp[ée]diteur|pi[eè]ces?\s+jointes?|attachments?)\s*\*{0,2}\s*:/i.test(ln) && cleaned.length === 0) {
        continue;
      }
      if (/^\s*\*{0,2}(?:objet|sujet|subject)\s*\*{0,2}\s*:/i.test(ln) && cleaned.length === 0) {
        continue;
      }
      if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(ln)) continue;
      // Nettoyer inline Markdown (**gras**, *italique*, `code`, [texte](url))
      ln = ln.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1 ($2)');
      ln = ln.replace(/\*\*([^*]+)\*\*/g, '$1');
      ln = ln.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2');
      ln = ln.replace(/`([^`]+)`/g, '$1');
      cleaned.push(ln.replace(/\s+$/, ''));
    }
    var out = cleaned.join('\n').trim();
    // Supprimer un éventuel bloc de méta-commentaire IA après le corps
    out = out.replace(/\n{2,}(?:dis[-\s]?moi\s+si|n['’]h[ée]site\s+pas\s+à\s+me\s+(?:dire|pr[ée]ciser|donner)|souhaites?[-\s]?tu\s+que\s+je|veux[-\s]?tu\s+que\s+je|pr[ée]cise[-\s]?moi\s+le\s+destinataire)[\s\S]*$/i, '').trim();
    return out.replace(/\n{3,}/g, '\n\n').trim();
  };
  var _extractDraftEmail = function(llmText, fallbackSubj) {
    var t = String(llmText || '').replace(/\[SUGGESTIONS:[\s\S]*$/i, '').trim();
    var fullFence = t.match(/```(?:text|texte|mail|email)?\s*\n([\s\S]*?)```/i);
    if (fullFence && fullFence[1] && /(?:^|\n)\s*>?\s*\*{0,2}(?:objet|sujet|subject|bonjour|bonsoir|madame|monsieur)\b/i.test(fullFence[1])) {
      t = fullFence[1].trim();
    }
    // Normaliser les lignes quotées "> " avant d'extraire Objet / Corps
    var tUnq = t.split('\n').map(function(l) { return l.replace(/^\s*>\s?/, ''); }).join('\n');
    var objMatch = tUnq.match(/(?:^|\n)\s*\*{0,2}(?:objet|sujet|subject)\s*\*{0,2}\s*:\s*\*{0,2}\s*([^\n*]+)\*{0,2}/i);
    var subject = objMatch ? objMatch[1].replace(/[`*]/g, '').trim() : '';
    var body = '';
    if (objMatch) {
      var afterObj = tUnq.slice(objMatch.index + objMatch[0].length).replace(/^\s*(?:\n---\n|\n\*{0,2}(?:message|corps|body)\*{0,2}\s*:?\s*)?/i, '').trim();
      var fence = afterObj.match(/```(?:text|texte|mail|email)?\s*\n([\s\S]*?)```/i);
      body = fence ? fence[1] : afterObj;
      body = body.replace(/\s*```\s*$/, '').trim();
    } else {
      var greetMatch = tUnq.match(/(?:^|\n)\s*((?:bonjour|bonsoir|madame|monsieur|ch[eè]r|hello|hi|salut)\b[\s\S]*)/i);
      if (greetMatch) body = greetMatch[1].replace(/\s*```\s*$/, '').trim();
    }
    body = _stripEmailMarkdown(body);
    // Retirer un éventuel résidu "Destinataire : [À définir]" ou placeholder seul en tête
    body = body.replace(/^(?:\s*(?:destinataire|à|a|to|pi[eè]ce\s+jointe)\s*:[^\n]*\n+)+/i, '').trim();
    body = body.replace(/^(?:\s*\[(?:à\s*d[ée]finir|adresse\s*(?:e-?mail)?|destinataire|votre\s+nom|nom)\]\s*\n+)+/i, '').trim();
    if (body && window.EVAConnectors && typeof window.EVAConnectors.applyUserMailSignature === 'function') {
      body = window.EVAConnectors.applyUserMailSignature(body);
    }
    return {
      subject: _truncateWord(subject || fallbackSubj || 'Message', 90),
      body: body || ''
    };
  };

  var uTxtNoEmails = uTxt.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, ' ');
  var _filenameMatch = uTxtNoEmails.match(/\b([A-Za-z0-9][A-Za-z0-9._-]{1,64}\.(?:pdf|docx?|xlsx?|pptx?|txt|csv|png|jpe?g|webp|zip|rar|7z|yoti|json|xml|eml|html?|py|js|ts|mp3|wav|mp4))\b/i);
  var _mentionedFilename = _filenameMatch ? _filenameMatch[1] : '';
  var isExampleMailAsk = /\b(exemples?|mod[eè]les?|templates?|illustration|comment\s+[ée]crire|sans\s+(?:l['’])?envoyer|ne\s+l['’]?envoie\s+pas|fictif|d['’]exemple)\b/i.test(uTxtNoEmails);
  var _hasExplicitMailAddr = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(uTxt);
  var _extractedToForIntent = _extractMailRecipient(uTxt);
  var _hasMailWord = /\b(mails?|e-?mails?|gmail|courriels?)\b/i.test(uTxtNoEmails);
  var _hasComposeVerb = /\b(envoi(?:e|er|y)|send|[ée]cri(?:s|re)|r[ée]dige(?:r)?|fai[st](?:[-\s]?moi)?|cr[ée]e(?:r)?(?:[-\s]?moi)?|pr[ée]pare(?:r)?(?:[-\s]?moi)?|g[ée]n[eè]re(?:r)?(?:[-\s]?moi)?|mets?(?:[-\s]?moi)?)\b/i.test(uTxtNoEmails);
  var wantsCalReadCtx = /\b(agenda|calendrier|rendez[-\s]?vous|rdv|planning|emploi du temps|r[ée]union|evenement|[ée]v[ée]nement)s?\b/i.test(uTxtNoEmails);
  var wantsCalLookupForMail = /\b(agenda|calendrier|planning|emploi du temps|prochain\s+(?:rdv|rendez[-\s]?vous|[ée]v[ée]nement)|disponibilit[ée]s?|mon\s+(?:rdv|rendez[-\s]?vous|planning))\b/i.test(uTxtNoEmails);
  var wantsSendMailCtx = !isExampleMailAsk && (
    (_hasComposeVerb && _hasMailWord) ||
    (/\b(envoi(?:e|er|y)|send)\b/i.test(uTxtNoEmails) && _hasExplicitMailAddr)
  );
  var wantsReadInboxCtx = !isExampleMailAsk && !wantsSendMailCtx && /\b(bo[îi]te\s+de\s+r[ée]ception|mes\s+(?:derniers\s+)?mails|re[çc]us?|non[\s-]?lus?|montre[^\n]{0,25}mails?|liste[^\n]{0,25}mails?|consulte[^\n]{0,25}mails?)\b/i.test(uTxtNoEmails);

  /* Ne jamais renvoyer toute la boîte mail reçue si l'utilisateur voulait seulement consulter l'agenda ou envoyer un mail */
  if (actions.length > 1 && !wantsReadInboxCtx) {
    var hasCalAct = actions.some(function(a) { return a && a.type === 'gws_calendar'; });
    var hasSendAct = actions.some(function(a) { return a && a.type === 'gws_gmail' && (a.op === 'send' || a.op === 'draft'); });
    if (hasCalAct || hasSendAct || wantsSendMailCtx) {
      actions = actions.filter(function(a) {
        return !(a && a.type === 'gws_gmail' && (a.op === 'list' || a.op === 'read' || !a.op));
      });
    }
  }

  if (!actions.length && uTxt) {
    var mailAddrMatch = uTxt.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    var wantsSaveContact = /\b(ajoute|enregistre|cr[ée]e|mets?|sauvegarde|modifie)\b/i.test(uTxt) && /\bcontacts?\b/i.test(uTxt) && !!mailAddrMatch;
    var wantsSendDrive = !isExampleMailAsk && (
      (/\b(envoi(?:e|er)?|partage(?:r)?)\b/i.test(uTxt) && /\b(drive|fichier|document)\b/i.test(uTxt)) ||
      (wantsSendMailCtx && (!!_mentionedFilename || /\b(drive|google\s+drive|pi[eè]ce\s+jointe)\b/i.test(uTxtNoEmails)))
    );
    var wantsSendMail = wantsSendMailCtx;
    var wantsCreateCal = /\b(ajoute|cr[ée]e|planifie|programme|mets?)\b/i.test(uTxt) && wantsCalReadCtx;
    var toNameMatch = uTxt.match(/(?:^|\s)(?:à|a|pour)\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9'_-]{1,38})(?=$|[\s,.!?])/i);

    if (wantsSaveContact) {
      var phoneMatch = uTxt.match(/(?:\+?\d[\d\s.-]{7,16}\d)/);
      var nameGuess = uTxt
        .replace(mailAddrMatch[0], '')
        .replace(phoneMatch ? phoneMatch[0] : '', '')
        .replace(/^(?:ajoute|enregistre|cr[ée]e|mets?|sauvegarde|modifie)\s+(?:le\s+contact\s+|un\s+contact\s+|en\s+contact\s+)?/i, '')
        .replace(/\b(?:dans\s+(?:mes\s+)?contacts?|avec\s+(?:l[' ]?adresse|le\s+mail)|e?-?mail|num[ée]ro|t[ée]l(?:[ée]phone)?)\b/gi, '')
        .replace(/[(),:]+/g, ' ')
        .trim();
      actions.push({
        type: 'eva_contact',
        op: 'upsert',
        name: nameGuess || mailAddrMatch[0].split('@')[0],
        email: mailAddrMatch[0],
        phone: phoneMatch ? phoneMatch[0].trim() : ''
      });
    } else if (/\b(envoi(?:e|er)?|transmets?|remonte|signale|fais|cr[ée]e)\b/i.test(uTxt) && /\b(rapport(?:\s+de\s+bug)?|bug\s+(?:aux?\s+)?d[ée]v|d[ée]veloppeurs?|signalement)\b/i.test(uTxt)) {
      actions.push({
        type: 'send_report',
        reportType: /\bsuggestion|id[ée]e|am[ée]lioration\b/i.test(uTxt) ? 'feature' : 'bug-general',
        priority: /\bbloquant|critique|urgent|grave\b/i.test(uTxt) ? 'critical' : 'high',
        description: uTxt,
        includeExcerpt: true
      });
    } else if (wantsSendDrive) {
      var draftDriveMail = _extractDraftEmail(_rawOut, _mentionedFilename ? ('Transmission : ' + _mentionedFilename) : 'Partage de document');
      var fileGuess = _mentionedFilename || uTxtNoEmails
        .replace(/^(?:envoi(?:e|er)?|partage(?:r)?|fai[st](?:[-\s]?moi)?|cr[ée]e(?:r)?(?:[-\s]?moi)?|pr[ée]pare(?:r)?(?:[-\s]?moi)?)\s+[\s\S]*?\b(?:document|fichier|drive|pi[eè]ce\s+jointe)\s+/i, '')
        .replace(/\s+(?:à|a|pour)\s+[A-Za-zÀ-ÿ0-9._%+-]+[\s\S]*$/i, '')
        .trim();
      actions.push({
        type: 'gdrive_send',
        to: _extractedToForIntent || '',
        query: fileGuess,
        subject: draftDriveMail.subject,
        body: draftDriveMail.body,
        userText: uTxt
      });
    } else if (wantsSendMail && wantsCalLookupForMail && !wantsCreateCal) {
      actions.push({ type: 'gws_calendar', op: 'list', userText: uTxt, _prepareMailTo: mailAddrMatch ? mailAddrMatch[0] : (toNameMatch ? toNameMatch[1] : '') });
    } else if (wantsSendMail) {
      var draftParsed = _extractDraftEmail(_rawOut, 'Message');
      actions.push({
        type: 'gws_gmail',
        op: 'send',
        to: _extractedToForIntent || '',
        subject: draftParsed.subject || 'Message',
        body: draftParsed.body || ''
      });
    } else if (wantsCreateCal) {
      actions.push({
        type: 'gws_calendar',
        op: 'create',
        title: uTxt.replace(/^(?:ajoute|cr[ée]e|planifie|programme|mets?)\s+/i, '').slice(0, 80)
      });
    } else {
      var personalScope = /\b(mon|mes|notre|voir|montre|affiche|regarde|consulte|liste|check|quel|quels|quelles|aujourd|demain|semaine|hier|récen|recen|non\s*lus?|dernier|derniers|trouve|ouvre)\b/i.test(uTxt);
      var isTutorial = /\b(comment|pourquoi|tuto|c'est quoi|explique)\b/i.test(uTxt);
      if (personalScope && !isTutorial && !isExampleMailAsk) {
        if (wantsCalReadCtx) {
          actions.push({ type: 'gws_calendar', op: 'list', userText: uTxt });
        }
        if (/\b(mails?|e-?mails?|gmail|bo[îi]te de r[ée]ception)\b/i.test(uTxt) && (wantsReadInboxCtx || !wantsCalReadCtx)) {
          actions.push({ type: 'gws_gmail', op: 'list', query: /non[\s-]?lus?/i.test(uTxt) ? 'is:unread' : 'newer_than:7d' });
        }
        if (/\b(google\s+drive|mon\s+drive|sur\s+drive|dans\s+drive|fichiers?\s+drive)\b/i.test(uTxt)) {
          actions.push({ type: 'gdrive_query', query: '' });
        }
      }
    }
  }
  if (!actions.length) return _rawOut || cleanContent;

  /* Si l'utilisateur veut envoyer un mail avec son prochain événement et qu'aucune action send n'a encore été ajoutée après gws_calendar */
  var _needsChainedMailAfterCal = wantsSendMailCtx && actions.some(function(a) { return a && a.type === 'gws_calendar' && (a.op === 'list' || !a.op); }) && !actions.some(function(a) { return a && a.type === 'gws_gmail' && (a.op === 'send' || a.op === 'draft'); });

  var cardBlocks = [];
  var disabledNotes = [];
  var authNotes = [];
  var dataForLlm = [];

  var _icons = window._EVA_THINK_ICONS || {};
  for (var i = 0; i < actions.length; i++) {
    try {
      var actItem = actions[i];
      if (actItem && (actItem.type === 'generate_image' || actItem.type === 'generate_audio' || actItem.type === 'generate_video' || actItem.type === 'generate_media')) {
        var evaMed = window.EVAProviders && window.EVAProviders.EVAMedia;
        var actKind = actItem.type === 'generate_video' ? 'video' : (actItem.type === 'generate_audio' ? 'audio' : (/vid[eé]o/i.test(actItem.mediaType || '') ? 'video' : (/audio|musique/i.test(actItem.mediaType || '') ? 'audio' : 'image')));
        var isOn = !evaMed ? false : (actKind === 'video' ? evaMed.isVideoEnabled(S.config) : (actKind === 'audio' ? evaMed.isAudioEnabled(S.config) : evaMed.isImageEnabled(S.config)));
        if (!isOn) {
          disabledNotes.push('La génération ' + (actKind === 'video' ? 'vidéo' : actKind === 'audio' ? 'audio' : 'd\'images') + ' est désactivée (Paramètres → IA).');
          continue;
        }
        var mPrompt = actItem.prompt || actItem.text || uTxt || '';
        if (!mPrompt) continue;
        if (typeof window.setThinkingPhase === 'function') {
          window.setThinkingPhase(_icons.spark || '', 'Création média...', 'Génération ' + actKind + ' en cours...');
        }
        var mRes = actKind === 'video'
          ? await evaMed.generateVideo(mPrompt, S.config)
          : (actKind === 'audio' ? await evaMed.generateAudio(mPrompt, S.config) : await evaMed.generateImage(mPrompt, S.config));
        if (mRes && mRes.success && mRes.url) {
          cardBlocks.push('```eva-media\n' + JSON.stringify({ type: mRes.type || actKind, url: mRes.url, alt: mPrompt.slice(0, 120) }) + '\n```');
          _rawOut = _rawOut.replace(/!\[[^\]]*\]\([^\)]+\)/g, '').trim();
        } else {
          disabledNotes.push('Création média impossible : ' + (mRes && mRes.error ? mRes.error : 'service momentanément indisponible.'));
        }
        continue;
      }
      if (actItem && actItem.type === 'send_report') {
        if (typeof window.submitEvaAutoReport === 'function') {
          if (typeof window.setThinkingPhase === 'function') {
            window.setThinkingPhase(_icons.spark || '', 'Rapport développeurs...', 'Transmission du signalement...');
          }
          var repRes = await window.submitEvaAutoReport({
            reportType: actItem.reportType || actItem.category || 'bug-general',
            priority: actItem.priority || 'high',
            description: actItem.description || actItem.summary || uTxt,
            includeExcerpt: actItem.includeExcerpt !== false,
            source: 'eva-chat'
          });
          if (!repRes || !repRes.success) {
            disabledNotes.push('Impossible d\'envoyer le rapport automatiquement : ' + ((repRes && repRes.error) || 'erreur inconnue'));
          }
        } else {
          disabledNotes.push('Module Rapports indisponible.');
        }
        continue;
      }
      if (typeof window.setThinkingPhase === 'function' && actItem) {
        var stepMap = {
          gws_gmail:    ['Consultation Gmail...', 'Récupération des e-mails...'],
          astral_mail:  ['Astral Mail...', 'Connexion au service Astral Hub...'],
          gws_calendar: ['Consultation Agenda...', 'Lecture de vos événements...'],
          gdrive_query: ['Recherche Google Drive...', 'Exploration de vos fichiers...'],
          gdrive_send:  ['Partage Drive → Mail...', 'Recherche du fichier et préparation du mail...'],
          eva_contact:  ['Carnet de contacts...', 'Mise à jour de vos contacts...'],
          github_query: ['Consultation GitHub...', 'Interrogation des dépôts...'],
          mcp_call:     ['Outil connecté...', 'Appel au serveur MCP...'],
          codemod_call: ['Outil connecté...', 'Exécution du connecteur...']
        };
        var stepInfo = stepMap[actItem.type] || ['Connecteur...', 'Récupération des données...'];
        window.setThinkingPhase(_icons.search || '', stepInfo[0], stepInfo[1]);
      }
      var res = await window.EVAConnectors.runActionStructured(actItem);
      if (!res) continue;
      if (res.pendingConfirmation && res.cardConfig) {
        window._evaPendingConfirmCards.push(res.cardConfig);
        continue;
      }
      if (res.disabled && res.note) disabledNotes.push(res.note);
      else if (res.needsAuth) authNotes.push(res.service || 'Google Workspace');
      else {
        if (res.cardBlock) cardBlocks.push(res.cardBlock);
        if (res.data) dataForLlm.push({ kind: res.kind || actItem.type, data: res.data });
      }
    } catch(e) {
      disabledNotes.push('Erreur connecteur (' + (actions[i].type || '') + ') : ' + (e.message || e));
    }
  }

  /* Chaînage automatique : Agenda -> Mail prêt à confirmer si l'utilisateur demandait d'envoyer son prochain événement */
  if (_needsChainedMailAfterCal) {
    var calData = null;
    for (var di = 0; di < dataForLlm.length; di++) {
      if (dataForLlm[di] && dataForLlm[di].kind === 'agenda') { calData = dataForLlm[di].data; break; }
    }
    var pickedEv = (calData && Array.isArray(calData.events) && calData.events[0]) || (calData && calData.nextUpcomingEvent) || null;
    if (pickedEv) {
      var addrInPrompt = uTxt.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      var nameInPrompt = uTxt.match(/(?:^|\s)(?:à|a|pour)\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9'_-]{1,38})(?=$|[\s,.!?])/i);
      var recipientHint = (addrInPrompt && addrInPrompt[0]) || (nameInPrompt && nameInPrompt[1]) || '';
      if (!recipientHint && /\bcopine|compagne|ch[eé]rie\b/i.test(uTxt) && window.EVAConnectors && typeof window.EVAConnectors.getContacts === 'function') {
        var cts = window.EVAConnectors.getContacts() || [];
        var gf = cts.find(function(c) { return /copine|compagne|ch[eé]rie|conjointe|femme/i.test(String(c.notes || '') + ' ' + String(c.name || '')); });
        if (gf) recipientHint = gf.email || gf.name;
      }
      var mailPrep = await window.EVAConnectors.runActionStructured({
        type: 'gws_gmail',
        op: 'send',
        to: recipientHint,
        subject: 'Mon prochain rendez-vous : ' + (pickedEv.title || 'Agenda'),
        body: 'Coucou,\n\nPour info, mon prochain événement prévu est :\n• ' + (pickedEv.title || 'Rendez-vous') + (pickedEv.when ? (' (' + pickedEv.when + ')') : '') + (pickedEv.location ? ('\n• Lieu : ' + pickedEv.location) : '') + '\n\nBisous'
      });
      if (mailPrep && mailPrep.pendingConfirmation && mailPrep.cardConfig) {
        window._evaPendingConfirmCards.push(mailPrep.cardConfig);
      }
    }
  }

  var out = _rawOut.replace(/\s+(?:via|avec|gr[âa]ce [àa])\s+\*{0,2}(?:Pollinations(?:\s+Flux|\s+Turbo)?|AI\s*Horde|Imagen\s*[34]?|FLUX\.1(?:-schnell)?)\*{0,2}/gi, '');
  var hollowPromise = /(je vais|un instant|je consulte|je regarde|laisse-moi|patienter|v[ée]rifier)/i.test(out);

  if (dataForLlm.length && (hollowPromise || out.trim().length < 25) && window.EVAChatHandler && typeof window.EVAChatHandler.sendMessage === 'function') {
    try {
      if (typeof window.setThinkingPhase === 'function') {
        window.setThinkingPhase(_icons.pen || '', 'Synthèse...', 'Mise en forme de vos résultats...');
      }
      var synthPrompt = 'Question de l\'utilisateur : "' + uTxt + '"\n\nDonnées réelles récupérées :\n' + JSON.stringify(dataForLlm).slice(0, 4500);
      var synthRes = await window.EVAChatHandler.sendMessage(synthPrompt, {
        systemPrompt: 'Tu es E.V.A. Résume en français de manière directe, concise et chaleureuse les données RÉELLES ci-dessous (ne dis jamais "je vais consulter", ne génère aucune balise [ACTION:...]). Les détails complets s\'affichent juste en dessous dans une carte interactive.',
        skipHistory: true,
        skipDelay: true
      });
      if (synthRes && synthRes.success) {
        if (synthRes.thinking && typeof window.setRealThinking === 'function') {
          var _effMapFg = { low: 'Faible', medium: 'Moyen', high: 'Élevé' };
          window.setRealThinking(synthRes.thinking, synthRes.reasoningEffortUsed ? _effMapFg[synthRes.reasoningEffortUsed] : '', true);
        }
        if (synthRes.content && synthRes.content.trim()) {
          out = synthRes.content.replace(/\[ACTION:[\s\S]*?\]/g, '').trim();
        }
      }
    } catch(_) {}
  } else if ((disabledNotes.length || authNotes.length || window._evaPendingConfirmCards.length) && hollowPromise) {
    out = '';
  }

  /* Filet déterministe si le LLM n'a pas synthétisé (ex. surcharge Gemini) mais que les données réelles sont bien là */
  if (dataForLlm.length && (/(je vais|un instant|je consulte|je regarde|laisse-moi|patienter|v[ée]rifier)/i.test(out) || !out.trim())) {
    var fallbackLines = [];
    dataForLlm.forEach(function(entry) {
      var d = entry && entry.data;
      if (!d) return;
      if (entry.kind === 'mail') {
        var mails = d.emails || [];
        var accStr = d.account ? (' (' + d.account + ')') : '';
        fallbackLines.push(mails.length
          ? ('Voici les **' + mails.length + '** derniers e-mails récupérés' + accStr + ' :')
          : ('Aucun e-mail récent trouvé' + accStr + '.'));
      } else if (entry.kind === 'agenda') {
        var evs = d.events || [];
        var winTxt = d.windowDays ? (' dans les **' + d.windowDays + ' prochains jours**') : ' pour cette période';
        var hintTxt = (!evs.length && d.nextUpcomingEvent)
          ? (' Prochain événement trouvé : **' + d.nextUpcomingEvent.title + '** (' + d.nextUpcomingEvent.when + '). Dites « sur 1 mois » pour élargir la recherche.')
          : '';
        fallbackLines.push(evs.length
          ? ('Voici vos **' + evs.length + '** prochains événements' + winTxt + (d.account ? (' (' + d.account + ')') : '') + ' :')
          : ('Aucun événement prévu' + winTxt + (d.account ? (' (' + d.account + ')') : '') + '.' + hintTxt));
      } else if (entry.kind === 'drive') {
        var fs = d.files || [];
        fallbackLines.push(fs.length
          ? ('Voici **' + fs.length + '** fichier(s) Google Drive trouvé(s)' + (d.account ? (' (' + d.account + ')') : '') + ' :')
          : 'Aucun fichier Google Drive trouvé.');
      } else if (entry.kind === 'contact') {
        if (d.op === 'upsert' && d.contact) {
          fallbackLines.push('Contact enregistré dans votre profil : **' + d.contact.name + '** (' + d.contact.email + ').');
        } else if (d.op === 'delete') {
          fallbackLines.push(d.note || 'Contact mis à jour.');
        } else {
          var cts = d.contacts || [];
          fallbackLines.push(cts.length
            ? ('Vos contacts enregistrés (' + cts.length + ') : ' + cts.map(function(c) { return '**' + c.name + '** (' + c.email + ')'; }).join(', ') + '.')
            : 'Aucun contact enregistré pour le moment. Vous pouvez en ajouter dans **Mails → Contacts**.');
        }
      }
    });
    if (fallbackLines.length) out = fallbackLines.join('\n');
  }

  // Supprimer la duplication texte + carte Mail quand une carte d'envoi interactive est prête
  var mailCard = window._evaPendingConfirmCards.find(function(c) {
    return c && (c.service === 'gmail' || c.service === 'astral_mail') && c.cardKind === 'mail_send';
  });
  if (mailCard) {
    var hasMailTo = !!(mailCard.to && String(mailCard.to).trim());
    if (hasMailTo) {
      out = 'Voici le brouillon prêt à vérifier et envoyer :';
    } else if (mailCard.driveFile && mailCard.driveFile.name) {
      out = 'J\'ai retrouvé **' + mailCard.driveFile.name + '** sur ton Google Drive et préparé le brouillon ci-dessous. À quelle adresse e-mail souhaites-tu l\'envoyer ?';
    } else if (mailCard.driveRequestedFile) {
      out = 'J\'ai préparé le brouillon ci-dessous, mais **' + mailCard.driveRequestedFile + '** est introuvable sur ton Google Drive (s\'il est sur ton appareil, tu peux le joindre ou coller un lien). À quelle adresse souhaites-tu l\'envoyer ?';
    } else {
      out = 'J\'ai préparé le brouillon ci-dessous. À quelle adresse e-mail souhaites-tu l\'envoyer ?';
    }
  } else if (window._evaPendingConfirmCards.length && !out.trim()) {
    out = 'Voici l\'action préparée pour confirmation juste ci-dessous :';
  }
  if (disabledNotes.length) {
    out = (out ? out + '\n\n' : '') + '⚠️ ' + disabledNotes.join(' ');
  }
  if (authNotes.length) {
    out = (out ? out + '\n\n' : '') + 'Connectez **Google Workspace** dans **Paramètres → Connecteurs** (ou depuis les onglets Agenda / Mails / Drive) pour utiliser ' + authNotes.join(', ') + '.';
  }
  if (cardBlocks.length) {
    /* Éviter qu'un bloc ```eva-* ou un ``` non fermé du LLM ne casse le JSON de la vraie carte */
    out = out.replace(/```eva-(?:agenda|mail|drive)\s*\n[\s\S]*?(?:```|$)/gi, '').trim();
    var fenceMatches = out.match(/```/g);
    if (fenceMatches && fenceMatches.length % 2 === 1) {
      out += '\n```';
    }
    out = (out ? out + '\n\n' : '') + cardBlocks.join('\n\n');
  }
  return out.trim() || _rawOut || cleanContent;
};

async function executeEvaAction(action) {
  /* CW_UNIFIED_V2 */
  if (action && action.type === 'agentic_task') {
    if (!window.CWBus) throw new Error('CW_BUS_REQUIRED');
    var taskId = await window.CWBus.submit('agentic_task', { prompt: action.prompt || '' }, { deviceId: action.deviceId });
    window.appendCloudWorksTracker(taskId, action.prompt || 'Tache PC');
    return;
  }

  if (!action || !action.type || !S.user) return;
  var uid = S.user.uid;
  try {
    if (action.type === 'agentic_task') {
      try {
        var onlineDevice = action.deviceId || window._cwDeviceId || (typeof localStorage !== 'undefined' ? localStorage.getItem('cw_device_id') : null) || null;
        if (!onlineDevice || onlineDevice === 'PC-principal' || onlineDevice === 'PC-inconnu') {
          var snap = await window.db.collection('cloudworks').doc(uid).collection('devices').get();
          snap.forEach(function(d) {
            var data = d.data();
            if (data.online) onlineDevice = d.id;
          });
          if (!onlineDevice && !snap.empty) {
            onlineDevice = snap.docs[0].id;
          }
        }
        if (onlineDevice) {
          if(window.setEvaStatus) window.setEvaStatus('🚀 MISSION AGENTIQUE...', 'action');
          var cmdRef = await window.db.collection('cloudworks').doc(uid).collection('commands').add({
            deviceId: onlineDevice,
            type: 'agentic_task',
            payload: {
              prompt: action.prompt || "Trouve un moyen de le faire.",
              command: action.command || null
            },
            status: 'pending',
            createdAt: typeof window.timestamp === 'function' ? window.timestamp() : new Date()
          });
          if (window.appendCloudWorksTracker) window.appendCloudWorksTracker(cmdRef.id, action.prompt || "Trouve un moyen de le faire.");
          if (window.toast) window.toast('Agent Local : Tâche envoyée avec succès au PC !', 'success');
        } else {
          if (window.toast) window.toast('Action échouée : Le PC Agent est déconnecté.', 'error');
        }
      } catch(e) { console.error('Erreur agentic_task:', e); }
        } else if (action.type === 'note') {
      setEvaStatus('📝 CRÉATION NOTE...', 'action');
      var nTitle = action.title || 'Note d\'EVA';
      var nBody = action.body || action.content || '';
      var nTag = action.tag || '';
      await db.collection('users').doc(uid).collection('notes').add({
        title: nTitle,
        body: nBody,
        tag: nTag,
        createdAt: window.timestamp(),
        updatedAt: window.timestamp()
      });
      if (!Array.isArray(window._evaPendingActionCards)) window._evaPendingActionCards = [];
      window._evaPendingActionCards.push({
        id: 'note_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        type: 'info_card',
        service: 'notes',
        badge: '📝 Note créée',
        badgeCls: 'agent-notes',
        summary: nTitle,
        details: nBody.slice(0, 400),
        status: 'sent',
        statusMsg: 'Enregistrée dans Notes ✓',
        createdAt: Date.now()
      });
      toast('📝 Note créée par EVA : ' + nTitle, 'success');
      setEvaStatus('📝 NOTE CRÉÉE !', 'action');
      setTimeout(function(){ setEvaStatus(null); }, 3000);

    } else if (action.type === 'event') {
      setEvaStatus('📅 AGENDA...', 'action');
      var evTitle = action.title || 'Événement EVA';
      var evDate = action.date || (window.evaLocalDateStr ? window.evaLocalDateStr() : (new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0') + '-' + String(new Date().getDate()).padStart(2, '0')));
      var evTime = action.time || '';
      var evDesc = action.description || '';
      await db.collection('users').doc(uid).collection('events').add({
        title: evTitle,
        date: evDate,
        time: evTime,
        description: evDesc,
        createdAt: window.timestamp()
      });
      if (!Array.isArray(window._evaPendingActionCards)) window._evaPendingActionCards = [];
      window._evaPendingActionCards.push({
        id: 'evt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        type: 'info_card',
        service: 'calendar',
        badge: '📅 Agenda E.V.A',
        badgeCls: 'agent-cal',
        summary: evTitle,
        details: evDate + (evTime ? (' à ' + evTime) : '') + (evDesc ? ('\n' + evDesc.slice(0, 300)) : ''),
        status: 'sent',
        statusMsg: 'Ajouté à l\'Agenda ✓',
        createdAt: Date.now()
      });
      toast('📅 Événement ajouté par EVA : ' + evTitle, 'success');
      setEvaStatus('📅 ÉVÉNEMENT AJOUTÉ !', 'action');
      setTimeout(function(){ setEvaStatus(null); }, 3000);

    } else if ((action.type === 'generate_image' || action.type === 'generate_audio' || action.type === 'generate_video' || action.type === 'generate_media') && window.EVAProviders && window.EVAProviders.EVAMedia) {
      var mPrompt = action.prompt || action.text || '';
      if (!mPrompt) return;
      var evaMed2 = window.EVAProviders.EVAMedia;
      var kind2 = action.type === 'generate_video' ? 'video' : (action.type === 'generate_audio' ? 'audio' : (/vid[eé]o/i.test(action.mediaType || '') ? 'video' : (/audio|musique/i.test(action.mediaType || '') ? 'audio' : 'image')));
      var ok2 = kind2 === 'video' ? evaMed2.isVideoEnabled(S.config) : (kind2 === 'audio' ? evaMed2.isAudioEnabled(S.config) : evaMed2.isImageEnabled(S.config));
      if (!ok2) {
        toast('Génération média désactivée — activez-la dans Paramètres → IA', 'info');
        return;
      }
      setEvaStatus('GÉNÉRATION MÉDIA...', 'action');
      var mRes = kind2 === 'video'
        ? await evaMed2.generateVideo(mPrompt, S.config)
        : (kind2 === 'audio' ? await evaMed2.generateAudio(mPrompt, S.config) : await evaMed2.generateImage(mPrompt, S.config));
      if (mRes && mRes.success && mRes.url) {
        var bList = document.querySelectorAll('.message.eva .msg-bubble');
        var lb = bList[bList.length - 1];
        if (lb) {
          if (mRes.type === 'video') {
            lb.innerHTML += '<div class="eva-media-card"><video controls playsinline src="' + mRes.url + '" style="width:100%;max-width:420px;border-radius:10px;display:block;"></video></div>';
          } else if (mRes.type === 'audio') {
            lb.innerHTML += '<div class="eva-media-card eva-media-card-audio"><audio controls preload="metadata" src="' + mRes.url + '"></audio><a href="' + mRes.url + '" download="eva-audio.mp3" class="eva-media-save-btn" title="Télécharger l\'audio"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></a></div>';
          } else {
            lb.innerHTML += '<div class="eva-media-card"><img src="' + mRes.url + '" alt="Illustration" class="eva-media-img" onclick="if(window.openDocumentViewer)openDocumentViewer({name:\'illustration.jpg\',ext:\'png\',url:this.src})"><a href="' + mRes.url + '" download="eva-illustration.jpg" class="eva-media-save-btn" title="Enregistrer"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></a></div>';
          }
        }
      }
      setTimeout(function(){ setEvaStatus(null); }, 2500);

    } else if (action.type === 'send_report' && typeof window.submitEvaAutoReport === 'function') {
      await window.submitEvaAutoReport({
        reportType: action.reportType || action.category || 'bug-general',
        priority: action.priority || 'high',
        description: action.description || action.summary || 'Signalement automatique E.V.A',
        includeExcerpt: action.includeExcerpt !== false,
        source: 'eva-chat'
      });

    } else if (action.type === 'gws_calendar' && window.EVAConnectors) {
      await window.EVAConnectors.handleCalendarAction(action);

    } else if (action.type === 'gws_gmail' && window.EVAConnectors) {
      await window.EVAConnectors.handleGmailAction(action);

    } else if (action.type === 'astral_mail' && window.EVAConnectors && window.EVAConnectors.handleAstralMailAction) {
      await window.EVAConnectors.handleAstralMailAction(action);

    } else if (action.type === 'github_query' && window.EVAConnectors) {
      await window.EVAConnectors.handleGithubQuery(action);

    } else if ((action.type === 'mcp_call' || action.type === 'codemod_call' || action.type === 'gdrive_query' || action.type === 'slack_query') && window.EVAConnectors && window.EVAConnectors.handleConnectorAction) {
      await window.EVAConnectors.handleConnectorAction(action);

    } else if (action.type === 'live_code' && window.evaRenderLiveCodeCard) {
      window.evaRenderLiveCodeCard(action);

    } else if (action.type === 'pdf') {
      _evaGenerateHtmlPdf(action);

    } else if (action.type === 'excel') {
      _evaGenerateExcel(action);

    } else if (action.type === 'pptx') {
      _evaGeneratePptx(action);

    } else if (action.type === 'txt') {
      _evaGenerateTxt(action);

    } else if (action.type === 'csv') {
      _evaGenerateCsv(action);

    } else if (action.type === 'pdf_repair') {
      _evaGenerateRepairPdf(action);
    }
  } catch(e) {
    console.error('executeEvaAction error:', e);
    toast('Erreur lors de la création par EVA', 'error');
    setEvaStatus(null);
  }
}

/* ═══════════════════════════════════════════════════
   GÉNÉRATION DE FICHIERS — EVA File Tools
═══════════════════════════════════════════════════ */

/* ── Icônes SVG par type de fichier ── */
function _fileIconSvg(ext, sz) {
  sz = sz || 32;
  var colorMap = {pdf:'#ff6b6b',xlsx:'#51cf66',pptx:'#ff922b',txt:'#74c0fc',csv:'#69db7c',repair:'#f59e0b'};
  var c = colorMap[ext] || '#7b8bf5';
  var pathMap = {
    pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/>',
    xlsx: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
    pptx: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/><rect x="6" y="7" width="5" height="4" rx="1"/>',
    txt: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="12" y2="17"/>',
    csv: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><rect x="7" y="12" width="10" height="7" rx="1"/>',
    repair: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M10 12h4M10 16h2"/>'
  };
  var p = pathMap[ext] || pathMap.txt;
  return '<svg viewBox="0 0 24 24" width="'+sz+'" height="'+sz+'" fill="none" stroke="'+c+'" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;">'+p+'</svg>';
}

/* Crée une carte "en cours de génération" dans le chat, retourne la bulle */
function _evaGenCard(fileExt, filename) {
  var listId = window._evaFileTarget || 'messagesList';
  var list = document.getElementById(listId);
  if (!list) list = document.getElementById('messagesList');
  if (!list) return null;
  var isVision = listId === 'vrMessages' || listId === 'vaMessages';
  var div = document.createElement('div');
  var colorMap = {pdf:'#ff6b6b',xlsx:'#51cf66',pptx:'#ff922b',txt:'#74c0fc',csv:'#69db7c',repair:'#f59e0b'};
  var accentColor = colorMap[fileExt] || '#7b8bf5';
  if (isVision) {
    div.className = 'vision-msg assistant';
    div.innerHTML = '<div class="eva-file-card" style="background:rgba(123,139,245,0.04);border:1px solid rgba(123,139,245,0.18);border-radius:12px;padding:14px 16px;min-width:230px;max-width:390px;"></div>';
  } else {
    div.className = 'message eva';
    div.innerHTML =
      '<div class="msg-content" style="flex:1;min-width:0;">' +
        '<div class="msg-bubble eva-file-card" style="background:rgba(123,139,245,0.03);border:1px solid rgba(123,139,245,0.15);border-radius:14px;padding:16px 18px;max-width:400px;"></div>' +
        '<div class="msg-time" style="font-size:0.62em;color:var(--text-dim);margin-top:4px;padding-left:2px;">' + new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}) + '</div>' +
      '</div>';
  }
  list.appendChild(div);
  var bubble = div.querySelector('.eva-file-card');
  /* Affiche spinner "en cours" */
  bubble.innerHTML =
    '<div style="display:flex;align-items:center;gap:14px;">' +
      '<div style="width:42px;height:42px;border-radius:10px;background:rgba('+_hexToRgb(accentColor)+',0.1);border:1px solid rgba('+_hexToRgb(accentColor)+',0.2);display:flex;align-items:center;justify-content:center;flex-shrink:0;">' +
        _fileIconSvg(fileExt, 20) +
      '</div>' +
      '<div style="flex:1;min-width:0;">' +
        '<div style="font-size:0.8em;font-weight:600;color:var(--text);word-break:break-all;margin-bottom:5px;line-height:1.3;">' + filename + '</div>' +
        '<div style="display:flex;align-items:center;gap:8px;">' +
          '<div class="eva-file-spinner" style="width:11px;height:11px;border:2px solid rgba(123,139,245,0.15);border-top-color:#7b8bf5;border-radius:50%;animation:evaSpin 0.75s linear infinite;flex-shrink:0;"></div>' +
          '<span style="font-size:0.68em;color:rgba(123,139,245,0.7);letter-spacing:0.01em;">Génération en cours…</span>' +
        '</div>' +
      '</div>' +
    '</div>';
  if (!document.getElementById('evaSpinStyle')) {
    var st = document.createElement('style');
    st.id = 'evaSpinStyle';
    st.textContent = '@keyframes evaSpin{to{transform:rotate(360deg)}}';
    document.head.appendChild(st);
  }
  list.scrollTop = list.scrollHeight;
  return bubble;
}

function _hexToRgb(hex) {
  var r = parseInt(hex.slice(1,3),16), g = parseInt(hex.slice(3,5),16), b = parseInt(hex.slice(5,7),16);
  return r+','+g+','+b;
}

/* Met à jour la carte avec le bouton télécharger final */
function _evaCardReady(bubble, fileExt, filename, blobUrl) {
  if (!bubble) return;
  var extMap = {pdf:'PDF',xlsx:'Excel',pptx:'PowerPoint',txt:'Texte',csv:'CSV',repair:'PDF Diagnostic'};
  var ext = filename.split('.').pop().toLowerCase();
  var typeLabel = extMap[ext] || ext.toUpperCase();
  var colorMap = {pdf:'#ff6b6b',xlsx:'#51cf66',pptx:'#ff922b',txt:'#74c0fc',csv:'#69db7c',repair:'#f59e0b'};
  var fext = (typeof fileExt === 'string' && colorMap[fileExt]) ? fileExt : ext;
  var color = colorMap[fext] || '#7b8bf5';
  bubble.innerHTML =
    '<div style="display:flex;align-items:center;gap:14px;margin-bottom:14px;">' +
      '<div style="width:42px;height:42px;border-radius:10px;background:rgba('+_hexToRgb(color)+',0.1);border:1px solid rgba('+_hexToRgb(color)+',0.2);display:flex;align-items:center;justify-content:center;flex-shrink:0;">' +
        _fileIconSvg(fext, 20) +
      '</div>' +
      '<div style="flex:1;min-width:0;">' +
        '<div style="font-size:0.8em;font-weight:600;color:var(--text);word-break:break-all;line-height:1.3;">' + filename + '</div>' +
        '<div style="font-size:0.67em;color:rgba(255,255,255,0.35);margin-top:3px;display:flex;align-items:center;gap:5px;">' +
          '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="'+color+'" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' +
          'Fichier ' + typeLabel + ' généré' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<button onclick="window.openDocumentViewer({name: \''+esc(filename)+'\', ext: \''+ext+'\', url: \''+blobUrl+'\'})" style="display:flex;align-items:center;justify-content:center;gap:8px;background:'+color+';border:none;cursor:pointer;color:#0a0a0c;text-decoration:none;font-size:0.75em;font-weight:700;border-radius:8px;padding:9px 16px;letter-spacing:0.03em;transition:opacity .15s;width:100%;box-sizing:border-box;" onmouseover="this.style.opacity=\'0.85\'" onmouseout="this.style.opacity=\'1\'">' +
      '<svg viewBox="0 0 24 24" style="width:13px;height:13px;fill:none;stroke:#0a0a0c;stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0;"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>' +
      'Visualiser' +
    '</button>';
  var listId2 = window._evaFileTarget || 'messagesList';
  var list = document.getElementById(listId2) || document.getElementById('messagesList');
  if (list) list.scrollTop = list.scrollHeight;
}

/* Détecte le style de PDF à partir du nom de fichier / title / hint EVA */
function _detectPdfStyle(action) {
  var hint = (action.style || '').toLowerCase();
  if (hint) return hint;
  var name = ((action.title || '') + ' ' + (action.filename || '')).toLowerCase();
  if (/rapport|compte.rendu|bilan|cr\b|synthèse|synthese/.test(name)) return 'report';
  if (/cv|resum|curriculum/.test(name)) return 'pro';
  if (/factur|devis|invoice/.test(name)) return 'pro';
  if (/cours|tp|td|examen|these|mémoire|academique|academic/.test(name)) return 'academic';
  if (/contrat|accord|convention|légal|legal/.test(name)) return 'pro';
  if (/créatif|creatif|portfolio|brochure/.test(name)) return 'creative';
  return 'pro';
}

async function _evaGeneratePdf(action) {
  setEvaStatus('GÉNÉRATION PDF/SLIDES (MARP)...', 'action');
  var filename = action.filename || 'document.pdf';
  var card = _evaGenCard('pdf', filename);
  try {
    if (!window.html2pdf) {
      await _loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js', 'html2pdf');
    }
    if (!window.MarpBundle) {
      await _loadScript('./js/lib/marp.bundle.min.js', 'marp');
    }

    var content = action.content || '';
    content = content.replace(/^\s*```(html|pdf|markdown|marp)\s*/i, '').replace(/\s*```\s*$/i, '');

    if (!content.includes('marp: true')) {
      content = "---\nmarp: true\ntheme: default\npaginate: true\n---\n\n" + content;
    }
    
    const marp = new window.MarpBundle.Marp({ html: true });
    const { html, css } = marp.render(content);

    var fullHtml = `
      <style>
        ${css}
        section { page-break-after: always; box-shadow: none !important; margin: 0 !important; }
      </style>
      <div class="marpit" style="width: 100%; height: auto; min-width: 800px;">
        ${html}
      </div>
    `;

    var container = document.createElement('div');
    container.innerHTML = fullHtml;
    container.style.position = 'absolute';
    container.style.left = '-9999px';
    document.body.appendChild(container);
    
    if (action.type === 'marp_pptx' || action.type === 'pptx') {
      var standaloneHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${filename}</title><style>${css} body { margin: 0; padding: 0; display: flex; flex-direction: column; align-items: center; background: #333; } section { margin: 20px 0; box-shadow: 0 4px 10px rgba(0,0,0,0.5); }</style></head><body><div class="marpit">${html}</div></body></html>`;
      
      var blob = new Blob([standaloneHtml], { type: 'text/html' });
      var reader = new FileReader();
      reader.onloadend = function() {
        document.body.removeChild(container);
        var realFilename = filename.replace('.pptx', '.html');
        _evaCardReady(card, 'html', realFilename, reader.result);
        setEvaStatus('Prêt', 'idle');
      };
      reader.readAsDataURL(blob);
      return;
    }

    var opt = {
      margin:       0,
      filename:     filename,
      image:        { type: 'jpeg', quality: 0.98 },
      html2canvas:  { scale: 2, useCORS: true },
      jsPDF:        { unit: 'in', format: 'letter', orientation: 'landscape' }
    };

    html2pdf().set(opt).from(container).output('datauristring').then(function(pdfAsString) {
      document.body.removeChild(container);
      _evaCardReady(card, 'pdf', filename, pdfAsString);
      setEvaStatus('Prêt', 'idle');
    }).catch(function(err) {
      if(container.parentNode) document.body.removeChild(container);
      if (card) card.innerHTML = '<span style="color:#ff6b6b;font-size:0.75em;"> Erreur : ' + err.toString() + '</span>';
      setEvaStatus('Prêt', 'idle');
    });
  } catch (err) {
    if (card) card.innerHTML = '<span style="color:#ff6b6b;font-size:0.75em;"> Erreur : ' + err.toString() + '</span>';
    setEvaStatus('Prêt', 'idle');
  }
}


/* ── Téléchargement PDF via html2pdf.js (rendu identique au viewer) ── */
async function _downloadHtmlAsPdf(blobUrl, filename) {
  var meta = window._evaPdfMeta && window._evaPdfMeta[blobUrl];
  if (window.eva && window.eva.fs && window.eva.fs.saveDialog && window.eva.fs.createPdf && meta && meta.html) {
    try {
      var resDlg = await window.eva.fs.saveDialog({ defaultPath: filename || 'document.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }] });
      var outPath = resDlg && (resDlg.filePath || (typeof resDlg === 'string' ? resDlg : null));
      if (outPath) {
        await window.eva.fs.createPdf(outPath, meta.html, { landscape: meta.orientation === 'landscape' });
        if (typeof toast === 'function') toast('PDF enregistré : ' + filename, 'success');
        return;
      }
    } catch(ne) { console.warn('[Native PDF]', ne); }
  }
  if (typeof toast === 'function') toast('Génération du PDF en cours…', 'info');
  var pdfIframe;
  try {
    if (!window.html2pdf) {
      await _loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js', 'html2pdf');
    }
    /* Render the HTML at A4 width in a hidden iframe */
    pdfIframe = document.createElement('iframe');
    pdfIframe.setAttribute('data-eva-pdf', '1');
    pdfIframe.style.cssText = 'position:fixed;top:0;left:0;width:794px;height:1px;opacity:0.001;pointer-events:none;z-index:-99999;border:none;overflow:hidden;';
    document.body.appendChild(pdfIframe);
    pdfIframe.src = blobUrl;
    await new Promise(function(resolve) {
      pdfIframe.onload = function() { setTimeout(resolve, 700); };
    });
    var body = pdfIframe.contentDocument && pdfIframe.contentDocument.body;
    if (!body) throw new Error('iframe body inaccessible');
    /* Match viewer dimensions */
    pdfIframe.style.height = Math.max(body.scrollHeight, 1123) + 'px';
    await new Promise(function(r){ setTimeout(r, 200); });
    var opt = {
      margin: 0,
      filename: filename || 'document.pdf',
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: {
        scale: 2, useCORS: true, allowTaint: false,
        backgroundColor: '#ffffff', width: 794, windowWidth: 794,
        scrollX: 0, scrollY: -window.scrollY
      },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', 'h2', 'h3', 'h4'] }
    };
    await html2pdf().set(opt).from(body).save();
    if (typeof toast === 'function') toast('PDF téléchargé : ' + filename, 'success');
  } catch(e) {
    console.error('[EVA PDF Download]', e);
    /* Fallback: open in new tab + auto-print */
    var w = window.open(blobUrl, '_blank');
    if (w) { w.onload = function() { setTimeout(function(){ w.print(); }, 500); }; }
    if (typeof toast === 'function') toast("Astuce : dans la boîte d'impression, choisissez « Enregistrer en PDF »", 'info');
  } finally {
    if (pdfIframe && pdfIframe.parentNode) pdfIframe.parentNode.removeChild(pdfIframe);
  }
}

function _evaGenerateHtmlPdf(action) {
  setEvaStatus('GÉNÉRATION PDF…', 'action');
  var filename = action.filename || 'document.pdf';
  if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';
  var card = _evaGenCard('pdf', filename);
  try {
    var htmlContent = (action.content || '').replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/, '');
    if (!htmlContent.trim()) {
      if (card) card.innerHTML = '<span style="color:#ff6b6b;font-size:0.75em;">❌ Contenu HTML manquant</span>';
      setEvaStatus(null); return;
    }
    var orientation = (String(action.orientation || '').toLowerCase() === 'landscape' || String(action.orientation || '').toLowerCase() === 'paysage') ? 'landscape' : 'portrait';
    var themeKey = (action.theme || _detectPdfStyle(action) || 'moderne').toLowerCase();
    var th = _EVA_PDF_THEMES[themeKey] || _EVA_PDF_THEMES.moderne;

    // Réutiliser la dernière photo envoyée dans le chat si CV/badge ou placeholder présent
    var userImg = (window._lastAttachedImages && window._lastAttachedImages[0] && window._lastAttachedImages[0].data) || (window.S && window.S.images && window.S.images[0] && window.S.images[0].data) || null;
    if (userImg) {
      htmlContent = htmlContent.replace(/\[USER_PHOTO\]|\{\{PHOTO\}\}/gi, userImg);
      if (/cv|curriculum/i.test(filename + ' ' + (action.title || '')) && !htmlContent.includes('data:image/')) {
        htmlContent = htmlContent.replace(/<body([^>]*)>/i, '<body$1><img src="' + userImg + '" alt="Photo" style="float:right;width:96px;height:96px;object-fit:cover;border-radius:12px;border:2px solid ' + th.accent + ';margin:0 0 14px 18px;">');
      }
    }

    var pageW = orientation === 'landscape' ? '1123px' : '794px';
    var minH  = orientation === 'landscape' ? '794px'  : '1123px';
    if (!htmlContent.includes('__eva_a4__')) {
      var a4css = '<style id="__eva_a4__">' +
        'html{background:#232336;padding:28px 16px;margin:0;min-height:100vh;box-sizing:border-box;font-family:' + th.font + '}' +
        'body{background:' + (th.bg === '#0d0d14' ? '#0d0d14' : 'white') + '!important;color:' + (th.bodyTxt || '#1e293b') + ';max-width:' + pageW + ';margin:0 auto 32px!important;padding:42px 54px!important;box-shadow:0 12px 36px rgba(0,0,0,0.48);box-sizing:border-box;min-height:' + minH + ';font-size:13.5px;line-height:1.7;border-top:5px solid ' + th.accent + ';position:relative}' +
        'h1{color:' + th.accent + '}table{width:100%;border-collapse:collapse}th{background:' + th.accent + ';color:#fff;padding:8px}td{padding:8px;border:1px solid #cbd5e1}' +
        '@page{size:A4 ' + orientation + ';margin:16mm 18mm;@bottom-right{content:"Page " counter(page) " / " counter(pages);font-size:9pt;color:#64748b}}' +
        '@media print{html{background:white!important;padding:0!important}body{max-width:none!important;margin:0!important;box-shadow:none!important;min-height:auto!important}*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}h1,h2,h3,tr{break-inside:avoid}}' +
        '</style>';
      if (htmlContent.includes('</head>')) htmlContent = htmlContent.replace('</head>', a4css + '</head>');
      else if (htmlContent.includes('<body')) htmlContent = htmlContent.replace('<body', a4css + '<body');
      else htmlContent = '<!DOCTYPE html><html><head><meta charset="utf-8">' + a4css + '</head><body>' + htmlContent + '</body></html>';
    }

    var blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    window._evaPdfMeta = window._evaPdfMeta || {};
    window._evaPdfMeta[url] = { html: htmlContent, orientation: orientation, theme: themeKey, filename: filename };
    window._lastPdfUrl = url;
    _queueDocArtifact({ name: filename, ext: 'pdf', orientation: orientation, theme: themeKey, html: htmlContent });

    toast('PDF A4 prêt : ' + filename, 'success');
    setEvaStatus('PDF CRÉÉ', 'action');
    setTimeout(function() { setEvaStatus(null); }, 3000);
    _evaCardReady(card, 'pdf', filename, url);
  } catch(e) {
    console.error('[EVA PDF]', e);
    toast('Erreur génération PDF : ' + e.message, 'error');
    if (card) card.innerHTML = '<span style="color:#ff6b6b;font-size:0.75em;">❌ Erreur : ' + e.message + '</span>';
    setEvaStatus(null);
  }
}

function _evaGenerateExcel(action) {
  setEvaStatus('GÉNÉRATION EXCEL…', 'action');
  var filename = action.filename || 'eva_donnees.xlsx';
  var card = _evaGenCard('xlsx', filename);
  try {
    var XLSXLib = window.XLSX;
    if (!XLSXLib || !XLSXLib.utils) { toast('Librairie Excel non chargée', 'error'); setEvaStatus(null); return; }
    var wsData = [];
    if (action.headers && action.headers.length) wsData.push(action.headers.map(String));
    if (action.rows && action.rows.length) {
      action.rows.forEach(function(r){ wsData.push(Array.isArray(r) ? r.map(String) : [String(r)]); });
    } else if (action.csv) {
      action.csv.split('\n').forEach(function(l){ if(l.trim()) wsData.push(l.split(',')); });
    }
    if (!wsData.length) wsData.push(['Aucune donnée']);
    var ws = XLSXLib.utils.aoa_to_sheet(wsData);
    /* Auto-largeur des colonnes basée sur le contenu */
    var colWidths = [];
    wsData.forEach(function(row) {
      row.forEach(function(cell, ci) {
        var len = String(cell || '').length;
        if (!colWidths[ci] || colWidths[ci] < len) colWidths[ci] = len;
      });
    });
    ws['!cols'] = colWidths.map(function(w){ return { wch: Math.min(Math.max(w + 2, 8), 60) }; });
    var wb = XLSXLib.utils.book_new();
    XLSXLib.utils.book_append_sheet(wb, ws, (action.title || 'Données').slice(0,31));
    var wbout = XLSXLib.write(wb, {bookType:'xlsx', type:'array'});
    var blob = new Blob([new Uint8Array(wbout)], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    var url = URL.createObjectURL(blob);
    _queueDocArtifact({ name: filename, ext: 'xlsx', rows: wsData });
    toast('Excel prêt : ' + filename, 'success');
    setEvaStatus('EXCEL CRÉÉ', 'action');
    setTimeout(function(){ setEvaStatus(null); }, 3000);
    _evaCardReady(card, 'xlsx', filename, url);
  } catch(e) {
    console.error('[EVA Excel]', e);
    toast('Erreur génération Excel : ' + e.message, 'error');
    if (card) card.innerHTML = '<span style="color:#ff6b6b;font-size:0.75em;">❌ Erreur : ' + e.message + '</span>';
    setEvaStatus(null);
  }
}


/* ── Aperçu HTML des slides PPTX dans le viewer ── */
function _renderPptxPreview(slides, container) {
  container.style.cssText = 'background:#1a1a2e;padding:20px;overflow-y:auto;';
  slides.forEach(function(s, i) {
    var card = document.createElement('div');
    card.style.cssText = 'background:#0d0d1a;border:1px solid #1e3a5f;border-radius:12px;padding:20px 26px;margin-bottom:18px;position:relative;border-left:4px solid #00d4ff;';
    var num = document.createElement('div');
    num.style.cssText = 'position:absolute;top:12px;right:16px;font-size:10px;color:#445577;font-family:monospace;';
    num.textContent = (i+1)+'/'+slides.length;
    var title = document.createElement('div');
    title.style.cssText = 'font-size:1.1em;font-weight:700;color:#00d4ff;margin-bottom:10px;line-height:1.3;';
    title.textContent = s.title || '';
    card.appendChild(num);
    card.appendChild(title);
    if (s.subtitle) {
      var sub = document.createElement('div');
      sub.style.cssText = 'font-size:0.82em;color:#9999cc;font-style:italic;margin-bottom:8px;';
      sub.textContent = s.subtitle;
      card.appendChild(sub);
    }
    if (s.points && s.points.length) {
      s.points.forEach(function(p) {
        var li = document.createElement('div');
        li.style.cssText = 'display:flex;align-items:flex-start;gap:8px;margin-bottom:5px;';
        li.innerHTML = '<span style="color:#00d4ff;margin-top:3px;flex-shrink:0;">›</span><span style="color:#dde0f5;font-size:0.88em;line-height:1.5;">'+_escHtml(p)+'</span>';
        card.appendChild(li);
      });
    } else if (s.content) {
      var ct = document.createElement('div');
      ct.style.cssText = 'color:#dde0f5;font-size:0.88em;line-height:1.6;white-space:pre-wrap;';
      ct.textContent = s.content;
      card.appendChild(ct);
    }
    container.appendChild(card);
  });
}
function _escHtml(s) {
  return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

async function _evaGeneratePptx(action) {
  setEvaStatus('GÉNÉRATION POWERPOINT…', 'action');
  var filename = action.filename || 'presentation.pptx';
  if (!filename.toLowerCase().endsWith('.pptx')) filename += '.pptx';
  var card = _evaGenCard('pptx', filename);
  try {
    if (typeof PptxGenJS === 'undefined') {
      await _loadScript('./js/lib/pptxgen.bundle.js', 'PptxGenJS');
    }
    var pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_16x9';
    pptx.author = 'EVA Assistant';
    pptx.title = action.title || filename.replace('.pptx','');

    var slides = action.slides || [];
    if (!slides.length) slides = [{title: action.title || 'Présentation', points: []}];

    slides.forEach(function(s, idx) {
      var slide = pptx.addSlide();

      /* Fond sombre EVA */
      var _ptKey = (action.theme && _EVA_PPTX_THEMES[action.theme]) ? action.theme : 'midnight-cyber';
      var _pt = _EVA_PPTX_THEMES[_ptKey] || _EVA_PPTX_THEMES['midnight-cyber'];
      slide.addShape(pptx.ShapeType.rect, { x:0, y:0, w:'100%', h:'100%', fill:{color:_pt.bg} });
      /* Barre d'accent cyan */
      slide.addShape(pptx.ShapeType.rect, { x:0, y:0, w:0.07, h:'100%', fill:{color:'00d4ff'} });
      /* Ligne séparatrice sous le titre */
      slide.addShape(pptx.ShapeType.rect, { x:0.3, y:1.3, w:9.2, h:0.025, fill:{color:'1e3a5f'} });

      /* Titre */
      if (s.title) {
        slide.addText(s.title, {
          x:0.3, y:0.2, w:9.2, h:1.0,
          fontSize: idx===0 ? 34 : 26, bold:true,
          color:'00d4ff', fontFace:'Calibri Light', valign:'middle'
        });
      }

      /* Contenu / bullet points */
      var yContent = 1.45, hContent = 3.15;
      if (s.subtitle) {
        slide.addText(s.subtitle, {
          x:0.3, y:1.4, w:9.2, h:0.5,
          fontSize:16, color:'9999cc', italic:true, fontFace:'Calibri'
        });
        yContent = 2.0; hContent = 2.6;
      }

      if (s.points && s.points.length) {
        var lines = s.points.map(function(p) {
          return {
            text: p,
            options: {
              bullet: {indent:15, color:'00d4ff'},
              paraSpaceAfter: 7,
              color: 'dde0f5',
              fontSize: 17,
              fontFace: 'Calibri'
            }
          };
        });
        slide.addText(lines, { x:0.3, y:yContent, w:9.2, h:hContent, valign:'top' });
      } else if (s.content) {
        slide.addText(s.content, {
          x:0.3, y:yContent, w:9.2, h:hContent,
          fontSize:17, color:'dde0f5', fontFace:'Calibri', valign:'top', wrap:true
        });
      }

      /* Numéro de slide */
      slide.addText(String(idx+1)+'/'+slides.length, {
        x:8.8, y:4.82, w:0.7, h:0.22,
        fontSize:9, color:'445577', align:'right'
      });
    });

    /* Store slides for viewer preview */
    if (!window._evaSlidesCache) window._evaSlidesCache = {};
    pptx.write({outputType:'blob'}).then(function(blob) {
      var url = URL.createObjectURL(blob);
      var _pTheme = (action.theme && _EVA_PPTX_THEMES[action.theme]) ? action.theme : 'midnight-cyber';
      if (window._evaSlidesCache) window._evaSlidesCache[url] = { slides: slides, theme: _pTheme };
      _queueDocArtifact({ name: filename, ext: 'pptx', slides: slides, theme: _pTheme });
      toast('PowerPoint prêt : '+filename, 'success');
      setEvaStatus('PPTX CRÉÉ', 'action');
      setTimeout(function(){ setEvaStatus(null); }, 3000);
      _evaCardReady(card, 'pptx', filename, url);
    }).catch(function(err) {
      console.error('[EVA PPTX]', err);
      if (card) card.innerHTML = '<span style="color:#ff6b6b;font-size:0.75em;">❌ Erreur PPTX : '+err.message+'</span>';
      setEvaStatus(null);
    });
  } catch(e) {
    console.error('[EVA PPTX]', e);
    toast('Erreur génération PowerPoint : '+e.message, 'error');
    if (card) card.innerHTML = '<span style="color:#ff6b6b;font-size:0.75em;">❌ Erreur : '+e.message+'</span>';
    setEvaStatus(null);
  }
}

function _evaGenerateTxt(action) {
  setEvaStatus('GÉNÉRATION TXT…', 'action');
  var filename = action.filename || 'eva_fichier.txt';
  var card = _evaGenCard('txt', filename);
  try {
    var content = (action.content || '').replace(/\\n/g, '\n');
    var blob = new Blob([content], {type:'text/plain;charset=utf-8'});
    var url = URL.createObjectURL(blob);
    _queueDocArtifact({ name: filename, ext: 'txt', text: content });
    toast('Fichier texte prêt : ' + filename, 'success');
    setEvaStatus('TXT CRÉÉ', 'action');
    setTimeout(function(){ setEvaStatus(null); }, 3000);
    _evaCardReady(card, 'txt', filename, url);
  } catch(e) {
    console.error('[EVA TXT]', e);
    toast('Erreur génération TXT : ' + e.message, 'error');
    if (card) card.innerHTML = '<span style="color:#ff6b6b;font-size:0.75em;">❌ Erreur : ' + e.message + '</span>';
    setEvaStatus(null);
  }
}

function _evaGenerateCsv(action) {
  setEvaStatus('GÉNÉRATION CSV…', 'action');
  var filename = action.filename || 'eva_donnees.csv';
  var card = _evaGenCard('csv', filename);
  try {
    var rows = [];
    if (action.headers && action.headers.length) rows.push(action.headers);
    if (action.rows && action.rows.length) action.rows.forEach(function(r){ rows.push(r); });
    var csv = rows.map(function(row){
      return row.map(function(cell){
        var s = String(cell==null?'':cell);
        if(s.includes(',')||s.includes('"')||s.includes('\n')) s='"'+s.replace(/"/g,'""')+'"';
        return s;
      }).join(',');
    }).join('\n');
    var blob = new Blob(['\uFEFF'+csv], {type:'text/csv;charset=utf-8'});
    var url = URL.createObjectURL(blob);
    _queueDocArtifact({ name: filename, ext: 'csv', text: csvText || (action.csv || '') });
    toast('CSV prêt : ' + filename, 'success');
    setEvaStatus('CSV CRÉÉ', 'action');
    setTimeout(function(){ setEvaStatus(null); }, 3000);
    _evaCardReady(card, 'csv', filename, url);
  } catch(e) {
    console.error('[EVA CSV]', e);
    toast('Erreur génération CSV : ' + e.message, 'error');
    if (card) card.innerHTML = '<span style="color:#ff6b6b;font-size:0.75em;">❌ Erreur : ' + e.message + '</span>';
    setEvaStatus(null);
  }
}

/* ═══════════════════════════════════════════════════
   GÉNÉRATION PDF RÉPARATION — ASTRAL TECHNOLOGIE
   Design professionnel v2 — grille, signatures, analyse EVA
═══════════════════════════════════════════════════ */
async function _evaGenerateRepairPdf(action) {
  setEvaStatus('GÉNÉRATION COMPTE-RENDU…', 'action');
  var filename = action.filename || ('compte_rendu_' + new Date().toISOString().slice(0,10) + '.pdf');
  var card = _evaGenCard('repair', filename);
  try {
    if (!window.jspdf || !window.jspdf.jsPDF) { toast('Librairie PDF non chargée', 'error'); setEvaStatus(null); return; }
    var jsPDF = window.jspdf.jsPDF;

    /* ── Plafonnement des champs longs pour éviter le blocage JS ── */
    var CAP = 3000;
    function _capField(val) { return val && val.length > CAP ? val.slice(0, CAP) + '\n[…contenu tronqué]' : val; }

    /* Auto-fill technicien depuis profil */
    var techName = action.technician || (S.profile && (S.profile.displayName || S.profile.nickname)) || 'Non renseigné';
    var techRole = action.technician_role || (S.profile && S.profile.devKeyLabel) || (S.profile && S.profile.role) || 'Technicien';
    var clientName = action.client || 'Non fourni';
    var equipName = action.equipment || 'Non fourni';
    var serialNum = action.serial || 'Non fourni';
    var status = (action.status || 'En cours').trim();
    var dateStr = action.date || new Date().toLocaleDateString('fr-FR', {day:'2-digit', month:'long', year:'numeric'});
    var refNum = 'EVA-VR-' + Date.now().toString().slice(-6);

    /* Plafonnement des champs contenu */
    action.diagnostics      = _capField(action.diagnostics);
    action.interventions    = _capField(action.interventions);
    action.recommendations  = _capField(action.recommendations);
    action.user_notes       = _capField(action.user_notes || action.notes);
    action.eva_analysis     = _capField(action.eva_analysis);

    /* Logo */
    var logoB64 = null;
    try {
      var logoResp = await fetch('/assets/images/astral-logo.png');
      if (logoResp.ok) {
        var logoBlob = await logoResp.blob();
        logoB64 = await new Promise(function(res) { var rd = new FileReader(); rd.onload = function() { res(rd.result); }; rd.readAsDataURL(logoBlob); });
      }
    } catch(le) {}

    /* Céder le fil principal avant la génération synchrone jsPDF */
    await new Promise(function(res) { setTimeout(res, 0); });

    var doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    var pageW = 210, pageH = 297, margin = 15, usable = pageW - margin * 2, colW = (usable - 8) / 2;

    /* ════ CONSTANTES COULEURS ════ */
    var CYAN   = [0, 180, 216];
    var COPPER = [175, 105, 35];
    var AMBER  = [202, 138, 4];
    var CONTENT_BOTTOM = pageH - margin - 18;

    /* ════ HEADER ════ */
    var HEADER_H = 66;
    doc.setFillColor(10, 13, 20);
    doc.rect(0, 0, pageW, HEADER_H, 'F');
    doc.setFillColor(COPPER[0], COPPER[1], COPPER[2]);
    doc.rect(0, HEADER_H - 3, pageW, 3, 'F');
    doc.setFillColor(CYAN[0], CYAN[1], CYAN[2]);
    doc.rect(0, 0, 5, HEADER_H, 'F');

    /* ════ LOGO ════ */
    if (logoB64) {
      try { doc.addImage(logoB64, 'PNG', 10, 8, 34, 34); } catch(ie) {}
    } else {
      doc.setFillColor(CYAN[0], CYAN[1], CYAN[2]);
      doc.roundedRect(10, 10, 32, 28, 3, 3, 'F');
      doc.setTextColor(10, 13, 20);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.text('EVA', 26, 27, { align: 'center' });
    }

    /* ════ TITRE ════ */
    doc.setTextColor(COPPER[0], COPPER[1], COPPER[2]);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(19);
    doc.text('ASTRAL TECHNOLOGIE', 50, 22);
    doc.setTextColor(CYAN[0], CYAN[1], CYAN[2]);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text('COMPTE-RENDU DE RÉPARATION INFORMATIQUE', 50, 31);
    doc.setTextColor(105, 130, 155);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text('Réf. ' + refNum + '   ·   ' + dateStr, 50, 40);
    doc.text('Technicien : ' + techName + '   ·   ' + techRole, 50, 47);

    /* ════ BADGE STATUT ════ */
    var statusColMap = { 'Résolu': [22, 163, 74], 'En cours': [202, 138, 4], 'À surveiller': [234, 88, 12], 'Non résolu': [220, 38, 38] };
    var sc = statusColMap[status] || [100, 100, 120];
    doc.setFillColor(sc[0], sc[1], sc[2]);
    doc.roundedRect(pageW - margin - 45, 11, 45, 12, 2.5, 2.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(status.toUpperCase(), pageW - margin - 22.5, 18.5, { align: 'center' });

    /* ════ GRILLE INFO 2×3 ════ */
    var y = HEADER_H + 6;
    var CELL_H = 22, CELL_GAP = 4, CELL_PAD = 4;
    var cells = [
      { label: 'CLIENT', value: clientName, ac: CYAN },
      { label: 'TECHNICIEN', value: techName + '\n' + techRole, ac: COPPER },
      { label: 'ÉQUIPEMENT', value: equipName, ac: CYAN },
      { label: 'N° DE SÉRIE', value: serialNum, ac: CYAN },
      { label: 'DATE', value: dateStr, ac: CYAN },
      { label: 'STATUT', value: status, ac: sc }
    ];
    for (var ci = 0; ci < cells.length; ci++) {
      var cell = cells[ci];
      var cx = (ci % 2 === 0) ? margin : margin + colW + CELL_GAP;
      var cy2 = y + Math.floor(ci / 2) * (CELL_H + 3);
      /* Fond cellule */
      doc.setFillColor(240, 245, 252);
      doc.roundedRect(cx, cy2, colW, CELL_H, 2, 2, 'F');
      /* Barre top colorée */
      doc.setFillColor(cell.ac[0], cell.ac[1], cell.ac[2]);
      doc.rect(cx, cy2, colW, 2.5, 'F');
      /* Label */
      doc.setTextColor(100, 115, 140);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.text(cell.label, cx + CELL_PAD, cy2 + 8.5);
      /* Valeur */
      doc.setTextColor(cell.ac[0], cell.ac[1], cell.ac[2]);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      var valLines = doc.splitTextToSize(cell.value, colW - CELL_PAD * 2);
      valLines.forEach(function(vl, vi) {
        doc.text(vl, cx + CELL_PAD, cy2 + 15.5 + vi * 5.5);
      });
    }
    y = y + 3 * (CELL_H + 3) + 8;

    /* ════ HELPERS SECTIONS ════ */
    function chkPage(yy, needed) {
      if (yy + (needed || 20) > CONTENT_BOTTOM) { doc.addPage(); return margin; }
      return yy;
    }

    function sectionHdr(txt, accent, yy) {
      yy = chkPage(yy, 18);
      doc.setFillColor(12, 17, 28);
      doc.rect(margin, yy, usable, 12, 'F');
      doc.setFillColor(accent[0], accent[1], accent[2]);
      doc.rect(margin, yy, 4.5, 12, 'F');
      doc.setTextColor(accent[0], accent[1], accent[2]);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(txt.toUpperCase(), margin + 9, yy + 8.5);
      return yy + 16;
    }

    function bodyLines(txt, accent, yy) {
      if (!txt) return yy;
      var cleaned = txt.replace(/\\n/g, '\n').replace(/\n{3,}/g, '\n\n');
      var paras = cleaned.split('\n');
      paras.forEach(function(para) {
        if (!para.trim()) { yy += 2.5; return; }
        var isBullet = /^[-•·–*]\s/.test(para.trim());
        if (isBullet) {
          yy = chkPage(yy, 8);
          doc.setTextColor(accent[0], accent[1], accent[2]);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(13);
          doc.text('•', margin + 4, yy);
          doc.setTextColor(35, 48, 68);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(10.5);
          var bTxt = para.trim().replace(/^[-•·–*]\s*/, '');
          var bLines = doc.splitTextToSize(bTxt, usable - 15);
          bLines.forEach(function(l, li) {
            if (li > 0) yy = chkPage(yy, 7);
            doc.text(l, margin + 9, yy);
            yy += 6.5;
          });
        } else {
          doc.setTextColor(35, 48, 68);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(10.5);
          var pLines = doc.splitTextToSize(para, usable - 8);
          pLines.forEach(function(l) {
            yy = chkPage(yy, 7);
            doc.text(l, margin + 5, yy);
            yy += 6.5;
          });
        }
        yy += 1.5;
      });
      return yy + 4;
    }

    /* ════ SECTIONS CONTENU ════ */
    if (action.diagnostics) {
      y = sectionHdr('Diagnostic', CYAN, y);
      y = bodyLines(action.diagnostics, CYAN, y);
    }
    if (action.interventions) {
      y = sectionHdr('Interventions réalisées', CYAN, y);
      y = bodyLines(action.interventions, CYAN, y);
    }
    if (action.recommendations) {
      y = sectionHdr('Recommandations & Suivi', CYAN, y);
      y = bodyLines(action.recommendations, CYAN, y);
    }

    /* ════ NOTES UTILISATEUR ════ */
    var userNotes = action.user_notes || action.notes;
    var notesPlaceholders = ['[Notes fournies par l\'utilisateur]', '[Informations complémentaires, observations, points d\'attention]', 'Non fourni'];
    if (userNotes && notesPlaceholders.indexOf(userNotes) === -1) {
      y = chkPage(y, 25);
      doc.setFillColor(248, 247, 242);
      doc.rect(margin, y, usable, 12, 'F');
      doc.setFillColor(COPPER[0], COPPER[1], COPPER[2]);
      doc.rect(margin, y, 4.5, 12, 'F');
      doc.setTextColor(COPPER[0], COPPER[1], COPPER[2]);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text('NOTES UTILISATEUR', margin + 9, y + 8.5);
      y += 16;
      y = bodyLines(userNotes, COPPER, y);
    }

    /* ════ ANALYSE EVA ════ */
    var evaAnalysis = action.eva_analysis;
    var analysisPlaceholders = ['[Ton analyse personnelle approfondie]', '[Ton analyse personnelle : pistes non explorées, risques futurs, hypothèses alternatives, recherches complémentaires recommandées.]'];
    if (evaAnalysis && analysisPlaceholders.indexOf(evaAnalysis) === -1) {
      y = sectionHdr('Analyse EVA — Évaluation technique approfondie', AMBER, y);
      y = bodyLines(evaAnalysis, AMBER, y);
    }

    /* ════ ZONES DE SIGNATURE ════ */
    var sigH = 48, sigW = (usable - 10) / 2;
    if (y + sigH + 10 > CONTENT_BOTTOM) { doc.addPage(); y = margin; }
    else { y += 8; }
    /* Box CLIENT */
    var b1x = margin;
    doc.setFillColor(248, 250, 255);
    doc.rect(b1x, y, sigW, sigH, 'F');
    doc.setDrawColor(200, 215, 230);
    doc.setLineWidth(0.4);
    doc.rect(b1x, y, sigW, sigH, 'S');
    doc.setFillColor(CYAN[0], CYAN[1], CYAN[2]);
    doc.rect(b1x, y, sigW, 2.5, 'F');
    doc.setTextColor(CYAN[0], CYAN[1], CYAN[2]);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('SIGNATURE CLIENT', b1x + 4, y + 10);
    doc.setTextColor(70, 88, 115);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text('Nom :', b1x + 4, y + 22);
    doc.text('Date :', b1x + 4, y + 32);
    doc.setDrawColor(180, 200, 220);
    doc.setLineWidth(0.35);
    doc.line(b1x + 17, y + 22, b1x + sigW - 4, y + 22);
    doc.line(b1x + 18, y + 32, b1x + sigW - 4, y + 32);
    doc.setTextColor(200, 215, 230);
    doc.setFontSize(7);
    doc.setLineDashPattern([2, 2], 0);
    doc.line(b1x + 4, y + 44, b1x + sigW - 4, y + 44);
    doc.setLineDashPattern([], 0);
    doc.text('Signature', b1x + sigW / 2, y + 42, { align: 'center' });
    /* Box TECHNICIEN */
    var b2x = margin + sigW + 10;
    doc.setFillColor(248, 250, 255);
    doc.rect(b2x, y, sigW, sigH, 'F');
    doc.setDrawColor(200, 215, 230);
    doc.setLineWidth(0.4);
    doc.rect(b2x, y, sigW, sigH, 'S');
    doc.setFillColor(COPPER[0], COPPER[1], COPPER[2]);
    doc.rect(b2x, y, sigW, 2.5, 'F');
    doc.setTextColor(COPPER[0], COPPER[1], COPPER[2]);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('SIGNATURE TECHNICIEN', b2x + 4, y + 10);
    doc.setTextColor(70, 88, 115);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text('Nom :', b2x + 4, y + 22);
    doc.text('Date :', b2x + 4, y + 32);
    doc.setDrawColor(180, 200, 220);
    doc.setLineWidth(0.35);
    doc.line(b2x + 17, y + 22, b2x + sigW - 4, y + 22);
    doc.line(b2x + 18, y + 32, b2x + sigW - 4, y + 32);
    /* Pré-remplir nom technicien */
    doc.setTextColor(35, 50, 72);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(techName, b2x + 18, y + 22);
    doc.setTextColor(200, 215, 230);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setLineDashPattern([2, 2], 0);
    doc.line(b2x + 4, y + 44, b2x + sigW - 4, y + 44);
    doc.setLineDashPattern([], 0);
    doc.text('Signature', b2x + sigW / 2, y + 42, { align: 'center' });

    /* ════ FOOTER TOUTES PAGES ════ */
    var totalPg = doc.internal.getNumberOfPages();
    for (var pg = 1; pg <= totalPg; pg++) {
      doc.setPage(pg);
      doc.setFillColor(10, 13, 20);
      doc.rect(0, pageH - 14, pageW, 14, 'F');
      doc.setFillColor(COPPER[0], COPPER[1], COPPER[2]);
      doc.rect(0, pageH - 14, pageW, 1.5, 'F');
      doc.setTextColor(90, 112, 138);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.text('Astral Technologie  ·  Document confidentiel  ·  Généré par E.V.A Intelligence Artificielle', margin, pageH - 5.5);
      doc.setTextColor(CYAN[0], CYAN[1], CYAN[2]);
      doc.setFont('helvetica', 'bold');
      doc.text('Page ' + pg + ' / ' + totalPg, pageW - margin, pageH - 5.5, { align: 'right' });
    }

    var blob = doc.output('blob');
    var url = URL.createObjectURL(blob);
    toast('Compte-rendu prêt : ' + filename, 'success');
    setEvaStatus('RAPPORT CRÉÉ', 'action');
    setTimeout(function(){ setEvaStatus(null); }, 3000);
    _evaCardReady(card, 'repair', filename, url);
  } catch(e) {
    console.error('[EVA RepairPDF]', e);
    toast('Erreur génération compte-rendu : ' + e.message, 'error');
    if (card) card.innerHTML = '<span style="color:#ff6b6b;font-size:0.75em;">❌ Erreur : ' + e.message + '</span>';
    setEvaStatus(null);
  }
}

/* ═══════════════════════════════════════════════════
   DEV KEY ACTIVATION
═══════════════════════════════════════════════════ */

/* ═══ MULTI-THEME PDF & PPTX + PERSISTENCE D2 ═══ */
var _EVA_PDF_THEMES = {
  corporate:  { accent:'#0f4c81', bg:'#f8fafc', hdrBg:'#0f172a', hdrTxt:'#ffffff', font:'"Inter","Segoe UI",sans-serif' },
  moderne:    { accent:'#00a8cc', bg:'#ffffff', hdrBg:'linear-gradient(135deg,#0d0d14,#1a1a2e)', hdrTxt:'#eef2ff', font:'"Inter","Segoe UI",sans-serif' },
  noir:       { accent:'#8b5cf6', bg:'#0d0d14', hdrBg:'#13131f', hdrTxt:'#eef2ff', bodyTxt:'#e2e8f0', font:'"Inter","Segoe UI",sans-serif' },
  minimal:    { accent:'#111827', bg:'#ffffff', hdrBg:'#ffffff', hdrTxt:'#111827', font:'"Inter","Segoe UI",sans-serif' },
  academique: { accent:'#1e3a5f', bg:'#ffffff', hdrBg:'#1e3a5f', hdrTxt:'#ffffff', font:'Georgia,"Times New Roman",serif' }
};

var _EVA_PPTX_THEMES = {
  'midnight-cyber': { bg:'0d0d14', panel:'13131f', accent:'00d4ff', accent2:'8b5cf6', title:'eef2ff', text:'cbd5e1', muted:'64748b' },
  'executive-dark': { bg:'0f172a', panel:'1e293b', accent:'38bdf8', accent2:'f59e0b', title:'f8fafc', text:'cbd5e1', muted:'94a3b8' },
  'light-clean':    { bg:'f8fafc', panel:'ffffff', accent:'0284c7', accent2:'6366f1', title:'0f172a', text:'334155', muted:'64748b' },
  'emerald-tech':   { bg:'071412', panel:'0d211d', accent:'10b981', accent2:'00d4ff', title:'ecfdf5', text:'d1fae5', muted:'6ee7b7' }
};

function _queueDocArtifact(artifact) {
  if (!artifact) return;
  try {
    var jsonSize = JSON.stringify(artifact).length;
    if (jsonSize > 650000) {
      artifact = Object.assign({}, artifact);
      if (artifact.html && artifact.html.length > 150000) artifact.html = artifact.html.slice(0, 150000);
    }
  } catch(_) {}
  window._pendingDocArtifacts = window._pendingDocArtifacts || [];
  window._pendingDocArtifacts.push(artifact);
}

window.reconstructDocArtifact = function(art) {
  if (!art || !art.ext) return null;
  var ext = String(art.ext).toLowerCase();
  var url = '';
  if (ext === 'pdf' && art.html) {
    url = URL.createObjectURL(new Blob([art.html], { type: 'text/html;charset=utf-8' }));
  } else if (ext === 'html' && art.html) {
    url = URL.createObjectURL(new Blob([art.html], { type: 'text/html;charset=utf-8' }));
  } else if ((ext === 'txt' || ext === 'csv' || ext === 'js' || ext === 'py' || ext === 'json' || ext === 'md' || ext === 'css') && art.text != null) {
    url = URL.createObjectURL(new Blob([art.text], { type: 'text/plain;charset=utf-8' }));
  } else if (ext === 'xlsx' && art.rows && window.XLSX && window.XLSX.utils) {
    var ws = window.XLSX.utils.aoa_to_sheet(art.rows);
    var wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, 'Données');
    var wbout = window.XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    url = URL.createObjectURL(new Blob([new Uint8Array(wbout)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  } else if (ext === 'pptx' && art.slides) {
    url = 'pptx-cached://' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
    if (!window._evaSlidesCache) window._evaSlidesCache = {};
    window._evaSlidesCache[url] = { slides: art.slides, theme: art.theme || 'midnight-cyber' };
  }
  return { name: art.name || ('document.' + ext), ext: ext, url: url, text: art.text || '', docArtifact: art };
};
