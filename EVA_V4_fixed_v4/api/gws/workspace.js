import { setCorsHeaders, verifyFirebaseRequest } from '../../lib/gws/firebaseAdmin.js';
import {
  handleCalendarOp,
  handleGmailOp,
  handleDriveOp
} from '../../lib/gws/workspaceHandlers.js';

export default async function handler(req, res) {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Method Not Allowed' });
  }

  try {
    const { uid } = await verifyFirebaseRequest(req);
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const service = String(body.service || '').toLowerCase();

    if (service === 'calendar') {
      const data = await handleCalendarOp(uid, body);
      return res.status(200).json({ ok: true, ...data });
    }
    if (service === 'gmail') {
      const data = await handleGmailOp(uid, body);
      return res.status(200).json({ ok: true, ...data });
    }
    if (service === 'drive') {
      const data = await handleDriveOp(uid, body);
      return res.status(200).json({ ok: true, ...data });
    }

    return res.status(400).json({ ok: false, code: 'INVALID_SERVICE', message: `Service non supporté: ${service}` });
  } catch (err) {
    const status = err?.httpStatus || 500;
    return res.status(status).json({
      ok: false,
      code: err?.code || 'INTERNAL_ERROR',
      message: err?.message || 'Erreur API Google Workspace',
      ...(err?.extra || {})
    });
  }
}
