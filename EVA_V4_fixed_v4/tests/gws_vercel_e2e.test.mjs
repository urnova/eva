import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';

const PROJECT_ID = 'eva-assistant-a4fdf';
const AUTH_EMULATOR = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9199';
const FS_EMULATOR = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8180';

// ── State for Mock Google OAuth & Workspace Server ──────────────────────────
const googleMock = {
  revokedSubs: new Set(),
  nextError: null, // { kind: 'quota' | 'scope' | 'network' }
  tokenRefreshCount: {},
  sentEmails: [],
  trashedEmails: [],
  createdEvents: []
};

function parseFormBody(raw) {
  const params = new URLSearchParams(raw);
  const out = {};
  for (const [k, v] of params.entries()) out[k] = v;
  return out;
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function startMockGoogleServer() {
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    const raw = req.method === 'POST' ? await readRawBody(req) : '';

    if (req.method === 'POST' && u.pathname === '/token') {
      const form = parseFormBody(raw);
      if (form.grant_type === 'authorization_code') {
        // code format: code_subA_1 or code_subB_2
        const [, accTag] = String(form.code || '').split('_');
        const sub = accTag === 'subB' ? 'google-sub-b' : 'google-sub-a';
        const email = accTag === 'subB' ? 'alice.pro@gmail.com' : 'alice.perso@gmail.com';
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          access_token: `fresh-access-${sub}-1`,
          refresh_token: `refresh-secret-${sub}`,
          expires_in: 3600,
          token_type: 'Bearer',
          scope: 'openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/drive.readonly',
          id_token: `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub, email })).toString('base64url')}.`
        }));
        return;
      }
      if (form.grant_type === 'refresh_token') {
        const sub = String(form.refresh_token || '').replace('refresh-secret-', '');
        if (googleMock.revokedSubs.has(sub)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            error: 'invalid_grant',
            error_description: 'Token has been expired or revoked.'
          }));
          return;
        }
        googleMock.tokenRefreshCount[sub] = (googleMock.tokenRefreshCount[sub] || 0) + 1;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        // Real Google refresh responses typically omit refresh_token!
        res.end(JSON.stringify({
          access_token: `refreshed-access-${sub}-${googleMock.tokenRefreshCount[sub]}`,
          expires_in: 3600,
          token_type: 'Bearer'
        }));
        return;
      }
    }

    if (u.pathname === '/oauth2/v2/userinfo') {
      const tok = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      const isB = tok.includes('google-sub-b');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: isB ? 'google-sub-b' : 'google-sub-a',
        email: isB ? 'alice.pro@gmail.com' : 'alice.perso@gmail.com'
      }));
      return;
    }

    // Simulated Google API transient / scope errors (sticky until test clears it, because gaxios retries 429/5xx)
    if (googleMock.nextError) {
      const mode = googleMock.nextError.kind;
      if (mode === 'quota') {
        res.writeHead(429, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { code: 429, message: 'Rate Limit Exceeded', errors: [{ reason: 'rateLimitExceeded' }] } }));
        return;
      }
      if (mode === 'scope') {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { code: 403, message: 'Request had insufficient authentication scopes.', errors: [{ reason: 'insufficientPermissions' }] } }));
        return;
      }
      if (mode === 'network') {
        req.socket.destroy();
        return;
      }
    }

    // Require non-expired Bearer access token on Workspace APIs
    const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!bearer || bearer.startsWith('expired-')) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 401, message: 'Invalid Credentials' } }));
      return;
    }
    const isB = bearer.includes('google-sub-b');
    const tag = isB ? 'B' : 'A';

    // Calendar API
    if (u.pathname === '/calendar/v3/calendars/primary/events' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        items: [{
          id: `ev-${tag}-1`,
          summary: `Réunion ${tag}`,
          start: { dateTime: '2026-12-01T10:00:00Z' },
          end: { dateTime: '2026-12-01T11:00:00Z' }
        }]
      }));
      return;
    }
    if (u.pathname === '/calendar/v3/calendars/primary/events' && req.method === 'POST') {
      const body = JSON.parse(raw || '{}');
      googleMock.createdEvents.push({ tag, body });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: `created-ev-${tag}`, ...body }));
      return;
    }

    // Gmail API
    if (u.pathname === '/gmail/v1/users/me/messages' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ messages: [{ id: `msg-${tag}-1` }] }));
      return;
    }
    if (u.pathname === `/gmail/v1/users/me/messages/msg-${tag}-1` && req.method === 'GET') {
      const format = u.searchParams.get('format');
      if (format === 'full') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          id: `msg-${tag}-1`,
          snippet: `Bonjour depuis ${tag}`,
          payload: {
            mimeType: 'multipart/related',
            headers: [
              { name: 'From', value: `Sender ${tag} <sender${tag}@example.com>` },
              { name: 'Subject', value: `Sujet ${tag}` },
              { name: 'Date', value: 'Mon, 30 Nov 2026 10:00:00 GMT' }
            ],
            parts: [
              {
                mimeType: 'text/html',
                body: { data: Buffer.from(`<p>HTML ${tag} <img src="cid:logo1"></p>`).toString('base64url') }
              },
              {
                mimeType: 'image/png',
                headers: [{ name: 'Content-ID', value: '<logo1>' }],
                body: { attachmentId: `att-${tag}-1` }
              }
            ]
          }
        }));
      } else {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          id: `msg-${tag}-1`,
          snippet: `Bonjour depuis ${tag}`,
          payload: {
            headers: [
              { name: 'From', value: `Sender ${tag} <sender${tag}@example.com>` },
              { name: 'Subject', value: `Sujet ${tag}` },
              { name: 'Date', value: 'Mon, 30 Nov 2026 10:00:00 GMT' }
            ]
          }
        }));
      }
      return;
    }
    if (u.pathname === `/gmail/v1/users/me/messages/msg-${tag}-1/attachments/att-${tag}-1`) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: Buffer.from('PNGDATA').toString('base64url') }));
      return;
    }
    if (u.pathname === '/gmail/v1/users/me/messages/send' && req.method === 'POST') {
      googleMock.sentEmails.push({ tag, body: JSON.parse(raw || '{}') });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: `sent-${tag}-1` }));
      return;
    }
    if (u.pathname === `/gmail/v1/users/me/messages/msg-${tag}-1/trash` && req.method === 'POST') {
      googleMock.trashedEmails.push({ tag, id: `msg-${tag}-1` });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: `msg-${tag}-1`, labelIds: ['TRASH'] }));
      return;
    }

    // Drive API
    if (u.pathname === '/drive/v3/files' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        files: [{
          id: `file-${tag}-1`,
          name: `Rapport-${tag}.pdf`,
          mimeType: 'application/pdf',
          modifiedTime: '2026-11-30T09:00:00Z',
          size: '2048',
          webViewLink: `https://drive.google.com/file/d/file-${tag}-1/view`
        }]
      }));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: `Unhandled mock Google route: ${req.method} ${u.pathname}` }));
  });

  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => {
    const addr = srv.address();
    resolve({ server: srv, url: `http://127.0.0.1:${addr.port}` });
  }));
}

