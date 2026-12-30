/* Admin login. Tokens are signed, not stored, so they also work on hosts that start several copies of the server. */
'use strict';
const crypto = require('crypto');
const { promisify } = require('util');
const db = require('./db.js');
const scrypt = promisify(crypto.scrypt);
const ENV_PW = process.env.ADMIN_PASSWORD || '';
const TTL = 1000 * 60 * 60 * 24 * 7;
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const sha = v => crypto.createHash('sha256').update(String(v)).digest();
const same = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
const online = () => !!(process.env.VERCEL || process.env.NODE_ENV === 'production');

async function record() { await db.ready(); return db.Admin.findOne({ order: [['id', 'ASC']] }); }
async function ensure() { // always one row; id 1 keeps two servers from making two
  return (await record()) || (await db.Admin.findOrCreate({ where: { id: 1 }, defaults: { id: 1, secret: crypto.randomBytes(48).toString('hex') } }))[0];
}
const key = rec => sha('ti-admin:' + rec.secret + ':' + (ENV_PW || rec.hash || ''));
const sign = (rec, s) => crypto.createHmac('sha256', key(rec)).update(s).digest('hex');
function issue(rec) { const s = (Date.now() + TTL).toString(36); return s + '_' + sign(rec, s); }
async function authed(req) {
  const m = /^Bearer ([0-9a-z]+)_([0-9a-f]{64})$/.exec(req.headers.authorization || ''); if (!m || parseInt(m[1], 36) < Date.now()) return false;
  const rec = await ensure(); return same(m[2], sign(rec, m[1]));
}
async function matches(rec, pw) {
  if (ENV_PW) return same(pw, ENV_PW);
  if (!rec.hash) return false;
  return crypto.timingSafeEqual(await scrypt(String(pw), rec.salt, 64), Buffer.from(rec.hash, 'hex'));
}
/* choosing the first password is only possible on the computer itself, so nobody else can claim a new online site */
function isLocal(req) {
  const host = String(req.headers.host || '').replace(/:\d+$/, ''), ip = req.socket.remoteAddress || '';
  return !online() && !req.headers['x-forwarded-for'] && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host) && /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(ip);
}
async function setHash(rec, password) {
  if (String(password || '').length < 10) throw fail(400, 'Use at least 10 characters.');
  const salt = crypto.randomBytes(16).toString('hex');
  await rec.update({ salt, hash: (await scrypt(String(password), salt, 64)).toString('hex') });
}
async function status(req) {
  if (ENV_PW && ENV_PW.length < 10) return { setup: 'password-short' };
  const rec = await ensure();
  if (!ENV_PW && !rec.hash && !isLocal(req)) return { setup: 'password' };
  return { hasPassword: !!(ENV_PW || rec.hash), authed: await authed(req), envPassword: !!ENV_PW };
}
async function setup(req, password) {
  const rec = await ensure();
  if (ENV_PW || rec.hash) throw fail(409, 'A password is already set. Log in instead.');
  if (!isLocal(req)) throw fail(403, 'Set ADMIN_PASSWORD on the server first.');
  await setHash(rec, password); return issue(rec);
}
const tries = new Map();
async function login(req, password) {
  const ip = process.env.VERCEL ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'x' : req.socket.remoteAddress || 'x';
  const f = tries.get(ip) || { n: 0, until: 0 };
  if (f.until > Date.now()) throw fail(429, 'Too many tries. Wait a few minutes and try again.');
  if (ENV_PW && ENV_PW.length < 10) throw fail(403, 'ADMIN_PASSWORD needs at least 10 characters.');
  const rec = await ensure();
  if (await matches(rec, password || '')) { tries.delete(ip); return issue(rec); }
  if (++f.n >= 5) { f.n = 0; f.until = Date.now() + 5 * 60000; }
  if (tries.size > 5000) tries.clear(); tries.set(ip, f);
  await new Promise(r => setTimeout(r, 800));
  throw fail(401, 'Wrong password.');
}
async function change(current, password) {
  if (ENV_PW) throw fail(400, 'The password comes from ADMIN_PASSWORD. Change it where the website is hosted (or in .env), then restart.');
  const rec = await ensure(); if (!(await matches(rec, current || ''))) throw fail(401, 'Current password is wrong.');
  await setHash(rec, password); return issue(rec); // the old password's logins stop working
}
module.exports = { status, setup, login, change, authed };
