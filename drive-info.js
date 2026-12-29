/* Asks Google what a shared Drive file is (image or video, public or not), so the admin panel can set it up from a pasted link.
   Only ever contacts Google, only with a valid file id, and reads just the first bytes. */
'use strict';
const cache = new Map();
module.exports = async function driveInfo(id) {
  if (!/^[\w-]{20,80}$/.test(id || '')) return { ok: false, error: 'This is not a Google Drive file link.' };
  const hit = cache.get(id); if (hit && hit.until > Date.now()) return hit.v;
  const base = process.env.DRIVE_TEST_URL || 'https://drive.usercontent.google.com';
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
  let v;
  try {
    const r = await fetch(`${base}/download?id=${id}&export=download&confirm=t`, { headers: { Range: 'bytes=0-0' }, redirect: 'manual', signal: ctl.signal });
    const mime = (r.headers.get('content-type') || '').split(';')[0], cd = r.headers.get('content-disposition') || '';
    const star = /filename\*=UTF-8''([^;]+)/i.exec(cd), plain = /filename="([^"]*)"/i.exec(cd);
    let name = ''; try { name = star ? decodeURIComponent(star[1]) : plain ? plain[1] : ''; } catch {}
    const ext = (/\.(\w+)$/.exec(name) || [])[1] || '';
    const type = /^video\//.test(mime) || /^(mp4|mov|webm|m4v|mkv|avi)$/i.test(ext) ? 'video' : /^image\//.test(mime) || /^(png|jpe?g|webp|gif|avif|heic|svg)$/i.test(ext) ? 'image' : '';
    try { r.body && await r.body.cancel(); } catch {}
    if (r.ok && cd) v = type ? { ok: true, type, name } : { ok: false, error: 'This Drive file is not an image or a video.' };
    else if ((r.status >= 300 && r.status < 400) || [401, 403, 404].includes(r.status)) v = { ok: false, private: true, error: 'Visitors cannot open this file. In Drive: Share → General access → Anyone with the link, then paste the link again.' };
    else v = { ok: false, unknown: true };
  } catch { v = { ok: false, unknown: true }; } finally { clearTimeout(timer); }
  if (v.ok) { if (cache.size > 300) cache.clear(); cache.set(id, { v, until: Date.now() + 600000 }); }
  return v;
};