async function createAuthEmulatorUser(email) {
  const resp = await fetch(`http://${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'TestPassword123!', returnSecureToken: true })
  });
  const data = await resp.json();
  assert.ok(resp.ok && data.localId && data.idToken, `signUp failed for ${email}: ${JSON.stringify(data)}`);
  return { uid: data.localId, idToken: data.idToken, email };
}

function wrapVercelRes(res) {
  let code = 200;
  res.status = function(s) { code = s; return res; };
  res.json = function(obj) {
    if (!res.headersSent) res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(obj));
    return res;
  };
  res.send = function(body) {
    if (!res.headersSent) res.writeHead(code);
    res.end(typeof body === 'string' ? body : JSON.stringify(body));
    return res;
  };
  return res;
}

function startVercelServer(authHandler, workspaceHandler) {
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    req.query = Object.fromEntries(u.searchParams.entries());
    const raw = req.method === 'POST' ? await readRawBody(req) : '';
    try {
      req.body = raw ? JSON.parse(raw) : {};
    } catch {
      req.body = raw;
    }
    const vRes = wrapVercelRes(res);
    if (u.pathname === '/api/gws/auth') return authHandler(req, vRes);
    if (u.pathname === '/api/gws/workspace') return workspaceHandler(req, vRes);
    vRes.status(404).json({ error: 'Not found' });
  });
  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => {
    const addr = srv.address();
    resolve({ server: srv, url: `http://127.0.0.1:${addr.port}` });
  }));
}

