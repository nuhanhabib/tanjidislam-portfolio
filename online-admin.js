/* Online admin for the live site on Vercel.
   Vercel cannot save files, so each save is written to the GitHub repository; Vercel then rebuilds the site by itself.
   Switched on by two Environment Variables in Vercel: ADMIN_PASSWORD (10+ characters) and GITHUB_TOKEN
   (fine-grained token for this one repository, permission "Contents: Read and write"). */
'use strict';
const crypto = require('crypto');
const path = require('path');

const TOKEN = (process.env.GITHUB_TOKEN || '').trim();
const PASSWORD = process.env.ADMIN_PASSWORD || '';
const REPO = process.env.GITHUB_REPO || (process.env.VERCEL_GIT_REPO_OWNER && process.env.VERCEL_GIT_REPO_SLUG ? `${process.env.VERCEL_GIT_REPO_OWNER}/${process.env.VERCEL_GIT_REPO_SLUG}` : 'tanjidnexiqoo-art/tanjid-the-artist');
const BRANCH = process.env.GITHUB_BRANCH || 'main';
const API = process.env.GITHUB_API_URL || 'https://api.github.com';
const CONTENT = 'data/content.json', UPLOADS = 'public/uploads';
const MAX_UPLOAD = 4 * 1024 * 1024; // Vercel accepts request bodies up to 4.5 MB
const TTL = 1000 * 60 * 60 * 24 * 7;

const missing = () => [PASSWORD.length >= 10 ? '' : 'ADMIN_PASSWORD', TOKEN ? '' : 'GITHUB_TOKEN'].filter(Boolean);
const enabled = () => !missing().length;

// Serverless functions share no memory, so the login token is signed instead of stored.
const key = () => crypto.createHash('sha256').update('tta:' + PASSWORD + ':' + TOKEN).digest();
const sign = s => crypto.createHmac('sha256', key()).update(s).digest('hex');
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());
const newToken = () => { const exp = (Date.now() + TTL).toString(36); return exp + '_' + sign(exp); };
const authed = req => { const m = /^Bearer ([0-9a-z]+)_([0-9a-f]{64})$/.exec(req.headers.authorization || ''); return !!m && same(m[2], sign(m[1])) && parseInt(m[1], 36) > Date.now(); };

