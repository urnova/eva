/* EVA V4 WEB — CLOUDWORKS.JS — Obsidian Pro sans emojis */
(function() {
'use strict';

var _cwUnsub = null;
var _cwResultUnsub = null;
var _bgDeviceUnsub = null;
var MAX_LOG = 8;

var SVG_PC = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>';
var SVG_TERMINAL = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>';
var SVG_SIGNAL_ERR = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#94a3b8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';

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
        _refreshTargetSelector(arr);
      }, function(err) {
        console.warn('[CW Web] Listener fond erreur:', err);
      });
  } catch(e) {
    console.warn('[CW Web] Erreur listener fond:', e);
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
   LOAD — panneau Web CloudWorks
══════════════════════════════════════════ */
async function loadCloudWorks() {
  if (!window.S || !window.S.user || !window.db) return;
  var uid = S.user.uid;
  var list = document.getElementById('cwDeviceList');
  if (!list) return;

  if (window._cwDevicesCache) _refreshTargetSelector(window._cwDevicesCache);
  list.innerHTML = '<div class="cw-empty"><div class="cw-spinner"></div><span>Chargement des appareils...</span></div>';
  _setStats(null, null, null);

  if (_cwUnsub) { _cwUnsub(); _cwUnsub = null; }
  if (_cwResultUnsub) { _cwResultUnsub(); _cwResultUnsub = null; }

  try {
    _cwUnsub = window.db.collection('cloudworks').doc(uid).collection('devices')
      .onSnapshot(function(snap) {
        renderDevices(snap);
      }, function(err) {
        list.innerHTML = '<div class="cw-empty"><div class="cw-empty-icon">' + SVG_SIGNAL_ERR + '</div><div class="cw-empty-title">CONNEXION INDISPONIBLE</div><span>' + esc(err.message) + '</span></div>';
        _setStats(0, 0, 0);
      });

    _cwResultUnsub = window.db.collection('cloudworks').doc(uid).collection('commands')
      .orderBy('updatedAt', 'desc')
      .limit(MAX_LOG)
      .onSnapshot(function(snap) {
        _renderActivityLog(snap);
      }, function(err) {
        console.warn('[CW Web] Activity snapshot error:', err);
      });
  } catch(e) {
    list.innerHTML = '<div class="cw-empty"><div class="cw-empty-icon">' + SVG_SIGNAL_ERR + '</div><div class="cw-empty-title">ERREUR FIREBASE</div></div>';
    _setStats(0, 0, 0);
  }
}

function _refreshTargetSelector(arr) {
  var sel = document.getElementById('cwWebTargetSelect');
  if (!sel) return;
  var prev = sel.value;
  var html = '';
  var online = (arr || []).filter(function(d) { return d.online; });
  if (!online.length) {
    html = '<option value="">Aucun PC en ligne</option>';
  } else {
    online.forEach(function(d) {
      var id = esc(d.deviceId || d.id);
      var name = esc(d.deviceName || d.id);
      html += '<option value="' + id + '">' + name + ' (En ligne)</option>';
    });
  }
  sel.innerHTML = html;
  if (prev && online.some(function(d) { return (d.deviceId || d.id) === prev; })) {
    sel.value = prev;
  }
}

/* ══════════════════════════════════════════
   STATS
══════════════════════════════════════════ */
function _setStats(total, online, offline) {
  var tEl = document.getElementById('cwStatTotal');
  var oEl = document.getElementById('cwStatOnline');
  var fEl = document.getElementById('cwStatOffline');
  if (tEl) tEl.textContent = total !== null ? total : '—';
  if (oEl) oEl.textContent = online !== null ? online : '—';
  if (fEl) fEl.textContent = offline !== null ? offline : '—';
}

/* ══════════════════════════════════════════
   RENDER DEVICES
══════════════════════════════════════════ */
function renderDevices(snap) {
  var list = document.getElementById('cwDeviceList');
  if (!list) return;
  if (snap.empty) {
    list.innerHTML =
      '<div class="cw-empty">' +
        '<div class="cw-empty-icon">' + SVG_PC + '</div>' +
        '<div class="cw-empty-title">AUCUN APPAREIL CONNECTÉ</div>' +
        '<span>Installez E.V.A Desktop sur votre PC pour qu\'il apparaisse ici automatiquement.</span>' +
        '<div style="margin-top:12px;"><a href="/download" style="color:var(--cyan,#00d4ff);font-weight:700;text-decoration:none;">Télécharger E.V.A Desktop</a></div>' +
      '</div>';
    _setStats(0, 0, 0);
    return;
  }

  var totalCount = 0, onlineCount = 0, offlineCount = 0;
  var _cwDevArr = [];
  list.innerHTML = '';

  snap.forEach(function(doc) {
    var d = Object.assign({ id: doc.id, deviceId: doc.id }, doc.data());
    var seenMs = toMs(d.lastSeen) || toMs(d.updatedAt);
    var online = d.online === true && seenMs > 0 && (Date.now() - seenMs) < 120000;
    var seen = seenMs ? new Date(seenMs).toLocaleString('fr-FR') : 'Inconnu';
    var icon = (d.deviceType === 'linux' || d.deviceType === 'mac') ? SVG_TERMINAL : SVG_PC;
    var typeLabel = { mac: 'macOS', linux: 'Linux', windows: 'Windows' }[d.deviceType] || 'PC';
    var did = esc(d.id);
    var dname = esc(d.deviceName || d.deviceId || d.id);

    totalCount++;
    if (online) onlineCount++; else offlineCount++;
    _cwDevArr.push(Object.assign({}, d, { online: online }));

    var c = document.createElement('div');
    c.className = 'cw-card' + (online ? ' cw-card-online' : ' cw-card-offline');

    var quickBtns = online ? (
      '<div class="cw-card-actions">' +
        '<button class="cw-action-btn" onclick="cwCmd(\'' + did + '\',\'screenshot\')" title="Capture d\'écran">Capture</button>' +
        '<button class="cw-action-btn" onclick="cwCmd(\'' + did + '\',\'sysinfo\')" title="RAM, CPU, OS">Infos</button>' +
        '<button class="cw-action-btn" onclick="cwCmd(\'' + did + '\',\'open_explorer\')" title="Ouvrir Explorateur">Explorateur</button>' +
        '<button class="cw-action-btn" onclick="cwCmd(\'' + did + '\',\'lock\')">Verrouiller</button>' +
        '<button class="cw-action-btn" onclick="cwCmd(\'' + did + '\',\'sleep\')">Veille</button>' +
        '<button class="cw-action-btn cw-danger" onclick="cwCmd(\'' + did + '\',\'shutdown\')">Éteindre</button>' +
      '</div>'
    ) : '';

    c.innerHTML =
      '<div class="cw-card-row">' +
        '<div class="cw-card-left">' +
          '<div class="cw-card-iconwrap cw-svg-icon">' + icon + '</div>' +
          '<div class="cw-card-info">' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
              '<div class="cw-card-name">' + dname + '</div>' +
              '<span class="cw-badge ' + (online ? 'cw-badge-on' : 'cw-badge-off') + '">' +
                (online ? 'En ligne' : 'Hors ligne') +
              '</span>' +
            '</div>' +
            '<div class="cw-card-sub">' + typeLabel + ' · ' + esc(d.deviceId || d.id) + (d.llmModelInstalled ? ' · IA locale prête' : '') + ' · ' + esc(seen) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="cw-card-right-group">' +
          quickBtns +
          '<button class="cw-action-btn cw-remove" onclick="cwRemoveDevice(\'' + did + '\',\'' + dname + '\')">Retirer</button>' +
        '</div>' +
      '</div>';

    list.appendChild(c);
  });

  if (window.S) window.S.cwDevices = _cwDevArr;
  window._cwDevicesCache = _cwDevArr;
  _refreshTargetSelector(_cwDevArr);
  _setStats(totalCount, onlineCount, offlineCount);
}

/* ══════════════════════════════════════════
   COMMANDES WEB -> CWBus + Tracker
══════════════════════════════════════════ */
window._cwWebRunAgentic = async function() {
  var promptEl = document.getElementById('cwAgenticPrompt');
  var statusEl = document.getElementById('cwAgenticStatus');
  var sel = document.getElementById('cwWebTargetSelect');
  if (!promptEl || !promptEl.value.trim()) return;
  if (!window.CWBus) { window.toast?.('CWBus indisponible', 'error'); return; }

  var prompt = promptEl.value.trim();
  var deviceId = sel && sel.value ? sel.value : undefined;
  try {
    var cmdId = await window.CWBus.submit('agentic_task', { prompt: prompt }, { deviceId: deviceId });
    if (statusEl) {
      statusEl.replaceChildren();
      statusEl.style.display = 'block';
    }
    window.appendCloudWorksTracker?.(cmdId, prompt, statusEl || undefined);
    var res = await window.CWBus.wait(cmdId);
    if (res && res.success) promptEl.value = '';
    if (typeof window.evaShowNotification === 'function' && (document.hidden || res?.error)) {
      var prefs = typeof window.getNotifPrefs === 'function' ? window.getNotifPrefs() : { cloudworks: true };
      if (prefs.cloudworks !== false) {
        window.evaShowNotification(
          res && res.success ? '☁️ CloudWorks — Tâche terminée' : '☁️ CloudWorks — Erreur',
          String(res && (res.message || res.error || prompt)).slice(0, 140),
          { category: 'cloudworks' }
        );
      }
    }
  } catch(e) {
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.textContent = 'Erreur : ' + e.message;
    }
    window.toast?.('Erreur : ' + e.message, 'error');
  }
};

