/* EVA PC — CLOUDWORKS.JS — Version EXCLUSIVE Application Desktop — ne PAS copier sur le site web */
(function() {
'use strict';

var _cwUnsub = null;
var _cwResultUnsub = null;
var _cwDevicesUnsub = null;
var _bgDeviceUnsub = null;
var _llmPollInterval = null;
var _isDownloadingLLM = false;

var SVG_CLOUD = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/></svg>';
var SVG_CPU = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/><line x1="20" y1="9" x2="23" y2="9"/><line x1="20" y1="14" x2="23" y2="14"/><line x1="1" y1="9" x2="4" y2="9"/><line x1="1" y1="14" x2="4" y2="14"/></svg>';
var SVG_ZAP = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>';
var SVG_CAM = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>';
var SVG_MONITOR = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>';
var SVG_FOLDER = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>';
var SVG_LIST = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>';
var SVG_TERMINAL = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>';
var SVG_SHIELD = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toMs(v) {
  if (!v) return 0;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.toDate === 'function') return v.toDate().getTime();
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number') return v;
  return 0;
}

/* ══════════════════════════════════════════
   LISTENER DE FOND — peuple S.cwDevices
══════════════════════════════════════════ */
function _startBackgroundDeviceListener(uid) {
  if (_bgDeviceUnsub || !window.db || !uid) return;
  try {
    _bgDeviceUnsub = window.db.collection('cloudworks').doc(uid).collection('devices')
      .onSnapshot(function(snap) {
        var arr = [];
        snap.forEach(function(doc) {
          var d = Object.assign({ id: doc.id, deviceId: doc.id }, doc.data());
          var seenMs = toMs(d.lastSeen) || toMs(d.updatedAt);
          var online = d.online === true && seenMs > 0 && (Date.now() - seenMs) < 120000;
          arr.push(Object.assign({}, d, { online: online }));
        });
        if (window.S) window.S.cwDevices = arr;
        window._cwDevicesCache = arr;
      }, function(err) {
        console.warn('[CW PC] Listener fond erreur:', err);
      });
  } catch (e) {
    console.warn('[CW PC] Erreur listener fond:', e);
  }
}

(function _hookAuthForDeviceListener() {
  var attempt = 0;
  var check = setInterval(function() {
    attempt++;
    if (attempt > 120) { clearInterval(check); return; }
    if (window.S && window.S.user && window.S.user.uid && window.db) {
      clearInterval(check);
      _startBackgroundDeviceListener(window.S.user.uid);
    }
  }, 500);
})();

/* ══════════════════════════════════════════
   NOTIFICATION HELPER
══════════════════════════════════════════ */
function _notifyCW(title, body, force) {
  try {
    if (typeof window.evaShowNotification !== 'function') return;
    if (!force && !document.hidden) return;
    var prefs = typeof window.getNotifPrefs === 'function' ? window.getNotifPrefs() : { cloudworks: true };
    if (prefs.cloudworks === false) return;
    window.evaShowNotification(title, String(body || '').slice(0, 140), { category: 'cloudworks' });
  } catch (_) {}
}

/* ══════════════════════════════════════════
   LOAD — initialise le tableau de bord PC
══════════════════════════════════════════ */
async function loadCloudWorks() {
  if (!window.S || !window.S.user) return;
  var uid = window.S.user.uid;
  var container = document.getElementById('cwDeviceList');
  if (!container) return;

  _startBackgroundDeviceListener(uid);

  try {
    _renderPCLayout(container);
  } catch (e) {
    console.error('[CloudWorks] Erreur _renderPCLayout:', e);
  }

  try {
    await _initControlToggles(uid);
  } catch (e) {
    console.error('[CloudWorks] Erreur _initControlToggles:', e);
  }

  try {
    _initLLMPanel();
  } catch (e) {
    console.error('[CloudWorks] Erreur _initLLMPanel:', e);
  }

  try {
    _loadDevices(uid);
  } catch (e) {
    console.error('[CloudWorks] Erreur _loadDevices:', e);
  }

  try {
    _loadActivity(uid);
  } catch (e) {
    console.error('[CloudWorks] Erreur _loadActivity:', e);
  }
}

/* ══════════════════════════════════════════
   LAYOUT PC — tableau de bord exclusif
══════════════════════════════════════════ */
function _renderPCLayout(container) {
  container.innerHTML =
    '<div class="cw-pc-grid">' +
      /* CARTE 1 : CONTRÔLE & AUTONOMIE */
      '<div class="cw-section cw-control-section">' +
        '<div class="cw-section-header">' +
          '<span class="cw-section-icon cw-svg-icon">' + SVG_CLOUD + '</span>' +
          '<span class="cw-section-title">Contrôle CloudWorks — Ce PC</span>' +
          '<div id="cwEnabledBadge" class="cw-badge cw-badge-off">Vérification...</div>' +
        '</div>' +
        '<div class="cw-section-body" style="display:flex;flex-direction:column;gap:10px;">' +
          '<div class="cw-toggle-card">' +
            '<div>' +
              '<div style="font-weight:600;font-size:0.84em;color:#f4f4f8;">Service actif sur ce PC</div>' +
              '<div style="font-size:0.73em;color:var(--text-muted);margin-top:2px;">Autorise le contrôle Windows local et l\'exécution de tâches à distance.</div>' +
            '</div>' +
            '<label class="eva-switch">' +
              '<input type="checkbox" id="cwEnabledToggle" onchange="window._cwToggleEnabled(this.checked)">' +
              '<span class="eva-switch-track"></span>' +
            '</label>' +
          '</div>' +
          '<div class="cw-toggle-card cw-toggle-warn">' +
            '<div>' +
              '<div style="font-weight:600;font-size:0.84em;color:#fbbf24;">Mode autonome <span class="cw-pill-warn">SANS VALIDATION</span></div>' +
              '<div style="font-size:0.73em;color:var(--text-muted);margin-top:2px;">Désactivé par défaut : validation humaine requise avant toute action sensible.</div>' +
            '</div>' +
            '<label class="eva-switch">' +
              '<input type="checkbox" id="cwAutonomousToggle" onchange="window._cwToggleAutonomous(this.checked)">' +
              '<span class="eva-switch-track"></span>' +
            '</label>' +
          '</div>' +
          '<div class="cw-killswitch-hint">' +
            SVG_SHIELD +
            '<span>Arrêt d\'urgence global : <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Échap</kbd></span>' +
          '</div>' +
        '</div>' +
      '</div>' +

      /* CARTE 2 : MOTEUR IA LOCAL (100% GGUF) */
      '<div class="cw-section cw-llm-section">' +
        '<div class="cw-section-header">' +
          '<span class="cw-section-icon cw-svg-icon">' + SVG_CPU + '</span>' +
          '<span class="cw-section-title">Moteur IA Local</span>' +
          '<div id="cwLLMBadge" class="cw-badge cw-badge-off">Arrêté</div>' +
        '</div>' +
        '<div class="cw-section-body">' +
          '<div id="cwLLMInfo" class="cw-llm-info">' +
            '<div class="cw-info-row"><span class="cw-info-label">Modèle</span><span id="cwLLMModel" class="cw-info-value">EVA V5 · 3B Q4_K_M</span></div>' +
            '<div class="cw-info-row"><span class="cw-info-label">Moteur</span><span class="cw-info-value">100 % local (GGUF GPU/CPU)</span></div>' +
            '<div class="cw-info-row"><span class="cw-info-label">Statut</span><span id="cwLLMStatus" class="cw-info-value">—</span></div>' +
          '</div>' +
          '<div class="cw-llm-actions">' +
            '<button class="cw-btn cw-btn-primary" id="cwStartLLMBtn" onclick="window._cwStartLLM()">Démarrer le moteur</button>' +
            '<button class="cw-btn cw-btn-warning" id="cwRestartLLMBtn" onclick="window._cwRestartLLM()">Redémarrer</button>' +
            '<button class="cw-btn cw-btn-primary" id="cwDownloadLLMBtn" style="display:none;" onclick="window._cwDownloadLLM()">Télécharger le modèle (2.0 Go)</button>' +
          '</div>' +
          '<div id="cwDownloadProgressWrap" style="display:none;margin-top:12px;padding:12px;background:#131317;border:1px solid rgba(255,255,255,0.08);border-radius:10px;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;font-size:0.75em;margin-bottom:6px;">' +
              '<span id="cwDownloadStatusText" style="color:#f4f4f8;font-weight:600;">Téléchargement du modèle IA...</span>' +
              '<span id="cwDownloadPercent" style="color:#00d4ff;font-weight:700;font-variant-numeric:tabular-nums;">0%</span>' +
            '</div>' +
            '<div style="background:rgba(255,255,255,0.08);border-radius:8px;height:5px;overflow:hidden;">' +
              '<div id="cwDownloadBar" style="width:0%;height:100%;background:linear-gradient(90deg,#00d4ff,#b794f6);transition:width 0.3s ease;"></div>' +
            '</div>' +
            '<div style="display:flex;justify-content:space-between;font-size:0.68em;color:#9a9aa8;margin-top:6px;">' +
              '<span id="cwDownloadBytes">0 Mo / 2048 Mo</span>' +
              '<span>Hugging Face</span>' +
            '</div>' +
            '<div id="cwDownloadETA" style="font-size:0.72em;color:#00d4ff;margin-top:5px;display:none;">Calcul...</div>' +
            '<div style="margin-top:8px;display:flex;justify-content:flex-end;">' +
              '<button class="cw-btn cw-btn-danger" id="cwCancelDownloadBtn" style="padding:4px 10px;font-size:0.74em;" onclick="window._cwCancelDownloadLLM()">Annuler</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>' +

    /* SECTION 2 : COMMANDES RAPIDES & AGENT LOCAL */
    '<div class="cw-section" style="margin-bottom:14px;">' +
      '<div class="cw-section-header">' +
        '<span class="cw-section-icon cw-svg-icon">' + SVG_ZAP + '</span>' +
        '<span class="cw-section-title">Commandes rapides &amp; Agent</span>' +
      '</div>' +
      '<div class="cw-section-body">' +
        '<div class="cw-quick-grid">' +
          '<button class="cw-quick-btn" onclick="window._cwQuickCmd(\'screenshot\')">' +
            '<span class="cw-quick-icon">' + SVG_CAM + '</span>' +
            '<span>Capture d\'écran</span>' +
          '</button>' +
          '<button class="cw-quick-btn" onclick="window._cwQuickCmd(\'sysinfo\')">' +
            '<span class="cw-quick-icon">' + SVG_MONITOR + '</span>' +
            '<span>Infos système</span>' +
          '</button>' +
          '<button class="cw-quick-btn" onclick="window._cwQuickCmd(\'open_explorer\')">' +
            '<span class="cw-quick-icon">' + SVG_FOLDER + '</span>' +
            '<span>Explorateur</span>' +
          '</button>' +
        '</div>' +
        '<div class="cw-agentic-box">' +
          '<div class="cw-agentic-label">Exécuter une instruction sur ce PC (modèle local uniquement)</div>' +
          '<textarea id="cwAgenticPrompt" class="cw-textarea" placeholder="Ex : Crée un rapport sur le Bureau ou vérifie l\'espace disque..." rows="2"></textarea>' +
          '<div style="display:flex;gap:8px;margin-top:8px;">' +
            '<button class="cw-btn cw-btn-primary" id="cwRunAgenticBtn" style="flex:1;" onclick="window._cwRunAgenticTask()">Exécuter avec EVA Local</button>' +
            '<button class="cw-btn cw-btn-danger" id="cwStopAgenticBtn" onclick="window._cwStopAgent()">Arrêter</button>' +
          '</div>' +
          '<div id="cwAgenticStatus" class="cw-agentic-status" style="display:none"></div>' +
        '</div>' +
      '</div>' +
    '</div>' +

    '<div class="cw-pc-bottom">' +
      /* SECTION 3 : APPAREILS SYNCHRONISÉS */
      '<div class="cw-section" id="cwDevicesSection">' +
        '<div class="cw-section-header" onclick="window._cwToggleDevices()" style="cursor:pointer;">' +
          '<span class="cw-section-icon cw-svg-icon">' + SVG_MONITOR + '</span>' +
          '<span class="cw-section-title">Appareils synchronisés</span>' +
          '<div class="cw-stat-badges">' +
            '<span class="cw-stat-badge online"><span id="cwStatOnline">0</span> en ligne</span>' +
            '<span class="cw-stat-badge offline"><span id="cwStatOffline">0</span> hors ligne</span>' +
          '</div>' +
          '<span id="cwDevicesChevron" class="cw-chevron">▾</span>' +
        '</div>' +
        '<div class="cw-section-body" id="cwDevicesBody">' +
          '<div style="display:flex;justify-content:flex-end;margin-bottom:8px;">' +
            '<button class="cw-btn cw-btn-danger" style="font-size:0.72em;padding:5px 10px;" onclick="window._cwPurgeOfflineDevices()">Purger hors ligne</button>' +
          '</div>' +
          '<div id="cwDeviceListInner"><div class="cw-empty"><div class="cw-spinner"></div>Chargement…</div></div>' +
        '</div>' +
      '</div>' +

      /* SECTION 4 : ACTIVITÉ RÉCENTE */
      '<div class="cw-section">' +
        '<div class="cw-section-header">' +
          '<span class="cw-section-icon cw-svg-icon">' + SVG_LIST + '</span>' +
          '<span class="cw-section-title">Journal d\'activité</span>' +
        '</div>' +
        '<div class="cw-section-body">' +
          '<div id="cwActivityList"><div class="cw-empty">Aucune commande récente</div></div>' +
        '</div>' +
      '</div>' +
    '</div>';
}

/* ══════════════════════════════════════════
   LLM PANEL
══════════════════════════════════════════ */
async function _initLLMPanel() {
  _updateLLMBadge(null);

  if (window.eva && window.eva.onLLMStatusChanged) {
    window.eva.onLLMStatusChanged(function(status) {
      _updateLLMBadge(status.running);
      if (status.running) {
        _addActivity('LLM local prêt et opérationnel', 'done');
      }
    });
  }

  await _checkLLMHealth();

  if (_llmPollInterval) clearInterval(_llmPollInterval);
  _llmPollInterval = setInterval(_checkLLMHealth, 10000);
}

async function _checkLLMHealth() {
  if (_isDownloadingLLM) return;
  var downloadBtn = document.getElementById('cwDownloadLLMBtn');
  var restartBtn = document.getElementById('cwRestartLLMBtn');
  var agenticBtn = document.getElementById('cwRunAgenticBtn');

  if (window.eva && window.eva.system && window.eva.system.llmCheck) {
    try {
      var chk = await window.eva.system.llmCheck();
      if (!chk || !chk.exists) {
        _updateLLMBadge('not-downloaded');
        if (downloadBtn) downloadBtn.style.display = 'inline-flex';
        if (restartBtn) restartBtn.style.display = 'none';
        if (agenticBtn) {
          agenticBtn.disabled = true;
          agenticBtn.title = 'Modèle local non téléchargé (téléchargez-le ci-dessus)';
        }
        return;
      }
    } catch (_) {}
  }

  if (downloadBtn) downloadBtn.style.display = 'none';
  if (restartBtn) restartBtn.style.display = 'inline-flex';
  if (agenticBtn) {
    agenticBtn.disabled = false;
    agenticBtn.title = '';
  }

  if (window.eva && window.eva.system && window.eva.system.llmStatus) {
    try {
      var res = await window.eva.system.llmStatus();
      _updateLLMBadge(!!(res && res.running));
    } catch (_) {
      _updateLLMBadge(false);
    }
  } else {
    _updateLLMBadge(false);
  }
}

function _updateLLMBadge(state) {
  var badge = document.getElementById('cwLLMBadge');
  var statusEl = document.getElementById('cwLLMStatus');
  var startBtn = document.getElementById('cwStartLLMBtn');
  if (!badge) return;

  if (state === 'not-downloaded') {
    badge.textContent = 'Non téléchargé';
    badge.className = 'cw-badge cw-badge-warning';
    if (statusEl) statusEl.textContent = 'Modèle local non installé (2.0 Go requis)';
    if (startBtn) startBtn.style.display = 'none';
  } else if (state === 'downloading') {
    badge.textContent = 'Téléchargement...';
    badge.className = 'cw-badge cw-badge-starting';
    if (statusEl) statusEl.textContent = 'Téléchargement en cours...';
    if (startBtn) startBtn.style.display = 'none';
  } else if (state === true) {
    badge.textContent = 'Actif';
    badge.className = 'cw-badge cw-badge-on';
    if (statusEl) statusEl.textContent = 'Moteur local opérationnel';
    if (startBtn) startBtn.style.display = 'none';
  } else if (state === 'starting') {
    badge.textContent = 'Chargement...';
    badge.className = 'cw-badge cw-badge-starting';
    if (statusEl) statusEl.textContent = 'Chargement du modèle en mémoire...';
    if (startBtn) startBtn.style.display = 'none';
  } else if (state === false) {
    badge.textContent = 'Arrêté';
    badge.className = 'cw-badge cw-badge-off';
    if (statusEl) statusEl.textContent = 'Non démarré';
    if (startBtn) startBtn.style.display = 'inline-flex';
  } else {
    badge.textContent = 'Vérification...';
    badge.className = 'cw-badge cw-badge-unknown';
    if (statusEl) statusEl.textContent = 'Vérification en cours...';
    if (startBtn) startBtn.style.display = 'inline-flex';
  }
}

async function _initControlToggles(uid) {
  var enToggle = document.getElementById('cwEnabledToggle');
  var enBadge = document.getElementById('cwEnabledBadge');
  var autoToggle = document.getElementById('cwAutonomousToggle');
  if (window.eva && window.eva.cloudworks && window.eva.cloudworks.status) {
    try {
      var st = await window.eva.cloudworks.status();
      if (enToggle) enToggle.checked = !!st.enabled;
      if (autoToggle && typeof st.autonomousMode === 'boolean') autoToggle.checked = !!st.autonomousMode;
      if (enBadge) {
        enBadge.textContent = st.enabled ? 'Actif' : 'Désactivé';
        enBadge.className = 'cw-badge ' + (st.enabled ? 'cw-badge-on' : 'cw-badge-off');
      }
    } catch (_) {}
  }
  if (uid && window.db) {
    try {
      var udoc = await window.db.collection('users').doc(uid).get();
      var autoVal = udoc.data() && udoc.data().cloudworks && udoc.data().cloudworks.autonomousMode;
      if (typeof autoVal === 'boolean') {
        if (autoToggle) autoToggle.checked = autoVal;
        if (window.eva && window.eva.cloudworks && window.eva.cloudworks.setAutonomous) {
          await window.eva.cloudworks.setAutonomous(autoVal).catch(function() {});
        }
      }
    } catch (_) {}
  }
}

window._cwToggleEnabled = async function(enabled) {
  var enBadge = document.getElementById('cwEnabledBadge');
  try {
    if (enabled) {
      await window.eva?.cloudworks?.enable?.();
      if (enBadge) { enBadge.textContent = 'Actif'; enBadge.className = 'cw-badge cw-badge-on'; }
      _addActivity('CloudWorks activé sur ce PC', 'done');
      window.toast?.('CloudWorks activé', 'success');
    } else {
      await window.eva?.cloudworks?.disable?.();
      if (enBadge) { enBadge.textContent = 'Désactivé'; enBadge.className = 'cw-badge cw-badge-off'; }
      _addActivity('CloudWorks désactivé sur ce PC', 'info');
      window.toast?.('CloudWorks désactivé', 'info');
    }
    _checkLLMHealth();
  } catch (e) {
    window.toast?.('Erreur CloudWorks : ' + e.message, 'error');
  }
};

window._cwToggleAutonomous = async function(enabled) {
  var toggle = document.getElementById('cwAutonomousToggle');
  if (enabled && !confirm('Activer le mode autonome ? EVA pourra exécuter des actions locales sans demander confirmation. Utilisez le bouton Arrêter ou Ctrl+Alt+Échap pour interrompre.')) {
    if (toggle) toggle.checked = false;
    return;
  }
  try {
    await window.eva?.cloudworks?.setAutonomous?.(!!enabled);
    if (window.S?.user?.uid && window.db) {
      await window.db.collection('users').doc(window.S.user.uid).set({ cloudworks: { autonomousMode: !!enabled } }, { merge: true });
    }
    _addActivity(enabled ? 'Mode autonome activé (sans validation)' : 'Mode validation activé (confirmation requise)', 'done');
    window.toast?.(enabled ? 'Mode autonome activé' : 'Mode validation activé', 'success');
  } catch (e) {
    window.toast?.('Erreur mode autonome : ' + e.message, 'error');
  }
};

window.cwRemoveDevice = async function(deviceId, name) {
  if (!window.S || !window.S.user || !window.db) return;
  if (!confirm('Retirer "' + (name || deviceId) + '" de CloudWorks ?')) return;
  try {
    await window.db.collection('cloudworks').doc(window.S.user.uid).collection('devices').doc(deviceId).delete();
    window.toast?.('Appareil retiré', 'info');
    _addActivity('Appareil retiré : ' + (name || deviceId), 'done');
  } catch (e) {
    window.toast?.('Erreur : ' + e.message, 'error');
  }
};

window._cwPurgeOfflineDevices = async function() {
  if (!window.S?.user?.uid || !window.db) return;
  try {
    var col = window.db.collection('cloudworks').doc(window.S.user.uid).collection('devices');
    var snap = await col.get();
    var removed = 0;
    for (var i = 0; i < snap.docs.length; i++) {
      var doc = snap.docs[i], d = doc.data();
      if (window._cwDeviceId && doc.id === window._cwDeviceId) continue;
      var seenMs = toMs(d.lastSeen) || toMs(d.updatedAt);
      var isOnline = !!d.online && seenMs > 0 && (Date.now() - seenMs) < 120000;
      if (!isOnline) {
        await doc.ref.delete();
        removed++;
      }
    }
    window.toast?.(removed + ' appareil(s) hors ligne supprimé(s)', 'success');
    _addActivity('Purge appareils hors ligne (' + removed + ' supprimés)', 'done');
  } catch (e) {
    window.toast?.('Erreur purge : ' + e.message, 'error');
  }
};
window.cwPurgeOfflineDevices = window._cwPurgeOfflineDevices;

async function _updateLLMStatus() { await _checkLLMHealth(); }

var _dlStartTime = 0;
var _dlLastBytes = 0;
var _dlLastTime = 0;
var _dlSpeed = 0;

window._cwCancelDownloadLLM = async function() {
  var cancelBtn = document.getElementById('cwCancelDownloadBtn');
  if (cancelBtn) {
    cancelBtn.disabled = true;
    cancelBtn.textContent = 'Annulation...';
  }

  try {
    if (window.eva && window.eva.system && window.eva.system.llmCancelDownload) {
      await window.eva.system.llmCancelDownload();
    } else if (window.eva && window.eva.llmCancelDownload) {
      await window.eva.llmCancelDownload();
    }
  } catch (e) {
    console.error('[CloudWorks] Erreur annulation download:', e);
  }

  _isDownloadingLLM = false;
  _dlStartTime = 0;
  _dlLastBytes = 0;
  _dlLastTime = 0;
  _dlSpeed = 0;

  var progressWrap = document.getElementById('cwDownloadProgressWrap');
  if (progressWrap) progressWrap.style.display = 'none';

  var downloadBtn = document.getElementById('cwDownloadLLMBtn');
  if (downloadBtn) {
    downloadBtn.disabled = false;
    downloadBtn.style.opacity = '1';
    downloadBtn.style.display = 'inline-flex';
  }
  if (cancelBtn) {
    cancelBtn.disabled = false;
    cancelBtn.textContent = 'Annuler';
  }

  _updateLLMBadge('not-downloaded');
  _addActivity('Téléchargement du modèle IA annulé', 'info');
  window.toast?.('Téléchargement annulé', 'info');
};

window._cwDownloadLLM = async function() {
  if (_isDownloadingLLM) return;
  if (!window.eva || !window.eva.system || !window.eva.system.llmDownload) {
    window.toast?.('Téléchargement non supporté sur cette plateforme', 'error');
    return;
  }

  var downloadBtn = document.getElementById('cwDownloadLLMBtn');
  var progressWrap = document.getElementById('cwDownloadProgressWrap');
  var bar = document.getElementById('cwDownloadBar');
  var percentEl = document.getElementById('cwDownloadPercent');
  var bytesEl = document.getElementById('cwDownloadBytes');
  var statusText = document.getElementById('cwDownloadStatusText');
  var etaEl = document.getElementById('cwDownloadETA');
  var cancelBtn = document.getElementById('cwCancelDownloadBtn');

  _isDownloadingLLM = true;
  _dlStartTime = 0;
  _dlLastBytes = 0;
  _dlLastTime = 0;
  _dlSpeed = 0;

  _updateLLMBadge('downloading');
  if (downloadBtn) { downloadBtn.disabled = true; downloadBtn.style.opacity = '0.5'; }
  if (cancelBtn) { cancelBtn.disabled = false; cancelBtn.textContent = 'Annuler'; }
  if (bar) bar.style.width = '0%';
  if (percentEl) percentEl.textContent = '0%';
  if (statusText) statusText.textContent = 'Connexion en cours...';
  if (etaEl) { etaEl.style.display = 'block'; etaEl.textContent = 'Calcul du temps restant...'; }
  if (progressWrap) progressWrap.style.display = 'block';

  if (window.eva.onLLMDownloadProgress) {
    window.eva.onLLMDownloadProgress(function(data) {
      if (!_isDownloadingLLM) return;
      var pct = data.progress || 0;
      if (bar) bar.style.width = pct + '%';
      if (percentEl) percentEl.textContent = pct + '%';
      if (bytesEl && data.downloadedBytes) {
        var dlMB = (data.downloadedBytes / (1024 * 1024)).toFixed(1);
        var totalMB = (data.totalBytes / (1024 * 1024)).toFixed(1);
        bytesEl.textContent = dlMB + ' Mo / ' + totalMB + ' Mo';
      }

      if (etaEl && data.totalBytes > 0 && data.downloadedBytes > 0) {
        var now = Date.now();
        if (!_dlStartTime) {
          _dlStartTime = now;
          _dlLastTime = now;
          _dlLastBytes = data.downloadedBytes;
        }
        var elapsedSec = (now - _dlLastTime) / 1000;
        if (elapsedSec >= 0.8) {
          var bytesDiff = data.downloadedBytes - _dlLastBytes;
          var instantSpeed = bytesDiff / elapsedSec;
          _dlSpeed = _dlSpeed === 0 ? instantSpeed : (_dlSpeed * 0.7 + instantSpeed * 0.3);
          _dlLastTime = now;
          _dlLastBytes = data.downloadedBytes;
        }
        if (_dlSpeed > 1024) {
          var remainingBytes = Math.max(0, data.totalBytes - data.downloadedBytes);
          var remainingSec = Math.round(remainingBytes / _dlSpeed);
          var speedMB = (_dlSpeed / (1024 * 1024)).toFixed(1);
          var finishDate = new Date(now + (remainingSec * 1000));
          var finishStr = String(finishDate.getHours()).padStart(2, '0') + 'h' + String(finishDate.getMinutes()).padStart(2, '0');
          var timeStr = remainingSec < 60
            ? (remainingSec + ' s')
            : (Math.floor(remainingSec / 60) + ' min ' + String(remainingSec % 60).padStart(2, '0') + ' s');
          etaEl.style.display = 'block';
          etaEl.textContent = '~' + timeStr + ' restantes (fin vers ' + finishStr + ') · ' + speedMB + ' Mo/s';
        }
      }
    });
  }

  try {
    _addActivity('Téléchargement du modèle IA local lancé...', 'pending');
    var idToken = '';
    try {
      if (window.auth && window.auth.currentUser && typeof window.auth.currentUser.getIdToken === 'function') {
        idToken = await window.auth.currentUser.getIdToken();
      }
    } catch (_) {}
    var res = await window.eva.system.llmDownload({ idToken: idToken });
    if (res && res.cancelled) {
      _isDownloadingLLM = false;
      _updateLLMBadge('not-downloaded');
      if (downloadBtn) { downloadBtn.disabled = false; downloadBtn.style.opacity = '1'; downloadBtn.style.display = 'inline-flex'; }
      if (progressWrap) progressWrap.style.display = 'none';
      return;
    }

    if (res && res.success) {
      if (bar) bar.style.width = '100%';
      if (percentEl) percentEl.textContent = '100%';
      if (statusText) statusText.textContent = 'Téléchargement terminé ! Chargement en cours...';
      if (etaEl) etaEl.style.display = 'none';

      _addActivity('Modèle IA téléchargé avec succès', 'done');
      window.toast?.('Modèle IA téléchargé avec succès !', 'success');
      window.dispatchEvent(new CustomEvent('cw:model-installed'));

      setTimeout(async function() {
        if (progressWrap) progressWrap.style.display = 'none';
        _isDownloadingLLM = false;
        await window._cwStartLLM();
        await _checkLLMHealth();
      }, 1500);
    } else {
      throw new Error(res && res.error ? res.error : 'Échec du téléchargement');
    }
  } catch (err) {
    if (!_isDownloadingLLM) return;
    console.error('[CloudWorks] Erreur download LLM:', err);
    _isDownloadingLLM = false;
    _updateLLMBadge('not-downloaded');
    if (downloadBtn) { downloadBtn.disabled = false; downloadBtn.style.opacity = '1'; downloadBtn.style.display = 'inline-flex'; }
    if (statusText) statusText.textContent = 'Erreur : ' + err.message;
    window.toast?.('Erreur lors du téléchargement : ' + err.message, 'error');
    _addActivity('Erreur téléchargement modèle : ' + err.message, 'error');
  }
};

window._cwStartLLM = async function() {
  var badge = document.getElementById('cwLLMBadge');
  if (badge) { badge.textContent = 'Démarrage...'; badge.className = 'cw-badge cw-badge-starting'; }
  if (window.eva && window.eva.system && window.eva.system.llmStart) {
    try {
      var r = await window.eva.system.llmStart();
      _updateLLMStatus();
      _addActivity('LLM local démarré manuellement', r && r.success ? 'done' : 'error');
    } catch (e) {
      _addActivity('Erreur démarrage LLM: ' + e.message, 'error');
    }
  }
};

window._cwStopLLM = async function() {
  if (window.eva && window.eva.system && window.eva.system.llmStop) {
    try {
      await window.eva.system.llmStop();
      _updateLLMStatus();
      _addActivity('LLM local arrêté manuellement', 'done');
    } catch (_) {}
  }
};

window._cwRestartLLM = async function() {
  await window._cwStopLLM();
  setTimeout(window._cwStartLLM, 1500);
};

/* ══════════════════════════════════════════
   COMMANDES RAPIDES & AGENT LOCAL
══════════════════════════════════════════ */
window._cwQuickCmd = async function(type) {
  if (!window.CWBus || !window.S || !window.S.user) return;
  var statusEl = document.getElementById('cwAgenticStatus');
  var labels = { screenshot: "Capture d'écran", sysinfo: 'Infos système', open_explorer: 'Ouvrir Explorateur' };
  var label = labels[type] || type;
  if (window.eva && window.eva.overlay) {
    try { window.eva.overlay.show('cloudworks', label); } catch (_) {}
  }
  try {
    var cmdId = await window.CWBus.submit(type, {});
    if (statusEl) {
      statusEl.replaceChildren();
      statusEl.className = '';
      statusEl.style.cssText = 'display:block;margin-top:12px;';
      window.appendCloudWorksTracker?.(cmdId, label, statusEl);
    }
    var res = await window.CWBus.wait(cmdId);
    var ok = !!(res && res.success);
    _addActivity(label + (ok ? ' — OK' : ' — Erreur'), ok ? 'done' : 'error');
    _notifyCW(ok ? 'CloudWorks — Action exécutée' : 'CloudWorks — Action échouée', label + (res && res.error ? ' : ' + res.error : ''), !ok);
    _updateLLMStatus();
  } catch (e) {
    if (statusEl) {
      statusEl.className = 'cw-agentic-status error';
      statusEl.style.display = 'block';
      statusEl.textContent = 'Erreur : ' + e.message;
    }
    _notifyCW('CloudWorks — Erreur', e.message, true);
  }
};

window._cwRunAgenticTask = async function() {
  var promptEl = document.getElementById('cwAgenticPrompt');
  var statusEl = document.getElementById('cwAgenticStatus');
  if (!promptEl || !statusEl) return;
  var prompt = promptEl.value.trim();
  if (!prompt) return;

  if (window.eva && window.eva.overlay) {
    try { window.eva.overlay.show('cloudworks', prompt); } catch (_) {}
  }

  try {
    if (!window.CWBus) throw new Error('CW_BUS_REQUIRED');
    var taskId = await window.CWBus.submit('agentic_task', { prompt: prompt });
    window._activeTaskId = taskId;

    statusEl.replaceChildren();
    statusEl.className = '';
    statusEl.style.cssText = 'display:block;margin-top:12px;';
    window.appendCloudWorksTracker?.(taskId, prompt, statusEl);

    var result = await window.CWBus.wait(taskId);
    if (result && result.success) {
      promptEl.value = '';
      _addActivity('Tâche IA : ' + prompt.substring(0, 50), 'done');
      _notifyCW('CloudWorks — Tâche terminée', result.output || prompt, false);
    } else {
      _addActivity('Tâche IA erreur : ' + prompt.substring(0, 30), 'error');
      _notifyCW('CloudWorks — Erreur', (result && result.error) || prompt, true);
    }
  } catch (e) {
    statusEl.className = 'cw-agentic-status error';
    statusEl.style.display = 'block';
    statusEl.textContent = 'Erreur : ' + e.message;
    _notifyCW('CloudWorks — Erreur', e.message, true);
  } finally {
    window._activeTaskId = null;
  }
};

window._cwStopAgent = function() {
  if (window._activeTaskId && window.CWBus) {
    try { window.CWBus.cancel(window._activeTaskId); } catch (_) {}
  }
  for (var id in (window._cwActiveTrackers || {})) {
    if (Object.prototype.hasOwnProperty.call(window._cwActiveTrackers, id)) {
      try { window.CWBus.cancel(id); } catch (_) {}
    }
  }
  if (window.CWAgentStop) {
    try { window.CWAgentStop(); } catch (_) {}
  }
  window.toast?.('Arrêt demandé', 'info');
};

window._cwToggleDevices = function() {
  var body = document.getElementById('cwDevicesBody');
  var chevron = document.getElementById('cwDevicesChevron');
  if (!body) return;
  var open = body.style.display !== 'none';
  body.style.display = open ? 'none' : 'block';
  if (chevron) chevron.textContent = open ? '▸' : '▾';
};

/* ══════════════════════════════════════════
   APPAREILS SYNCHRONISÉS (lecture seule, pc-agent.js enregistre ce PC)
══════════════════════════════════════════ */
function _loadDevices(uid) {
  if (!window.db || !uid) return;
  if (_cwDevicesUnsub) { _cwDevicesUnsub(); _cwDevicesUnsub = null; }
  var container = document.getElementById('cwDeviceListInner');

  try {
    _cwDevicesUnsub = window.db.collection('cloudworks').doc(uid).collection('devices')
      .onSnapshot(function(snap) {
        var total = snap.size;
        var online = 0;
        var offline = 0;
        var html = '';
        var arr = [];

        if (snap.empty) {
          if (container) container.innerHTML = '<div class="cw-empty">Aucun appareil enregistré</div>';
          _setStats(0, 0, 0);
          return;
        }

        snap.forEach(function(doc) {
          var d = Object.assign({ id: doc.id, deviceId: doc.id }, doc.data());
          var seenMs = toMs(d.lastSeen) || toMs(d.updatedAt);
          var isOnline = d.online === true && seenMs > 0 && (Date.now() - seenMs) < 120000;
          if (isOnline) online++; else offline++;
          arr.push(Object.assign({}, d, { online: isOnline }));

          var isCurrent = window._cwDeviceId && doc.id === window._cwDeviceId;
          var rawName = d.deviceName || d.name || doc.id;
          var deviceName = rawName + (isCurrent ? ' (Ce PC)' : '');
          var os = d.os || d.deviceType || 'Windows';
          var icon = (os === 'linux' || os === 'mac') ? SVG_TERMINAL : SVG_MONITOR;
          var lastSeen = seenMs ? new Date(seenMs).toLocaleString('fr-FR') : 'Inconnu';
          var statusCls = isOnline ? 'online' : 'offline';
          var statusTxt = isOnline ? 'En ligne' : 'Hors ligne';
          var removeBtn = !isCurrent
            ? '<button class="cw-btn cw-btn-danger cw-remove-inline" onclick="window.cwRemoveDevice(\'' + esc(doc.id) + '\',\'' + esc(rawName).replace(/'/g, '&#39;') + '\')">Retirer</button>'
            : '';

          html +=
            '<div class="cw-device-card ' + statusCls + '">' +
              '<span class="cw-device-icon cw-svg-icon">' + icon + '</span>' +
              '<div style="flex:1;min-width:0;">' +
                '<div class="cw-device-name">' + esc(deviceName) + '</div>' +
                '<div class="cw-device-meta">OS: ' + esc(os) + (d.llmModelInstalled ? ' · IA locale prête' : '') + ' · <span class="cw-device-status-' + statusCls + '">' + statusTxt + '</span></div>' +
                '<div class="cw-device-seen">Dernière activité : ' + esc(lastSeen) + '</div>' +
              '</div>' +
              removeBtn +
            '</div>';
        });

        if (window.S) window.S.cwDevices = arr;
        window._cwDevicesCache = arr;
        if (container) container.innerHTML = html;
        _setStats(total, online, offline);
      }, function(err) {
        console.warn('[CloudWorks] Devices snapshot error:', err);
        if (container) container.innerHTML = '<div class="cw-empty">Impossible de charger les appareils</div>';
        _setStats(0, 0, 0);
      });
  } catch (e) {
    console.error('[CloudWorks] Erreur initialisation devices:', e);
  }
}

/* ══════════════════════════════════════════
   ACTIVITÉ
══════════════════════════════════════════ */
function _loadActivity(uid) {
  if (!window.db) return;
  if (_cwResultUnsub) { _cwResultUnsub(); _cwResultUnsub = null; }
  try {
    _cwResultUnsub = window.db.collection('cloudworks').doc(uid).collection('commands')
      .orderBy('updatedAt', 'desc')
      .limit(10)
      .onSnapshot(function(snap) { _renderActivity(snap); }, function(err) {
        console.warn('[CloudWorks] Activity snapshot error:', err);
      });
  } catch (e) {
    console.error('[CloudWorks] Erreur initialisation activité:', e);
  }
}

function _renderActivity(snap) {
  var el = document.getElementById('cwActivityList');
  if (!el) return;
  if (snap.empty) { el.innerHTML = '<div class="cw-empty">Aucune commande récente</div>'; return; }
  var html = '';
  snap.forEach(function(doc) {
    var d = doc.data();
    var ts = toMs(d.updatedAt);
    var tStr = ts ? new Date(ts).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
    var badge = d.status === 'done' ? 'Terminé' : d.status === 'error' ? 'Erreur' : d.status === 'cancelled' ? 'Annulé' : 'En cours';
    var cls = 'cw-activity-item ' + (d.status || '');
    var label = (d.payload && d.payload.prompt) ? d.payload.prompt : (d.type || 'commande');
    html += '<div class="' + cls + '"><span class="cw-act-badge">' + badge + '</span><span class="cw-act-label">' + esc(String(label).substring(0, 70)) + '</span><span class="cw-act-time">' + esc(tStr) + '</span></div>';
  });
  el.innerHTML = html;
}

function _addActivity(text, status) {
  var el = document.getElementById('cwActivityList');
  if (!el) return;
  var badge = status === 'done' ? 'Terminé' : status === 'error' ? 'Erreur' : 'Info';
  var entry = document.createElement('div');
  entry.className = 'cw-activity-item ' + (status || '');
  entry.innerHTML = '<span class="cw-act-badge">' + badge + '</span><span class="cw-act-label">' + esc(text) + '</span><span class="cw-act-time">' + esc(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })) + '</span>';
  el.prepend(entry);
  while (el.children.length > 10) el.removeChild(el.lastChild);
}

