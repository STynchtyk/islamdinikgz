const store = require('./analytics-store.js');

function send(res, status, payload, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  res.end(JSON.stringify(payload));
}

function checkSameOrigin(req) {
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) return false;
  const origin = req.headers.origin;
  if (!origin) return req.headers['sec-fetch-site'] === 'same-origin';
  let originHost = '';
  try { originHost = new URL(origin).host; } catch {}
  return originHost === (req.headers['x-forwarded-host'] || req.headers.host);
}

async function handle(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: 'Method not allowed.' });
  }
  if (!checkSameOrigin(req)) return send(res, 403, { error: 'Request refused.' });

  try {
    const today = new Date().toISOString().slice(0, 10);
    const summary = await store.record(today);
    return send(res, 200, summary);
  } catch (error) {
    console.error('Visitor counter request failed:', error.message);
    const storageMissing = process.env.VERCEL && !store.isConfigured();
    return send(res, storageMissing ? 503 : 500, {
      error: storageMissing
        ? 'Visitor counter storage is not configured.'
        : 'Could not load the visitor counter.',
    });
  }
}

module.exports = { handle };
