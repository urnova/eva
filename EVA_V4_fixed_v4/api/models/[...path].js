import { setCorsHeaders, verifyFirebaseRequest } from '../../lib/gws/firebaseAdmin.js';

const ALLOWED_MODELS = {
  'astraltech/EVA-PC-Agentic-3B-Q4_K_M-v5': new Set([
    'EVA-PC-Agentic-3B-Q4_K_M-v5.gguf'
  ]),
  'astraltech/eva-lyria-1': new Set([
    'EVA-Lyria-1-Q4_K_M.gguf',
    'manifest.json',
    'README.md'
  ]),
  'astraltech/eva-lyria-1-uncensored': new Set([
    'EVA-Lyria-1-Uncensored-Q4_K_M.gguf',
    'manifest.json',
    'README.md'
  ]),
  'astraltech/eva-vega-1': new Set([
    'EVA-Vega-1-Q4_K_M.gguf',
    'manifest.json',
    'README.md'
  ]),
  'astraltech/eva-vega-1-uncensored': new Set([
    'EVA-Vega-1-Uncensored-Q4_K_M.gguf',
    'manifest.json',
    'README.md'
  ])
};

export default async function handler(req, res) {
  setCorsHeaders(res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Method Not Allowed' });
  }

  try {
    await verifyFirebaseRequest(req);
  } catch (err) {
    return res.status(err?.httpStatus || 401).json({
      ok: false,
      code: err?.code || 'UNAUTHENTICATED',
      message: err?.message || 'Authentification Firebase requise.'
    });
  }

  const hfToken = (process.env.HF_MODELS_READ_TOKEN || process.env.HF_TOKEN || '').trim();
  if (!hfToken) {
    return res.status(500).json({
      ok: false,
      code: 'HF_TOKEN_MISSING',
      message: 'HF_MODELS_READ_TOKEN / HF_TOKEN non configuré sur Vercel.'
    });
  }

  const rawParts = req.query?.path;
  const parts = Array.isArray(rawParts)
    ? rawParts.map((p) => String(p || '').trim()).filter(Boolean)
    : String(rawParts || '').split('/').map((p) => p.trim()).filter(Boolean);

  if (parts.length !== 3 || parts.some((p) => p === '..' || p.includes('\\'))) {
    return res.status(400).json({
      ok: false,
      code: 'INVALID_MODEL_PATH',
      message: 'Format attendu : /api/models/<owner>/<repo>/<file>'
    });
  }

  const repoId = `${parts[0]}/${parts[1]}`;
  const file = parts[2];
  const allowedFiles = ALLOWED_MODELS[repoId];
  if (!allowedFiles || !allowedFiles.has(file)) {
    return res.status(403).json({
      ok: false,
      code: 'MODEL_NOT_ALLOWED',
      message: 'Dépôt ou fichier non autorisé.'
    });
  }

  try {
    const hfUrl = `https://huggingface.co/${repoId}/resolve/main/${encodeURIComponent(file)}`;
    const hfResp = await fetch(hfUrl, {
      method: req.method === 'HEAD' ? 'HEAD' : 'GET',
      headers: {
        Authorization: `Bearer ${hfToken}`,
        'User-Agent': 'EVA-Vercel-ModelProxy/1.0'
      },
      redirect: 'manual'
    });

    if ([301, 302, 303, 307, 308].includes(hfResp.status)) {
      const loc = hfResp.headers.get('location');
      if (!loc) {
        return res.status(502).json({ ok: false, code: 'HF_MISSING_LOCATION', message: 'Redirection Hugging Face sans URL.' });
      }
      const signedUrl = new URL(loc, 'https://huggingface.co').toString();
      if (String(req.query?.format || '').toLowerCase() === 'json') {
        return res.status(200).json({ ok: true, url: signedUrl, repoId, file });
      }
      res.setHeader('Location', signedUrl);
      return res.status(302).end();
    }

    if (hfResp.ok && req.method === 'HEAD') {
      const cl = hfResp.headers.get('content-length');
      if (cl) res.setHeader('Content-Length', cl);
      return res.status(200).end();
    }

    return res.status(hfResp.status || 502).json({
      ok: false,
      code: 'HF_UPSTREAM_ERROR',
      message: `Hugging Face a répondu HTTP ${hfResp.status}`
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      code: 'HF_PROXY_ERROR',
      message: err?.message || 'Erreur proxy Hugging Face.'
    });
  }
}

