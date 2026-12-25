import { google } from 'googleapis';
import { createApiError } from './firebaseAdmin.js';
import {
  classifyGoogleError,
  getGoogleClient,
  getTestGoogleRootUrl,
  markAccountReauthRequired
} from './oauthCore.js';

async function runWithGoogleClient(uid, accountIdOrEmail, actionFn) {
  const { client, accId, email, flushPendingTokenSave } = await getGoogleClient(uid, accountIdOrEmail);
  const testRoot = getTestGoogleRootUrl();

  const mapAndThrow = async (err) => {
    const classified = classifyGoogleError(err);
    if (classified.kind === 'invalid_grant') {
      await markAccountReauthRequired(uid, accId, 'invalid_grant');
      throw createApiError(412, 'GOOGLE_REAUTH_REQUIRED', 'Reconnexion Google requise.', { accountId: accId, email });
    }
    if (classified.kind === 'scope_missing') {
      throw createApiError(403, 'GOOGLE_SCOPE_MISSING', 'Permission Google manquante pour ce service.', { accountId: accId, email });
    }
    if (classified.kind === 'quota_exceeded') {
      throw createApiError(429, 'GOOGLE_QUOTA_EXCEEDED', 'Quota API Google temporairement atteint.', { accountId: accId, email });
    }
    if (classified.kind === 'network_error') {
      throw createApiError(503, 'GOOGLE_NETWORK_ERROR', 'Service Google temporairement inaccessible.', { accountId: accId, email });
    }
    throw createApiError(classified.httpStatus || 500, 'GOOGLE_API_ERROR', classified.message, { accountId: accId, email });
  };

  try {
    const out = await actionFn({ client, accId, email, testRoot });
    await flushPendingTokenSave();
    return out;
  } catch (err) {
    const classified = classifyGoogleError(err);
    if (classified.httpStatus === 401) {
      try {
        await client.refreshAccessToken();
        await flushPendingTokenSave();
        const retryOut = await actionFn({ client, accId, email, testRoot });
        await flushPendingTokenSave();
        return retryOut;
      } catch (retryErr) {
        const retryCls = classifyGoogleError(retryErr);
        if (retryCls.kind === 'invalid_grant' || retryCls.httpStatus === 401) {
          await markAccountReauthRequired(uid, accId, 'invalid_grant');
          throw createApiError(412, 'GOOGLE_REAUTH_REQUIRED', 'Reconnexion Google requise.', { accountId: accId, email });
        }
        await mapAndThrow(retryErr);
      }
    }
    await mapAndThrow(err);
  }
}

export async function handleCalendarOp(uid, data = {}) {
  const op = String(data.op || 'list').toLowerCase();
  const targetAcc = data.accountId || data.accountEmail;

  return runWithGoogleClient(uid, targetAcc, async ({ client, accId, email, testRoot }) => {
    const cal = google.calendar({
      version: 'v3',
      auth: client,
      ...(testRoot ? { rootUrl: testRoot } : {})
    });

    if (op === 'list') {
      const res = await cal.events.list({
        calendarId: 'primary',
        singleEvents: true,
        orderBy: 'startTime',
        maxResults: Math.min(Math.max(Number(data.maxResults) || 60, 1), 100),
        ...(data.timeMin ? { timeMin: data.timeMin } : {}),
        ...(data.timeMax ? { timeMax: data.timeMax } : {}),
        ...(data.q ? { q: data.q } : {})
      });
      return { accountId: accId, email, items: res.data.items || [] };
    }

    if (op === 'create') {
      if (!data.event) throw createApiError(400, 'INVALID_ARGUMENT', 'Objet event requis.');
      const res = await cal.events.insert({ calendarId: 'primary', requestBody: data.event });
      return { accountId: accId, email, item: res.data };
    }

    if (op === 'update') {
      if (!data.eventId || !data.event) throw createApiError(400, 'INVALID_ARGUMENT', 'eventId et event requis.');
      const res = await cal.events.patch({ calendarId: 'primary', eventId: data.eventId, requestBody: data.event });
      return { accountId: accId, email, item: res.data };
    }

    if (op === 'delete') {
      if (!data.eventId) throw createApiError(400, 'INVALID_ARGUMENT', 'eventId requis.');
      await cal.events.delete({ calendarId: 'primary', eventId: data.eventId });
      return { accountId: accId, email, deleted: true };
    }

    throw createApiError(400, 'INVALID_ARGUMENT', `Opération Agenda non supportée: ${op}`);
  });
}

