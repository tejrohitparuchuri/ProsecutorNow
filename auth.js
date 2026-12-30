// Password hashing and signed login cookies.
const crypto = require('crypto');

const WEEK_S = 7 * 24 * 60 * 60;

function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    return `scrypt:${salt}:${crypto.scryptSync(password, salt, 32).toString('hex')}`;
}

function safeEqual(a, b) {
    const x = Buffer.from(String(a));
    const y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function isHashed(stored) {
    return String(stored).startsWith('scrypt:');
}

function checkPassword(password, stored) {
    if (!isHashed(stored)) return safeEqual(password, stored); // old plain-text record, re-hashed on login
    const [, salt, hash] = stored.split(':');
    return safeEqual(crypto.scryptSync(password, salt, 32).toString('hex'), hash);
}

function hmac(text, secret) {
    return crypto.createHmac('sha256', secret).update(text).digest('hex');
}

function signSession(user, secret) {
    const body = Buffer.from(JSON.stringify({ ...user, exp: Math.floor(Date.now() / 1000) + WEEK_S })).toString('base64url');
    return `${body}.${hmac(body, secret)}`;
}

function readSession(token, secret) {
    const [body, signature] = String(token || '').split('.');
    if (!body || !signature || !safeEqual(signature, hmac(body, secret))) return null;
    const session = JSON.parse(Buffer.from(body, 'base64url').toString());
    return session.exp > Date.now() / 1000 ? session : null;
}

module.exports = { WEEK_S, hashPassword, checkPassword, isHashed, hmac, safeEqual, signSession, readSession };
