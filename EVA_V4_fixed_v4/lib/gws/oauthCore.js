import crypto from 'node:crypto';
import { google } from 'googleapis';
import { db, FieldValue, createApiError } from './firebaseAdmin.js';
import { encryptTokens, decryptTokens } from './crypto.js';

const DEFAULT_WEB_ORIGIN = 'https://eva.astraltechnologie.fr';
export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
export const GMAIL_MODIFY_SCOPE = 'https://www.googleapis.com/auth/gmail.modify';
export const DRIVE_READONLY_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';

export const GWS_SCOPES = [
  'openid',
  'email',
  CALENDAR_SCOPE,
  GMAIL_MODIFY_SCOPE,
  DRIVE_READONLY_SCOPE
];

export function getWebOrigin() {
  return String(process.env.EVA_WEB_ORIGIN || DEFAULT_WEB_ORIGIN).replace(/\/+$/, '');
}

export function getCallbackUrl() {
  if (process.env.GWS_CALLBACK_URL) {
    return String(process.env.GWS_CALLBACK_URL).trim();
  }
  return `${getWebOrigin()}/api/gws/auth`;
}

export function getTestGoogleRootUrl() {
  if (process.env.EVA_TEST_GOOGLE_ROOT_URL) {
    return String(process.env.EVA_TEST_GOOGLE_ROOT_URL).replace(/\/+$/, '');
  }
  return undefined;
}

