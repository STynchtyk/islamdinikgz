const crypto = require('node:crypto');
const store = require('./analytics-store.js');

const VISITOR_COOKIE = 'islamdini_visitor';

function send(res, status, payload, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  res.end(JSON.stringify(payload));
}

function readVisitorCookie(req) {
  const part = String(req.headers.cookie || '').split(';').map((value) => value.trim())
    .find((value) => value.startsWith(VISITOR_COOKIE + '='));
  try { return part ? decodeURIComponent(part.slice(VISITOR_COOKIE.length + 1)) : ''; }
  catch { return ''; }
}

function visitorCookie(req, token) {
  const secure = req.headers['x-forwarded-proto'] === 'https' || Boolean(process.env.VERCEL);
  return `${VISITOR_COOKIE}=${token}; Path=/api/analytics; HttpOnly; SameSite=Lax; Max-Age=31536000${secure ? '; Secure' : ''}`;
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
    const token = readVisitorCookie(req) || crypto.randomBytes(24).toString('base64url');
    const visitorId = crypto.createHash('sha256').update(token).digest('hex');
    const today = new Date().toISOString().slice(0, 10);
    const summary = await store.record(visitorId, today);
    return send(res, 200, summary, { 'Set-Cookie': visitorCookie(req, token) });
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
