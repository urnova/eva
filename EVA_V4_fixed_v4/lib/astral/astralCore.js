const DEFAULT_HUB_ORIGIN = 'https://www.astraltechnologie.fr';
const EMPLOYEE_ID_RE = /^[A-Z]{4}-\d{4}$/;
const TOTP_CODE_RE = /^\d{6}$/;

function createAstralApiError(httpStatus, code, message, extra = {}) {
  const err = new Error(message);
  err.httpStatus = httpStatus;
  err.code = code;
  err.extra = extra;
  return err;
}

function getHubOrigin() {
  return String(process.env.ASTRAL_HUB_ORIGIN || DEFAULT_HUB_ORIGIN).replace(/\/+$/, '');
}

async function parseJsonSafe(resp) {
  try {
    return await resp.json();
  } catch {
    return {};
  }
}

function buildAstralConnectRecord(hubUser, nowIso) {
  const gradeLevel = Math.max(0, Number(hubUser.gradeLevel || 0));
  const isEmployee = !!(hubUser.isEmployee && gradeLevel > 0);
  const mailAddr = String(hubUser.astralMailAddress || hubUser.mailAddress || '').trim();
  return {
    linked: true,
    astralUid: hubUser.uid || null,
    email: hubUser.email || null,
    displayName: hubUser.displayName || null,
    photoURL: hubUser.photoURL || null,
    grade: String(gradeLevel > 0 && hubUser.grade != null ? hubUser.grade : '0'),
    gradeLevel,
    roleTitle: isEmployee ? (hubUser.roleTitle || null) : null,
    employeeId: isEmployee ? (hubUser.employeeId || null) : null,
    isEmployee,
    ...(/@astraltechnologie\.fr$/i.test(mailAddr) ? { astralMailAddress: mailAddr } : {}),
    discordLinked: !!hubUser.discordLinked,
    discordUsername: hubUser.discordUsername || null,
    verifiedAt: nowIso
  };
}

function buildAstralEmployeeRecord(emp, data, fallbackId, nowIso) {
  return {
    certified: true,
    persistentSession: true,
    uid: emp.uid || null,
    email: emp.email || null,
    employeeId: String(emp.employeeId || fallbackId || '').toUpperCase(),
    displayName: emp.displayName || null,
    photoURL: emp.photoURL || null,
    grade: String(emp.grade != null ? emp.grade : '2'),
    gradeLevel: Number(emp.gradeLevel != null ? emp.gradeLevel : 2),
    roleTitle: emp.roleTitle || 'Employé Astral',
    discordUsername: emp.discordUsername || null,
    experimentalEnabled: data.experimentalEnabled !== false,
    sessionToken: data.sessionToken || null,
    verifiedAt: nowIso
  };
}

function mapEmployeeVerifyError(status, data) {
  const serverMsg = data && (data.error || data.message);
  if (serverMsg) return String(serverMsg);
  switch (status) {
    case 400: return 'Identifiant (AAAA-0000) ou code à 6 chiffres invalide.';
    case 401: return 'Code rotatif invalide, déjà utilisé ou expiré (fenêtre 60 s).';
    case 403: return 'Grade insuffisant ou compte employé suspendu.';
    case 404: return 'Identifiant employé inconnu sur Astral Hub.';
    case 429: return 'Trop de tentatives (limite 5 / 15 min). Veuillez patienter avant de réessayer.';
    default: return `Échec de vérification Astral Hub (HTTP ${status}).`;
  }
}