function _foldBase64(b64) {
  return String(b64 || '').replace(/(.{76})/g, '$1\r\n').replace(/\r\n$/, '');
}

function buildMimeBase64Url({ from, to, subject, body }) {
  const cleanFrom = String(from || '').replace(/[\r\n]+/g, ' ').trim();
  const cleanTo = String(to || '').replace(/[\r\n]+/g, ' ').trim();
  const cleanSubj = String(subject || 'Message').replace(/[\r\n]+/g, ' ').trim();
  const encodedSubj = `=?UTF-8?B?${Buffer.from(cleanSubj, 'utf8').toString('base64')}?=`;
  const normBody = String(body || '').replace(/\r?\n/g, '\r\n');
  const encodedBody = _foldBase64(Buffer.from(normBody, 'utf8').toString('base64'));
  const headers = [];
  if (cleanFrom) headers.push(`From: ${cleanFrom}`);
  headers.push(
    `To: ${cleanTo}`,
    `Date: ${new Date().toUTCString()}`,
    `Subject: ${encodedSubj}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64'
  );
  const rawMime = headers.join('\r\n') + '\r\n\r\n' + encodedBody;
  return Buffer.from(rawMime, 'utf8').toString('base64url');
}

export async function handleGmailOp(uid, data = {}) {
  const op = String(data.op || 'list').toLowerCase();
  const targetAcc = data.accountId || data.accountEmail;

  return runWithGoogleClient(uid, targetAcc, async ({ client, accId, email, testRoot }) => {
    const gmail = google.gmail({
      version: 'v1',
      auth: client,
      ...(testRoot ? { rootUrl: testRoot } : {})
    });

    if (op === 'list') {
      const maxResults = Math.min(Math.max(Number(data.maxResults) || 15, 1), 30);
      const listRes = await gmail.users.messages.list({
        userId: 'me',
        maxResults,
        ...(data.includeSpamTrash ? { includeSpamTrash: true } : {}),
        ...(data.q ? { q: String(data.q) } : {})
      });
      const ids = (listRes.data.messages || []).slice(0, maxResults);
      const messages = await Promise.all(ids.map(async (item) => {
        try {
          const mr = await gmail.users.messages.get({
            userId: 'me',
            id: item.id,
            format: 'metadata',
            metadataHeaders: ['From', 'Subject', 'Date']
          });
          const mj = mr.data || {};
          const hdrs = {};
          (mj.payload?.headers || []).forEach((h) => { hdrs[h.name] = h.value; });
          const dTs = hdrs.Date ? (Date.parse(hdrs.Date) || 0) : 0;
          const labels = Array.isArray(mj.labelIds) ? mj.labelIds : [];
          return {
            id: item.id,
            accountId: accId,
            accountEmail: email,
            from: hdrs.From || '?',
            subject: hdrs.Subject || '(Sans objet)',
            date: hdrs.Date || '',
            dateTs: dTs,
            snippet: mj.snippet || '',
            labelIds: labels,
            isUnread: labels.includes('UNREAD'),
            isStarred: labels.includes('STARRED'),
            isImportant: labels.includes('IMPORTANT')
          };
        } catch (_) {
          return null;
        }
      }));
      return { accountId: accId, email, messages: messages.filter(Boolean) };
    }

    if (op === 'get') {
      if (!data.messageId) throw createApiError(400, 'INVALID_ARGUMENT', 'messageId requis.');
      const format = data.format === 'metadata' ? 'metadata' : 'full';
      const mr = await gmail.users.messages.get({
        userId: 'me',
        id: String(data.messageId),
        format,
        ...(format === 'metadata' ? { metadataHeaders: ['From', 'Subject', 'Date'] } : {})
      });
      return { accountId: accId, email, message: mr.data };
    }

    if (op === 'attachment') {
      if (!data.messageId || !data.attachmentId) {
        throw createApiError(400, 'INVALID_ARGUMENT', 'messageId et attachmentId requis.');
      }
      const ar = await gmail.users.messages.attachments.get({
        userId: 'me',
        messageId: String(data.messageId),
        id: String(data.attachmentId)
      });
      return { accountId: accId, email, data: ar.data?.data || '' };
    }

    if (op === 'send') {
      const cleanTo = String(data.to || '').trim();
      if (!data.raw && (!cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanTo))) {
        throw createApiError(400, 'INVALID_ARGUMENT', 'Adresse e-mail destinataire valide requise.');
      }
      const raw = data.raw || buildMimeBase64Url({ from: email, to: cleanTo, subject: data.subject, body: data.body });
      const sr = await gmail.users.messages.send({
        userId: 'me',
        requestBody: { raw }
      });
      const sentId = sr?.data?.id ? String(sr.data.id) : '';
      if (!sentId) {
        throw createApiError(502, 'GMAIL_SEND_UNCONFIRMED', 'Gmail n\'a pas confirmé l\'identifiant du message envoyé.');
      }
      return {
        accountId: accId,
        email,
        id: sentId,
        threadId: sr?.data?.threadId ? String(sr.data.threadId) : '',
        labelIds: Array.isArray(sr?.data?.labelIds) ? sr.data.labelIds : [],
        sent: true
      };
    }

    if (op === 'trash') {
      if (!data.messageId) throw createApiError(400, 'INVALID_ARGUMENT', 'messageId requis.');
      await gmail.users.messages.trash({
        userId: 'me',
        id: String(data.messageId)
      });
      return { accountId: accId, email, trashed: true };
    }

    if (op === 'modify') {
      if (!data.messageId) throw createApiError(400, 'INVALID_ARGUMENT', 'messageId requis.');
      const addLabelIds = Array.isArray(data.addLabelIds) ? data.addLabelIds.map(String) : [];
      const removeLabelIds = Array.isArray(data.removeLabelIds) ? data.removeLabelIds.map(String) : [];
      const modRes = await gmail.users.messages.modify({
        userId: 'me',
        id: String(data.messageId),
        requestBody: { addLabelIds, removeLabelIds }
      });
      return {
        accountId: accId,
        email,
        modified: true,
        labelIds: Array.isArray(modRes.data?.labelIds) ? modRes.data.labelIds : []
      };
    }

    throw createApiError(400, 'INVALID_ARGUMENT', `Opération Gmail non supportée: ${op}`);
  });
}

export async function handleDriveOp(uid, data = {}) {
  const op = String(data.op || 'list').toLowerCase();
  const targetAcc = data.accountId || data.accountEmail;

  return runWithGoogleClient(uid, targetAcc, async ({ client, accId, email, testRoot }) => {
    const drive = google.drive({
      version: 'v3',
      auth: client,
      ...(testRoot ? { rootUrl: testRoot } : {})
    });

    if (op === 'list' || op === 'search') {
      const pageSize = Math.min(Math.max(Number(data.pageSize) || 20, 1), 50);
      const q = data.q ? String(data.q) : 'trashed = false';
      const r = await drive.files.list({
        pageSize,
        orderBy: 'modifiedTime desc',
        fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink)',
        q
      });
      return { accountId: accId, email, files: r.data?.files || [] };
    }

    throw createApiError(400, 'INVALID_ARGUMENT', `Opération Drive non supportée: ${op}`);
  });
}
