async function activateDevKeyDirect() {
  var inp = document.getElementById('sDevKey');
  if (!inp) return;
  var key = inp.value.trim();
  if (!key) { toast('Entrez une clé développeur', 'error'); return; }
  if (!S.user) { toast('Non connecté', 'error'); return; }
  var statusEl = document.getElementById('sDevKeyStatus');
  if (statusEl) statusEl.textContent = 'Vérification en cours...';
  try {
    var docRef = await db.collection('dev_keys_valid').doc(key).get();
    if (!docRef.exists || !docRef.data().active) {
      if (statusEl) statusEl.innerHTML = '<span style="color:var(--red)">❌ Clé invalide ou inactive</span>';
      toast('Clé invalide', 'error');
      return;
    }
    var data = docRef.data();
    var role = data.role || 'developer';
    var label = data.label || role;
    var keyPersonality = data.personality || null;
    var labelColor = data.labelColor || null;
    var labelEmoji = data.labelEmoji || null;
    var updateData = { role: role, devKey: key, devKeyLabel: label, keyPersonality: keyPersonality, devKeyColor: labelColor, devKeyEmoji: labelEmoji };
    await db.collection('users').doc(S.user.uid).set(updateData, { merge: true });
    S.profile = Object.assign(S.profile || {}, updateData);
    S.keyPersonality = keyPersonality;
    if (statusEl) statusEl.innerHTML = '<span style="color:var(--cyan)">✅ Clé activée : ' + esc(label) + '</span>';
    toast('Clé développeur activée : ' + label, 'success');
    setTimeout(function() { window.location.reload(); }, 1800);
  } catch(e) {
    console.error('activateDevKeyDirect:', e);
    if (statusEl) statusEl.innerHTML = '<span style="color:var(--red)">Erreur : ' + esc(e.message) + '</span>';
    toast('Erreur validation clé', 'error');
  }
}
window.activateDevKeyDirect = activateDevKeyDirect;

async function deactivateDevKeyDirect() {
  if (!S.user) return;
  if (!confirm('Désactiver la clé développeur et revenir au rôle utilisateur ?')) return;
  try {
    await db.collection('users').doc(S.user.uid).set({ role: 'user', devKey: null, devKeyLabel: null, devKeyColor: null, devKeyEmoji: null }, { merge: true });
    S.profile = Object.assign(S.profile || {}, { role: 'user', devKey: null, devKeyLabel: null, devKeyColor: null, devKeyEmoji: null });
    toast('Clé désactivée', 'info');
    setTimeout(function() { window.location.reload(); }, 1500);
  } catch(e) { toast('Erreur désactivation', 'error'); }
}
window.deactivateDevKeyDirect = deactivateDevKeyDirect;

/* ═══════════════════════════════════════════════════
   DELETE ACCOUNT — Double validation OTP e-mail 6 chiffres (Astral Mail)
   Suppression serveur complète (Firestore + Firebase Auth) puis déconnexion → vitrine
═══════════════════════════════════════════════════ */
var _delOtpCooldownTimer = null;

function _closeDeleteAccountModal() {
  if (_delOtpCooldownTimer) { clearInterval(_delOtpCooldownTimer); _delOtpCooldownTimer = null; }
  var m = document.getElementById('evaDeleteAccountModal');
  if (m) m.remove();
}

function _setDelStatus(msg, kind) {
  var el = document.getElementById('evaDelStatus');
  if (!el) return;
  if (!msg) { el.style.display = 'none'; el.textContent = ''; return; }
  var map = {
    error:   ['rgba(239,68,68,0.12)', 'rgba(239,68,68,0.45)', '#fca5a5'],
    success: ['rgba(16,185,129,0.12)', 'rgba(16,185,129,0.42)', '#6ee7b7'],
    info:    ['rgba(0,212,255,0.10)', 'rgba(0,212,255,0.35)', '#7dd3fc']
  }[kind || 'info'];
  el.style.display = 'block';
  el.style.background = map[0];
  el.style.border = '1px solid ' + map[1];
  el.style.color = map[2];
  el.textContent = msg;
}

function _startDelCooldown(sec) {
  if (_delOtpCooldownTimer) clearInterval(_delOtpCooldownTimer);
  var btn = document.getElementById('evaDelResendBtn');
  var left = Math.max(0, Number(sec) || 60);
  if (!btn) return;
  btn.disabled = left > 0;
  btn.textContent = left > 0 ? ('Renvoyer (' + left + 's)') : 'Renvoyer le code';
  if (left <= 0) return;
  _delOtpCooldownTimer = setInterval(function() {
    left--;
    var b = document.getElementById('evaDelResendBtn');
    if (!b) { clearInterval(_delOtpCooldownTimer); _delOtpCooldownTimer = null; return; }
    if (left <= 0) {
      clearInterval(_delOtpCooldownTimer);
      _delOtpCooldownTimer = null;
      b.disabled = false;
      b.textContent = 'Renvoyer le code';
    } else {
      b.disabled = true;
      b.textContent = 'Renvoyer (' + left + 's)';
    }
  }, 1000);
}

