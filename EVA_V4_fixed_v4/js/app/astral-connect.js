/* ═══════════════════════════════════════════════════════════════
   E.V.A — ASTRAL CONNECT (SSO) & EMPLOYÉ R-TOTP
   Intégration Astral Hub + cohabitation Clés Développeur Firebase
   ═══════════════════════════════════════════════════════════════ */
(function(w) {
  'use strict';

  var ASTRAL_HUB_ORIGIN = 'https://www.astraltechnologie.fr';
  var EVA_PUBLIC_ORIGIN = 'https://eva.astraltechnologie.fr';
  var EMPLOYEE_ID_RE = /^[A-Z]{4}-\d{4}$/;
  var TOTP_CODE_RE = /^\d{6}$/;

  function _getApiBase() {
    if (w.__EVA_API_BASE__) return String(w.__EVA_API_BASE__).replace(/\/+$/, '');
    if (w.eva || (w.location && w.location.protocol === 'file:')) {
      return EVA_PUBLIC_ORIGIN;
    }
    return '';
  }

  function _isDesktopApp() {
    return !!(w.eva && typeof w.eva.openExternal === 'function') ||
           !!(w.location && w.location.protocol === 'file:');
  }

  /**
   * Auto-formatage identifiant employé Astral Hub : AAAA-0000
   * Suit strictement le manuel Astral Employee TOTP.
   */
  function formatEmployeeIdInput(raw, prev) {
    var clean = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length > 8) clean = clean.slice(0, 8);
    var prevStr = String(prev || '');
    var deleting = prevStr.length > String(raw || '').length;
    if (clean.length > 4) {
      return clean.slice(0, 4) + '-' + clean.slice(4);
    }
    if (clean.length === 4 && !deleting) {
      return clean + '-';
    }
    return clean;
  }

  function formatTotpCodeInput(raw) {
    return String(raw || '').replace(/\D/g, '').slice(0, 6);
  }

  function buildAstralConnectUrl(options) {
    var opts = options || {};
    var isDesktop = typeof opts.desktop === 'boolean' ? opts.desktop : _isDesktopApp();
    var mode = opts.mode === 'link' ? 'link' : 'login';

    var origin = isDesktop
      ? EVA_PUBLIC_ORIGIN
      : ((w.location && w.location.origin && /^https?:/i.test(w.location.origin)) ? w.location.origin : EVA_PUBLIC_ORIGIN);

    var cbUrl = origin.replace(/\/+$/, '') + '/auth/astral-callback';
    var q = [];
    if (isDesktop) q.push('desktop=1');
    if (mode === 'link' && !isDesktop) q.push('mode=link');
    if (q.length) cbUrl += '?' + q.join('&');

    var appName = isDesktop ? 'E.V.A Desktop' : 'E.V.A';
    return ASTRAL_HUB_ORIGIN + '/astral-connect?app=' + encodeURIComponent(appName) +
      '&redirect=' + encodeURIComponent(cbUrl) +
      '&scope=' + encodeURIComponent('profile grade discord');
  }

  function loginWithAstralConnect(options) {
    var opts = options || {};
    var url = buildAstralConnectUrl(opts);
    if (_isDesktopApp() && w.eva && typeof w.eva.openExternal === 'function') {
      w.eva.openExternal(url);
      return { openedExternal: true, url: url };
    }
    if (w.location) w.location.href = url;
    return { openedExternal: false, url: url };
  }

  async function _callAstralApi(payload, requireAuth) {
    var headers = { 'Content-Type': 'application/json' };
    var u = (w.auth && w.auth.currentUser) || (w.S && w.S.user);
    if (requireAuth) {
      if (!u || typeof u.getIdToken !== 'function') {
        throw new Error('Connexion Firebase requise.');
      }
      headers['Authorization'] = 'Bearer ' + (await u.getIdToken());
    } else if (u && typeof u.getIdToken === 'function') {
      try {
        headers['Authorization'] = 'Bearer ' + (await u.getIdToken());
      } catch (_) {}
    }

    var resp = await fetch(_getApiBase() + '/api/astral/auth', {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(payload || {})
    });
    var data = await resp.json().catch(function() { return {}; });
    if (!resp.ok || data.ok === false) {
      var err = new Error(data.message || ('Erreur HTTP ' + resp.status));
      err.status = resp.status;
      err.code = data.code || ('HTTP_' + resp.status);
      throw err;
    }
    return data;
  }

  async function verifyEmployeeRTotp(employeeId, code) {
    var cleanId = String(employeeId || '').trim().toUpperCase();
    var cleanCode = formatTotpCodeInput(code);
    if (!EMPLOYEE_ID_RE.test(cleanId)) {
      throw new Error('Identifiant employé invalide (format attendu : AAAA-0000).');
    }
    if (!TOTP_CODE_RE.test(cleanCode)) {
      throw new Error('Le code rotatif R-TOTP doit contenir exactement 6 chiffres.');
    }

    var res = await _callAstralApi({
      action: 'employee-verify',
      employeeId: cleanId,
      code: cleanCode,
      minLevel: 2
    }, true);

    if (w.S) {
      var empPatch = { astralEmployee: res.astralEmployee };
      if (res.astralConnect) {
        empPatch.astralConnect = res.astralConnect;
      }
      if (res.astralEmployee && res.astralEmployee.displayName) {
        empPatch.displayName = res.astralEmployee.displayName;
        empPatch.certifiedDisplayName = res.astralEmployee.displayName;
      }
      w.S.profile = Object.assign({}, w.S.profile || {}, empPatch);
      if (res.astralEmployee && res.astralEmployee.photoURL && !w.S.profile.photoURL) {
        w.S.profile.photoURL = res.astralEmployee.photoURL;
      }
      if (typeof w.renderUserUI === 'function') w.renderUserUI(w.S.profile);
      if (typeof w.setupReportsAccess === 'function') w.setupReportsAccess();
    }
    return res;
  }

  async function checkEmployeeSession() {
    var res = await _callAstralApi({ action: 'session-check' }, true);
    if (w.S && w.S.profile && res.astralEmployee) {
      w.S.profile.astralEmployee = res.astralEmployee;
      if (!res.valid && !(w.S.profile.astralConnect && w.S.profile.astralConnect.isEmployee)) {
        w.S.profile.certifiedDisplayName = null;
      }
      if (typeof w.renderUserUI === 'function') w.renderUserUI(w.S.profile);
      if (typeof w.setupReportsAccess === 'function') w.setupReportsAccess();
    }
    return res;
  }

  async function unlinkAstralAccess(target) {
    var tgt = target || 'employee';
    var res = await _callAstralApi({ action: 'unlink', target: tgt }, true);
    if (w.S && w.S.profile && res.patch) {
      w.S.profile = Object.assign({}, w.S.profile, res.patch);
      if (typeof w.renderUserUI === 'function') w.renderUserUI(w.S.profile);
      if (typeof w.setupReportsAccess === 'function') w.setupReportsAccess();
    }
    return res;
  }

  function _isEmpSessionExpired(emp) {
    if (!emp || !emp.expiresAt) return false;
    var ts = Date.parse(emp.expiresAt);
    return Number.isFinite(ts) && ts <= Date.now();
  }

  function getAstralIdentitySummary(profile) {
    var p = profile || (w.S && w.S.profile) || {};
    var emp = p.astralEmployee || null;
    var conn = p.astralConnect || null;

    var empExpired = _isEmpSessionExpired(emp);
    var hasCertifiedEmployee = !!(emp && emp.certified && !empExpired);
    var hasAstralConnect = !!(conn && conn.linked);
    var connectIsEmployee = !!(hasAstralConnect && conn.isEmployee);

    var gradeLevel = hasCertifiedEmployee
      ? Number(emp.gradeLevel || 0)
      : (hasAstralConnect ? Number(conn.gradeLevel || 0) : 0);
    var grade = hasCertifiedEmployee
      ? String(emp.grade || '')
      : (hasAstralConnect ? String(conn.grade || '') : '');
    var roleTitle = hasCertifiedEmployee
      ? (emp.roleTitle || 'Employé Astral')
      : (hasAstralConnect ? (conn.roleTitle || '') : '');
    var employeeId = (hasCertifiedEmployee && emp.employeeId) ||
      (emp && emp.employeeId) ||
      (hasAstralConnect && conn.employeeId) || null;
    var certifiedDisplayName = (hasCertifiedEmployee && emp.displayName) ||
      (connectIsEmployee && conn.displayName) ||
      p.certifiedDisplayName || null;
    var isCertifiedPseudoLocked = !!(certifiedDisplayName && (hasCertifiedEmployee || connectIsEmployee));

    var discordUsername = (hasCertifiedEmployee && emp.discordUsername) ||
      (hasAstralConnect && conn.discordUsername) || null;

    return {
      hasCertifiedEmployee: hasCertifiedEmployee,
      hasAstralConnect: hasAstralConnect,
      connectIsEmployee: connectIsEmployee,
      isEmployee: hasCertifiedEmployee || connectIsEmployee,
      isSessionExpired: !!(emp && emp.certified === false && emp.expiredAt) || empExpired,
      isCertifiedPseudoLocked: isCertifiedPseudoLocked,
      certifiedDisplayName: certifiedDisplayName,
      employeeId: employeeId,
      grade: grade,
      gradeLevel: gradeLevel,
      roleTitle: roleTitle,
      discordUsername: discordUsername,
      expiresAt: emp ? (emp.expiresAt || null) : null,
      verifiedAt: (emp && emp.verifiedAt) || (conn && conn.verifiedAt) || null,
      hasDevKey: !!(p.devKey || (p.role && p.role !== 'user') || p.devKeyLabel),
      devRole: p.role || 'user',
      devLabel: p.devKeyLabel || null,
      devColor: p.devKeyColor || null,
      devEmoji: p.devKeyEmoji || null
    };
  }

  function buildAstralPromptContext(profile, keyPersonality) {
    var sum = getAstralIdentitySummary(profile);
    var lines = [];

    if (sum.hasCertifiedEmployee || sum.hasAstralConnect || sum.hasDevKey) {
      lines.push('[ IDENTITÉ & ACCRÉDITATION ASTRAL DE L\'UTILISATEUR ]');
    }

    if (sum.hasCertifiedEmployee) {
      lines.push(
        '- Statut Employé Astral R-TOTP : CERTIFIÉ (vérifié via code rotatif 60 s usage unique).' +
        (sum.certifiedDisplayName ? ' Pseudo officiel verrouillé : ' + sum.certifiedDisplayName + '.' : '') +
        (sum.employeeId ? ' Matricule : ' + sum.employeeId + '.' : '') +
        (sum.roleTitle ? ' Rôle Astral Hub : ' + sum.roleTitle + (sum.grade ? ' (Grade ' + sum.grade + ')' : '') + '.' : '') +
        (sum.discordUsername ? ' Discord lié : ' + sum.discordUsername + '.' : '')
      );
    } else if (sum.hasAstralConnect) {
      lines.push(
        '- Astral Connect SSO : Compte Astral Hub lié' +
        (sum.connectIsEmployee ? ' (Employé Astral certifié' + (sum.employeeId ? ' ' + sum.employeeId : '') + ')' : '') +
        (sum.roleTitle ? ' · Grade : ' + sum.roleTitle + (sum.grade ? ' (' + sum.grade + ')' : '') : '') +
        (sum.certifiedDisplayName ? ' · Pseudo officiel verrouillé : ' + sum.certifiedDisplayName : '') + '.'
      );
    }

    if (sum.hasDevKey) {
      lines.push(
        '- Clé Développeur Firebase : active (' +
        (sum.devLabel || sum.devRole || 'accréditation interne') +
        ').'
      );
    }

    if (keyPersonality) {
      lines.push(String(keyPersonality).trim());
    }

    return lines.join('\n');
  }

  var api = {
    ASTRAL_HUB_ORIGIN: ASTRAL_HUB_ORIGIN,
    EVA_PUBLIC_ORIGIN: EVA_PUBLIC_ORIGIN,
    formatEmployeeIdInput: formatEmployeeIdInput,
    formatTotpCodeInput: formatTotpCodeInput,
    buildAstralConnectUrl: buildAstralConnectUrl,
    loginWithAstralConnect: loginWithAstralConnect,
    verifyEmployeeRTotp: verifyEmployeeRTotp,
    checkEmployeeSession: checkEmployeeSession,
    unlinkAstralAccess: unlinkAstralAccess,
    getAstralIdentitySummary: getAstralIdentitySummary,
    buildAstralPromptContext: buildAstralPromptContext
  };

  w.EVAAstral = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
