import {
  adminAuth,
  db,
  setCorsHeaders,
  verifyFirebaseRequest
} from '../../lib/gws/firebaseAdmin.js';
import { handleAstralMailAction } from '../../lib/astral/astralMailCore.js';

export default async function handler(req, res) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Method Not Allowed' });
  }

  try {
    const out = await handleAstralMailAction(req, res, {
      db,
      adminAuth,
      verifyFirebaseRequest
    });
    return res.status(out.status || 200).json(out.body);
  } catch (err) {
    const status = err?.httpStatus || 500;
    return res.status(status).json({
      ok: false,
      code: err?.code || 'INTERNAL_ERROR',
      message: err?.message || 'Erreur serveur Astral Mail',
      ...(err?.extra || {})
    });
  }
}

