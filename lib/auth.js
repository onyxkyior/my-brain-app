import crypto from 'node:crypto';

const DAY = 24 * 60 * 60 * 1000;

function secret() {
  const pw = process.env.APP_PASSWORD;
  if (!pw) throw new Error('APP_PASSWORD is not set');
  // Session secret is derived, so there is one less setting to manage.
  return crypto.createHash('sha256').update('my-brain:' + pw + ':' + (process.env.SESSION_SECRET || '')).digest();
}

function sign(payload) {
  return crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
}

export function makeToken(days = 90) {
  const exp = String(Date.now() + days * DAY);
  return exp + '.' + sign(exp);
}

export function checkPassword(given) {
  const a = Buffer.from(String(given || ''));
  const b = Buffer.from(process.env.APP_PASSWORD || '');
  return a.length === b.length && b.length > 0 && crypto.timingSafeEqual(a, b);
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string') return false;
  const [exp, sig] = token.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const good = Buffer.from(sign(exp));
  const got = Buffer.from(sig);
  return good.length === got.length && crypto.timingSafeEqual(good, got);
}

export function requireAuth(req, res) {
  const h = req.headers['authorization'] || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!verifyToken(token)) {
    res.status(401).json({ error: 'Please log in again.' });
    return false;
  }
  return true;
}