async function cwCmd(deviceId, type, payload) {
  if (!window.S || !window.S.user || !window.CWBus) return;
  var msgs = { shutdown: 'Éteindre ce PC ?', lock: 'Verrouiller ce PC ?', sleep: 'Mettre en veille ?' };
  if (msgs[type] && !confirm(msgs[type])) return;
  try {
    var statusEl = document.getElementById('cwAgenticStatus');
    var cmdId = await window.CWBus.submit(type, payload || {}, { deviceId: deviceId });
    window.toast?.('Commande transmise au PC', 'success');
    if (statusEl) {
      statusEl.replaceChildren();
      statusEl.style.display = 'block';
    }
    window.appendCloudWorksTracker?.(cmdId, (payload && payload.prompt) || type, statusEl || undefined);
    if (typeof window.CWBus.wait === 'function' && typeof window.evaShowNotification === 'function') {
      window.CWBus.wait(cmdId).then(function(res) {
        var prefs = typeof window.getNotifPrefs === 'function' ? window.getNotifPrefs() : { cloudworks: true };
        if (prefs.cloudworks !== false && (document.hidden || (res && !res.success))) {
          window.evaShowNotification(
            res && res.success ? '☁️ CloudWorks — Action exécutée' : '☁️ CloudWorks — Action échouée',
            ((payload && payload.prompt) || type) + (res && res.error ? ' : ' + res.error : ''),
            { category: 'cloudworks' }
          );
        }
      }).catch(function(){});
    }
  } catch(e) {
    window.toast?.('Erreur : ' + e.message, 'error');
  }
}

