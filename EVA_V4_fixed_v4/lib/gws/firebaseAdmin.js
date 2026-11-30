import admin from 'firebase-admin';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

function ensureFirebaseAdmin() {
  if (admin.apps.length) return admin.app();

  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (rawSa && rawSa.trim()) {
    const sa = JSON.parse(rawSa);
    return admin.initializeApp({
      credential: admin.credential.cert(sa),
      projectId: sa.project_id || process.env.VITE_FIREBASE_PROJECT_ID || 'eva-assistant-a4fdf'
    });
  }

  // Fallback local Émulateurs Auth + Firestore sans compte de service
  if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    return admin.initializeApp({
      projectId: process.env.VITE_FIREBASE_PROJECT_ID || 'eva-assistant-a4fdf'
    });
  }

  throw new Error('FIREBASE_SERVICE_ACCOUNT manquant sur le serveur Vercel.');
}

const app = ensureFirebaseAdmin();
export const adminAuth = admin.auth(app);
export const db = getFirestore(app);
export { FieldValue };

export function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
}

export function createApiError(status, code, message, extra = {}) {
  const err = new Error(message || code);
  err.httpStatus = status;
  err.code = code;
  err.extra = extra;
  return err;
}

export async function verifyFirebaseRequest(req) {
  const authHeader = String(req.headers?.authorization || '');
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) {
    throw createApiError(401, 'UNAUTHENTICATED', 'Jeton Firebase manquant.');
  }

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(idToken);
  } catch (e) {
    throw createApiError(401, 'INVALID_FIREBASE_TOKEN', 'Session Firebase invalide ou expirée.');
  }

  const allowedRaw = String(process.env.EVA_ALLOWED_UIDS || '').trim();
  if (allowedRaw) {
    const allowedSet = new Set(allowedRaw.split(',').map((s) => s.trim()).filter(Boolean));
    if (allowedSet.size && !allowedSet.has(decoded.uid)) {
      throw createApiError(403, 'UID_NOT_ALLOWED', 'Accès restreint à l\'essai en cours.');
    }
  }

  return { uid: decoded.uid, email: decoded.email || '' };
}
