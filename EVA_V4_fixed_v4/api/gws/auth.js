import { setCorsHeaders, verifyFirebaseRequest } from '../../lib/gws/firebaseAdmin.js';
import {
  generateAuthUrlForUser,
  handleOAuthCallback,
  disconnectGoogleAccount,
  setPrimaryGoogleAccount
} from '../../lib/gws/oauthCore.js';

export default async function handler(req, res) {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'GET') {
    return handleOAuthCallback(req, res);
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Method Not Allowed' });
  }

  try {
    const { uid } = await verifyFirebaseRequest(req);
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const action = String(body.action || 'auth-url');

    if (action === 'auth-url') {
      const out = await generateAuthUrlForUser(uid, body);
      return res.status(200).json({ ok: true, ...out });
    }
    if (action === 'disconnect') {
      const out = await disconnectGoogleAccount(uid, {
        accountId: body.accountId,
        email: body.email
      });
      return res.status(200).json(out);
    }
    if (action === 'set-primary') {
      const out = await setPrimaryGoogleAccount(uid, body.accountId);
      return res.status(200).json(out);
    }

    return res.status(400).json({ ok: false, code: 'INVALID_ACTION', message: `Action inconnue: ${action}` });
  } catch (err) {
    const status = err?.httpStatus || 500;
    return res.status(status).json({
      ok: false,
      code: err?.code || 'INTERNAL_ERROR',
      message: err?.message || 'Erreur serveur OAuth Google',
      ...(err?.extra || {})
    });
  }
}