async function main() {
  const mockGoogle = await startMockGoogleServer();

  process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_EMULATOR;
  process.env.FIRESTORE_EMULATOR_HOST = FS_EMULATOR;
  process.env.VITE_FIREBASE_PROJECT_ID = PROJECT_ID;
  process.env.EVA_TEST_GOOGLE_ROOT_URL = mockGoogle.url;
  process.env.EVA_WEB_ORIGIN = 'https://eva.astraltechnologie.fr';
  process.env.GWS_CALLBACK_URL = 'https://eva.astraltechnologie.fr/api/gws/auth';
  process.env.GWS_WEB_CLIENT_ID = 'test-client-id';
  process.env.GWS_WEB_CLIENT_SECRET = 'test-client-secret';
  process.env.GWS_TOKEN_ENCRYPTION_KEY = crypto.randomBytes(32).toString('base64');
  process.env.GWS_STATE_HMAC_KEY = crypto.randomBytes(32).toString('base64');

  const { default: authHandler } = await import('../api/gws/auth.js');
  const { default: workspaceHandler } = await import('../api/gws/workspace.js');
  const { db } = await import('../lib/gws/firebaseAdmin.js');

  const vercel = await startVercelServer(authHandler, workspaceHandler);
  const apiBase = vercel.url;

  try {
    const u1 = await createAuthEmulatorUser('eva-owner@test.local');
    const u2 = await createAuthEmulatorUser('eva-other@test.local');

    // Seed legacy client connectors doc for u1 to verify migration cleanup
    await db.collection('users').doc(u1.uid).set({
      connectors: {
        googleAccounts: [
          { email: 'alice.perso@gmail.com', isPrimary: true, accessToken: 'old-legacy-popup-tok', expiresAt: 1000 },
          { email: 'other-unmigrated@gmail.com', isPrimary: false, accessToken: 'old-other-tok', expiresAt: 1000 }
        ],
        enabledAccounts: {
          calendar: { 'alice.perso@gmail.com': true },
          gmail: { 'alice.perso@gmail.com': true },
          gdrive: { 'alice.perso@gmail.com': true }
        },
        activeGoogleEmail: 'alice.perso@gmail.com'
      }
    });

    // T1: Unauthenticated & UID allowlist check
    const unauthRes = await fetch(`${apiBase}/api/gws/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'auth-url' })
    });
    assert.equal(unauthRes.status, 401, 'Unauthenticated request must return 401');

    process.env.EVA_ALLOWED_UIDS = u1.uid;
    const deniedRes = await fetch(`${apiBase}/api/gws/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u2.idToken}` },
      body: JSON.stringify({ action: 'auth-url' })
    });
    assert.equal(deniedRes.status, 403, 'Non-listed UID must return 403 when EVA_ALLOWED_UIDS is set');
    delete process.env.EVA_ALLOWED_UIDS; // Open free mode

    // T2: Web OAuth Link Account A (Primary)
    const authUrlAResp = await fetch(`${apiBase}/api/gws/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u1.idToken}` },
      body: JSON.stringify({ action: 'auth-url', platform: 'web', isPrimary: true, forceConsent: true })
    });
    const authUrlAJson = await authUrlAResp.json();
    assert.equal(authUrlAResp.status, 200);
    const parsedUrlA = new URL(authUrlAJson.authUrl);
    assert.equal(parsedUrlA.searchParams.get('access_type'), 'offline');
    assert.match(parsedUrlA.searchParams.get('prompt') || '', /consent/);
    assert.equal(parsedUrlA.searchParams.get('redirect_uri'), 'https://eva.astraltechnologie.fr/api/gws/auth');
    const stateA = parsedUrlA.searchParams.get('state');
    assert.ok(stateA);

    const cbAResp = await fetch(`${apiBase}/api/gws/auth?code=code_subA_1&state=${encodeURIComponent(stateA)}`);
    const cbAHtml = await cbAResp.text();
    assert.equal(cbAResp.status, 200);
    assert.match(cbAHtml, /eva-gws-oauth-result/, 'Web callback should emit postMessage script');

    // Replay protection
    const replayResp = await fetch(`${apiBase}/api/gws/auth?code=code_subA_1&state=${encodeURIComponent(stateA)}`);
    assert.equal(replayResp.status, 403, 'Replayed state must be rejected');

    // Verify legacy token stripped ONLY for migrated email, and encrypted googlePrivate created
    const u1DocAfterA = (await db.collection('users').doc(u1.uid).get()).data();
    assert.equal(u1DocAfterA.connectors.googleAccounts.length, 1);
    assert.equal(u1DocAfterA.connectors.googleAccounts[0].email, 'other-unmigrated@gmail.com');

    // T3: Desktop (Electron) OAuth Link Account B (Secondary)
    const authUrlBResp = await fetch(`${apiBase}/api/gws/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u1.idToken}` },
      body: JSON.stringify({ action: 'auth-url', platform: 'desktop', secondary: true, forceConsent: true })
    });
    const authUrlBJson = await authUrlBResp.json();
    const stateB = new URL(authUrlBJson.authUrl).searchParams.get('state');
    const cbBResp = await fetch(`${apiBase}/api/gws/auth?code=code_subB_2&state=${encodeURIComponent(stateB)}`);
    const cbBHtml = await cbBResp.text();
    assert.equal(cbBResp.status, 200);
    assert.match(cbBHtml, /alice\.pro@gmail\.com/);
    assert.match(cbBHtml, /retourner dans l'application E\.V\.A Desktop/, 'Desktop callback should show return-to-Eva Desktop hint');

    // T4: Firestore Security Rules Verification via Emulator REST API
    const fsBase = `http://${FS_EMULATOR}/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
    const rPrivOwner = await fetch(`${fsBase}/users/${u1.uid}/googlePrivate/g_google-sub-a`, {
      headers: { Authorization: `Bearer ${u1.idToken}` }
    });
    assert.equal(rPrivOwner.status, 403, 'Owner must NOT be able to read googlePrivate');

    const rStatesOwner = await fetch(`${fsBase}/_oauthStates/anydoc`, {
      headers: { Authorization: `Bearer ${u1.idToken}` }
    });
    assert.equal(rStatesOwner.status, 403, 'Client must NOT read _oauthStates');

    const rPubOwner = await fetch(`${fsBase}/users/${u1.uid}/googleAccounts/g_google-sub-a`, {
      headers: { Authorization: `Bearer ${u1.idToken}` }
    });
    assert.equal(rPubOwner.status, 200, 'Owner MUST read googleAccounts metadata');
    const pubPayload = await rPubOwner.json();
    assert.equal(pubPayload.fields?.encryptedTokens, undefined, 'Public doc must never expose encryptedTokens');

    const rPubWriteOwner = await fetch(`${fsBase}/users/${u1.uid}/googleAccounts/g_google-sub-a`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${u1.idToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { status: { stringValue: 'hacked' } } })
    });
    assert.equal(rPubWriteOwner.status, 403, 'Owner must NOT directly overwrite googleAccounts');

    const rPubOther = await fetch(`${fsBase}/users/${u1.uid}/googleAccounts/g_google-sub-a`, {
      headers: { Authorization: `Bearer ${u2.idToken}` }
    });
    assert.equal(rPubOther.status, 403, 'Other UID must NOT read u1 googleAccounts');

    // T5: Simulate full EVA shutdown + expired access_token -> silent refresh across Calendar, Gmail & Drive on BOTH accounts
    const { encryptTokens } = await import('../lib/gws/crypto.js');
    for (const [sub, email] of [['google-sub-a', 'alice.perso@gmail.com'], ['google-sub-b', 'alice.pro@gmail.com']]) {
      await db.collection('users').doc(u1.uid).collection('googlePrivate').doc('g_' + sub).set({
        encryptedTokens: encryptTokens({
          access_token: `expired-${sub}`,
          refresh_token: `refresh-secret-${sub}`,
          expiry_date: Date.now() - 3600_000,
          token_type: 'Bearer'
        }),
        expiryDate: Date.now() - 3600_000
      }, { merge: true });
    }

    async function callWs(body) {
      const r = await fetch(`${apiBase}/api/gws/workspace`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u1.idToken}` },
        body: JSON.stringify(body)
      });
      return { status: r.status, data: await r.json() };
    }

    const calA = await callWs({ service: 'calendar', op: 'list', accountEmail: 'alice.perso@gmail.com' });
    assert.equal(calA.status, 200);
    assert.equal(calA.data.items[0].summary, 'Réunion A');

    const calB = await callWs({ service: 'calendar', op: 'list', accountEmail: 'alice.pro@gmail.com' });
    assert.equal(calB.status, 200);
    assert.equal(calB.data.items[0].summary, 'Réunion B');

    const mailListA = await callWs({ service: 'gmail', op: 'list', accountEmail: 'alice.perso@gmail.com' });
    assert.equal(mailListA.status, 200);
    assert.equal(mailListA.data.messages[0].subject, 'Sujet A');

    const mailFullB = await callWs({ service: 'gmail', op: 'get', accountEmail: 'alice.pro@gmail.com', messageId: 'msg-B-1', format: 'full' });
    assert.equal(mailFullB.status, 200);
    assert.ok(mailFullB.data.message.payload.parts.length === 2);

    const attB = await callWs({ service: 'gmail', op: 'attachment', accountEmail: 'alice.pro@gmail.com', messageId: 'msg-B-1', attachmentId: 'att-B-1' });
    assert.equal(attB.status, 200);
    assert.equal(Buffer.from(attB.data.data, 'base64url').toString('utf8'), 'PNGDATA');

    const sendA = await callWs({ service: 'gmail', op: 'send', accountEmail: 'alice.perso@gmail.com', to: 'dest@example.com', subject: 'Test', body: 'Salut' });
    assert.equal(sendA.status, 200);
    assert.equal(sendA.data.sent, true);

    const trashA = await callWs({ service: 'gmail', op: 'trash', accountEmail: 'alice.perso@gmail.com', messageId: 'msg-A-1' });
    assert.equal(trashA.status, 200);
    assert.equal(trashA.data.trashed, true);

    const drvA = await callWs({ service: 'drive', op: 'list', accountEmail: 'alice.perso@gmail.com' });
    assert.equal(drvA.status, 200);
    assert.equal(drvA.data.files[0].name, 'Rapport-A.pdf');

    const drvB = await callWs({ service: 'drive', op: 'search', accountEmail: 'alice.pro@gmail.com', q: 'trashed = false' });
    assert.equal(drvB.status, 200);
    assert.equal(drvB.data.files[0].name, 'Rapport-B.pdf');

    // Check refresh happened cleanly without overwriting refresh_token
    assert.equal(googleMock.tokenRefreshCount['google-sub-a'], 1);
    assert.equal(googleMock.tokenRefreshCount['google-sub-b'], 1);

    // T6: Quota / Scope / Network errors must NOT mark account as reauth_required
    googleMock.nextError = { kind: 'quota' };
    const qErr = await callWs({ service: 'gmail', op: 'list', accountEmail: 'alice.perso@gmail.com' });
    googleMock.nextError = null;
    assert.equal(qErr.status, 429);
    assert.equal(qErr.data.code, 'GOOGLE_QUOTA_EXCEEDED');

    googleMock.nextError = { kind: 'scope' };
    const sErr = await callWs({ service: 'drive', op: 'list', accountEmail: 'alice.perso@gmail.com' });
    googleMock.nextError = null;
    assert.equal(sErr.status, 403);
    assert.equal(sErr.data.code, 'GOOGLE_SCOPE_MISSING');

    googleMock.nextError = { kind: 'network' };
    const nErr = await callWs({ service: 'calendar', op: 'list', accountEmail: 'alice.perso@gmail.com' });
    googleMock.nextError = null;
    assert.equal(nErr.status, 503);
    assert.equal(nErr.data.code, 'GOOGLE_NETWORK_ERROR');

    const accAAfterTransient = (await db.collection('users').doc(u1.uid).collection('googleAccounts').doc('g_google-sub-a').get()).data();
    assert.equal(accAAfterTransient.status, 'active', 'Transient errors must keep account active');

    // T7: invalid_grant revocation on Account B ONLY affects Account B
    googleMock.revokedSubs.add('google-sub-b');
    await db.collection('users').doc(u1.uid).collection('googlePrivate').doc('g_google-sub-b').set({
      encryptedTokens: encryptTokens({
        access_token: 'expired-google-sub-b',
        refresh_token: 'refresh-secret-google-sub-b',
        expiry_date: Date.now() - 1000
      }),
      expiryDate: Date.now() - 1000
    }, { merge: true });

    const revRes = await callWs({ service: 'gmail', op: 'list', accountEmail: 'alice.pro@gmail.com' });
    assert.equal(revRes.status, 412);
    assert.equal(revRes.data.code, 'GOOGLE_REAUTH_REQUIRED');

    const accBAfterRev = (await db.collection('users').doc(u1.uid).collection('googleAccounts').doc('g_google-sub-b').get()).data();
    const accAAfterRev = (await db.collection('users').doc(u1.uid).collection('googleAccounts').doc('g_google-sub-a').get()).data();
    assert.equal(accBAfterRev.status, 'reauth_required');
    assert.equal(accAAfterRev.status, 'active');

    // Account A still works
    const calAStill = await callWs({ service: 'calendar', op: 'list', accountEmail: 'alice.perso@gmail.com' });
    assert.equal(calAStill.status, 200);

    // T8: Disconnect Account B
    const discResp = await fetch(`${apiBase}/api/gws/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u1.idToken}` },
      body: JSON.stringify({ action: 'disconnect', accountId: 'g_google-sub-b', email: 'alice.pro@gmail.com' })
    });
    assert.equal(discResp.status, 200);
    const accBDoc = await db.collection('users').doc(u1.uid).collection('googleAccounts').doc('g_google-sub-b').get();
    assert.equal(accBDoc.exists, false);

    console.log('ALL_VERCEL_GWS_E2E_PASSED');
  } finally {
    vercel.server.close();
    mockGoogle.server.close();
  }
}

main().catch((err) => {
  console.error('E2E_FAILED:', err);
  process.exit(1);
});