export function stableAccountIdFromGoogleSub(sub) {
  const clean = String(sub || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!clean) throw new Error('Identifiant Google (sub) manquant');
  return 'g_' + clean;
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getStateHmacKey() {
  const key = String(process.env.GWS_STATE_HMAC_KEY || '').trim();
  if (!key) throw createApiError(500, 'CONFIG_ERROR', 'GWS_STATE_HMAC_KEY manquant.');
  return key;
}

function signState(raw) {
  const sig = crypto.createHmac('sha256', getStateHmacKey()).update(raw).digest('base64url');
  return `${raw}.${sig}`;
}

function verifyStateSignature(signed) {
  const idx = signed.lastIndexOf('.');
  if (idx <= 0) return null;
  const raw = signed.slice(0, idx);
  const sig = signed.slice(idx + 1);
  const expected = crypto.createHmac('sha256', getStateHmacKey()).update(raw).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return raw;
}

export function createWebOAuthClient() {
  const clientId = String(process.env.GWS_WEB_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.GWS_WEB_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    throw createApiError(
      500,
      'OAUTH_CONFIG_MISSING',
      'Identifiants OAuth Google serveur manquants (GWS_WEB_CLIENT_ID / GWS_WEB_CLIENT_SECRET).'
    );
  }
  const testRoot = getTestGoogleRootUrl();
  return new google.auth.OAuth2({
    clientId,
    clientSecret,
    redirectUri: getCallbackUrl(),
    ...(testRoot
      ? {
          endpoints: {
            oauth2AuthBaseUrl: `${testRoot}/o/oauth2/v2/auth`,
            oauth2TokenUrl: `${testRoot}/token`,
            oauth2RevokeUrl: `${testRoot}/revoke`
          }
        }
      : {})
  });
}

export function classifyGoogleError(err) {
  const netCodes = new Set([
    'ENOTFOUND', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT',
    'ESOCKETTIMEDOUT', 'EAI_AGAIN', 'EPIPE'
  ]);
  if (typeof err?.code === 'string' && netCodes.has(err.code)) {
    return { kind: 'network_error', message: err.message || err.code };
  }

  const httpStatus = err?.response?.status ?? (typeof err?.status === 'number' ? err.status : undefined);
  const data = err?.response?.data;
  const oauthErrStr = typeof data?.error === 'string' ? data.error : '';
  const apiErrObj = typeof data?.error === 'object' && data?.error !== null ? data.error : undefined;
  const reason = String(apiErrObj?.errors?.[0]?.reason || '');
  const rawMsg = String(apiErrObj?.message || data?.error_description || err?.message || 'Google API error');

  if (oauthErrStr === 'invalid_grant' || /\binvalid_grant\b/i.test(rawMsg)) {
    return { kind: 'invalid_grant', httpStatus, message: rawMsg };
  }

  if (
    httpStatus === 403 &&
    /insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient authentication scopes/i.test(`${reason} ${rawMsg}`)
  ) {
    return { kind: 'scope_missing', httpStatus, message: rawMsg };
  }

  if (
    httpStatus === 429 ||
    (httpStatus === 403 && /rateLimitExceeded|userRateLimitExceeded|dailyLimitExceeded|quotaExceeded/i.test(`${reason} ${rawMsg}`))
  ) {
    return { kind: 'quota_exceeded', httpStatus, message: rawMsg };
  }

  if ((httpStatus && httpStatus >= 500) || /fetch failed|network|socket hang up|timed out/i.test(rawMsg)) {
    return { kind: 'network_error', httpStatus, message: rawMsg };
  }

  return { kind: 'api_error', httpStatus, message: rawMsg };
}

export async function markAccountReauthRequired(uid, accId, reason = 'invalid_grant') {
  const privRef = db.collection('users').doc(uid).collection('googlePrivate').doc(accId);
  const pubRef = db.collection('users').doc(uid).collection('googleAccounts').doc(accId);

  await db.runTransaction(async (tx) => {
    tx.set(privRef, {
      status: 'reauth_required',
      errorCode: reason,
      encryptedTokens: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp()
    }, { merge: true });
    tx.set(pubRef, {
      status: 'reauth_required',
      errorCode: reason,
      updatedAt: FieldValue.serverTimestamp()
    }, { merge: true });
  });
}

export async function saveLinkedAccountTokens({ uid, googleSub, email, displayName, picture, isPrimary, tokens }) {
  const emailLower = email.trim().toLowerCase();
  const accId = stableAccountIdFromGoogleSub(googleSub);

  const userRef = db.collection('users').doc(uid);
  const privCol = userRef.collection('googlePrivate');
  const pubCol = userRef.collection('googleAccounts');
  const privRef = privCol.doc(accId);
  const pubRef = pubCol.doc(accId);

  const [existingPrivSnap, allPubSnap, userSnap] = await Promise.all([
    privRef.get(),
    pubCol.get(),
    userRef.get()
  ]);

  let preservedRefreshToken = '';
  if (existingPrivSnap.exists && existingPrivSnap.data()?.encryptedTokens) {
    try {
      const dec = decryptTokens(existingPrivSnap.data().encryptedTokens);
      if (typeof dec.refresh_token === 'string' && dec.refresh_token.trim()) {
        preservedRefreshToken = dec.refresh_token.trim();
      }
    } catch (_) {}
  }

  const incomingRefresh =
    typeof tokens.refresh_token === 'string' && tokens.refresh_token.trim()
      ? tokens.refresh_token.trim()
      : '';
  // Ne jamais écraser un refresh_token valide si absent d'une réponse Google
  const finalRefreshToken = incomingRefresh || preservedRefreshToken;
  if (!finalRefreshToken) {
    throw createApiError(412, 'GOOGLE_REFRESH_TOKEN_MISSING', 'Google n\'a pas renvoyé de refresh_token.');
  }

  const userData = userSnap.exists ? (userSnap.data() || {}) : {};
  const legacyConnectors = userData.connectors || {};
  const legacyMatch = Array.isArray(legacyConnectors.googleAccounts)
    ? legacyConnectors.googleAccounts.find((a) => String(a?.email || '').trim().toLowerCase() === emailLower)
    : undefined;

  let finalIsPrimary =
    typeof isPrimary === 'boolean'
      ? isPrimary
      : existingPrivSnap.exists
      ? !!existingPrivSnap.data()?.isPrimary
      : legacyMatch
      ? !!legacyMatch.isPrimary
      : allPubSnap.empty;

  const otherPubDocs = allPubSnap.docs.filter((d) => d.id !== accId);
  if (!finalIsPrimary && otherPubDocs.length === 0) {
    finalIsPrimary = true;
  }

  const encryptedTokens = encryptTokens({
    access_token: tokens.access_token || null,
    refresh_token: finalRefreshToken,
    expiry_date: tokens.expiry_date || null,
    token_type: tokens.token_type || 'Bearer',
    scope: tokens.scope || null
  });

  const scopesArr = tokens.scope ? String(tokens.scope).split(/\s+/).filter(Boolean) : GWS_SCOPES;
  const batch = db.batch();

  if (finalIsPrimary) {
    otherPubDocs.forEach((doc) => {
      if (doc.data()?.isPrimary) {
        batch.update(doc.ref, { isPrimary: false });
        batch.set(privCol.doc(doc.id), { isPrimary: false }, { merge: true });
      }
    });
  }

  batch.set(privRef, {
    googleSub,
    email,
    emailLower,
    isPrimary: finalIsPrimary,
    scopes: scopesArr,
    status: 'active',
    errorCode: null,
    encryptedTokens,
    expiryDate: tokens.expiry_date || null,
    updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });

  const existingPubData = allPubSnap.docs.find((d) => d.id === accId)?.data();
  batch.set(pubRef, {
    googleSub,
    email,
    emailLower,
    displayName: displayName || existingPubData?.displayName || '',
    picture: picture || existingPubData?.picture || '',
    isPrimary: finalIsPrimary,
    status: 'active',
    errorCode: null,
    scopes: scopesArr,
    connectedAt: existingPubData?.connectedAt || FieldValue.serverTimestamp(),
    lastRefreshAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });

  // Les 3 connecteurs (Agenda, Gmail, Drive) sont maintenant sur le backend : retirer l'ancien jeton client pour ce compte
  const nextLegacyAccounts = Array.isArray(legacyConnectors.googleAccounts)
    ? legacyConnectors.googleAccounts.filter((a) => String(a?.email || '').trim().toLowerCase() !== emailLower)
    : [];

  const nextConnectors = {
    activeGoogleEmail: legacyConnectors.activeGoogleEmail || email,
    googleAccounts: nextLegacyAccounts
  };
  if (!legacyConnectors.calendar || legacyConnectors.calendar.mode === 'off') {
    nextConnectors.calendar = Object.assign({}, legacyConnectors.calendar || {}, { mode: 'native' });
  }
  if (!legacyConnectors.gmail || legacyConnectors.gmail.mode === 'off') {
    nextConnectors.gmail = Object.assign({}, legacyConnectors.gmail || {}, { mode: 'native' });
  }
  if ((!legacyConnectors.gdrive || legacyConnectors.gdrive.mode === 'off') && !legacyConnectors.userDisabledGdrive) {
    nextConnectors.gdrive = Object.assign({}, legacyConnectors.gdrive || {}, { mode: 'native' });
  }

  batch.set(userRef, { connectors: nextConnectors }, { merge: true });
  await batch.commit();

  return { accId, email, isPrimary: finalIsPrimary };
}

export async function generateAuthUrlForUser(uid, data = {}) {
  const platform = data.platform === 'desktop' ? 'desktop' : 'web';
  const loginHint = data.loginHint ? String(data.loginHint).trim() : '';

  let requiresConsent = !!data.forceConsent || !loginHint;
  if (!requiresConsent && (data.accountId || loginHint)) {
    const privCol = db.collection('users').doc(uid).collection('googlePrivate');
    let existingDoc = data.accountId ? await privCol.doc(String(data.accountId)).get() : null;
    if ((!existingDoc || !existingDoc.exists) && loginHint) {
      const q = await privCol.where('emailLower', '==', loginHint.toLowerCase()).limit(1).get();
      existingDoc = q.empty ? null : q.docs[0];
    }
    if (!existingDoc || !existingDoc.exists || existingDoc.data()?.status === 'reauth_required') {
      requiresConsent = true;
    }
  }

  const nonce = crypto.randomBytes(24).toString('base64url');
  const expiresAt = Date.now() + 10 * 60 * 1000;
  const returnPath = data.returnPath && String(data.returnPath).startsWith('/') ? String(data.returnPath) : '/chat';
  const safeOrigin =
    data.originUrl && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(String(data.originUrl))
      ? String(data.originUrl)
      : getWebOrigin();

  await db.collection('_oauthStates').doc(nonce).set({
    uid,
    platform,
    isPrimary: typeof data.isPrimary === 'boolean' ? data.isPrimary : !data.secondary,
    loginHint: loginHint || null,
    returnPath,
    originUrl: safeOrigin,
    expiresAt,
    createdAt: FieldValue.serverTimestamp()
  });

  const payloadB64 = Buffer.from(JSON.stringify({ n: nonce, u: uid, e: expiresAt }), 'utf8').toString('base64url');
  const state = signState(payloadB64);

  const oauth2Client = createWebOAuthClient();
  const promptParts = [];
  if (data.secondary || !loginHint) promptParts.push('select_account');
  if (requiresConsent) promptParts.push('consent');

  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    ...(promptParts.length ? { prompt: promptParts.join(' ') } : {}),
    scope: GWS_SCOPES,
    include_granted_scopes: true,
    state,
    ...(loginHint ? { login_hint: loginHint } : {})
  });

  return { authUrl };
}

