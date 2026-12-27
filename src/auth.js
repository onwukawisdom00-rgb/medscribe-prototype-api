// Passwords are hashed with scrypt (built into Node). Sign-in gives a signed token
// that expires after a week. Nothing here needs an outside library.
const crypto = require('crypto');
const config = require('./config');
const { HttpError } = require('./errors');

const scrypt = (password, salt) =>
  new Promise((resolve, reject) =>
    crypto.scrypt(password, salt, 64, (err, key) => (err ? reject(err) : resolve(key))));

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

async function checkPassword(password, stored) {
  const [saltHex, keyHex] = String(stored).split(':');
  if (!saltHex || !keyHex) return false;
  const key = await scrypt(password, Buffer.from(saltHex, 'hex'));
  const expected = Buffer.from(keyHex, 'hex');
  return key.length === expected.length && crypto.timingSafeEqual(key, expected);
}

const hmac = (body) => crypto.createHmac('sha256', config.sessionSecret).update(body).digest('base64url');

function signToken(userId) {
  const body = Buffer.from(JSON.stringify({ u: userId, exp: Date.now() + config.sessionDays * 86400000 })).toString('base64url');
  return `${body}.${hmac(body)}`;
}

function readToken(token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  const good = Buffer.from(hmac(body));
  const given = Buffer.from(sig);
  if (good.length !== given.length || !crypto.timingSafeEqual(good, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString());
    return data.exp > Date.now() ? data.u : null;
  } catch { return null; }
}

/** Every route behind this knows who the doctor is: req.userId. */
function requireAuth(req, _res, next) {
  const header = req.get('authorization') || '';
  const userId = header.startsWith('Bearer ') ? readToken(header.slice(7)) : null;
  if (!userId) throw new HttpError(401, 'Please sign in again.', 'unauthorized');
  req.userId = userId;
  next();
}

// A few wrong passwords in a row from one place: wait a while.
const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 8;
function loginAllowed(key) {
  const now = Date.now();
  const list = (attempts.get(key) || []).filter((t) => now - t < WINDOW_MS);
  attempts.set(key, list);
  return list.length < MAX_ATTEMPTS;
}
const loginFailed = (key) => attempts.set(key, [...(attempts.get(key) || []), Date.now()]);
const loginOk = (key) => attempts.delete(key);

module.exports = { hashPassword, checkPassword, signToken, readToken, requireAuth, loginAllowed, loginFailed, loginOk };