async function _requestDeleteOtp() {
  if (!window.EVAAstralMail) {
    _setDelStatus('Module Astral Mail indisponible.', 'error');
    return;
  }
  var sendBtn = document.getElementById('evaDelSendCodeBtn');
  var resendBtn = document.getElementById('evaDelResendBtn');
  if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = 'Envoi en cours…'; }
  if (resendBtn) resendBtn.disabled = true;
  _setDelStatus('Envoi d\'un code à 6 chiffres à votre adresse e-mail…', 'info');
  try {
    var res = await window.EVAAstralMail.call({ action: 'request-delete-otp' });
    var step1 = document.getElementById('evaDelStep1');
    var step2 = document.getElementById('evaDelStep2');
    var emailSpan = document.getElementById('evaDelMaskedEmail');
    if (emailSpan) emailSpan.textContent = res.maskedEmail || (S.user && S.user.email) || 'votre adresse e-mail';
    if (step1) step1.style.display = 'none';
    if (step2) step2.style.display = 'flex';
    _setDelStatus('Code envoyé ! Vérifiez votre boîte e-mail (et les spams). Valable 10 min.', 'success');
    _startDelCooldown(60);
    setTimeout(function() {
      var inp = document.getElementById('evaDelOtpInput');
      if (inp) inp.focus();
    }, 80);
  } catch (e) {
    _setDelStatus((e && e.message) || 'Impossible d\'envoyer le code.', 'error');
    if (sendBtn) { sendBtn.disabled = false; sendBtn.textContent = 'Recevoir mon code par e-mail'; }
    if (resendBtn) resendBtn.disabled = false;
  }
}

async function _confirmDeleteWithOtp() {
  if (!window.EVAAstralMail) {
    _setDelStatus('Module Astral Mail indisponible.', 'error');
    return;
  }
  var inp = document.getElementById('evaDelOtpInput');
  var code = String((inp && inp.value) || '').replace(/\D/g, '');
  if (!/^\d{6}$/.test(code)) {
    _setDelStatus('Saisissez le code à 6 chiffres reçu par e-mail.', 'error');
    if (inp) inp.focus();
    return;
  }
  var btn = document.getElementById('evaDelConfirmBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Suppression définitive…'; }
  _setDelStatus('Vérification du code et effacement complet de vos données…', 'info');
  try {
    await window.EVAAstralMail.call({ action: 'confirm-delete-account', code: code });
    _setDelStatus('Compte supprimé et données effacées. Un e-mail de confirmation vous a été envoyé.', 'success');
    try { if (typeof window.evaPurgeLegacyLocalData === 'function') window.evaPurgeLegacyLocalData(); } catch (_) {}
    try { if (typeof window.evaResetAccountMemory === 'function') window.evaResetAccountMemory(); } catch (_) {}
    try { await auth.signOut(); } catch (_) {}
    if (typeof toast === 'function') toast('Compte supprimé définitivement — e-mail de confirmation envoyé ✓', 'success');
    var dest = (window.eva && typeof window.eva.openExternal === 'function') ? '/app-login.html?deleted=1' : '/';
    setTimeout(function() {
      _closeDeleteAccountModal();
      window.location.href = dest;
    }, 1100);
  } catch (e) {
    _setDelStatus((e && e.message) || 'Code invalide ou erreur lors de la suppression.', 'error');
    if (btn) { btn.disabled = false; btn.textContent = 'Confirmer et supprimer définitivement'; }
  }
}

