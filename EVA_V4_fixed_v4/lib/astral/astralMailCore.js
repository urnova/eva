const DEFAULT_HUB_ORIGIN = 'https://www.astraltechnologie.fr';
const EVA_PUBLIC_ORIGIN = 'https://eva.astraltechnologie.fr';
const EVA_PROJECT_ID = 'p-i3qhju-mxwibu6j';
const EVA_BRAND_LOGO_URL = `${EVA_PUBLIC_ORIGIN}/assets/images/eva-logo.png`;
const EVA_BRAND_LOGO_SVG = `${EVA_PUBLIC_ORIGIN}/assets/images/eva-logo.svg`;
const EVA_BRAND_ICON_URL = `${EVA_PUBLIC_ORIGIN}/assets/images/eva-icon.png`;
const ASTRAL_BRAND_LOGO_WHITE = `${DEFAULT_HUB_ORIGIN}/brand/astral-logo-white.png`;
const ASTRAL_BRAND_LOGO_SVG = `${DEFAULT_HUB_ORIGIN}/brand/astral-logo.svg`;

const VALID_TEMPLATES = [
  'custom',
  'welcome',
  'password_reset',
  'email_change',
  'support_reply',
  'security_alert',
  'maintenance',
  'project_update',
  'invitation',
  'newsletter'
];

const VALID_PRIORITIES = ['low', 'normal', 'urgent'];

function createAstralMailError(httpStatus, code, message, extra = {}) {
  const err = new Error(message);
  err.httpStatus = httpStatus;
  err.code = code;
  err.extra = extra;
  return err;
}

function getHubOrigin(override) {
  return String(override || process.env.ASTRAL_HUB_ORIGIN || DEFAULT_HUB_ORIGIN).replace(/\/+$/, '');
}

function getMailWebhookSecret() {
  return String(
    process.env.ASTRAL_MAIL_WEBHOOK_SECRET ||
    process.env.ASTRAL_MAIL_SECRET ||
    ''
  ).trim();
}

function getEvaDefaultIdentityId() {
  return String(process.env.ASTRAL_MAIL_EVA_IDENTITY_ID || 'eva').trim();
}

async function parseJsonSafe(resp) {
  try {
    return await resp.json();
  } catch {
    return {};
  }
}

function decodeJwtExpMs(token) {
  if (!token || typeof token !== 'string') return 0;
  const parts = token.split('.');
  if (parts.length !== 3) return 0;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    return Number.isFinite(Number(json && json.exp)) ? Number(json.exp) * 1000 : 0;
  } catch {
    return 0;
  }
}

function isTokenLikelyFresh(token) {
  if (!token) return false;
  const expMs = decodeJwtExpMs(token);
  if (!expMs) return true;
  return expMs > Date.now() + 10_000;
}

function isEvaAdminProfile(profile) {
  const p = profile || {};
  const role = String(p.role || 'user').toLowerCase().trim();
  const label = String(p.devKeyLabel || '').toLowerCase();
  if (['creator_wife', 'wife', 'femme', 'epouse', 'épouse', 'user', 'guest'].includes(role)) return false;
  if (['creator', 'createur', 'créateur', 'developer', 'développeur', 'developpeur'].some((t) => role === t || role.includes(t))) {
    return true;
  }
  if (['femme', 'epouse', 'épouse', 'wife'].some((t) => label.includes(t))) return false;
  if (['creator', 'createur', 'créateur', 'developer', 'développeur', 'developpeur'].some((t) => label.includes(t))) {
    return true;
  }
  const emp = p.astralEmployee;
  return !!(emp && emp.certified && Number(emp.gradeLevel || 0) >= 4);
}