function renderCallbackHtml({ ok, platform, email, errorMsg, targetOrigin, redirectUrl }) {
  const title = ok ? 'Compte Google connecté' : 'Connexion Google interrompue';
  const sub = ok
    ? `<strong>${escapeHtml(email || '')}</strong> est désormais synchronisé avec Agenda, Gmail et Google Drive dans E.V.A.`
    : escapeHtml(errorMsg || 'Autorisation annulée ou expirée.');
  const hint =
    platform === 'desktop'
      ? 'Vous pouvez fermer cet onglet et retourner dans l\'application E.V.A Desktop.'
      : 'Cette fenêtre va se fermer automatiquement...';

  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} — E.V.A</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#111113;color:#e4e4ef;font-family:system-ui,-apple-system,sans-serif;padding:24px;}
  .card{max-width:440px;width:100%;background:#18181b;border:1px solid ${ok ? 'rgba(0,212,255,0.35)' : 'rgba(248,113,113,0.35)'};border-radius:16px;padding:26px;text-align:center;}
  h1{font-size:1.15rem;margin:0 0 10px;color:${ok ? '#00d4ff' : '#f87171'};}
  p{font-size:0.9rem;line-height:1.55;color:#a1a1aa;margin:0 0 14px;}
</style></head>
<body>
  <div class="card">
    <h1>${ok ? '✓ ' : '✕ '}${title}</h1>
    <p>${sub}</p>
    <p style="font-size:0.8rem;color:#71717a;">${hint}</p>
  </div>
  <script>
    (function(){
      var payload = ${JSON.stringify({
        type: 'eva-gws-oauth-result',
        ok,
        email: email || null,
        error: errorMsg || null
      })};
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, ${JSON.stringify(targetOrigin)});
          setTimeout(function(){ window.close(); }, 600);
          return;
        }
      } catch(e) {}
      if (${JSON.stringify(platform)} === 'web') {
        setTimeout(function(){ window.location.replace(${JSON.stringify(redirectUrl)}); }, 900);
      }
    })();
  </script>