function deleteMyAccount() {
  if (!S.user || !auth.currentUser) { toast('Non connecté', 'error'); return; }
  _closeDeleteAccountModal();
  var email = esc(S.user.email || (S.profile && S.profile.email) || '');
  var ov = document.createElement('div');
  ov.id = 'evaDeleteAccountModal';
  ov.style.cssText = 'position:fixed;inset:0;z-index:99995;background:rgba(0,0,0,0.78);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:16px;';
  ov.innerHTML =
    '<div style="width:100%;max-width:440px;background:#16161a;border:1px solid rgba(239,68,68,0.42);border-radius:18px;padding:22px;box-shadow:0 32px 90px rgba(0,0,0,0.72);display:flex;flex-direction:column;gap:12px;">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">' +
        '<div style="font-family:Orbitron,monospace;font-size:0.9em;font-weight:800;color:#fca5a5;letter-spacing:0.8px;">SUPPRESSION DU COMPTE</div>' +
        '<button type="button" onclick="_closeDeleteAccountModal()" aria-label="Fermer" style="background:none;border:none;color:#94a3b8;font-size:18px;cursor:pointer;line-height:1;">✕</button>' +
      '</div>' +
      '<div style="font-size:0.78em;color:#cbd5e1;line-height:1.55;">' +
        'Cette action est <strong style="color:#f87171;">irréversible</strong>. Toutes vos données (profil, conversations, mémoire évolutive, notes, événements, rappels, sessions et connexions) seront définitivement effacées.' +
      '</div>' +
      '<div id="evaDelStatus" style="display:none;padding:9px 11px;border-radius:10px;font-size:0.76em;line-height:1.45;"></div>' +
      '<div id="evaDelStep1" style="display:flex;flex-direction:column;gap:10px;">' +
        '<div style="font-size:0.74em;color:#94a3b8;padding:9px 11px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);">' +
          'Un code de sécurité à 6 chiffres sera envoyé à <strong style="color:#f1f5f9;">' + (email || 'votre adresse e-mail') + '</strong>.' +
        '</div>' +
        '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">' +
          '<button type="button" class="btn btn-secondary" onclick="_closeDeleteAccountModal()">Annuler</button>' +
          '<button type="button" id="evaDelSendCodeBtn" class="btn btn-danger" onclick="_requestDeleteOtp()">Recevoir mon code par e-mail</button>' +
        '</div>' +
      '</div>' +
      '<div id="evaDelStep2" style="display:none;flex-direction:column;gap:10px;">' +
        '<div style="font-size:0.74em;color:#cbd5e1;">Saisissez le code à 6 chiffres envoyé à <strong id="evaDelMaskedEmail" style="color:#7dd3fc;"></strong> :</div>' +
        '<input id="evaDelOtpInput" type="text" maxlength="6" inputmode="numeric" autocomplete="one-time-code" placeholder="000000" class="form-input" style="text-align:center;font-family:monospace;font-size:1.35em;letter-spacing:8px;font-weight:800;" oninput="this.value=this.value.replace(/\\D/g,\'\').slice(0,6)" onkeydown="if(event.key===\'Enter\')_confirmDeleteWithOtp()">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
          '<button type="button" id="evaDelResendBtn" class="btn btn-secondary" style="font-size:0.74em;padding:6px 10px;" onclick="_requestDeleteOtp()">Renvoyer le code</button>' +
          '<button type="button" class="btn btn-secondary" style="font-size:0.74em;padding:6px 10px;" onclick="_closeDeleteAccountModal()">Annuler</button>' +
        '</div>' +
        '<button type="button" id="evaDelConfirmBtn" class="btn btn-danger" style="width:100%;" onclick="_confirmDeleteWithOtp()">Confirmer et supprimer définitivement</button>' +
      '</div>' +
    '</div>';
  ov.addEventListener('click', function(e) { if (e.target === ov) _closeDeleteAccountModal(); });
  document.body.appendChild(ov);
}
window.deleteMyAccount = deleteMyAccount;
window._closeDeleteAccountModal = _closeDeleteAccountModal;
window._requestDeleteOtp = _requestDeleteOtp;
window._confirmDeleteWithOtp = _confirmDeleteWithOtp;

/* ═══════════════════════════════════════════════════
   ABOUT MODAL — À propos d'EVA
═══════════════════════════════════════════════════ */
function openAboutModal() {
  var m = document.getElementById('aboutModal');
  if (!m) return;
  if (window.eva && window.eva.app && typeof window.eva.app.version === 'function') {
    window.eva.app.version().then(function(v) {
      var lbl = document.getElementById('aboutVersionLabel');
      if (lbl && v) lbl.textContent = 'E.V.A Desktop · v' + v + ' (V1.0 Stable)';
    }).catch(function() {});
  }
  m.style.display = 'flex';
  document.body.style.overflow = 'hidden';
}
function closeAboutModal() {
  var m = document.getElementById('aboutModal');
  if (!m) return;
  m.style.display = 'none';
  document.body.style.overflow = '';
}
window.openAboutModal = openAboutModal;
window.closeAboutModal = closeAboutModal;
document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') {
    var m = document.getElementById('aboutModal');
    if (m && m.style.display === 'flex') closeAboutModal();
  }
});
document.addEventListener('click', function(e) {
  var m = document.getElementById('aboutModal');
  if (m && e.target === m) closeAboutModal();
});

/* ═══════════════════════════════════════════════════
   EVA PANEL TOGGLE
═══════════════════════════════════════════════════ */
function toggleEvaPanelSetting(show) {
  S.config.showEvaPanel = show;
  saveCfg();
  var panel = document.getElementById('evaPanel');
  if (!panel) return;
  if (show) {
    panel.classList.remove('collapsed');
    S.evaOpen = true;
    /* 3D character removed in D2 */
  } else {
    panel.classList.add('collapsed');
    S.evaOpen = false;
  }
  _syncQuickStrip(show);
  var btn = document.getElementById('evaToggleBtn');
  if (btn) btn.style.opacity = show ? '1' : '0.5';
}
window.toggleEvaPanelSetting = toggleEvaPanelSetting;

function applyEvaPanelPreference() {
  var show = S.config.showEvaPanel !== false;
  var panel = document.getElementById('evaPanel');
  if (!panel) return;
  if (!show) {
    panel.classList.add('collapsed');
    S.evaOpen = false;
    var btn = document.getElementById('evaToggleBtn');
    if (btn) btn.style.opacity = '0.5';
    _syncQuickStrip(false);
  }
}

function _syncQuickStrip() {
  /* Quick strip toujours visible — indépendant de l'état EVA */
}

/* ═══════════════════════════════════════════════════
   NOTES
═══════════════════════════════════════════════════ */