async function loadUserAstralSession(dbApi, uid) {
  const userRef = dbApi.collection('users').doc(uid);
  const [userSnap, privSnap] = await Promise.all([
    userRef.get(),
    userRef.collection('astralPrivate').doc('session').get().catch(() => ({ exists: false, data: () => ({}) }))
  ]);
  const userData = userSnap.exists ? (userSnap.data() || {}) : {};
  const privData = privSnap.exists ? (privSnap.data() || {}) : {};
  const ssoToken = String(privData.ssoToken || '').trim();
  const empToken = String(privData.employeeSessionToken || (userData.astralEmployee && userData.astralEmployee.sessionToken) || '').trim();

  let bestToken = '';
  let tokenSource = '';
  if (isTokenLikelyFresh(ssoToken)) {
    bestToken = ssoToken;
    tokenSource = 'astral-connect';
  } else if (isTokenLikelyFresh(empToken)) {
    bestToken = empToken;
    tokenSource = 'employee-rtotp';
  } else if (ssoToken) {
    bestToken = ssoToken;
    tokenSource = 'astral-connect-expired';
  } else if (empToken) {
    bestToken = empToken;
    tokenSource = 'employee-rtotp-expired';
  }

  return {
    userRef,
    userData,
    privData,
    token: bestToken,
    tokenFresh: isTokenLikelyFresh(bestToken),
    tokenSource,
    hasSsoToken: !!ssoToken,
    hasEmpToken: !!empToken
  };
}

function mapHubMailError(respStatus, data, fallbackMsg) {
  const msg = String((data && (data.error || data.message)) || fallbackMsg || `Erreur Astral Mail (HTTP ${respStatus}).`);
  if (respStatus === 401) {
    return createAstralMailError(
      401,
      'ASTRAL_MAIL_REAUTH_REQUIRED',
      'Session Astral Connect expirée pour Astral Mail : cliquez sur « Synchroniser Astral Connect » pour actualiser votre accès boîte @astraltechnologie.fr.',
      { needsAstralAuth: true, hubStatus: 401 }
    );
  }
  if (respStatus === 403) {
    return createAstralMailError(
      403,
      'ASTRAL_MAIL_FORBIDDEN',
      msg || 'Accès Astral Mail réservé aux membres Level 4+ ou aux comptes disposant d\'une adresse @astraltechnologie.fr attribuée.',
      { hubStatus: 403 }
    );
  }
  if (respStatus === 429) {
    return createAstralMailError(429, 'ASTRAL_MAIL_RATE_LIMIT', msg, { hubStatus: 429 });
  }
  return createAstralMailError(respStatus >= 400 && respStatus < 600 ? respStatus : 502, 'ASTRAL_MAIL_ERROR', msg, { hubStatus: respStatus });
}

async function callHubMail(fetchFn, hubOrigin, subPath, opts = {}) {
  const headers = Object.assign({ Accept: 'application/json' }, opts.headers || {});
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (opts.token) {
    headers['Authorization'] = `Bearer ${opts.token}`;
    headers['X-Astral-Connect-Token'] = opts.token;
  }
  if (opts.secret) {
    headers['X-Mail-Secret'] = opts.secret;
  }
  const url = `${hubOrigin}/api/mail/${String(subPath || '').replace(/^\/+/, '')}`;
  const resp = await fetchFn(url, {
    method: opts.method || 'GET',
    headers,
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {})
  });
  const data = await parseJsonSafe(resp);
  return { resp, data };
}

function sanitizeTemplate(raw) {
  const t = String(raw || 'custom').trim().toLowerCase();
  return VALID_TEMPLATES.includes(t) ? t : 'custom';
}

function sanitizePriority(raw) {
  const p = String(raw || 'normal').trim().toLowerCase();
  return VALID_PRIORITIES.includes(p) ? p : 'normal';
}

function buildEvaSendPayload(input, defaultIdentityId) {
  const to = String(input.to || '').trim();
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    throw createAstralMailError(400, 'INVALID_RECIPIENT', 'Adresse e-mail destinataire invalide.');
  }
  const subject = String(input.subject || '').trim().slice(0, 240);
  if (!subject) {
    throw createAstralMailError(400, 'MISSING_SUBJECT', 'Objet du message requis.');
  }
  const text = String(input.text || input.body || '').trim().slice(0, 40000);
  const html = input.html ? String(input.html).slice(0, 60000) : undefined;
  if (!text && !html) {
    throw createAstralMailError(400, 'MISSING_BODY', 'Contenu du message requis.');
  }
  const template = sanitizeTemplate(input.template);
  const priority = sanitizePriority(input.priority);
  const payload = {
    to,
    subject,
    text: text || '(Message HTML)',
    template,
    priority,
    platform: String(input.platform || 'E.V.A').trim().slice(0, 60),
    includeSignature: input.includeSignature !== false,
    includeLogo: input.includeLogo !== false
  };
  if (html) payload.html = html;
  if (input.identityId) {
    payload.identityId = String(input.identityId).trim().slice(0, 60);
  } else if (defaultIdentityId && input.useEvaIdentity) {
    payload.identityId = defaultIdentityId;
  }
  if (input.replyTo && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(input.replyTo).trim())) {
    payload.replyTo = String(input.replyTo).trim();
  }
  if (input.requestReceipt === true) payload.requestReceipt = true;
  if (input.ctaLabel && input.ctaUrl && /^https?:\/\//i.test(String(input.ctaUrl).trim())) {
    payload.ctaLabel = String(input.ctaLabel).trim().slice(0, 60);
    payload.ctaUrl = String(input.ctaUrl).trim().slice(0, 400);
  }
  return payload;
}