</body></html>`;
}

export async function handleOAuthCallback(req, res) {
  const defaultOrigin = getWebOrigin();
  let platform = 'web';
  let targetOrigin = defaultOrigin;
  let returnPath = '/chat';

  try {
    const query = req.query || {};
    const oauthError = String(query.error || '');
    const code = String(query.code || '');
    const signedState = String(query.state || '');

    if (!signedState) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(400).send(renderCallbackHtml({
        ok: false,
        platform,
        errorMsg: oauthError || 'Paramètre state manquant.',
        targetOrigin,
        redirectUrl: `${targetOrigin}${returnPath}?gws_error=missing_state`
      }));
    }

    const verifiedRaw = verifyStateSignature(signedState);
    if (!verifiedRaw) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(403).send(renderCallbackHtml({
        ok: false,
        platform,
        errorMsg: 'Signature de sécurité invalide.',
        targetOrigin,
        redirectUrl: `${targetOrigin}${returnPath}?gws_error=bad_state`
      }));
    }

    const parsedState = JSON.parse(Buffer.from(verifiedRaw, 'base64url').toString('utf8'));
    if (!parsedState.n || !parsedState.u || !parsedState.e || Date.now() > parsedState.e) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(400).send(renderCallbackHtml({
        ok: false,
        platform,
        errorMsg: 'La demande d\'autorisation a expiré. Recommencez.',
        targetOrigin,
        redirectUrl: `${targetOrigin}${returnPath}?gws_error=expired`
      }));
    }

    const stateRef = db.collection('_oauthStates').doc(parsedState.n);
    const stateDoc = await db.runTransaction(async (tx) => {
      const snap = await tx.get(stateRef);
      if (!snap.exists) return null;
      tx.delete(stateRef);
      return snap.data();
    });

    if (!stateDoc || stateDoc.uid !== parsedState.u || Date.now() > Number(stateDoc.expiresAt || 0)) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(403).send(renderCallbackHtml({
        ok: false,
        platform,
        errorMsg: 'Requête OAuth déjà utilisée ou invalide.',
        targetOrigin,
        redirectUrl: `${targetOrigin}${returnPath}?gws_error=replay`
      }));
    }

    platform = String(stateDoc.platform || 'web');
    targetOrigin = String(stateDoc.originUrl || defaultOrigin);
    returnPath = String(stateDoc.returnPath || '/chat');

    if (oauthError) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send(renderCallbackHtml({
        ok: false,
        platform,
        errorMsg: oauthError === 'access_denied' ? 'Autorisation refusée.' : oauthError,
        targetOrigin,
        redirectUrl: `${targetOrigin}${returnPath}?gws_error=${encodeURIComponent(oauthError)}`
      }));
    }

    if (!code) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(400).send(renderCallbackHtml({
        ok: false,
        platform,
        errorMsg: 'Code OAuth manquant.',
        targetOrigin,
        redirectUrl: `${targetOrigin}${returnPath}?gws_error=missing_code`
      }));
    }

    const oauth2Client = createWebOAuthClient();
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    const testRoot = getTestGoogleRootUrl();
    const oauth2Api = google.oauth2({
      version: 'v2',
      auth: oauth2Client,
      ...(testRoot ? { rootUrl: testRoot } : {})
    });
    const { data: userInfo } = await oauth2Api.userinfo.get();
    if (!userInfo.id || !userInfo.email) {
      throw new Error('Profil Google incomplet (id ou email absent)');
    }

    await saveLinkedAccountTokens({
      uid: String(stateDoc.uid),
      googleSub: String(userInfo.id),
      email: String(userInfo.email),
      displayName: userInfo.name ? String(userInfo.name) : '',
      picture: userInfo.picture ? String(userInfo.picture) : '',
      isPrimary: typeof stateDoc.isPrimary === 'boolean' ? stateDoc.isPrimary : undefined,
      tokens
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(200).send(renderCallbackHtml({
      ok: true,
      platform,
      email: String(userInfo.email),
      targetOrigin,
      redirectUrl: `${targetOrigin}${returnPath}?gws=connected`
    }));
  } catch (err) {
    const classified = classifyGoogleError(err);
    console.error('[googleOAuthCallback]', classified.kind, classified.message);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(500).send(renderCallbackHtml({
      ok: false,
      platform,
      errorMsg: 'Erreur lors de la liaison Google.',
      targetOrigin,
      redirectUrl: `${targetOrigin}${returnPath}?gws_error=callback_failed`
    }));
  }
}

export async function getGoogleClient(uid, accountIdOrEmail) {
  const privCol = db.collection('users').doc(uid).collection('googlePrivate');
  let snap = null;

  if (accountIdOrEmail) {
    const key = String(accountIdOrEmail).trim();
    if (key.includes('@')) {
      const q = await privCol.where('emailLower', '==', key.toLowerCase()).limit(1).get();
      snap = q.empty ? null : q.docs[0];
    } else {
      const d = await privCol.doc(key).get();
      snap = d.exists ? d : null;
    }
    if (!snap) {
      throw createApiError(404, 'GOOGLE_ACCOUNT_NOT_FOUND', 'Compte Google introuvable.', {
        account: accountIdOrEmail
      });
    }
  } else {
    const q = await privCol.where('status', '==', 'active').get();
    if (q.empty) {
      throw createApiError(412, 'GOOGLE_REAUTH_REQUIRED', 'Reconnexion Google requise.');
    }
    snap = q.docs.find((d) => d.data()?.isPrimary) || q.docs[0];
  }

  const data = snap.data();
  if (data.status === 'reauth_required' || !data.encryptedTokens) {
    throw createApiError(412, 'GOOGLE_REAUTH_REQUIRED', 'Reconnexion Google requise.', {
      accountId: snap.id,
      email: data.email
    });
  }

  const stored = decryptTokens(data.encryptedTokens);
  if (!stored.refresh_token) {
    await markAccountReauthRequired(uid, snap.id, 'missing_refresh_token');
    throw createApiError(412, 'GOOGLE_REAUTH_REQUIRED', 'Reconnexion Google requise.', {
      accountId: snap.id,
      email: data.email
    });
  }

  const oauth2Client = createWebOAuthClient();
  oauth2Client.setCredentials({
    access_token: stored.access_token || undefined,
    refresh_token: stored.refresh_token,
    expiry_date: stored.expiry_date || undefined
  });

  let pendingSave = Promise.resolve();
  oauth2Client.on('tokens', (newTokens) => {
    const op = (async () => {
      try {
        const merged = {
          access_token: newTokens.access_token || stored.access_token || null,
          refresh_token:
            typeof newTokens.refresh_token === 'string' && newTokens.refresh_token.trim()
              ? newTokens.refresh_token.trim()
              : stored.refresh_token,
          expiry_date: newTokens.expiry_date ?? stored.expiry_date ?? null,
          token_type: newTokens.token_type || stored.token_type || 'Bearer',
          scope: newTokens.scope || stored.scope || null
        };
        stored.access_token = merged.access_token;
        stored.refresh_token = merged.refresh_token;
        stored.expiry_date = merged.expiry_date;

        const reEncrypted = encryptTokens(merged);
        const batch = db.batch();
        batch.set(snap.ref, {
          encryptedTokens: reEncrypted,
          expiryDate: merged.expiry_date,
          status: 'active',
          errorCode: null,
          updatedAt: FieldValue.serverTimestamp()
        }, { merge: true });
        batch.set(db.collection('users').doc(uid).collection('googleAccounts').doc(snap.id), {
          status: 'active',
          errorCode: null,
          lastRefreshAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        }, { merge: true });
        await batch.commit();
      } catch (e) {
        console.error('[getGoogleClient:onTokens]', e?.message || e);
      }
    })();
    pendingSave = pendingSave.then(() => op);
  });

  if (!stored.access_token || !stored.expiry_date || stored.expiry_date <= Date.now() + 60_000) {
    try {
      await oauth2Client.getAccessToken();
      await pendingSave;
    } catch (err) {
      const classified = classifyGoogleError(err);
      if (classified.kind === 'invalid_grant') {
        await markAccountReauthRequired(uid, snap.id, 'invalid_grant');
        throw createApiError(412, 'GOOGLE_REAUTH_REQUIRED', 'Reconnexion Google requise.', {
          accountId: snap.id,
          email: data.email
        });
      }
      if (classified.kind === 'quota_exceeded') {
        throw createApiError(429, 'GOOGLE_QUOTA_EXCEEDED', 'Quota Google temporairement atteint.', {
          accountId: snap.id,
          email: data.email
        });
      }
      if (classified.kind === 'network_error') {
        throw createApiError(503, 'GOOGLE_NETWORK_ERROR', 'Service Google temporairement inaccessible.', {
          accountId: snap.id,
          email: data.email
        });
      }
      throw createApiError(500, 'GOOGLE_REFRESH_FAILED', classified.message, {
        accountId: snap.id,
        email: data.email
      });
    }
  }

  return {
    client: oauth2Client,
    accId: snap.id,
    email: String(data.email),
    flushPendingTokenSave: () => pendingSave
  };
}

export async function disconnectGoogleAccount(uid, { accountId, email } = {}) {
  const userRef = db.collection('users').doc(uid);
  const privCol = userRef.collection('googlePrivate');
  const pubCol = userRef.collection('googleAccounts');

  const targets = [];
  let emailLowerTarget = email ? String(email).trim().toLowerCase() : '';

  if (accountId) {
    targets.push(String(accountId));
  } else if (emailLowerTarget) {
    const q = await pubCol.where('emailLower', '==', emailLowerTarget).get();
    q.forEach((d) => targets.push(d.id));
  } else {
    const all = await pubCol.get();
    all.forEach((d) => targets.push(d.id));
  }

  const oauth2Client = createWebOAuthClient();
  const batch = db.batch();

  for (const accId of targets) {
    const privSnap = await privCol.doc(accId).get();
    if (privSnap.exists) {
      const d = privSnap.data();
      if (!emailLowerTarget && d.emailLower) emailLowerTarget = String(d.emailLower);
      if (d.encryptedTokens) {
        try {
          const dec = decryptTokens(d.encryptedTokens);
          const tok = dec.refresh_token || dec.access_token;
          if (tok) await oauth2Client.revokeToken(tok).catch(() => {});
        } catch (_) {}
      }
    }
    batch.delete(privCol.doc(accId));
    batch.delete(pubCol.doc(accId));
  }

  const userSnap = await userRef.get();
  if (userSnap.exists) {
    const connectors = userSnap.data()?.connectors || {};
    if (Array.isArray(connectors.googleAccounts)) {
      const filtered = (!accountId && !email)
        ? []
        : connectors.googleAccounts.filter((a) => String(a?.email || '').trim().toLowerCase() !== emailLowerTarget);
      batch.set(userRef, {
        connectors: {
          googleAccounts: filtered,
          ...(connectors.activeGoogleEmail && connectors.activeGoogleEmail.toLowerCase() === emailLowerTarget
            ? { activeGoogleEmail: '' }
            : {})
        }
      }, { merge: true });
    }
  }

  await batch.commit();
  return { ok: true, removedCount: targets.length };
}

export async function setPrimaryGoogleAccount(uid, accountId) {
  if (!accountId) throw createApiError(400, 'INVALID_ARGUMENT', 'accountId requis.');
  const userRef = db.collection('users').doc(uid);
  const pubCol = userRef.collection('googleAccounts');
  const privCol = userRef.collection('googlePrivate');
  const allPub = await pubCol.get();
  const targetDoc = allPub.docs.find((d) => d.id === accountId);
  if (!targetDoc) throw createApiError(404, 'NOT_FOUND', 'Compte introuvable.');

  const batch = db.batch();
  allPub.docs.forEach((d) => {
    const pri = d.id === accountId;
    batch.set(d.ref, { isPrimary: pri }, { merge: true });
    batch.set(privCol.doc(d.id), { isPrimary: pri }, { merge: true });
  });
  batch.set(userRef, { connectors: { activeGoogleEmail: targetDoc.data().email || '' } }, { merge: true });
  await batch.commit();
  return { ok: true, email: targetDoc.data().email };
}
