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
    var isMobile = !!opts.mobile;
    var mode = opts.mode === 'link' ? 'link' : 'login';

    var origin = (isDesktop || isMobile)
      ? EVA_PUBLIC_ORIGIN
      : ((w.location && w.location.origin && /^https?:/i.test(w.location.origin)) ? w.location.origin : EVA_PUBLIC_ORIGIN);

    var cbUrl = origin.replace(/\/+$/, '') + '/auth/astral-callback';
    var q = [];
    if (isDesktop) q.push('desktop=1');
    if (isMobile) q.push('mobile=1');
    if (mode === 'link' && !isDesktop && !isMobile) q.push('mode=link');
    if (q.length) cbUrl += '?' + q.join('&');

    var appName = isDesktop ? 'E.V.A Desktop' : (isMobile ? 'E.V.A Mobile' : 'E.V.A');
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

  function _isEmpSessionExpired() {
    // La vérification employé R-TOTP reste acquise définitivement jusqu'à dissociation manuelle
    return false;
  }

  function getAstralIdentitySummary(profile) {
    var p = profile || (w.S && w.S.profile) || {};
    var emp = p.astralEmployee || null;
    var conn = p.astralConnect || null;

    var empExpired = _isEmpSessionExpired(emp);
    var empHasExplicitGrade = !!(emp && emp.gradeLevel !== undefined && emp.gradeLevel !== null);
    var empGradeLevel = empHasExplicitGrade ? Number(emp.gradeLevel || 0) : 0;
    var connGradeLevel = conn ? Number(conn.gradeLevel || 0) : 0;
    var hasCertifiedEmployee = !!(emp && emp.certified && !emp.revoked && !empExpired && (!empHasExplicitGrade || empGradeLevel > 0));
    var hasAstralConnect = !!(conn && conn.linked);
    var connectIsEmployee = !!(hasAstralConnect && conn.isEmployee && connGradeLevel > 0);

    var gradeLevel = hasCertifiedEmployee
      ? (empHasExplicitGrade ? empGradeLevel : Math.max(0, connGradeLevel))
      : (hasAstralConnect ? Math.max(0, connGradeLevel) : 0);
    var isInternalAccredited = (hasCertifiedEmployee || connectIsEmployee) && gradeLevel > 0;
    var grade = isInternalAccredited
      ? (hasCertifiedEmployee ? String(emp.grade || '') : String(conn.grade || ''))
      : '0';
    var roleTitle = isInternalAccredited
      ? (hasCertifiedEmployee ? (emp.roleTitle || 'Employé Astral') : (conn.roleTitle || ''))
      : '';
    var employeeId = isInternalAccredited
      ? ((hasCertifiedEmployee && emp.employeeId) || (connectIsEmployee && conn.employeeId) || null)
      : null;
    var certifiedDisplayName = isInternalAccredited
      ? ((hasCertifiedEmployee && emp.displayName) || (connectIsEmployee && conn.displayName) || p.certifiedDisplayName || null)
      : null;
    var isCertifiedPseudoLocked = !!(certifiedDisplayName && isInternalAccredited);

    var discordUsername = isInternalAccredited
      ? ((hasCertifiedEmployee && emp.discordUsername) || (hasAstralConnect && conn.discordUsername) || null)
      : null;

    var hasDevKey = !!(p.devKey || (p.role && p.role !== 'user') || p.devKeyLabel);
    var isVerifiedInternalAstral = !!(hasDevKey && isInternalAccredited && gradeLevel > 0);
    var assignedMail = String(
      p.astralMailAddress ||
      (conn && (conn.astralMailAddress || conn.mailAddress)) ||
      (emp && (emp.astralMailAddress || emp.mailAddress)) ||
      ''
    ).trim();
    var hasAstralMailbox = !!(
      (isInternalAccredited && gradeLevel >= 4) ||
      /@astraltechnologie\.fr$/i.test(assignedMail)
    );

    return {
      hasCertifiedEmployee: hasCertifiedEmployee,
      hasAstralConnect: hasAstralConnect,
      connectIsEmployee: connectIsEmployee,
      isEmployee: isInternalAccredited,
      isVerifiedInternalAstral: isVerifiedInternalAstral,
      hasAstralMailbox: hasAstralMailbox,
      assignedAstralMail: /@astraltechnologie\.fr$/i.test(assignedMail) ? assignedMail : '',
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
      hasDevKey: hasDevKey,
      devRole: p.role || 'user',
      devLabel: p.devKeyLabel || null,
      devColor: p.devKeyColor || null,
      devEmoji: p.devKeyEmoji || null
    };
  }

  function buildAstralPromptContext(profile, keyPersonality) {
    var sum = getAstralIdentitySummary(profile);
    // Règle stricte : un utilisateur standard (Level 0 / sans clé dev + accès employé vérifié grade > 0)
    // ne doit recevoir AUCUNE mention de grade, d'accréditation ni d'outils internes Astral.
    if (!sum.isVerifiedInternalAstral) {
      return '';
    }
    var lines = ['[ IDENTITÉ & ACCRÉDITATION ASTRAL DE L\'UTILISATEUR ]'];

    if (sum.hasCertifiedEmployee) {
      lines.push(
        '- Statut Employé Astral R-TOTP : CERTIFIÉ (vérifié via code rotatif 60 s usage unique).' +
        (sum.certifiedDisplayName ? ' Pseudo officiel verrouillé : ' + sum.certifiedDisplayName + '.' : '') +
        (sum.employeeId ? ' Matricule : ' + sum.employeeId + '.' : '') +
        (sum.roleTitle ? ' Rôle Astral Hub : ' + sum.roleTitle + (sum.grade ? ' (Grade ' + sum.grade + ')' : '') + '.' : '') +
        (sum.discordUsername ? ' Discord lié : ' + sum.discordUsername + '.' : '')
      );
    } else if (sum.connectIsEmployee) {
      lines.push(
        '- Employé Astral (SSO vérifié) :' +
        (sum.employeeId ? ' ' + sum.employeeId : '') +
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

  var ASTRAL_BRAND_KIT = {
    astralLogo: ASTRAL_HUB_ORIGIN + '/brand/astral-logo.svg',
    astralLogoWhite: ASTRAL_HUB_ORIGIN + '/brand/astral-logo-white.png',
    astralTechLogo: ASTRAL_HUB_ORIGIN + '/brand/astral-technologie.svg',
    astralSecurityLogo: ASTRAL_HUB_ORIGIN + '/brand/astral-security.svg',
    astralStudioLogo: ASTRAL_HUB_ORIGIN + '/brand/astral-studio.svg',
    evaLogo: EVA_PUBLIC_ORIGIN + '/assets/images/eva-logo.png',
    evaLogoSvg: EVA_PUBLIC_ORIGIN + '/assets/images/eva-logo.svg',
    evaIcon: EVA_PUBLIC_ORIGIN + '/assets/images/eva-icon.png',
    freeApis: {
      meteo: 'https://api.open-meteo.com/v1/forecast',
      geocoding: 'https://geocoding-api.open-meteo.com/v1/search',
      nominatim: 'https://nominatim.openstreetmap.org/reverse',
      ipWho: 'https://ipwho.is/',
      wikimedia: 'https://fr.wikipedia.org/api/rest_v1/page/summary/',
      nagerDate: 'https://date.nager.at/api/v3/PublicHolidays/'
    }
  };

  async function _callAstralMailApi(payload, opts) {
    var headers = { 'Content-Type': 'application/json' };
    var u = (w.auth && w.auth.currentUser) || (w.S && w.S.user);
    if (!u || typeof u.getIdToken !== 'function') {
      var authErr = new Error('Connexion Firebase requise.');
      authErr.status = 401;
      authErr.code = 'AUTH_REQUIRED';
      throw authErr;
    }
    headers['Authorization'] = 'Bearer ' + (await u.getIdToken());
    var fetchOpts = {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(payload || {})
    };
    if (opts && opts.signal) fetchOpts.signal = opts.signal;
    var resp = await fetch(_getApiBase() + '/api/astral/mail', fetchOpts);
    var data = await resp.json().catch(function() { return {}; });
    if (!resp.ok || data.ok === false) {
      var err = new Error(data.message || data.error || ('Erreur Astral Mail HTTP ' + resp.status));
      err.status = resp.status;
      err.code = data.code || ('HTTP_' + resp.status);
      err.needsAstralAuth = !!data.needsAstralAuth;
      throw err;
    }
    return data;
  }

  var mailApi = {
    BRAND_KIT: ASTRAL_BRAND_KIT,
    TEMPLATES: [
      { id: 'custom', label: 'Libre (design Astral)' },
      { id: 'support_reply', label: 'Réponse support' },
      { id: 'project_update', label: 'Mise à jour projet' },
      { id: 'invitation', label: 'Invitation' },
      { id: 'newsletter', label: 'Newsletter' },
      { id: 'security_alert', label: 'Alerte sécurité' },
      { id: 'maintenance', label: 'Maintenance' },
      { id: 'welcome', label: 'Bienvenue' }
    ],
    call: _callAstralMailApi,
    status: function() { return _callAstralMailApi({ action: 'status' }); },
    getIdentities: function() { return _callAstralMailApi({ action: 'identities' }); },
    upsertEvaIdentity: function(overrides) {
      return _callAstralMailApi(Object.assign({
        action: 'identity-upsert',
        id: 'eva',
        name: 'E.V.A — Assistante Astral',
        email: 'eva@astraltechnologie.fr',
        projectId: 'p-i3qhju-mxwibu6j',
        signatureTagline: 'E.V.A — Assistante IA Officielle · Astral Technologie',
        logoUrl: ASTRAL_BRAND_KIT.evaLogo,
        avatarUrl: ASTRAL_BRAND_KIT.evaIcon
      }, overrides || {}));
    },
    getInbox: function(folder, limit) {
      return _callAstralMailApi({ action: 'inbox', folder: folder || 'inbox', limit: limit || 40 });
    },
    getOutbox: function(limit) {
      return _callAstralMailApi({ action: 'outbox', limit: limit || 40 });
    },
    markRead: function(id, read) {
      return _callAstralMailApi({ action: 'mark-read', id: id, read: read !== false });
    },
    toggleStar: function(id, starred) {
      return _callAstralMailApi({ action: 'star', id: id, starred: !!starred });
    },
    move: function(id, folder) {
      return _callAstralMailApi({ action: 'move', id: id, folder: folder || 'inbox' });
    },
    deleteInbox: function(id) {
      return _callAstralMailApi({ action: 'delete-inbox', id: id });
    },
    deleteOutbox: function(id) {
      return _callAstralMailApi({ action: 'delete-outbox', id: id });
    },
    getContacts: function() {
      return _callAstralMailApi({ action: 'contacts' });
    },
    saveContact: function(ct) {
      return _callAstralMailApi(Object.assign({ action: 'contact-save' }, ct || {}));
    },
    deleteContact: function(id) {
      return _callAstralMailApi({ action: 'contact-delete', id: id });
    },
    send: function(payload) {
      return _callAstralMailApi(Object.assign({ action: 'send', platform: 'E.V.A' }, payload || {}));
    },
    triggerWelcome: function(opts) {
      return _callAstralMailApi({ action: 'welcome' }, opts);
    },
    sendSupportReply: function(payload) {
      return _callAstralMailApi(Object.assign({ action: 'support-reply', platform: 'E.V.A', template: 'support_reply' }, payload || {}));
    },
    sendReportAlert: function(payload) {
      return _callAstralMailApi(Object.assign({ action: 'report-alert' }, payload || {}));
    }
  };

  var api = {
    ASTRAL_HUB_ORIGIN: ASTRAL_HUB_ORIGIN,
    EVA_PUBLIC_ORIGIN: EVA_PUBLIC_ORIGIN,
    BRAND_KIT: ASTRAL_BRAND_KIT,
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
  w.EVAAstralMail = mailApi;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