export async function handleAstralMailAction(req, _res, deps = {}) {
  const fetchFn = deps.fetchFn || globalThis.fetch;
  const dbApi = deps.db;
  const verifyReq = deps.verifyFirebaseRequest;
  const hubOrigin = getHubOrigin(deps.hubOrigin);
  const secret = deps.mailSecret !== undefined ? String(deps.mailSecret || '') : getMailWebhookSecret();
  const evaIdentityId = getEvaDefaultIdentityId();

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const action = String(body.action || 'status').trim();
  const verified = await verifyReq(req);
  const uid = verified.uid;
  const session = await loadUserAstralSession(dbApi, uid);
  const userData = session.userData || {};
  const conn = userData.astralConnect || null;
  const emp = userData.astralEmployee || null;
  const gradeLevel = Math.max(
    emp && emp.certified ? Number(emp.gradeLevel || 0) : 0,
    conn && conn.linked ? Number(conn.gradeLevel || 0) : 0
  );
  const linked = !!((conn && conn.linked) || (emp && emp.certified));
  const mailboxEligible = gradeLevel >= 4 || !!(conn && conn.astralMailAddress) || !!(userData.astralMailAddress);

  if (action === 'status') {
    return {
      status: 200,
      body: {
        ok: true,
        linked,
        hasHubToken: !!(session.token && session.tokenFresh),
        tokenExpired: !!(session.token && !session.tokenFresh),
        tokenSource: session.tokenSource || '',
        hasEmployeeSession: !!(emp && emp.certified),
        gradeLevel,
        roleTitle: (emp && emp.certified && emp.roleTitle) || (conn && conn.roleTitle) || '',
        email: (conn && conn.email) || (emp && emp.email) || verified.email || userData.email || '',
        mailboxEligible,
        transactionalEnabled: !!secret,
        evaIdentityId,
        validTemplates: VALID_TEMPLATES,
        brandLogos: {
          astral: ASTRAL_BRAND_LOGO_WHITE,
          astralSvg: ASTRAL_BRAND_LOGO_SVG,
          eva: EVA_BRAND_LOGO_URL,
          evaSvg: EVA_BRAND_LOGO_SVG,
          evaIcon: EVA_BRAND_ICON_URL
        },
        hubOrigin
      }
    };
  }

  if (action === 'welcome') {
    const targetEmail = String(verified.email || userData.email || (conn && conn.email) || '').trim();
    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      return { status: 200, body: { ok: true, skipped: true, reason: 'missing_email' } };
    }
    if (userData.evaWelcomeMailSentAt) {
      return { status: 200, body: { ok: true, skipped: true, reason: 'already_sent' } };
    }
    const displayName = String(userData.displayName || (conn && conn.displayName) || targetEmail.split('@')[0] || 'Utilisateur');
    let sentVia = null;
    let lastError = '';

    if (secret) {
      const payload = buildEvaSendPayload({
        to: targetEmail,
        subject: 'Bienvenue sur E.V.A V1.0 — Assistante IA Astral Technologie',
        template: 'welcome',
        platform: 'E.V.A',
        useEvaIdentity: true,
        text: `Bonjour ${displayName},\n\nBienvenue sur E.V.A V1.0 Stable, l'assistante IA multiplateforme d'Astral Technologie.\n\nVotre compte est désormais configuré avec votre mémoire évolutive, les modèles IA multi-fournisseurs, le mode vocal Live et vos connecteurs Workspace & Astral Mail.\n\nBon démarrage !`,
        ctaLabel: 'Ouvrir E.V.A',
        ctaUrl: `${EVA_PUBLIC_ORIGIN}/chat`
      }, evaIdentityId);

      let { resp, data } = await callHubMail(fetchFn, hubOrigin, 'send', {
        method: 'POST',
        secret,
        body: payload
      });
      if (!resp.ok && payload.identityId) {
        delete payload.identityId;
        ({ resp, data } = await callHubMail(fetchFn, hubOrigin, 'send', {
          method: 'POST',
          secret,
          body: payload
        }));
      }
      if (resp.ok && data && data.ok !== false) {
        sentVia = 'astral-mail-eva';
      } else {
        lastError = (data && (data.error || data.message)) || `HTTP ${resp.status}`;
      }
    }

    if (!sentVia && session.token && session.tokenFresh) {
      const { resp, data } = await callHubMail(fetchFn, hubOrigin, 'welcome', {
        method: 'POST',
        token: session.token,
        body: {}
      });
      if (resp.ok && data && data.ok !== false) {
        sentVia = 'astral-hub-welcome';
      } else if (!lastError) {
        lastError = (data && (data.error || data.message)) || `HTTP ${resp.status}`;
      }
    }

    if (sentVia) {
      await session.userRef.set({ evaWelcomeMailSentAt: new Date().toISOString(), evaWelcomeMailVia: sentVia }, { merge: true });
      return { status: 200, body: { ok: true, sent: true, via: sentVia } };
    }
    return {
      status: 200,
      body: {
        ok: true,
        skipped: true,
        reason: secret ? (lastError || 'hub_send_failed') : 'mail_secret_not_configured'
      }
    };
  }

  if (action === 'report-alert') {
    const alertEmail = String(process.env.EVA_SUPPORT_ALERT_EMAIL || '').trim();
    if (!secret || !alertEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(alertEmail)) {
      return { status: 200, body: { ok: true, skipped: true, reason: 'alert_not_configured' } };
    }
    const prio = String(body.priority || 'medium').toLowerCase();
    const rType = String(body.reportType || 'bug-general');
    const desc = String(body.description || '').trim().slice(0, 1500);
    if (!desc) {
      return { status: 200, body: { ok: true, skipped: true, reason: 'empty_description' } };
    }
    const reporter = String(userData.displayName || verified.email || 'Utilisateur');
    const payload = buildEvaSendPayload({
      to: alertEmail,
      subject: `[E.V.A Rapport ${prio.toUpperCase()}] ${rType} — ${reporter}`,
      template: prio === 'critical' ? 'security_alert' : 'project_update',
      priority: prio === 'critical' || prio === 'high' ? 'urgent' : 'normal',
      platform: 'E.V.A',
      useEvaIdentity: true,
      text: `Nouveau signalement sur E.V.A (${body.source || 'app'}).\n\nAuteur : ${reporter} (${verified.email || userData.email || 'n/a'})\nType : ${rType}\nPriorité : ${prio}\nPlateforme : ${body.platform || 'Web / PC'}\n\nDescription :\n${desc}`,
      ctaLabel: 'Ouvrir E.V.A',
      ctaUrl: `${EVA_PUBLIC_ORIGIN}/chat`
    }, evaIdentityId);

    let { resp, data } = await callHubMail(fetchFn, hubOrigin, 'send', {
      method: 'POST',
      secret,
      body: payload
    });
    if (!resp.ok && payload.identityId) {
      delete payload.identityId;
      ({ resp, data } = await callHubMail(fetchFn, hubOrigin, 'send', {
        method: 'POST',
        secret,
        body: payload
      }));
    }
    return {
      status: 200,
      body: {
        ok: resp.ok,
        sent: resp.ok,
        ...(resp.ok ? {} : { reason: (data && (data.error || data.message)) || `HTTP ${resp.status}` })
      }
    };
  }

  if (action === 'support-reply') {
    if (!isEvaAdminProfile(userData)) {
      throw createAstralMailError(403, 'ADMIN_REQUIRED', 'Action réservée à l\'équipe E.V.A / Astral Technologie.');
    }
    const payload = buildEvaSendPayload({
      to: body.to,
      subject: body.subject || 'Réponse à votre signalement E.V.A',
      text: body.text || body.body,
      template: sanitizeTemplate(body.template || 'support_reply'),
      priority: body.priority || 'normal',
      platform: 'E.V.A',
      identityId: body.identityId,
      useEvaIdentity: !body.identityId,
      ctaLabel: body.ctaLabel || 'Ouvrir E.V.A',
      ctaUrl: body.ctaUrl || `${EVA_PUBLIC_ORIGIN}/chat`
    }, evaIdentityId);

    const authOpts = (session.token && session.tokenFresh)
      ? { token: session.token }
      : (secret ? { secret } : null);
    if (!authOpts) {
      throw createAstralMailError(
        401,
        'ASTRAL_MAIL_REAUTH_REQUIRED',
        'Synchronisez Astral Connect ou configurez ASTRAL_MAIL_WEBHOOK_SECRET pour répondre par Astral Mail.',
        { needsAstralAuth: true }
      );
    }

    let { resp, data } = await callHubMail(fetchFn, hubOrigin, 'send', Object.assign({ method: 'POST', body: payload }, authOpts));
    if (!resp.ok && payload.identityId && resp.status !== 401 && resp.status !== 403) {
      delete payload.identityId;
      ({ resp, data } = await callHubMail(fetchFn, hubOrigin, 'send', Object.assign({ method: 'POST', body: payload }, authOpts)));
    }
    if (!resp.ok) throw mapHubMailError(resp.status, data);
    return { status: 200, body: Object.assign({ ok: true }, data) };
  }

  // Toutes les opérations de boîte @astraltechnologie.fr nécessitent un jeton Astral Connect / R-TOTP valide
  if (!session.token) {
    throw createAstralMailError(
      401,
      'ASTRAL_MAIL_REAUTH_REQUIRED',
      'Liez ou synchronisez votre compte Astral Connect dans Paramètres → Accès & Clés Astral pour accéder à Astral Mail.',
      { needsAstralAuth: true }
    );
  }

  if (action === 'identities') {
    const { resp, data } = await callHubMail(fetchFn, hubOrigin, 'identities', { token: session.token });
    if (!resp.ok) throw mapHubMailError(resp.status, data);
    return { status: 200, body: Object.assign({ ok: true }, data) };
  }

  if (action === 'identity-upsert') {
    const idPayload = {
      id: String(body.id || 'eva').trim().toLowerCase(),
      name: String(body.name || 'E.V.A — Assistante Astral').trim(),
      email: String(body.email || 'eva@astraltechnologie.fr').trim().toLowerCase(),
      projectId: String(body.projectId || EVA_PROJECT_ID).trim(),
      signatureTagline: String(body.signatureTagline || 'E.V.A — Assistante IA Officielle · Astral Technologie').trim(),
      logoUrl: String(body.logoUrl || EVA_BRAND_LOGO_URL).trim(),
      avatarUrl: String(body.avatarUrl || EVA_BRAND_ICON_URL).trim(),
      ...(body.dailyQuota ? { dailyQuota: Number(body.dailyQuota) } : {})
    };
    const { resp, data } = await callHubMail(fetchFn, hubOrigin, 'identities', {
      method: 'POST',
      token: session.token,
      body: idPayload
    });
    if (!resp.ok) throw mapHubMailError(resp.status, data);
    return { status: 200, body: Object.assign({ ok: true }, data) };
  }

  if (action === 'inbox') {
    const qs = new URLSearchParams();
    if (body.folder && body.folder !== 'all') qs.set('folder', String(body.folder));
    if (body.limit) qs.set('limit', String(Math.min(Math.max(Number(body.limit) || 40, 1), 100)));
    const qSuffix = qs.toString() ? `?${qs.toString()}` : '';
    const { resp, data } = await callHubMail(fetchFn, hubOrigin, `inbox${qSuffix}`, { token: session.token });
    if (!resp.ok) throw mapHubMailError(resp.status, data);
    return { status: 200, body: Object.assign({ ok: true }, data) };
  }

  if (action === 'outbox') {
    const qs = new URLSearchParams();
    if (body.limit) qs.set('limit', String(Math.min(Math.max(Number(body.limit) || 40, 1), 100)));
    const qSuffix = qs.toString() ? `?${qs.toString()}` : '';
    const { resp, data } = await callHubMail(fetchFn, hubOrigin, `outbox${qSuffix}`, { token: session.token });
    if (!resp.ok) throw mapHubMailError(resp.status, data);
    return { status: 200, body: Object.assign({ ok: true }, data) };
  }

  if (action === 'mark-read' || action === 'star' || action === 'move') {
    const patchBody = { id: String(body.id || '').trim() };
    if (!patchBody.id) throw createAstralMailError(400, 'MISSING_ID', 'Identifiant du message requis.');
    if (action === 'mark-read') patchBody.read = body.read !== false;
    if (action === 'star') patchBody.starred = body.starred === true;
    if (action === 'move') patchBody.folder = String(body.folder || 'inbox');
    const { resp, data } = await callHubMail(fetchFn, hubOrigin, 'inbox', {
      method: 'PATCH',
      token: session.token,
      body: patchBody
    });
    if (!resp.ok) throw mapHubMailError(resp.status, data);
    return { status: 200, body: Object.assign({ ok: true }, data) };
  }

  if (action === 'delete-inbox' || action === 'delete-outbox') {
    const id = String(body.id || '').trim();
    if (!id) throw createAstralMailError(400, 'MISSING_ID', 'Identifiant du message requis.');
    const ep = action === 'delete-outbox' ? 'outbox' : 'inbox';
    const { resp, data } = await callHubMail(fetchFn, hubOrigin, `${ep}?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      token: session.token
    });
    if (!resp.ok) throw mapHubMailError(resp.status, data);
    return { status: 200, body: Object.assign({ ok: true }, data) };
  }

  if (action === 'contacts') {
    const { resp, data } = await callHubMail(fetchFn, hubOrigin, 'contacts', { token: session.token });
    if (!resp.ok) throw mapHubMailError(resp.status, data);
    return { status: 200, body: Object.assign({ ok: true }, data) };
  }

  if (action === 'contact-save') {
    const { resp, data } = await callHubMail(fetchFn, hubOrigin, 'contacts', {
      method: 'POST',
      token: session.token,
      body: {
        ...(body.id ? { id: String(body.id) } : {}),
        name: String(body.name || '').trim(),
        email: String(body.email || '').trim().toLowerCase(),
        note: String(body.note || '').trim(),
        tag: String(body.tag || 'client'),
        scope: body.scope === 'global' ? 'global' : 'personal'
      }
    });
    if (!resp.ok) throw mapHubMailError(resp.status, data);
    return { status: 200, body: Object.assign({ ok: true }, data) };
  }

  if (action === 'contact-delete') {
    const id = String(body.id || '').trim();
    if (!id) throw createAstralMailError(400, 'MISSING_ID', 'Identifiant contact requis.');
    const { resp, data } = await callHubMail(fetchFn, hubOrigin, `contacts?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      token: session.token
    });
    if (!resp.ok) throw mapHubMailError(resp.status, data);
    return { status: 200, body: Object.assign({ ok: true }, data) };
  }

  if (action === 'me-prefs') {
    const { resp, data } = await callHubMail(fetchFn, hubOrigin, 'me-prefs', { token: session.token });
    if (!resp.ok) throw mapHubMailError(resp.status, data);
    return { status: 200, body: Object.assign({ ok: true }, data) };
  }

  if (action === 'save-prefs') {
    const { resp, data } = await callHubMail(fetchFn, hubOrigin, 'me-prefs', {
      method: 'PUT',
      token: session.token,
      body: {
        ...(body.mailAvatarUrl !== undefined ? { mailAvatarUrl: String(body.mailAvatarUrl || '') } : {}),
        ...(body.mailSignatureTagline !== undefined ? { mailSignatureTagline: String(body.mailSignatureTagline || '') } : {})
      }
    });
    if (!resp.ok) throw mapHubMailError(resp.status, data);
    return { status: 200, body: Object.assign({ ok: true }, data) };
  }

  if (action === 'send') {
    const payload = buildEvaSendPayload(body, evaIdentityId);
    const { resp, data } = await callHubMail(fetchFn, hubOrigin, 'send', {
      method: 'POST',
      token: session.token,
      body: payload
    });
    if (!resp.ok) throw mapHubMailError(resp.status, data);
    return { status: 200, body: Object.assign({ ok: true }, data) };
  }

  throw createAstralMailError(400, 'INVALID_ACTION', `Action Astral Mail inconnue : ${action}`);
}

export {
  VALID_TEMPLATES,
  EVA_BRAND_LOGO_URL,
  EVA_BRAND_LOGO_SVG,
  EVA_BRAND_ICON_URL,
  ASTRAL_BRAND_LOGO_WHITE,
  ASTRAL_BRAND_LOGO_SVG
};

