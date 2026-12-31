/* Everything the admin panel talks to. */
'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const db = require('./db.js');
const store = require('./store.js');
const auth = require('./auth.js');
const mail = require('./mail.js');
const driveInfo = require('./drive-info.js');
const UPLOADS = path.join(__dirname, '..', 'client', 'public', 'uploads');
const READ_ONLY = !!(process.env.VERCEL || process.env.READ_ONLY); // the host cannot keep files, only the database can
const IN_DB = 4 * 1024 * 1024;            // files up to 4 MB live in MySQL and show everywhere
const MAX_DISK = 1024 * 1024 * 1024;      // bigger videos stay on this computer's disk
const EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.svg', '.mp4', '.webm', '.mov', '.m4v']);
const fail = (status, msg) => Object.assign(new Error(msg), { status });

function body(req, limit, tooBig = 'This is too big to save.') {
  return new Promise((ok, no) => {
    if (req.readableEnded) return ok(Buffer.isBuffer(req.body) ? req.body : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {})));
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n <= limit) chunks.push(c); });
    req.on('end', () => n > limit ? no(fail(413, tooBig)) : ok(Buffer.concat(chunks)));
    req.on('error', no);
  });
}
async function readJson(req, limit = 20000) { const b = await body(req, limit); try { return JSON.parse(b.toString('utf8') || '{}') || {}; } catch { throw fail(400, 'That is not valid JSON.'); } }
function safeName(name) {
  const ext = path.extname(name).toLowerCase();
  return { ext, base: path.basename(name, path.extname(name)).normalize('NFKD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'file' };
}
async function freeName(base, ext) {
  for (let n = 0; ; n++) { const name = `${base}${n ? '-' + n : ''}${ext}`; if (!fs.existsSync(path.join(UPLOADS, name)) && !(await db.Upload.count({ where: { name } }))) return name; }
}

async function route(req, res, url, { json, TYPES }) {
  const p = url.pathname, m = req.method;
  if (p === '/api/status' && m === 'GET') {
    if (!db.configured) return json(res, 200, { setup: 'database' });
    try { return json(res, 200, { ...(await auth.status(req)), maxVideo: READ_ONLY ? IN_DB : MAX_DISK, maxImage: IN_DB }); }
    catch (e) { console.error('Database problem:', e.message); return json(res, 200, { setup: 'database-error', reason: db.explain(e) }); }
  }
  if (p === '/api/contact' && m === 'POST') return json(res, 200, await mail.receive(req, await readJson(req, 40000), (await store.forVisitors()).C));
  if (!db.configured) throw fail(503, 'The database is not set up yet.');
  if (p === '/api/setup' && m === 'POST') return json(res, 200, { token: await auth.setup(req, (await readJson(req)).password) });
  if (p === '/api/login' && m === 'POST') return json(res, 200, { token: await auth.login(req, (await readJson(req)).password) });
  if (!(await auth.authed(req))) throw fail(401, 'Log in first.');

  if (p === '/api/password' && m === 'POST') { const b = await readJson(req); return json(res, 200, { token: await auth.change(b.current, b.password) }); }
  if (p === '/api/messages' && m === 'GET') return json(res, 200, { mailReady: mail.ready(), messages: await db.Message.findAll({ order: [['id', 'DESC']], limit: 300 }) });
  if (p === '/api/messages' && m === 'PUT') { const b = await readJson(req); await db.Message.update({ seen: b.seen !== false }, { where: { id: +b.id || 0 } }); return json(res, 200, { ok: true }); }
  if (p === '/api/messages' && m === 'DELETE') { await db.Message.destroy({ where: { id: +url.searchParams.get('id') || 0 } }); return json(res, 200, { ok: true }); }
  if (p === '/api/mail-test' && m === 'POST') { try { await mail.test((await store.forAdmin()).C); } catch (e) { throw fail(502, e.message); } return json(res, 200, { ok: true }); }
  if (p === '/api/drive' && m === 'GET') return json(res, 200, await driveInfo(url.searchParams.get('id')));

  if (p === '/api/content' && m === 'GET') { const { C, rev } = await store.forAdmin(); res.setHeader('X-Rev', rev); return json(res, 200, C); }
  if (p === '/api/content' && m === 'PUT') {
    const rev = req.headers['x-rev']; if (!rev) throw fail(409, 'Reload this page, then save again.');
    const { C, rev: now } = await store.save(await readJson(req, IN_DB), rev);
    return json(res, 200, { ok: true, rev: now, sections: C.portfolio.sections.map(s => ({ _id: s._id, items: s.items.map(i => ({ id: i.id, slug: i.slug })) })) });
  }
  if (p === '/api/backups' && m === 'GET') return json(res, 200, (await store.revisions()).map(r => ({ name: r.id, label: r.createdAt.toISOString() })));
  if (p === '/api/restore' && m === 'POST') { const { rev } = await store.restore(+(await readJson(req)).name || 0); return json(res, 200, { ok: true, rev }); }

  if (p === '/api/uploads' && m === 'GET') {
    const rows = await db.Upload.findAll({ attributes: ['name', 'bytes'], order: [['id', 'DESC']] });
    const disk = (await fsp.readdir(UPLOADS).catch(() => [])).filter(x => EXT.has(path.extname(x).toLowerCase()));
    return json(res, 200, [...rows.map(r => ({ path: 'uploads/' + r.name, bytes: r.bytes, deletable: true })), ...disk.map(n => ({ path: 'uploads/' + n, deletable: !READ_ONLY }))]);
  }
  if (p === '/api/upload' && m === 'POST') {
    const { base, ext } = safeName(url.searchParams.get('name') || 'file');
    if (!EXT.has(ext)) throw fail(400, `File type ${ext || '(none)'} is not allowed. Use images (png, jpg, webp, gif, svg) or video (mp4, webm, mov).`);
    const len = +req.headers['content-length'] || 0;
    await fsp.mkdir(UPLOADS, { recursive: true }).catch(() => {});
    if (READ_ONLY || len <= IN_DB) {
      const data = await body(req, IN_DB, 'This file is over 4 MB. Add it with a link instead (Google Drive works).'); if (!data.length) throw fail(400, 'The file was empty.');
      const name = await freeName(base, ext);
      await db.Upload.create({ name, mime: (TYPES[ext] || 'application/octet-stream').split(';')[0], bytes: data.length, data });
      return json(res, 200, { path: 'uploads/' + name });
    }
    if (len > MAX_DISK) throw fail(413, 'File is larger than 1 GB.');
    const name = await freeName(base, ext), dest = path.join(UPLOADS, name), tmp = dest + '.part'; let n = 0;
    try {
      await new Promise((ok, no) => { const out = fs.createWriteStream(tmp); req.on('data', c => { n += c.length; if (n > MAX_DISK) { out.destroy(); no(fail(413, 'File is larger than 1 GB.')); } }); req.pipe(out); out.on('finish', ok); out.on('error', no); req.on('error', no); req.on('aborted', () => no(fail(400, 'Upload stopped.'))); });
      await fsp.rename(tmp, dest);
    } catch (e) { await fsp.unlink(tmp).catch(() => {}); throw e; }
    return json(res, 200, { path: 'uploads/' + name, localOnly: true });
  }
  if (p === '/api/upload' && m === 'DELETE') {
    const name = (/^uploads\/([^/\\]+)$/.exec(url.searchParams.get('path') || '') || [])[1]; if (!name || name.includes('..')) throw fail(400, 'Only files in uploads/ can be deleted.');
    if (!(await db.Upload.destroy({ where: { name } }))) { if (READ_ONLY) throw fail(400, 'This file is part of the website code and cannot be deleted here.'); await fsp.unlink(path.join(UPLOADS, name)).catch(() => {}); }
    return json(res, 200, { ok: true });
  }
  throw fail(404, 'Unknown API route.');
}
module.exports = route;