async function resolveOrCreateEvaFirebaseUser(hubUser, authApi) {
  const email = hubUser.email ? String(hubUser.email).trim() : '';
  const hubUid = hubUser.uid ? String(hubUser.uid).trim() : '';

  if (email) {
    try {
      return await authApi.getUserByEmail(email);
    } catch (err) {
      if (err?.code !== 'auth/user-not-found') throw err;
    }
  }

  if (hubUid) {
    try {
      const existingByUid = await authApi.getUser(hubUid);
      if (!email || !existingByUid.email || existingByUid.email.toLowerCase() === email.toLowerCase()) {
        return existingByUid;
      }
    } catch (err) {
      if (err?.code !== 'auth/user-not-found') throw err;
    }
  }

  const createPayload = {
    ...(email ? { email, emailVerified: true } : {}),
    ...(hubUser.displayName ? { displayName: String(hubUser.displayName) } : {}),
    ...(hubUser.photoURL ? { photoURL: String(hubUser.photoURL) } : {})
  };

  if (hubUid) {
    try {
      return await authApi.createUser({ uid: hubUid, ...createPayload });
    } catch (err) {
      if (err?.code !== 'auth/uid-already-exists') throw err;
    }
  }
  return await authApi.createUser(createPayload);
}

export async function handleAstralAuthAction(req, _res, deps = {}) {
  const fetchFn = deps.fetchFn || globalThis.fetch;
  const authApi = deps.adminAuth;
  const dbApi = deps.db;
  const verifyReq = deps.verifyFirebaseRequest;
  const hubOrigin = (deps.hubOrigin || getHubOrigin()).replace(/\/+$/, '');

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const action = String(body.action || '').trim();
  const nowIso = new Date().toISOString();

  if (action === 'sso-login' || action === 'sso-link') {
    const token = String(body.token || '').trim();
    if (!token) {
      throw createAstralApiError(400, 'MISSING_ASTRAL_TOKEN', 'Jeton Astral Connect manquant.');
    }

    let authUid = null;
    if (action === 'sso-link') {
      const verifiedReq = await verifyReq(req);
      authUid = verifiedReq.uid;
    }

    const verifyUrl = `${hubOrigin}/api/connect/verify?token=${encodeURIComponent(token)}`;
    const hubResp = await fetchFn(verifyUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' }
    });
    const hubData = await parseJsonSafe(hubResp);
    const hubUser = (hubData && hubData.user && typeof hubData.user === 'object') ? hubData.user : hubData;

    if (!hubResp.ok || !hubData || hubData.valid !== true || !hubUser || (!hubUser.uid && !hubUser.email)) {
      throw createAstralApiError(
        hubResp.status === 429 ? 429 : 401,
        'INVALID_ASTRAL_TOKEN',
        (hubData && (hubData.error || hubData.message)) || 'Jeton Astral Connect invalide ou expiré.'
      );
    }

    const astralConnect = buildAstralConnectRecord(hubUser, nowIso);
    const isDowngradedToL0 = !astralConnect.isEmployee || astralConnect.gradeLevel <= 0;

    if (action === 'sso-link') {
      const userRef = dbApi.collection('users').doc(authUid);
      const userSnap = await userRef.get();
      const existingData = userSnap.exists ? (userSnap.data() || {}) : {};
      const certifiedEmployeeActive = !!(existingData.astralEmployee && existingData.astralEmployee.certified && Number(existingData.astralEmployee.gradeLevel || 0) > 0 && existingData.astralEmployee.displayName);

      const updatePayload = { astralConnect };
      if (isDowngradedToL0) {
        updatePayload.astralEmployee = null;
        updatePayload.certifiedDisplayName = null;
      } else if (hubUser.displayName) {
        updatePayload.certifiedDisplayName = String(hubUser.displayName);
        if (!certifiedEmployeeActive) {
          updatePayload.displayName = String(hubUser.displayName);
        }
      }
      if (!existingData.photoURL && hubUser.photoURL) {
        updatePayload.photoURL = String(hubUser.photoURL);
      }

      await userRef.set(updatePayload, { merge: true });
      await userRef.collection('astralPrivate').doc('session').set({
        ssoToken: token,
        astralUid: hubUser.uid || null,
        email: hubUser.email || null,
        gradeLevel: astralConnect.gradeLevel,
        ...(isDowngradedToL0 ? { employeeSessionToken: null, employeeId: null } : {}),
        ssoUpdatedAt: nowIso
      }, { merge: true });
      return {
        status: 200,
        body: {
          ok: true,
          action: 'sso-link',
          astralConnect,
          revoked: isDowngradedToL0,
          mailSessionReady: astralConnect.gradeLevel >= 4 || !!astralConnect.astralMailAddress,
          certifiedDisplayName: isDowngradedToL0 ? null : (updatePayload.certifiedDisplayName || existingData.certifiedDisplayName || null)
        }
      };
    }

    const firebaseUser = await resolveOrCreateEvaFirebaseUser(hubUser, authApi);
    const evaUid = firebaseUser.uid;
    const userRef = dbApi.collection('users').doc(evaUid);
    const userSnap = await userRef.get();
    const existingData = userSnap.exists ? (userSnap.data() || {}) : {};

    let onboardingCompleted = true;
    if (!userSnap.exists) {
      onboardingCompleted = false;
      await userRef.set({
        email: hubUser.email || firebaseUser.email || '',
        displayName: hubUser.displayName || (hubUser.email ? hubUser.email.split('@')[0] : 'Utilisateur Astral'),
        photoURL: hubUser.photoURL || firebaseUser.photoURL || null,
        role: 'user',
        onboardingCompleted: false,
        preferences: {
          aiProvider: 'pollinations',
          voiceProvider: 'native',
          voiceLang: 'fr-FR'
        },
        astralConnect,
        ...(astralConnect.isEmployee && hubUser.displayName ? { certifiedDisplayName: String(hubUser.displayName) } : {})
      }, { merge: true });
    } else {
      onboardingCompleted = existingData.onboardingCompleted !== false;
      const patch = { astralConnect };
      if (!existingData.photoURL && hubUser.photoURL) patch.photoURL = String(hubUser.photoURL);
      if (isDowngradedToL0) {
        patch.astralEmployee = null;
        patch.certifiedDisplayName = null;
      } else if (hubUser.displayName) {
        patch.certifiedDisplayName = String(hubUser.displayName);
        if (!(existingData.astralEmployee && existingData.astralEmployee.certified && Number(existingData.astralEmployee.gradeLevel || 0) > 0)) {
          patch.displayName = String(hubUser.displayName);
        }
      }
      await userRef.set(patch, { merge: true });
    }

    await userRef.collection('astralPrivate').doc('session').set({
      ssoToken: token,
      astralUid: hubUser.uid || null,
      email: hubUser.email || firebaseUser.email || null,
      gradeLevel: astralConnect.gradeLevel,
      ...(isDowngradedToL0 ? { employeeSessionToken: null, employeeId: null } : {}),
      ssoUpdatedAt: nowIso
    }, { merge: true });

    const customToken = await authApi.createCustomToken(evaUid, {
      astralUid: hubUser.uid || null,
      astralGrade: astralConnect.grade,
      astralIsEmployee: astralConnect.isEmployee
    });

    return {
      status: 200,
      body: {
        ok: true,
        action: 'sso-login',
        customToken,
        evaUid,
        onboardingCompleted,
        user: astralConnect
      }
    };
  }

  if (action === 'employee-verify') {
    const { uid } = await verifyReq(req);
    const employeeId = String(body.employeeId || '').trim().toUpperCase();
    const code = String(body.code || '').replace(/\D/g, '');

    if (!EMPLOYEE_ID_RE.test(employeeId) || !TOTP_CODE_RE.test(code)) {
      throw createAstralApiError(
        400,
        'INVALID_FORMAT',
        'Format attendu : identifiant AAAA-0000 et code R-TOTP à 6 chiffres.'
      );
    }

    const minLevel = Number.isFinite(Number(body.minLevel)) ? Number(body.minLevel) : 2;
    const hubResp = await fetchFn(`${hubOrigin}/api/connect/employee/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        employeeId,
        code,
        minLevel,
        app: 'E.V.A',
        platform: String(body.platform || 'E.V.A')
      })
    });
    const hubData = await parseJsonSafe(hubResp);
    const empData = (hubData && hubData.employee && typeof hubData.employee === 'object') ? hubData.employee : hubData;

    if (!hubResp.ok || !hubData || hubData.valid !== true || !empData || (!empData.employeeId && !empData.uid)) {
      const httpStatus = [400, 401, 403, 404, 429].includes(hubResp.status) ? hubResp.status : 401;
      throw createAstralApiError(
        httpStatus,
        (hubData && hubData.code) || `HUB_HTTP_${httpStatus}`,
        mapEmployeeVerifyError(hubResp.status, hubData),
        { hubStatus: hubResp.status }
      );
    }

    const astralEmployee = buildAstralEmployeeRecord(empData, hubData, employeeId, nowIso);
    if (Number(astralEmployee.gradeLevel || 0) <= 0) {
      throw createAstralApiError(403, 'GRADE_INSUFFICIENT', 'Compte repassé en Level 0 : accès employé révoqué.');
    }
    const empSessionToken = astralEmployee.sessionToken || null;
    const publicAstralEmployee = Object.assign({}, astralEmployee);
    delete publicAstralEmployee.sessionToken;
    const userRef = dbApi.collection('users').doc(uid);
    const existingSnap = await userRef.get();
    const existingData = existingSnap.exists ? (existingSnap.data() || {}) : {};
    const patch = { astralEmployee: publicAstralEmployee };
    if (publicAstralEmployee.displayName) {
      patch.certifiedDisplayName = publicAstralEmployee.displayName;
      patch.displayName = publicAstralEmployee.displayName;
    }
    if (publicAstralEmployee.photoURL && !existingData.photoURL) {
      patch.photoURL = publicAstralEmployee.photoURL;
    }
    if (
      publicAstralEmployee.email &&
      (!existingData.email || String(existingData.email).toLowerCase() === String(publicAstralEmployee.email).toLowerCase())
    ) {
      patch.astralConnect = Object.assign({}, existingData.astralConnect || {}, buildAstralConnectRecord(empData, nowIso), {
        linkedByEmail: true
      });
    }

    await userRef.set(patch, { merge: true });
    if (empSessionToken) {
      await userRef.collection('astralPrivate').doc('session').set({
        employeeSessionToken: empSessionToken,
        employeeId: publicAstralEmployee.employeeId || employeeId,
        gradeLevel: Number(publicAstralEmployee.gradeLevel || 0),
        employeeUpdatedAt: nowIso
      }, { merge: true });
    }

    return {
      status: 200,
      body: {
        ok: true,
        action: 'employee-verify',
        astralEmployee: publicAstralEmployee,
        ...(patch.astralConnect ? { astralConnect: patch.astralConnect } : {}),
        mailSessionReady: !!empSessionToken,
        experimentalEnabled: publicAstralEmployee.experimentalEnabled
      }
    };
  }

  if (action === 'session-check') {
    const { uid } = await verifyReq(req);
    const userRef = dbApi.collection('users').doc(uid);
    const [userSnap, privSnap] = await Promise.all([
      userRef.get(),
      userRef.collection('astralPrivate').doc('session').get().catch(() => ({ exists: false, data: () => ({}) }))
    ]);
    const data = userSnap.exists ? (userSnap.data() || {}) : {};
    const privData = privSnap.exists ? (privSnap.data() || {}) : {};
    const currentEmp = data.astralEmployee || null;
    const sessionToken = String(body.sessionToken || privData.employeeSessionToken || (currentEmp && currentEmp.sessionToken) || '').trim();

    if (!sessionToken) {
      return {
        status: 200,
        body: { ok: true, valid: !!(currentEmp && currentEmp.certified), astralEmployee: currentEmp }
      };
    }

    const verifyUrl = `${hubOrigin}/api/connect/verify?token=${encodeURIComponent(sessionToken)}`;
    const hubResp = await fetchFn(verifyUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' }
    });
    const hubData = await parseJsonSafe(hubResp);
    const empUser = (hubData && hubData.user && typeof hubData.user === 'object') ? hubData.user : hubData;

    if (!hubResp.ok || !hubData || hubData.valid !== true || !empUser || (!empUser.uid && !empUser.employeeId && !empUser.email)) {
      // Ne jamais révoquer la certification permanente quand le JWT Hub 1h arrive à terme
      return {
        status: 200,
        body: { ok: true, valid: !!(currentEmp && currentEmp.certified), astralEmployee: currentEmp }
      };
    }

    const newGradeLevel = Number(empUser.gradeLevel != null ? empUser.gradeLevel : (currentEmp && currentEmp.gradeLevel) || 0);
    if (newGradeLevel <= 0 || empUser.isEmployee === false || empUser.revoked === true) {
      await userRef.set({
        astralEmployee: null,
        certifiedDisplayName: null,
        ...(data.astralConnect ? {
          astralConnect: Object.assign({}, data.astralConnect, {
            grade: '0',
            gradeLevel: 0,
            isEmployee: false,
            roleTitle: null,
            employeeId: null
          })
        } : {})
      }, { merge: true });
      await userRef.collection('astralPrivate').doc('session').set({
        employeeSessionToken: null,
        employeeId: null,
        gradeLevel: 0,
        revokedAt: nowIso
      }, { merge: true });
      return {
        status: 200,
        body: { ok: true, valid: false, revoked: true, astralEmployee: null }
      };
    }

    const refreshed = Object.assign({}, currentEmp || {}, {
      certified: true,
      uid: empUser.uid || (currentEmp && currentEmp.uid) || null,
      employeeId: empUser.employeeId || (currentEmp && currentEmp.employeeId) || null,
      displayName: empUser.displayName || (currentEmp && currentEmp.displayName) || null,
      photoURL: empUser.photoURL || (currentEmp && currentEmp.photoURL) || null,
      grade: String(empUser.grade != null ? empUser.grade : (currentEmp && currentEmp.grade) || '2'),
      gradeLevel: newGradeLevel,
      roleTitle: empUser.roleTitle || (currentEmp && currentEmp.roleTitle) || 'Employé Astral',
      discordUsername: empUser.discordUsername || (currentEmp && currentEmp.discordUsername) || null,
      lastCheckedAt: nowIso
    });
    const patch = { astralEmployee: refreshed };
    if (refreshed.displayName) {
      patch.certifiedDisplayName = refreshed.displayName;
      patch.displayName = refreshed.displayName;
    }
    await userRef.set(patch, { merge: true });

    return {
      status: 200,
      body: { ok: true, valid: true, astralEmployee: refreshed }
    };
  }

  if (action === 'unlink') {
    const { uid } = await verifyReq(req);
    const target = String(body.target || 'employee');
    const userRef = dbApi.collection('users').doc(uid);
    const userSnap = await userRef.get();
    const existing = userSnap.exists ? (userSnap.data() || {}) : {};
    const patch = {};

    if (target === 'employee' || target === 'all') {
      patch.astralEmployee = null;
    }
    if (target === 'connect' || target === 'all') {
      patch.astralConnect = null;
    }

    const keepConnectEmployee = target === 'employee' &&
      existing.astralConnect && existing.astralConnect.linked && existing.astralConnect.isEmployee && existing.astralConnect.displayName;
    const keepRTotpEmployee = target === 'connect' &&
      existing.astralEmployee && existing.astralEmployee.certified && existing.astralEmployee.displayName;

    if (keepConnectEmployee) {
      patch.certifiedDisplayName = existing.astralConnect.displayName;
    } else if (keepRTotpEmployee) {
      patch.certifiedDisplayName = existing.astralEmployee.displayName;
    } else {
      patch.certifiedDisplayName = null;
    }

    await userRef.set(patch, { merge: true });
    const privRef = userRef.collection('astralPrivate').doc('session');
    if (target === 'all') {
      await privRef.delete().catch(() => {});
    } else if (target === 'employee') {
      await privRef.set({ employeeSessionToken: null, employeeUpdatedAt: nowIso }, { merge: true }).catch(() => {});
    } else if (target === 'connect') {
      await privRef.set({ ssoToken: null, ssoUpdatedAt: nowIso }, { merge: true }).catch(() => {});
    }
    return {
      status: 200,
      body: { ok: true, action: 'unlink', target, patch }
    };
  }

  throw createAstralApiError(400, 'INVALID_ACTION', `Action Astral inconnue: ${action}`);
}
