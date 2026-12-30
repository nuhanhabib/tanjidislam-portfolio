/* Request handler, shared by "node server.js" and Vercel (api/index.js).
   client/ = the public website, admin/ = the admin panel, server/ = database, login, SEO. */
'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const db = require('./db.js');
const store = require('./store.js');
const seo = require('./seo.js');
const adminApi = require('./admin-api.js');
const PUB = path.join(__dirname, '..', 'client', 'public');
const ADMIN = path.join(__dirname, '..', 'admin');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.m4v': 'video/mp4', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

function send(res, code, body, type = 'application/json; charset=utf-8', extra = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  res.writeHead(code, { 'Content-Type': type, 'Content-Length': buf.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra });
  res.end(buf);
}
const json = (res, code, obj) => send(res, code, obj);
const SVG_SAFE = { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox" };

/* ---------- static files with Range support ---------- */
async function serveStatic(req, res, rel, root = PUB, extra = {}) {
  let file = path.normalize(path.join(root, rel));
  if (file !== root && !file.startsWith(root + path.sep)) return send(res, 403, 'Forbidden', 'text/plain');
  let st = await fsp.stat(file).catch(() => null);
  if (st && st.isDirectory()) { file = path.join(file, 'index.html'); st = await fsp.stat(file).catch(() => null); }
  if (!st) return send(res, 404, 'Not found', 'text/plain');
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const cache = /\.(html|js|json)$/.test(file) ? 'no-cache' : 'public, max-age=3600';
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (range) {
    let start = range[1] ? +range[1] : st.size - +range[2], end = range[1] && range[2] ? +range[2] : st.size - 1;
    if (!range[1] && !range[2] || start > end || start >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    end = Math.min(end, st.size - 1);
    res.writeHead(206, { 'Content-Type': type, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Accept-Ranges': 'bytes', 'Cache-Control': cache, ...extra });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff', ...extra });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}


/* files uploaded in the admin are kept in MySQL */
async function serveUpload(req, res, name) {
  const disk = path.join(PUB, 'uploads', name);
  if (!/[/\\]|\.\./.test(name) && fs.existsSync(disk)) return serveStatic(req, res, 'uploads/' + name, PUB, /\.svg$/i.test(name) ? SVG_SAFE : {});
  if (!db.configured) return send(res, 404, 'Not found', 'text/plain');
  await db.ready(); const f = await db.Upload.findOne({ where: { name } });
  if (!f) return send(res, 404, 'Not found', 'text/plain');
  const h = { 'Cache-Control': 'public, max-age=86400', 'Accept-Ranges': 'bytes', ...(f.mime === 'image/svg+xml' ? SVG_SAFE : {}) };
  const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''), size = f.data.length;
  if (r && (r[1] || r[2])) {
    const start = r[1] ? +r[1] : Math.max(0, size - +r[2]), end = Math.min(r[1] && r[2] ? +r[2] : size - 1, size - 1);
    if (start > end) return send(res, 416, '', 'text/plain', { 'Content-Range': `bytes */${size}` });
    return send(res, 206, f.data.subarray(start, end + 1), f.mime, { ...h, 'Content-Range': `bytes ${start}-${end}/${size}` });
  }
  send(res, 200, f.data, f.mime, h);
}

async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://x'), page = { 'Cache-Control': 'no-cache' };
    let p; try { p = decodeURIComponent(url.pathname); } catch { return send(res, 400, 'Bad address', 'text/plain'); }
    if (p.includes('\0')) return send(res, 400, 'Bad address', 'text/plain');
    if (p.startsWith('/api/')) return await adminApi(req, res, url, { json, TYPES });
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain');

    // admin panel
    const hidden = { 'X-Robots-Tag': 'noindex', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' };
    if (p === '/admin' || p === '/admin/') return await serveStatic(req, res, 'index.html', ADMIN, hidden);
    if (p.startsWith('/admin/')) return await serveStatic(req, res, p.slice(7), ADMIN, hidden);

    // client website
    if (p.startsWith('/uploads/')) return await serveUpload(req, res, p.slice(9));
    if (['/', '/index.html', '/content.json', '/robots.txt', '/sitemap.xml'].includes(p) || p.startsWith('/project/')) {
      const { C, degraded } = await store.forVisitors();
      if (p === '/content.json') return send(res, 200, C, TYPES['.json'], page);
      if (p === '/robots.txt') return send(res, 200, seo.robotsTxt(C, req), TYPES['.txt'], page);
      if (p === '/sitemap.xml') return degraded ? send(res, 503, 'Try again later', 'text/plain', { 'Retry-After': '120' }) : send(res, 200, seo.sitemapXml(C, req), 'application/xml; charset=utf-8', page);
      if (!p.startsWith('/project/')) return send(res, 200, await seo.renderHome(C, req), TYPES['.html'], page);
      const slug = p.slice(9).replace(/\/$/, ''), html = await seo.renderProject(C, slug, req);
      if (html) return send(res, 200, html, TYPES['.html'], page);
      if (degraded) return send(res, 503, 'The website is busy. Try again in a minute.', 'text/plain', { 'Retry-After': '120' });
      const to = await store.movedTo(slug); // the project got a new address: send visitors and Google there
      if (to && to !== slug && await seo.renderProject(C, to, req)) return send(res, 301, '', 'text/plain', { Location: '/project/' + encodeURIComponent(to) });
      return send(res, 404, '<!doctype html><meta name="viewport" content="width=device-width"><title>Project not found</title><body style="font:18px/1.5 system-ui;background:#EDE6E0;color:#140707;display:grid;place-items:center;min-height:90vh;text-align:center"><p>This project is no longer here.<br><a href="/#portfolio" style="color:#8A1A18">See all work</a></p>', TYPES['.html']);
    }
    return await serveStatic(req, res, p);
  } catch (e) {
    if (res.headersSent) return res.destroy();
    if (!e.status) console.error(e);
    json(res, e.status || 500, { error: e.status ? e.message : db.explain(e) !== e.message ? 'Database problem: ' + db.explain(e) + '.' : 'Server error. Try again.' });
  }
}
module.exports = handler;