const fail = (code, msg) => Object.assign(new Error(msg), { status: code });
async function gh(method, url, body, raw) {
  const r = await fetch(API + '/repos/' + REPO + url, { method, headers: { Authorization: 'Bearer ' + TOKEN, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'tanjidtheartist-admin', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  if (r.ok) return raw ? r.text() : r.json();
  if (r.status === 404 && method === 'GET') return null;
  if (r.status === 401) throw fail(502, 'GitHub did not accept the token. It may have expired: make a new one and update GITHUB_TOKEN in Vercel.');
  if (r.status === 403 || r.status === 404) throw fail(502, 'The GitHub token cannot write to ' + REPO + '. It needs "Contents: Read and write" for this repository.');
  if (r.status === 409 || r.status === 422) throw fail(409, 'The website was changed somewhere else in the meantime. Reload this page, then make your change again.');
  throw fail(502, 'GitHub answered with error ' + r.status + '. Try again in a minute.');
}
const b64 = v => Buffer.from(v).toString('base64');
const enc = p => p.split('/').map(encodeURIComponent).join('/');
const list = async () => (await gh('GET', `/contents/${UPLOADS}?ref=${BRANCH}`)) || [];

function body(req, limit) {
  return new Promise((ok, bad) => {
    let n = 0; const chunks = [];
    if (req.readableEnded) return ok(Buffer.isBuffer(req.body) ? req.body : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {})));
    req.on('data', c => { n += c.length; if (n <= limit) chunks.push(c); });
    req.on('end', () => n > limit ? bad(fail(413, 'This file is too big for the online admin (limit 4 MB).')) : ok(Buffer.concat(chunks)));
    req.on('error', bad);
  });
}
const parse = buf => { try { return JSON.parse(buf.toString('utf8') || '{}'); } catch { throw fail(400, 'That is not valid JSON.'); } };
async function saveContent(text, sha, message) {
  const r = await gh('PUT', `/contents/${CONTENT}`, { message, content: b64(text), sha, branch: BRANCH });
  return r.content.sha;
}

const fails = new Map();
async function login(req) {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'x', f = fails.get(ip) || { n: 0, until: 0 };
  if (f.until > Date.now()) throw fail(429, 'Too many tries. Wait a few minutes and try again.');
  const { password } = parse(await body(req, 10000));
  if (same(password || '', PASSWORD)) { fails.delete(ip); return newToken(); }
  if (++f.n >= 5) { f.n = 0; f.until = Date.now() + 5 * 60_000; }
  fails.set(ip, f);
  await new Promise(r => setTimeout(r, 1200));
  throw fail(401, 'Wrong password.');
}

async function api(req, res, url, { json, safeName, UPLOAD_EXT }) {
  const p = url.pathname, m = req.method;
  if (p === '/api/status' && m === 'GET') return json(res, 200, enabled() ? { hasPassword: true, authed: authed(req), envPassword: true, online: true, maxUpload: MAX_UPLOAD, raw: `https://raw.githubusercontent.com/${REPO}/${BRANCH}/public/` } : { readOnly: true, missing: missing() });
  if (!enabled()) return json(res, 403, { error: 'Editing is switched off on the live website.' });
  try {
    if (p === '/api/login' && m === 'POST') return json(res, 200, { token: await login(req) });
    if (!authed(req)) return json(res, 401, { error: 'Log in first.' });
    if (p === '/api/logout') return json(res, 200, { ok: true });
    if (p === '/api/password') return json(res, 400, { error: 'Online, the password is ADMIN_PASSWORD in Vercel → Settings → Environment Variables. Change it there, then redeploy.' });

    if (p === '/api/content' && m === 'GET') {
      const f = await gh('GET', `/contents/${CONTENT}?ref=${BRANCH}`); if (!f) throw fail(502, 'data/content.json was not found on GitHub.');
      res.setHeader('X-Rev', f.sha); return json(res, 200, JSON.parse(Buffer.from(f.content, 'base64').toString('utf8')));
    }
    if (p === '/api/content' && m === 'PUT') {
      const data = parse(await body(req, MAX_UPLOAD));
      if (!data || typeof data !== 'object' || !data.profile || !data.portfolio) return json(res, 400, { error: 'This does not look like the site content.' });
      const rev = String(req.headers['x-rev'] || ''); if (!/^[0-9a-f]{40}$/.test(rev)) return json(res, 409, { error: 'Reload this page, then save again.' });
      return json(res, 200, { ok: true, rev: await saveContent(JSON.stringify(data, null, 2), rev, 'Admin: update website content') });
    }

    if (p === '/api/backups' && m === 'GET') {
      const c = (await gh('GET', `/commits?path=${CONTENT}&sha=${BRANCH}&per_page=26`)) || [];
      return json(res, 200, c.slice(1).map(x => ({ name: x.sha, label: x.commit.committer.date.replace('T', ' ').replace('Z', ' UTC') })));
    }
    if (p === '/api/restore' && m === 'POST') {
      const { name } = parse(await body(req, 10000)); if (!/^[0-9a-f]{40}$/.test(name || '')) return json(res, 400, { error: 'Unknown backup.' });
      const [text, now] = await Promise.all([gh('GET', `/contents/${CONTENT}?ref=${name}`, null, true), gh('GET', `/contents/${CONTENT}?ref=${BRANCH}`)]);
      if (!text || !now) return json(res, 404, { error: 'Backup not found.' });
      return json(res, 200, { ok: true, rev: await saveContent(text, now.sha, 'Admin: restore an earlier version') });
    }

    if (p === '/api/uploads' && m === 'GET') return json(res, 200, (await list()).filter(f => f.type === 'file' && !f.name.startsWith('.')).map(f => ({ path: 'uploads/' + f.name, bytes: f.size })));
    if (p === '/api/upload' && m === 'POST') {
      const { base, ext } = safeName(url.searchParams.get('name') || 'file');
      if (!UPLOAD_EXT.has(ext)) return json(res, 400, { error: `File type ${ext || '(none)'} is not allowed.` });
      const buf = await body(req, MAX_UPLOAD); if (!buf.length) return json(res, 400, { error: 'The file was empty.' });
      const taken = new Set((await list()).map(f => f.name)); let n = 0, name; do { name = `${base}${n ? '-' + n : ''}${ext}`; n++; } while (taken.has(name));
      await gh('PUT', `/contents/${enc(UPLOADS + '/' + name)}`, { message: 'Admin: upload ' + name, content: b64(buf), branch: BRANCH });
      return json(res, 200, { path: 'uploads/' + name, bytes: buf.length });
    }
    if (p === '/api/upload' && m === 'DELETE') {
      const rel = url.searchParams.get('path') || ''; if (!/^uploads\/[^/\\]+$/.test(rel) || rel.includes('..')) return json(res, 400, { error: 'Only files in uploads/ can be deleted.' });
      const f = (await list()).find(x => x.name === path.basename(rel));
      if (f) await gh('DELETE', `/contents/${enc(UPLOADS + '/' + f.name)}`, { message: 'Admin: delete ' + f.name, sha: f.sha, branch: BRANCH });
      return json(res, 200, { ok: true });
    }
    return json(res, 404, { error: 'Unknown API route.' });
  } catch (e) { return json(res, e.status || 500, { error: e.status ? e.message : 'Server error. Try again.' }); }
}
module.exports = { api };