window.cwRemoveDevice = async function(deviceId, name) {
  if (!window.S || !window.S.user || !window.db) return;
  if (!confirm('Retirer "' + (name || deviceId) + '" de CloudWorks ?')) return;
  try {
    await window.db.collection('cloudworks').doc(S.user.uid).collection('devices').doc(deviceId).delete();
    window.toast?.('Appareil retiré', 'info');
  } catch(e) {
    window.toast?.('Erreur : ' + e.message, 'error');
  }
};

window.cwPurgeOfflineDevices = async function() {
  if (!window.S || !window.S.user || !window.db) return;
  try {
    var col = window.db.collection('cloudworks').doc(S.user.uid).collection('devices');
    var snap = await col.get();
    var removed = 0;
    for (var i = 0; i < snap.docs.length; i++) {
      var doc = snap.docs[i], d = doc.data();
      var seenMs = toMs(d.lastSeen) || toMs(d.updatedAt);
      var online = d.online === true && seenMs > 0 && (Date.now() - seenMs) < 120000;
      if (!online) {
        await doc.ref.delete();
        removed++;
      }
    }
    window.toast?.(removed + ' appareil(s) hors ligne nettoyé(s)', 'success');
  } catch(e) {
    window.toast?.('Erreur purge : ' + e.message, 'error');
  }
};

function _renderActivityLog(snap) {
  var el = document.getElementById('cwActivityLog');
  if (!el) return;
  if (snap.empty) {
    el.innerHTML = '<div class="cw-log-empty">Aucune commande récente</div>';
    return;
  }
  var html = '';
  snap.forEach(function(doc) {
    var d = doc.data();
    var time = toMs(d.updatedAt);
    var tStr = time ? new Date(time).toLocaleString('fr-FR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }) : '';
    var badge = d.status === 'done' ? 'Terminé' : d.status === 'error' ? 'Erreur' : d.status === 'cancelled' ? 'Annulé' : 'En cours';
    var pillCls = d.status === 'done' ? 'ok' : d.status === 'error' ? 'err' : 'run';
    var label = (d.payload && d.payload.prompt) ? d.payload.prompt : (d.type || 'commande');
    html += '<div class="cw-log-row">' +
      '<span class="cw-log-pill ' + pillCls + '">' + badge + '</span>' +
      '<span class="cw-log-label">' + esc(String(label).slice(0, 90)) + '</span>' +
      '<span class="cw-log-time">' + esc(tStr) + '</span>' +
    '</div>';
  });
  el.innerHTML = html;
}

window.cwCmd = cwCmd;
window.loadCloudWorks = loadCloudWorks;
})();
