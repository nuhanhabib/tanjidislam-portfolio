// Vercel entry: vercel.json sends pages, /admin, /project/*, /uploads/* and /api/* here.
// The original path arrives as ?__p=… and is handed to the same handler the local server uses.
const handler = require('../server/app.js');
module.exports = (req, res) => {
  const u = new URL(req.url, 'http://x');
  const p = u.searchParams.get('__p');
  if (p) { u.searchParams.delete('__p'); const q = u.searchParams.toString(); req.url = encodeURI(p) + (q ? '?' + q : ''); }
  return handler(req, res);
};