/* ══════════════════════════════════════════
   STATS
══════════════════════════════════════════ */
function _setStats(total, online, offline) {
  var oEl = document.getElementById('cwStatOnline');
  var fEl = document.getElementById('cwStatOffline');
  var tEl = document.getElementById('cwStatTotal');
  if (oEl) oEl.textContent = online !== null ? online : '0';
  if (fEl) fEl.textContent = offline !== null ? offline : '0';
  if (tEl) tEl.textContent = total !== null ? total : '0';
}

/* ══════════════════════════════════════════
   API GLOBALE
══════════════════════════════════════════ */
window.loadCloudWorks = loadCloudWorks;

/* ══════════════════════════════════════════
   STYLES INJECTÉS (Obsidian Pro)
══════════════════════════════════════════ */
(function injectStyles() {
  if (document.getElementById('cw-pc-styles')) return;
  var s = document.createElement('style');
  s.id = 'cw-pc-styles';
  s.textContent =
    '.cw-section{background:var(--surface,#16161a);border:1px solid rgba(0,212,255,0.14);border-radius:16px;margin-bottom:14px;overflow:hidden;}' +
    '.cw-section-header{display:flex;align-items:center;gap:10px;padding:14px 16px;background:rgba(0,212,255,0.04);border-bottom:1px solid rgba(255,255,255,0.05);}' +
    '.cw-section-icon{display:inline-flex;align-items:center;color:var(--cyan,#00d4ff);}' +
    '.cw-section-title{font-size:0.84em;font-weight:700;color:var(--text,#f4f4f8);letter-spacing:0.03em;flex:1;}' +
    '.cw-section-body{padding:14px 16px;}' +
    '.cw-badge{font-size:0.72em;padding:3px 10px;border-radius:20px;font-weight:700;}' +
    '.cw-badge-on{background:rgba(16,185,129,0.14);color:#34d399;border:1px solid rgba(16,185,129,0.32);}' +
    '.cw-badge-off{background:rgba(148,163,184,0.14);color:#94a3b8;border:1px solid rgba(148,163,184,0.22);}' +
    '.cw-badge-starting{background:rgba(251,191,36,0.14);color:#fbbf24;border:1px solid rgba(251,191,36,0.32);}' +
    '.cw-badge-warning{background:rgba(249,115,22,0.14);color:#fb923c;border:1px solid rgba(249,115,22,0.32);}' +
    '.cw-badge-unknown{background:rgba(239,68,68,0.12);color:#fca5a5;border:1px solid rgba(239,68,68,0.28);}' +
    '.cw-killswitch-hint{display:flex;align-items:center;gap:8px;font-size:0.72em;color:var(--text-muted,#9ca3af);padding:8px 11px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);}' +
    '.cw-killswitch-hint kbd{padding:1px 6px;border-radius:5px;background:rgba(0,0,0,0.4);border:1px solid rgba(255,255,255,0.14);font-size:0.95em;color:#e5e7eb;font-family:monospace;}' +
    '.cw-llm-info{margin-bottom:12px;}' +
    '.cw-info-row{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.05);}' +
    '.cw-info-label{font-size:0.74em;color:#9ca3af;}' +
    '.cw-info-value{font-size:0.74em;color:#e5e7eb;font-family:monospace;}' +
    '.cw-llm-actions{display:flex;gap:8px;flex-wrap:wrap;}' +
    '.cw-btn{display:inline-flex;align-items:center;justify-content:center;padding:8px 14px;border-radius:9px;border:none;cursor:pointer;font-size:0.77em;font-family:inherit;font-weight:600;transition:0.15s;}' +
    '.cw-btn:disabled{opacity:0.45;cursor:not-allowed;}' +
    '.cw-btn-primary{background:var(--cyan,#00d4ff);color:#041219;}' +
    '.cw-btn-primary:hover:not(:disabled){opacity:0.88;}' +
    '.cw-btn-warning{background:rgba(251,191,36,0.14);color:#fbbf24;border:1px solid rgba(251,191,36,0.3);}' +
    '.cw-btn-warning:hover{background:rgba(251,191,36,0.22);}' +
    '.cw-btn-danger{background:rgba(239,68,68,0.14);color:#fca5a5;border:1px solid rgba(239,68,68,0.32);}' +
    '.cw-btn-danger:hover{background:rgba(239,68,68,0.22);}' +
    '.cw-quick-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px;}' +
    '.cw-quick-btn{background:rgba(0,212,255,0.06);border:1px solid rgba(0,212,255,0.16);border-radius:11px;padding:12px 8px;display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;transition:0.15s;color:var(--text,#f4f4f8);font-size:0.74em;font-family:inherit;}' +
    '.cw-quick-btn:hover{background:rgba(0,212,255,0.13);border-color:rgba(0,212,255,0.35);}' +
    '.cw-quick-icon{display:inline-flex;color:var(--cyan,#00d4ff);}' +
    '.cw-agentic-box{margin-top:4px;}' +
    '.cw-agentic-label{font-size:0.74em;color:#9ca3af;margin-bottom:6px;}' +
    '.cw-textarea{width:100%;box-sizing:border-box;background:rgba(0,0,0,0.28);border:1px solid rgba(0,212,255,0.16);border-radius:9px;padding:10px;color:var(--text,#f4f4f8);font-size:0.8em;font-family:inherit;resize:vertical;outline:none;}' +
    '.cw-textarea:focus{border-color:rgba(0,212,255,0.42);}' +
    '.cw-agentic-status{margin-top:8px;padding:8px 12px;border-radius:9px;font-size:0.76em;}' +
    '.cw-agentic-status.error{background:rgba(239,68,68,0.1);color:#fca5a5;border:1px solid rgba(239,68,68,0.25);}' +
    '.cw-chevron{margin-left:auto;color:#9ca3af;font-size:0.85em;}' +
    '.cw-stat-badges{display:flex;gap:6px;}' +
    '.cw-stat-badge{font-size:0.68em;padding:2px 8px;border-radius:12px;font-weight:600;}' +
    '.cw-stat-badge.online{background:rgba(16,185,129,0.14);color:#34d399;}' +
    '.cw-stat-badge.offline{background:rgba(148,163,184,0.14);color:#94a3b8;}' +
    '.cw-device-card{display:flex;align-items:center;gap:12px;padding:11px 12px;background:rgba(0,0,0,0.2);border-radius:11px;margin-bottom:8px;border:1px solid rgba(0,212,255,0.1);}' +
    '.cw-device-card.offline{opacity:0.62;}' +
    '.cw-device-icon{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:9px;background:rgba(0,212,255,0.08);color:var(--cyan,#00d4ff);flex-shrink:0;}' +
    '.cw-device-name{font-size:0.82em;font-weight:700;color:#f4f4f8;}' +
    '.cw-device-meta{font-size:0.7em;color:#9ca3af;}' +
    '.cw-device-status-online{color:#34d399;font-weight:600;}' +
    '.cw-device-status-offline{color:#94a3b8;}' +
    '.cw-device-seen{font-size:0.67em;color:rgba(156,163,175,0.7);margin-top:2px;}' +
    '.cw-remove-inline{padding:5px 10px;font-size:0.7em;flex-shrink:0;}' +
    '.cw-activity-item{display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid rgba(255,255,255,0.05);font-size:0.74em;}' +
    '.cw-act-badge{padding:2px 7px;border-radius:6px;font-size:0.85em;font-weight:700;flex-shrink:0;background:rgba(148,163,184,0.16);color:#cbd5e1;}' +
    '.cw-activity-item.done .cw-act-badge{background:rgba(16,185,129,0.14);color:#34d399;}' +
    '.cw-activity-item.error .cw-act-badge{background:rgba(239,68,68,0.14);color:#fca5a5;}' +
    '.cw-activity-item.running .cw-act-badge{background:rgba(251,191,36,0.14);color:#fbbf24;}' +
    '.cw-act-label{flex:1;color:#e5e7eb;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
    '.cw-act-time{color:#9ca3af;font-size:0.88em;white-space:nowrap;}' +
    '.cw-empty{padding:20px;text-align:center;color:#9ca3af;font-size:0.78em;}' +
    '.cw-spinner{width:20px;height:20px;border:2px solid rgba(0,212,255,0.2);border-top-color:var(--cyan,#00d4ff);border-radius:50%;animation:cwSpin 0.8s linear infinite;margin:0 auto 8px;}' +
    '@keyframes cwSpin{to{transform:rotate(360deg);}}';
  document.head.appendChild(s);
})();

})();
