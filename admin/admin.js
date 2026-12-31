(() => {
const $ = s => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'html') n.innerHTML = v; else n.setAttribute(k, v === true ? '' : v); } for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : document.createTextNode(k)); return n; };
const app = (n, ...k) => n.append(...k.filter(x => x != null && x !== false));
const svg = (id, cls = 'i') => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', cls); const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#' + id); s.append(u); return s; };
const isVideo = p => /\.(mp4|webm|mov|m4v)(\?|$)/i.test(p || '');
// Google Drive links: shown straight from Drive, nothing is uploaded (same rule as render-core.js)
const driveId = u => { const m = /^https?:\/\/(?:drive|docs|lh3)\.google(?:usercontent)?\.com\/(?:(?:.*?\/)?d\/|(?:open|uc|thumbnail)\?(?:.*&)?id=)([\w-]{20,80})/i.exec(String(u || '').trim()); return m ? m[1] : ''; };
const ytId = u => { const m = /^https?:\/\/(?:(?:www|m|music)\.)?(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:shorts\/|embed\/|live\/|watch\?(?:.*&)?v=))([\w-]{11})(?![\w-])/i.exec(String(u || '').trim()); return m ? m[1] : ''; };
const pic = v => ytId(v) ? `https://i.ytimg.com/vi/${ytId(v)}/mqdefault.jpg` : driveId(v) ? `https://lh3.googleusercontent.com/d/${driveId(v)}=w400` : /^https?:/.test(v) ? v : '/' + String(v).replace(/^\//, '');
async function readDrive(link) {
  if (/drive\.google\.com\/.*folders\//i.test(link)) throw new Error('This is a link to a folder. Open the file itself in Drive and copy its link.');
  const id = driveId(link); if (!id) throw new Error('This is not a Google Drive file link.');
  const info = await api('/api/drive?id=' + id).catch(() => ({ unknown: true }));
  if (!info.ok && !info.unknown) throw new Error(info.error || 'Drive did not open this file.');
  const size = await new Promise(ok => { const i = new Image(); i.onload = () => ok([i.naturalWidth, i.naturalHeight]); i.onerror = () => ok(null); setTimeout(() => ok(null), 10000); i.src = `https://lh3.googleusercontent.com/d/${id}=w800`; });
  if (info.unknown && !size) throw new Error('Drive did not open this file. In Drive: Share → General access → Anyone with the link.');
  const r = size ? size[0] / size[1] : 0;
  return { src: `https://drive.google.com/file/d/${id}/view`, type: info.type || '', name: info.name || '', shape: !r ? '' : r < .8 ? 'vertical' : r > 1.25 ? 'horizontal' : 'square' };
}
const niceName = n => n.replace(/\.\w+$/, '').replace(/[-_]+/g, ' ').trim();
/* Any pasted address → something the website can show. Google Drive, Google Images, or a direct link from any website. */
function realLink(v) { // Google wraps addresses in its own links: take out the real one
  try { const u = new URL(v); if (/(^|\.)google\.[a-z.]+$/i.test(u.hostname)) { const inner = u.pathname === '/imgres' ? u.searchParams.get('imgurl') : u.pathname === '/url' ? u.searchParams.get('url') || u.searchParams.get('q') : ''; if (/^https?:/i.test(inner || '')) return inner; } } catch {}
  return v;
}
const loads = (tag, src) => new Promise(ok => { const n = document.createElement(tag), t = setTimeout(() => ok(null), 15000), done = v => { clearTimeout(t); ok(v); }; n.referrerPolicy = 'strict-origin-when-cross-origin'; n.onerror = () => done(null); if (tag === 'img') n.onload = () => done([n.naturalWidth, n.naturalHeight]); else { n.preload = 'metadata'; n.muted = true; n.onloadedmetadata = () => done([n.videoWidth, n.videoHeight]); } n.src = src; });
async function readLink(raw) {
  let v = realLink(String(raw || '').trim());
  if (/^data:/i.test(v)) throw new Error('This is only a small preview, not a link. On Google Images, click the picture to open it large, then right-click it and choose "Copy image address".');
  if (/^(www\.|drive\.google|docs\.google)/i.test(v)) v = 'https://' + v;
  if (!/^https?:\/\//i.test(v)) throw new Error('This is not a link. It should start with https://');
  if (/^https?:\/\/(photos\.app\.goo\.gl|photos\.google\.com|goo\.gl\/photos)/i.test(v)) throw new Error('This link opens a Google Photos page, not the picture itself. Put the picture in Google Drive and share it, or right-click the open photo and choose "Copy image address".');
  if (driveId(v) || /^https?:\/\/(drive|docs)\.google\.com\//i.test(v)) return { ...(await readDrive(v)), from: 'Google Drive' };
  if (ytId(v)) { // the sharpest cover YouTube has; missing ones come back as a tiny grey picture
    const id = ytId(v), short = /\/shorts\//i.test(v); let poster = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    for (const n of short ? ['oardefault', 'maxresdefault', 'sddefault'] : ['maxresdefault', 'sddefault']) { const u = `https://i.ytimg.com/vi/${id}/${n}.jpg`, z = await loads('img', u); if (z && z[0] > 200) { poster = u; break; } }
    return { src: short ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`, type: 'video', name: '', from: 'YouTube', poster, shape: short ? 'vertical' : 'horizontal' };
  }
  if (/^https?:\/\/([\w-]+\.)?(youtube\.com|youtu\.be)\//i.test(v)) throw new Error('This YouTube link is not a single video. Open the video itself, press Share and copy that link. Playlist and channel links go into "Show more" link.');
  v = v.replace(/^http:/i, 'https:'); // visitors' browsers block pictures from addresses without https
  const host = new URL(v).hostname.replace(/^www\./, ''), video = isVideo(v.split('#')[0]), size = await loads(video ? 'video' : 'img', v);
  if (!size) throw new Error(`${host} did not give us a picture for this link. Right-click the picture itself, choose "Copy image address", and paste that. Some websites block this: then save the picture and upload it.`);
  const k = size[0] / size[1] || 0, file = decodeURIComponent((v.split(/[?#]/)[0].split('/').pop() || '').replace(/%(?![0-9a-f]{2})/gi, ''));
  return { src: v, type: video ? 'video' : 'image', name: /\.\w{3,4}$/.test(file) ? file : '', from: host, small: !video && Math.max(...size) < 500, shape: !k ? '' : k < .8 ? 'vertical' : k > 1.25 ? 'horizontal' : 'square' };
}
const clone = o => JSON.parse(JSON.stringify(o));
let token = localStorage.getItem('ti_token') || '';
let C = null, dirty = false, current = 'site', rev = '', limits = { maxImage: 4194304, maxVideo: 4194304 };

/* ---------- api ---------- */
async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(rev ? { 'X-Rev': rev } : {}), ...(opts.headers || {}) } });
  const data = await r.json().catch(() => ({}));
  if (r.ok) rev = r.headers.get('X-Rev') || data.rev || rev;
  if (r.status === 401 && path !== '/api/login') { showLogin('Your session ended. Log in again.'); throw new Error('auth'); }
  if (!r.ok) throw new Error(data.error || 'Request failed (' + r.status + ')');
  return data;
}
function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = 'toast on' + (err ? ' err' : ''); clearTimeout(t._t); t._t = setTimeout(() => t.className = 'toast', 2800); }

/* ---------- upload with progress (+ auto poster for videos) ---------- */
// pictures over 4 MB are made smaller here, so every picture fits in the database
async function fitOnline(file) {
  const max = /^image\//.test(file.type) ? limits.maxImage : limits.maxVideo; if (file.size <= max) return file;
  if (/^image\/(png|jpeg|webp)$/.test(file.type)) {
    const bmp = await createImageBitmap(file);
    for (const [side, q] of [[2400, .88], [2000, .82], [1600, .78]]) {
      const k = Math.min(1, side / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const b = await new Promise(ok => c.toBlob(ok, 'image/webp', q));
      if (b && b.size <= max) return new File([b], file.name.replace(/\.\w+$/, '') + (b.type === 'image/webp' ? '.webp' : '.png'), { type: b.type });
    }
  }
  throw new Error('This file is ' + (file.size / 1048576).toFixed(1) + ' MB. The limit here is 4 MB. Put it in Google Drive and paste the link instead.');
}
// logos: cut off the empty (white or transparent) space around them, so they fill their plate on the website
async function trimLogo(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'), w = c.width = Math.round(bmp.width * k), h = c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, w, h); const p = g.getImageData(0, 0, w, h).data;
    const corners = [0, w - 1, (h - 1) * w, h * w - 1].map(i => i * 4), empty = i => p[i + 3] < 20 || (p[i] > 243 && p[i + 1] > 243 && p[i + 2] > 243);
    if (!corners.every(empty)) return file; // a logo with its own coloured background stays whole
    let x0 = w, y0 = h, x1 = -1, y1 = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!empty((y * w + x) * 4)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 - x0 < 8 || y1 - y0 < 8) return file; // nothing left: a white logo, keep it as it is
    const o = document.createElement('canvas'), z = Math.min(1, 900 / Math.max(x1 - x0 + 1, y1 - y0 + 1)); o.width = Math.round((x1 - x0 + 1) * z); o.height = Math.round((y1 - y0 + 1) * z);
    const og = o.getContext('2d'); og.imageSmoothingQuality = 'high'; og.drawImage(c, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 0, 0, o.width, o.height);
    const b = await new Promise(ok => o.toBlob(ok, 'image/png')); return b ? new File([b], file.name.replace(/\.\w+$/, '') + '.png', { type: 'image/png' }) : file;
  } catch { return file; }
}
async function isPale(file) { // a white logo needs a dark plate behind it
  try { const bmp = await createImageBitmap(file), c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.drawImage(bmp, 0, 0, 64, 64); const p = g.getImageData(0, 0, 64, 64).data; let n = 0, clear = 0, sum = 0;
    for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 120) { n++; sum += p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11; } else clear++;
    return clear > 200 && n > 0 && sum / n > 200; } catch { return false; }
}
async function upload(file, onProgress) {
  file = await fitOnline(file);
  return new Promise((ok, bad) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/upload?name=' + encodeURIComponent(file.name));
    x.setRequestHeader('Authorization', 'Bearer ' + token);
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.upload.onprogress = e => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
    x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch {} if (d.localOnly) setTimeout(() => toast('Big video: saved on this computer only. For the online website, use a Google Drive link.'), 3200); x.status < 300 ? ok(d.path) : bad(new Error(d.error || 'Upload failed')); };
    x.onerror = () => bad(new Error('Upload failed. Check that the server is running.'));
    x.send(file);
  });
}
function posterFromVideo(file) {
  return new Promise(ok => {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(file);
    const done = b => { URL.revokeObjectURL(v.src); ok(b); };
    v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 3); };
    v.onseeked = () => { const w = Math.min(960, v.videoWidth || 960), h = Math.round(w * (v.videoHeight / v.videoWidth || .5625)); const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(v, 0, 0, w, h); c.toBlob(b => done(b), 'image/jpeg', .82); };
    v.onerror = () => done(null); setTimeout(() => done(null), 15000);
  });
}
async function uploadWithPoster(file, onProgress) {
  const src = await upload(file, onProgress);
  let poster = '';
  if (file.type.startsWith('video')) { const b = await posterFromVideo(file); if (b) poster = await upload(new File([b], file.name.replace(/\.\w+$/, '') + '-poster.jpg', { type: 'image/jpeg' })).catch(() => ''); }
  return { src, poster };
}

/* ---------- state ---------- */
function markDirty() { dirty = true; $('#state').textContent = 'Unsaved changes'; $('#state').className = 'state dirty'; $('#save').disabled = false; }
function markClean() { dirty = false; $('#state').textContent = 'All changes saved'; $('#state').className = 'state'; $('#save').disabled = true; }
addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
const get = (o, p) => p.split('.').reduce((a, k) => a == null ? a : a[k], o);
const set = (o, p, v) => { const ks = p.split('.'), last = ks.pop(); const t = ks.reduce((a, k) => a[k] ??= {}, o); t[last] = v; };

/* ---------- field builders ---------- */
const ICONS = ['pen', 'film', 'motion', 'spark', 'cam', 'globe', 'mail', 'chat', 'play', 'arrow'];
const NETWORKS = [['linkedin', 'LinkedIn'], ['behance', 'Behance'], ['youtube', 'YouTube'], ['facebook', 'Facebook'], ['instagram', 'Instagram'], ['threads', 'Threads'], ['whatsapp', 'WhatsApp'], ['telegram', 'Telegram'], ['x', 'X (Twitter)'], ['tiktok', 'TikTok'], ['website', 'Website'], ['email', 'Email']];

function field(obj, f) {
  const wrap = el('div', { class: 'f' + (f.full || ['textarea', 'media', 'tags', 'list'].includes(f.type) ? ' full' : '') });
  const id = 'f' + Math.random().toString(36).slice(2, 9);
  const val = get(obj, f.key);
  const label = f.label ? el('label', { for: id }, f.label) : null;
  const help = f.help ? el('span', { class: 'help' }, f.help) : null;
  const on = v => { set(obj, f.key, v); markDirty(); f.onChange && f.onChange(v); };
  if (f.type === 'bool') { app(wrap, el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: val === undefined ? !!f.defaultTrue : !!val, onchange: e => on(e.target.checked) }), f.label), help); return wrap; }
  if (f.type === 'select') { const s = el('select', { id, onchange: e => on(e.target.value) }, ...f.options.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return el('option', { value: v, selected: v === (val ?? f.default) }, l); })); app(wrap, label, s, help); return wrap; }
  if (f.type === 'textarea') { app(wrap, label, el('textarea', { id, rows: f.rows || 4, placeholder: f.placeholder, oninput: e => on(e.target.value) }, val ?? ''), help); return wrap; }
  if (f.type === 'tags') { app(wrap, el('span', { class: 'lab' }, f.label), tagsInput(obj, f.key), help || el('span', { class: 'help' }, 'Type and press Enter to add. Click × to remove.')); return wrap; }
  if (f.type === 'media') { app(wrap, el('span', { class: 'lab' }, f.label), mediaInput(obj, f), help); return wrap; }
  app(wrap, label, el('input', { id, type: f.type === 'url' ? 'text' : 'text', value: val ?? '', placeholder: f.placeholder, oninput: e => on(e.target.value) }), help); return wrap;
}
function tagsInput(obj, key) {
  if (!Array.isArray(get(obj, key))) set(obj, key, []);
  const box = el('div', { class: 'tags' });
  const draw = () => { box.replaceChildren(...get(obj, key).map((t, i) => el('span', {}, t, el('button', { type: 'button', 'aria-label': 'Remove ' + t, onclick: () => { get(obj, key).splice(i, 1); markDirty(); draw(); } }, '×'))), input); input.focus({ preventScroll: true }); };
  const input = el('input', { type: 'text', placeholder: 'Add…', onkeydown: e => { if ((e.key === 'Enter' || e.key === ',') && input.value.trim()) { e.preventDefault(); get(obj, key).push(input.value.trim()); input.value = ''; markDirty(); draw(); } else if (e.key === 'Backspace' && !input.value && get(obj, key).length) { get(obj, key).pop(); markDirty(); draw(); } } });
  box.replaceChildren(...get(obj, key).map((t, i) => el('span', {}, t, el('button', { type: 'button', 'aria-label': 'Remove ' + t, onclick: () => { get(obj, key).splice(i, 1); markDirty(); draw(); } }, '×'))), input);
  return box;
}
function mediaInput(obj, f) {
  const thumb = el('div', { class: 'thumb' }), path = el('input', { type: 'text', 'aria-label': (f.label || 'File') + ' link', placeholder: f.noDrive ? 'Paste a direct video link (https://….mp4)' : f.accept === 'image' ? 'Paste an image link: Google Drive or any website' : 'Paste a link: YouTube, Google Drive or any website' }), bar = el('i'), prog = el('div', { class: 'prog' }, bar);
  const accept = f.accept === 'image' ? 'image/*' : f.accept === 'video' ? 'video/*' : 'image/*,video/*';
  const file = el('input', { type: 'file', accept, hidden: true });
  const show = () => { const v = get(obj, f.key) || ''; path.value = v; thumb.replaceChildren(v ? (isVideo(v) ? el('video', { src: pic(v), muted: true, preload: 'metadata' }) : el('img', { src: pic(v), alt: '' })) : 'No file'); };
  const apply = (src, poster) => { set(obj, f.key, src); if (f.posterKey && poster) set(obj, f.posterKey, poster); if (f.typeKey) set(obj, f.typeKey, isVideo(src) ? 'video' : 'image'); markDirty(); show(); f.onChange && f.onChange(src); };
  const doUpload = async fl => { if (!fl) return; prog.style.display = 'block'; bar.style.width = '0'; try { if (f.trim) { fl = await trimLogo(fl); set(obj, 'bg', await isPale(fl) ? 'dark' : ''); } const r = await uploadWithPoster(fl, p => bar.style.width = (p * 100) + '%'); apply(r.src, r.poster); toast('Uploaded ' + fl.name); } catch (e) { toast(e.message, true); } prog.style.display = 'none'; };
  file.onchange = () => doUpload(file.files[0]);
  const note = el('span', { class: 'help', role: 'status' });
  let run = 0;
  const useLink = async () => {
    const link = path.value.trim(), now = get(obj, f.key) || ''; if (link === now) return; const me = ++run; note.style.color = '';
    if (!link) { note.textContent = ''; return apply('', ''); }
    if (/^\/?(uploads|work|logos)\/[^:]+$|^[\w-]+\.\w{3,4}$/.test(link)) { note.textContent = ''; return apply(link.replace(/^\//, ''), ''); } // a file already on the site
    note.textContent = 'Checking the link…';
    try {
      const d = await readLink(link); if (me !== run) return;
      if (f.noDrive && (driveId(d.src) || ytId(d.src))) throw new Error('The showreel starts by itself, and Google Drive and YouTube do not allow that on other websites. Upload the video, or use a direct .mp4 link.');
      if (f.accept === 'image' && d.type === 'video') throw new Error('This is a video. An image is needed here.');
      if (f.accept === 'video' && d.type === 'image') throw new Error('This is an image. A video is needed here.');
      set(obj, f.key, d.src);
      if (f.typeKey) set(obj, f.typeKey, d.type || get(obj, f.typeKey) || 'image');
      if (f.posterKey) set(obj, f.posterKey, d.poster || '');
      if (f.typeKey && get(obj, f.typeKey) === 'video' && d.shape) set(obj, 'shape', d.shape);
      if (f.typeKey && !get(obj, 'title') && d.name) set(obj, 'title', niceName(d.name));
      markDirty(); show(); note.textContent = `${d.type === 'video' ? 'Video' : 'Image'} added from ${d.from}. ${d.small ? 'It is quite small, so it may look blurry. ' : ''}${d.from === 'Google Drive' ? 'Keep it shared in Drive, or it disappears from the site.' : 'It stays on that website: if they remove it, it disappears here too.'}`;
      toast('Added by link. Remember to save.'); if (f.onChange) setTimeout(() => f.onChange(d.src), 1800);
    } catch (e) { if (me !== run || e.message === 'auth') return; note.style.color = '#9B1F1C'; note.textContent = e.message + (now ? ' The old file is still used.' : ' Nothing was added.'); }
  };
  path.onpaste = () => setTimeout(useLink); path.onchange = useLink; path.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); useLink(); } };
  const box = el('div', { class: 'media' }, thumb, el('div', { class: 'col' }, path, el('div', { class: 'row' },
    el('button', { type: 'button', class: 'btn sm', onclick: useLink }, svg('a-link'), 'Use link'),
    el('button', { type: 'button', class: 'btn sm', onclick: () => file.click() }, svg('a-up2'), 'Upload'),
    el('button', { type: 'button', class: 'btn sm', onclick: () => openLibrary(src => apply(src, '')) }, svg('a-grid'), 'Choose from library'),
    get(obj, f.key) && f.clearable !== false ? el('button', { type: 'button', class: 'btn sm danger', onclick: () => { apply('', ''); } }, 'Remove') : null), prog, note), file);
  box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('drop'); });
  box.addEventListener('dragleave', () => box.classList.remove('drop'));
  box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('drop'); doUpload(e.dataTransfer.files[0]); });
  show(); return box;
}
function fields(obj, list) { return el('div', { class: 'grid' }, ...list.map(f => field(obj, f))); }
function box(title, sub, ...kids) { return el('div', { class: 'box' }, title ? el('h3', {}, title) : null, sub ? el('p', { class: 'sub' }, sub) : null, ...kids); }

/* generic list editor */
function listEditor(arr, opt) {
  const wrap = el('div', {}), list = el('div', { class: 'list' });
  const draw = (openIdx) => {
    list.replaceChildren();
    if (!arr.length) list.append(el('div', { class: 'empty' }, opt.empty || 'Nothing here yet.'));
    arr.forEach((it, i) => {
      const body = el('div', { class: 'item-b' });
      const item = el('div', { class: 'item' + (opt.cardClass ? ' ' + opt.cardClass : '') + (i === openIdx ? ' open' : '') });
      const mini = opt.thumb && opt.thumb(it);
      const head = el('div', { class: 'item-h', onclick: e => { if (e.target.closest('.acts')) return; item.classList.toggle('open'); if (item.classList.contains('open') && !body.childElementCount) body.append(opt.render(it, () => draw(i))); } },
        mini ? (isVideo(mini) && !driveId(mini) ? el('video', { class: 'mini', src: pic(mini), muted: true, preload: 'metadata' }) : el('img', { class: 'mini', src: pic(mini), alt: '' })) : null,
        el('div', { class: 't' }, opt.title(it, i) || '(untitled)', opt.subtitle ? el('small', {}, opt.subtitle(it)) : null),
        el('div', { class: 'acts' },
          el('button', { type: 'button', class: 'btn icon sm', title: 'Move up', 'aria-label': 'Move up', disabled: i === 0, onclick: () => { [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; markDirty(); draw(); } }, svg('a-up')),
          el('button', { type: 'button', class: 'btn icon sm', title: 'Move down', 'aria-label': 'Move down', disabled: i === arr.length - 1, onclick: () => { [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]]; markDirty(); draw(); } }, svg('a-down')),
          opt.noDuplicate ? null : el('button', { type: 'button', class: 'btn icon sm', title: 'Duplicate', 'aria-label': 'Duplicate', onclick: () => { const c = clone(it); delete c._id; delete c.slug; if (typeof c.id === 'number') delete c.id; (c.items || []).forEach(x => { delete x.id; delete x.slug; }); opt.onDuplicate && opt.onDuplicate(c); arr.splice(i + 1, 0, c); markDirty(); draw(i + 1); } }, svg('a-copy')),
          el('button', { type: 'button', class: 'btn icon sm danger', title: 'Delete', 'aria-label': 'Delete', onclick: () => { if (confirm(`Delete "${opt.title(it, i) || 'this item'}"?`)) { arr.splice(i, 1); markDirty(); draw(); } } }, svg('a-trash'))),
        svg('a-down', 'i chev'));
      item.append(head, body);
      if (i === openIdx) body.append(opt.render(it, () => draw(i)));
      list.append(item);
    });
  };
  const foot = el('div', { class: 'list-foot' }, el('button', { type: 'button', class: 'btn sm', onclick: () => { arr.push(opt.make()); markDirty(); draw(arr.length - 1); } }, svg('a-plus'), opt.addLabel || 'Add'), ...(opt.extraButtons ? opt.extraButtons(arr, draw) : []));
  app(wrap, list, foot); draw(); wrap._redraw = draw; return wrap;
}

/* ---------- portfolio item editor ---------- */
function workItemFields(it, redraw) {
  return el('div', {}, fields(it, [
    { key: 'src', label: 'Image or video', type: 'media', posterKey: 'poster', typeKey: 'type', help: 'Paste a link (a YouTube video, Google Drive shared with “Anyone with the link”, or an image address from any website), or upload a file.', onChange: redraw },
    { key: 'link', label: 'Link when someone clicks it', full: true, placeholder: 'https://www.youtube.com/watch?v=…', help: ytId(it.src) ? 'Already opens this video on YouTube. Fill in only to send people somewhere else.' : 'Paste the YouTube link of this video (or a Behance link). A click then goes straight there. Empty = it opens here on the website.' },
    { key: 'title', label: 'Title (client or project)' }, { key: 'subtitle', label: 'Subtitle' },
    { key: 'tag', label: 'Tag (optional)', placeholder: 'e.g. Spec ad, 3D, Logo' },
    { key: 'shape', label: 'Shape', type: 'select', options: [['auto', 'Auto'], ['vertical', 'Vertical 9:16 (reels)'], ['horizontal', 'Horizontal 16:9'], ['square', 'Square 1:1']] },
    { key: 'size', label: 'Size in grid', type: 'select', options: [['normal', 'Normal'], ['big', 'Big (bento layout)'], ['wide', 'Wide (bento layout)']] },
    ...(driveId(it.src) ? [{ key: 'type', label: 'This Drive file is', type: 'select', options: [['image', 'An image'], ['video', 'A video']], onChange: redraw }] : []),
    { key: 'details', label: 'About this project (shown on its own page)', type: 'textarea', rows: 4, placeholder: 'What the client needed, what you made, the tools you used. A few sentences help people and Google.' },
    { key: 'published', label: 'Show on the website (turn off to keep it as a draft)', type: 'bool', defaultTrue: true, full: true },
  ]), it.type === 'video' ? el('div', { style: 'margin-top:14px' }, fields(it, [{ key: 'poster', label: 'Video cover image', type: 'media', accept: 'image', help: 'Shown before the video plays.' }])) : null,
  seoEditor(it));
}

/* ---------- SEO ---------- */
const siteBase = () => (C.seo.siteUrl || location.origin).replace(/\/+$/, '');
const sectionOf = it => C.portfolio.sections.find(s => s.items.includes(it)) || { title: '' };
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…'; };
// what the site uses when a field is empty (same rules as server/seo.js)
function autoSeo(it) {
  const s = sectionOf(it), who = C.profile.name || C.seo.siteName, name = [it.title, it.subtitle].filter(Boolean).join(' — ') || s.title;
  return { title: `${name} | ${s.title} by ${who}`, desc: clip(it.details, 155) || clip(`${name}: ${s.title} project by ${who}, ${C.profile.role || ''}.`, 155), alt: `${name} | ${s.title} by ${who}` };
}
function snippet(read) { // how the page looks in Google
  const n = el('div', { class: 'gsnip', 'aria-label': 'Google preview' });
  n._draw = () => { const v = read(); n.replaceChildren(el('small', {}, v.url), el('b', {}, clip(v.title, 60)), el('p', {}, clip(v.desc, 158))); }; n._draw(); return n;
}
const slugify = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\p{M}]+/gu, '-').replace(/^-+|-+$/g, '').normalize('NFC').slice(0, 120);
function counter(max, read) { const n = el('span', { class: 'help' }); n._draw = () => { const l = read().length; n.textContent = `${l} of about ${max} characters${l > max ? ': Google will cut the end off' : ''}`; n.style.color = l > max ? '#9B1F1C' : ''; }; n._draw(); return n; }
function seoEditor(it) {
  const auto = autoSeo(it), box = el('details', { class: 'seo' });
  const snip = snippet(() => { const a = autoSeo(it); return { url: `${siteBase()}/project/${slugify(it.slug) || slugify([it.title, it.subtitle].filter(Boolean).join(' ')) || 'project'}`, title: it.seoTitle || a.title, desc: it.seoDescription || a.desc }; });
  const list = el('ul', { class: 'checks' }), draw = () => { snip._draw(); ct._draw(); cd._draw(); drawChecks(list, checkProject(it)); };
  const ct = counter(60, () => it.seoTitle || autoSeo(it).title), cd = counter(155, () => it.seoDescription || autoSeo(it).desc);
  const grid = fields(it, [
    { key: 'keyword', label: 'Main search phrase', placeholder: 'e.g. real estate poster design', help: 'What someone would type in Google to find this. Used for the checks below.' },
    { key: 'slug', label: 'Page address', placeholder: 'made from the title', help: 'If you change it later, the old address forwards to the new one.' },
    { key: 'seoTitle', label: 'Google headline', full: true, placeholder: auto.title },
    { key: 'seoDescription', label: 'Google description', type: 'textarea', rows: 2, placeholder: auto.desc },
    { key: 'alt', label: 'Describe the image (alt text)', full: true, placeholder: auto.alt, help: 'For Google Images and people who use a screen reader.' },
    { key: 'ogImage', label: 'Share image (optional)', type: 'media', accept: 'image', help: 'Shown when this page is shared. Empty = the project image.' },
    { key: 'noindex', label: 'Hide this page from Google', type: 'bool', full: true },
  ]);
  grid.children[2].append(ct); grid.children[3].append(cd);
  box.append(el('summary', {}, 'SEO for this project'), snip, grid, list);
  box.addEventListener('input', () => setTimeout(draw)); box.addEventListener('change', () => setTimeout(draw)); box.addEventListener('toggle', draw); draw();
  return box;
}
const has = (text, kw) => String(text || '').toLowerCase().includes(String(kw || '').trim().toLowerCase());
function checkProject(it) { // [level, message]: bad = fix, tip = could be better
  const a = autoSeo(it), out = [], t = it.seoTitle || a.title, d = it.seoDescription || a.desc;
  if (!it.src) out.push(['bad', 'No image or video yet']);
  if (!it.title) out.push(['bad', 'No title']);
  if (it.type === 'video' && !it.poster && !driveId(it.src) && !ytId(it.src)) out.push(['bad', 'The video has no cover image']);
  if (it.noindex) return [...out, ['tip', 'Hidden from Google']];
  if (it.seoTitle && it.seoTitle.length > 60) out.push(['tip', 'The Google headline is longer than 60 characters']);
  if (!it.seoDescription && !it.details) out.push(['tip', 'Write a Google description or a text about the project']);
  if (d.length > 158 || (it.seoDescription && it.seoDescription.length < 70)) out.push(['tip', 'The Google description works best between 70 and 155 characters']);
  if (!it.alt) out.push(['tip', 'Describe the image in your own words']);
  if (!it.keyword) out.push(['tip', 'Add a main search phrase']);
  else { if (!has(t, it.keyword)) out.push(['tip', 'The Google headline does not contain the main search phrase']); if (!has(d + ' ' + it.details, it.keyword)) out.push(['tip', 'The description does not contain the main search phrase']); }
  return out;
}
function checkSite() {
  const S = C.seo, out = [], live = C.portfolio.sections.filter(s => s.visible !== false).flatMap(s => s.items.filter(i => i.published !== false));
  if (S.hideFromGoogle) out.push(['bad', 'The whole website is hidden from Google (see the switch below)']);
  if (!/^https:\/\/[^/]+\.[^/]+/.test(S.siteUrl || '')) out.push(['bad', 'Set your website address (https://…)']);
  if (!S.title) out.push(['bad', 'The home page has no Google headline']); else if (S.title.length > 60) out.push(['tip', `The home page headline has ${S.title.length} characters. Up to 60 is best`]);
  if (!S.description) out.push(['bad', 'The home page has no Google description']); else if (S.description.length > 158 || S.description.length < 70) out.push(['tip', `The home page description has ${S.description.length} characters. 70 to 155 is best`]);
  if (!S.ogImage) out.push(['tip', 'Choose a share image for LinkedIn, WhatsApp and Facebook']);
  if (!S.googleVerification) out.push(['tip', 'Not connected to Google Search Console yet (see below)']);
  const seen = {}; live.forEach(i => { const t = (i.seoTitle || autoSeo(i).title).toLowerCase(); (seen[t] ||= []).push(i); });
  Object.values(seen).filter(x => x.length > 1).forEach(x => out.push(['tip', `${x.length} projects have the same Google headline: "${x[0].title || 'untitled'}"`]));
  if (live.length < 5) out.push(['tip', `Only ${live.length} projects are public. Every project is one more page Google can show`]);
  return out;
}
function drawChecks(ul, list) { ul.replaceChildren(...(list.length ? list.map(([l, m]) => el('li', { class: l }, m)) : [el('li', { class: 'good' }, 'Everything looks good')])); return ul; }
const newItem = () => ({ type: 'image', src: '', poster: '', title: '', subtitle: '', tag: '', shape: 'auto', size: 'normal', published: true, details: '', link: '', slug: '', keyword: '', seoTitle: '', seoDescription: '', alt: '', ogImage: '', noindex: false });
const RESERVED = ['home', 'me', 'portfolio', 'services', 'clients', 'reviews', 'about', 'contact', 'coffee', 'intro', 'drawer', 'crafts', 'jump'];
const slug = s => (String(s || '').toLowerCase().normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '') || 'section');
function uniqueId(base, secs, self) { let id = slug(base); if (RESERVED.includes(id)) id = 'work-' + id; let n = 1, out = id; while (secs.some(s => s !== self && s.id === out)) out = id + '-' + (++n); return out; }

function bulkAdd(arr, draw) {
  const inp = el('input', { type: 'file', accept: 'image/*,video/*', multiple: true, hidden: true });
  const btn = el('button', { type: 'button', class: 'btn sm', onclick: () => inp.click() }, svg('a-up2'), 'Upload many at once');
  inp.onchange = async () => {
    const files = [...inp.files]; let n = 0;
    for (const fl of files) {
      btn.lastChild.textContent = `Uploading ${++n} of ${files.length}…`;
      try { const r = await uploadWithPoster(fl); arr.push({ ...newItem(), type: isVideo(r.src) ? 'video' : 'image', src: r.src, poster: r.poster, title: fl.name.replace(/\.\w+$/, '').replace(/[-_]+/g, ' ') }); markDirty(); draw(); } catch (e) { toast(e.message, true); }
    }
    btn.lastChild.textContent = 'Upload many at once'; inp.value = ''; toast(`Added ${files.length} file${files.length > 1 ? 's' : ''}. Remember to save.`);
  };
  const drv = el('button', { type: 'button', class: 'btn sm fire', onclick: async () => {
    const text = prompt('Paste one or more image or video links (with a space between them).\nYouTube videos, Google Drive links and image addresses from any website work.'); if (!text) return;
    const links = text.split(/\s+/).filter(Boolean); let ok = 0, bad = ''; drv.disabled = true;
    for (const [i, l] of links.entries()) { drv.lastChild.textContent = `Checking ${i + 1} of ${links.length}…`; try { const r = await readLink(l); arr.push({ ...newItem(), type: r.type || 'image', src: r.src, poster: r.poster || '', shape: r.type === 'video' && r.shape ? r.shape : 'auto', title: niceName(r.name || '') }); ok++; } catch (e) { bad = e.message; } }
    drv.disabled = false; drv.lastChild.textContent = 'Add by link'; if (ok) { markDirty(); draw(ok === 1 ? arr.length - 1 : undefined); }
    toast(bad ? `${ok} of ${links.length} added. ${bad}` : `Added ${ok} by link. Remember to save.`, !!bad);
  } }, svg('a-link'), 'Add by link');
  return [drv, btn, inp];
}

/* ---------- panes ---------- */
const PANES = {
  site: { title: 'Site & profile', render: () => [
    box('Light and dark mode', 'Visitors can switch with the moon button in the menu. This is how the website opens the first time.', fields(C.brand, [{ key: 'theme', label: 'The website starts in', type: 'select', default: 'light', options: [['light', 'Light mode'], ['dark', 'Dark mode'], ['auto', 'Whatever the visitor\u2019s device uses']] }])),
    box('Brand name in the menu', 'Shown top-left as "tanjid islam". The second word is styled in red serif.', fields(C.brand, [{ key: 'first', label: 'First word' }, { key: 'mid', label: 'Second word (red serif)' }, { key: 'last', label: 'Third word (optional)' }, { key: 'cta', label: 'Menu button text' }])),
    box('Opening animation', null, fields(C.intro, [{ key: 'enabled', label: 'Show the intro animation', type: 'bool', defaultTrue: true }, { key: 'text', label: 'Welcome text', full: true }])),
    box('Profile', 'Used in the showreel bar, the photo card and About.', fields(C.profile, [{ key: 'name', label: 'Name' }, { key: 'role', label: 'Role' }, { key: 'location', label: 'Location' }, { key: 'status', label: 'Availability', placeholder: 'Available for projects' },
      { key: 'photo', label: 'Main photo', type: 'media', accept: 'image', clearable: false }])),
  ] },
  seo: { title: 'SEO', render: () => {
    const S = C.seo, checks = el('ul', { class: 'checks' }), snip = snippet(() => ({ url: siteBase(), title: S.title || C.profile.name, desc: S.description }));
    const ct = counter(60, () => S.title || ''), cd = counter(155, () => S.description || '');
    const home = fields(S, [
      { key: 'title', label: 'Google headline', full: true, help: 'Put the main search phrase first, e.g. "Freelance Video Editor & Graphic Designer".' },
      { key: 'description', label: 'Google description', type: 'textarea', rows: 3 },
      { key: 'siteUrl', label: 'Website address', placeholder: 'https://tanjidislam.vercel.app', help: 'Used in the sitemap and link previews. Change it when you get your own domain.' },
      { key: 'siteName', label: 'Site name', placeholder: 'Tanjid Islam' },
      { key: 'ogImage', label: 'Share image (1200 × 630)', type: 'media', accept: 'image', help: 'Shown when the link is shared on LinkedIn, WhatsApp, Facebook or X.' },
      { key: 'areaServed', label: 'Countries / regions you work with', type: 'tags' }]);
    home.children[0].append(ct); home.children[1].append(cd);
    const table = el('div', { class: 'list' });
    const draw = () => {
      snip._draw(); ct._draw(); cd._draw(); drawChecks(checks, checkSite());
      table.replaceChildren(...C.portfolio.sections.flatMap(s => s.items.map(it => { const c = checkProject(it), bad = c.filter(x => x[0] === 'bad').length;
        return el('details', { class: 'item prow' }, el('summary', {}, el('span', { class: 'dot ' + (bad ? 'bad' : c.length ? 'tip' : 'good') }), el('b', {}, it.title || '(untitled)'), el('small', {}, `${s.title}${it.published === false ? ' · draft' : s.visible === false ? ' · hidden section' : ''}`), el('span', { class: 'n' }, c.length ? `${c.length} to improve` : 'Good')), el('div', { class: 'item-b' }, seoEditor(it))); })));
      if (!table.childElementCount) table.append(el('div', { class: 'empty' }, 'No projects yet.'));
      table.querySelectorAll('.prow').forEach(d => d.addEventListener('toggle', () => { if (d.open) d.querySelector('.seo').open = true; }));
    };
    setTimeout(() => { draw(); });
    const live = () => { snip._draw(); ct._draw(); cd._draw(); drawChecks(checks, checkSite()); };
    const wrap = el('div', {},
      box('SEO check-up', 'What to fix first. Red matters most.', checks),
      box('Home page in Google', 'This is roughly how your website looks in the search results.', snip, home),
      box('Projects in Google', 'Every project has its own page. Empty fields are filled in from the title, so nothing is ever blank, but your own words work better.', table),
      box('Search engines', 'Google Search Console shows what people search for before they visit you. In Search Console choose "HTML tag", then paste the tag here, save, and press Verify.', fields(S, [
        { key: 'googleVerification', label: 'Google Search Console tag or code', placeholder: '<meta name="google-site-verification" …>' }, { key: 'bingVerification', label: 'Bing Webmaster tag or code (optional)' },
        { key: 'hideFromGoogle', label: 'Hide the whole website from Google (only while you are working on it)', type: 'bool', full: true }]),
        el('p', { class: 'sub', style: 'margin:14px 0 0' }, 'Give this sitemap address to Search Console: ', el('a', { href: '/sitemap.xml', target: '_blank' }, siteBase() + '/sitemap.xml'), '. It updates by itself when you save.')));
    wrap.addEventListener('input', () => setTimeout(live)); wrap.addEventListener('change', () => setTimeout(live)); return [wrap];
  } },
  hero: { title: 'Hero showreel', render: () => [
    box('Showreel video', 'The full-screen video at the top. Use an MP4 (H.264). Around 1080p and under 30 MB loads well.', fields(C.hero, [
      { key: 'video', label: 'Video', type: 'media', accept: 'video', posterKey: 'poster', clearable: false, noDrive: true, help: 'This video starts by itself, so Google Drive links do not work here. Use a direct .mp4 link or a file that is part of the website.' }, { key: 'poster', label: 'Cover image', type: 'media', accept: 'image' },
      { key: 'videoMobile', label: 'Lighter video for phones (optional, ~720p)', type: 'media', accept: 'video', noDrive: true, help: 'Phones load this one instead, so the site opens faster on mobile data.' },
      { key: 'autoplay', label: 'Start the showreel automatically when the site opens (muted — visitors can switch the sound on)', type: 'bool', defaultTrue: true, full: true },
      { key: 'label', label: 'Small label (top-left)' }, { key: 'title', label: 'Play button title' }, { key: 'subtitle', label: 'Play button subtitle', full: true }])),
    box('Name badge on the showreel', 'A small round photo with your name and job, at the bottom of the showreel. Visitors only see it on computers, and only when "Start the showreel automatically" above is off. The faces in the bottom-right corner are under Contact, in "Message Tanjid button".', fields(C.profile, [{ key: 'avatar', label: 'Small photo', type: 'media', accept: 'image', clearable: false }])),
  ] },
  spotlight: { title: 'Name & featured cards', render: () => [
    box('Big name', 'The black-to-red gradient name under the showreel.', fields(C.spotlight, [{ key: 'wordFirst', label: 'First word' }, { key: 'wordLast', label: 'Second word' },
      { key: 'subBold', label: 'Line: bold part' }, { key: 'subRest', label: 'Line: middle' }, { key: 'subAccent', label: 'Line: red serif ending' }, { key: 'locationLine', label: 'Location line' },
      { key: 'primaryCta', label: 'Main button' }, { key: 'secondaryCta', label: 'Second button (opens WhatsApp)' }, { key: 'tags', label: 'Floating tags (up to 4)', type: 'tags' }])),
    box('Fanned work cards', 'Up to 6 cards fan out around your photo. Half go left, half go right.', listEditor(C.spotlight.cards, { title: c => c.title, subtitle: c => c.subtitle, thumb: c => c.image, addLabel: 'Add card', make: () => ({ image: '', title: '', subtitle: '' }),
      render: (c, redraw) => fields(c, [{ key: 'image', label: 'Image', type: 'media', accept: 'image', onChange: redraw }, { key: 'title', label: 'Title' }, { key: 'subtitle', label: 'Subtitle' }]) })),
  ] },
  portfolio: { title: 'Portfolio', render: () => {
    const secs = C.portfolio.sections;
    return [
      box('Section heading', null, fields(C.portfolio, [{ key: 'label', label: 'Small label' }, { key: 'title', label: 'Title' }, { key: 'accent', label: 'Red serif words' }, { key: 'lede', label: 'Intro text', type: 'textarea', rows: 3 }])),
      box('Work sections', 'Graphic design, Video editing, Motion design, AI work — add new sections, rename, reorder or delete them. Open a section to add posters and videos.',
        listEditor(secs, { cardClass: 'sec-card', title: s => s.title, subtitle: s => `${(s.items || []).length} items · ${s.layout}${s.visible === false ? ' · hidden' : ''}`, addLabel: 'Add new section', empty: 'No sections. Add one to show work.',
          make: () => ({ id: uniqueId('new-section', secs), title: 'New section', icon: 'spark', count: '', description: '', layout: 'grid', visible: true, moreUrl: '', limit: '4', tools: [], items: [] }),
          onDuplicate: c => { c.title += ' copy'; c.id = uniqueId(c.title, secs); },
          render: (s, redraw) => el('div', {},
            fields(s, [
              { key: 'title', label: 'Section name', onChange: v => { s.id = uniqueId(v, secs, s); } },
              { key: 'icon', label: 'Icon', type: 'select', options: ICONS },
              { key: 'layout', label: 'Layout', type: 'select', options: [['masonry', 'Poster wall (masonry)'], ['reels', 'Reels row + wide videos'], ['bento', 'Bento grid'], ['feature', 'One big + small grid'], ['grid', 'Simple 3-column grid']], help: 'Re-open the site after saving to see the new layout.' },
              { key: 'count', label: 'Count label (optional)', placeholder: 'Leave empty to count automatically' },
              { key: 'description', label: 'Description', type: 'textarea', rows: 2 },
              { key: 'moreUrl', label: '"Show more" link', full: true, placeholder: 'https://www.youtube.com/playlist?list=…', help: 'Where the red "Show more" tile goes: a YouTube playlist, your Behance, or any page. For a playlist, open it on YouTube, press Share and copy the link. Empty = no tile.' },
              { key: 'limit', label: 'How many to show before "Show more"', placeholder: '4', help: 'The first ones in the list below are shown. The rest stay saved here. Empty = show all.' },
              { key: 'morePos', label: '"Show more" tile position', placeholder: 'e.g. 7', help: 'Empty = after the last item.' },
              { key: 'moreTileLabel', label: '"Show more" tile text', placeholder: 'Show more' },
              { key: 'tools', label: 'Tools shown under the work', type: 'tags' },
              { key: 'visible', label: 'Show this section on the website', type: 'bool', defaultTrue: true },
            ]),
            el('h3', { style: 'margin:22px 0 4px;font-size:15px' }, 'Posters & videos'),
            el('p', { class: 'sub', style: 'color:var(--ink2);font-size:13.5px;margin:0 0 12px' }, '"Add by link" takes Google Drive links and image addresses from any website. You can also drag a file onto an item.'),
            listEditor(s.items, { title: it => it.title, subtitle: it => (it.type === 'video' ? 'Video' : 'Image') + (it.subtitle ? ' · ' + it.subtitle : ''), thumb: it => it.type === 'video' ? (it.poster || it.src) : it.src, addLabel: 'Add one item', make: newItem, render: (it, r2) => workItemFields(it, r2), extraButtons: bulkAdd, empty: 'No work yet. Upload posters or videos.' }))
        })),
    ];
  } },
  services: { title: 'Services', render: () => [
    box('Heading', null, fields(C.services, [{ key: 'label', label: 'Small label' }, { key: 'title', label: 'Title' }, { key: 'accent', label: 'Red serif words' }, { key: 'lede', label: 'Intro text', type: 'textarea', rows: 3 }])),
    box('Services', 'The featured one gets the large red card with bullet points.', listEditor(C.services.items, { title: s => s.title, subtitle: s => s.featured ? 'Featured' : '', addLabel: 'Add service', make: () => ({ icon: 'spark', title: 'New service', text: '', featured: false, bullets: [] }),
      render: s => fields(s, [{ key: 'title', label: 'Title' }, { key: 'icon', label: 'Icon', type: 'select', options: ICONS }, { key: 'text', label: 'Description', type: 'textarea', rows: 3 }, { key: 'featured', label: 'Featured (large card)', type: 'bool' }, { key: 'bullets', label: 'Bullet points (featured card)', type: 'tags' }]) })),
    box('How we work (steps)', null, listEditor(C.services.steps, { title: s => s.title, addLabel: 'Add step', make: () => ({ title: 'New step', text: '' }), render: s => fields(s, [{ key: 'title', label: 'Step' }, { key: 'text', label: 'Text' }]) })),
  ] },
  clients: { title: 'Clients', render: () => [
    box('Heading', null, fields(C.clients, [{ key: 'label', label: 'Small label' }, { key: 'title', label: 'Title' }, { key: 'accent', label: 'Red serif words' }, { key: 'lede', label: 'Intro text', type: 'textarea', rows: 3 }])),
    box('Client logos', 'They slide from right to left on the website, in this order. Every logo sits on a white background and is sized to fit by itself.', listEditor(C.clients.logos, { title: l => l.name, thumb: l => l.logo, addLabel: 'Add client', make: () => ({ logo: '', name: '', subtitle: '', url: '' }),
      render: (l, redraw) => fields(l, [{ key: 'logo', label: 'Logo', type: 'media', accept: 'image', trim: true, onChange: redraw, help: 'PNG, JPG or SVG. Empty space around an uploaded logo is cut off for you. No logo: the name is shown instead.' }, { key: 'bg', label: 'Background behind the logo', type: 'select', options: [['', 'White'], ['dark', 'Dark (for white logos)']] }, { key: 'name', label: 'Client name' }, { key: 'subtitle', label: 'Small text under a text-only name' }, { key: 'url', label: 'Website link (optional)', placeholder: 'https://…', help: 'Clicking the logo opens this website in a new tab.' }]) })),
  ] },
  reviews: { title: 'Reviews', render: () => [
    box('Client reviews', 'These cards slide from right to left. A card with a review shows the client\u2019s own words. A card without one shows your note about the work. Cards with a review come first.', listEditor(C.reviews.items, { title: q => q.name || q.person || '(no name)', subtitle: q => (q.visible === false ? 'Hidden · ' : '') + (q.quote ? 'Review' : q.work ? 'Work note, no review yet' : 'Empty, not shown'), thumb: q => q.logo || q.photo, addLabel: 'Add review', make: () => ({ name: '', logo: '', work: '', quote: '', person: '', role: '', photo: '', rating: '', bg: '', visible: true }),
      render: (q, redraw) => el('div', {}, C.clients.logos.length ? el('div', { class: 'f', style: 'margin-bottom:14px' }, el('label', { for: 'pickclient' }, 'Fill in from a client'), el('select', { id: 'pickclient', onchange: e => { const c = C.clients.logos[+e.target.value]; if (!c) return; q.name = c.name; q.logo = c.logo; q.bg = c.bg || ''; markDirty(); redraw(); } }, el('option', { value: '' }, 'Choose a client…'), ...C.clients.logos.map((c, i) => el('option', { value: i }, c.name)))) : null,
        fields(q, [{ key: 'name', label: 'Client or company' }, { key: 'rating', label: 'Stars (optional)', type: 'select', options: [['', 'No stars'], ['5', '5 stars'], ['4', '4 stars'], ['3', '3 stars'], ['2', '2 stars'], ['1', '1 star']] },
        { key: 'quote', label: 'Review, in the client\u2019s own words', type: 'textarea', rows: 4, full: true, placeholder: 'Paste what the client wrote to you.' },
        { key: 'person', label: 'Who said it' }, { key: 'role', label: 'Their job title' },
        { key: 'work', label: 'What you did for them (shown while there is no review)', type: 'textarea', rows: 2, full: true },
        { key: 'logo', label: 'Logo', type: 'media', accept: 'image', trim: true, onChange: redraw }, { key: 'bg', label: 'Background behind the logo', type: 'select', options: [['', 'White'], ['dark', 'Dark (for white logos)']] }, { key: 'photo', label: 'Photo of the person (optional)', type: 'media', accept: 'image', onChange: redraw },
        { key: 'visible', label: 'Show on the website', type: 'bool', defaultTrue: true, full: true }])) })),
    box('Heading', 'Used as soon as there is at least one review. Until then the heading says "What I made for them".', fields(C.reviews, [{ key: 'label', label: 'Small label' }, { key: 'title', label: 'Title' }, { key: 'accent', label: 'Red serif words' }, { key: 'lede', label: 'Intro text', type: 'textarea', rows: 2 }])),
  ] },
  about: { title: 'About', render: () => [
    box('About text', 'Leave an empty line between paragraphs.', fields(C.about, [{ key: 'label', label: 'Small label' }, { key: 'title', label: 'Title' }, { key: 'accent', label: 'Red serif words' }, { key: 'bio', label: 'Bio', type: 'textarea', rows: 9 }, { key: 'tools', label: 'Tools', type: 'tags' }])),
    box('Numbers', 'The big numbers next to your photo. Change, add, reorder or delete them as you like. The big part can be a number or a word: "2+", "AI", "Adobe".', listEditor(C.about.stats, { title: s => `${s.value || ''} ${s.label || ''}`.trim(), addLabel: 'Add number', make: () => ({ value: '', label: '' }),
      render: s => fields(s, [{ key: 'value', label: 'Big number or word', placeholder: 'e.g. 50+ or Adobe' }, { key: 'label', label: 'Small text under it', placeholder: 'e.g. Projects or Expert' }]) })),
    box('Career journey (the road)', 'Each entry is a stop on the road, in this order: first one left, next one right, and so on.', listEditor(C.about.timeline, { title: t => t.title, subtitle: t => t.time, thumb: t => t.logo, addLabel: 'Add stop', make: () => ({ time: '', title: '', role: '', logo: '' }), render: (t, redraw) => fields(t, [{ key: 'logo', label: 'Logo (optional)', type: 'media', accept: 'image', help: 'Without a logo the first letter is shown.', onChange: redraw }, { key: 'time', label: 'Dates', placeholder: 'Jan 2026 – now' }, { key: 'title', label: 'Company / place' }, { key: 'role', label: 'Role', full: true }]) })),
  ] },
  contact: { title: 'Contact', render: () => [
    box('Contact section', null, fields(C.contact, [{ key: 'title', label: 'Title' }, { key: 'accent', label: 'Red serif words' }, { key: 'lede', label: 'Intro text', type: 'textarea', rows: 3 },
      { key: 'email', label: 'Email (form messages arrive here)' }, { key: 'whatsapp', label: 'WhatsApp number', help: 'With country code, e.g. +880 1862-325906. Used by the WhatsApp buttons.' },
      { key: 'web3key', label: 'Web3Forms access key', full: true, placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', help: 'The easiest way to get form messages as emails, with no password. Go to web3forms.com, type your email address, and paste the key they email you here. Messages go to the address the key was made for.' }])),
    box('Contact cards', 'The clickable rows next to the form.', listEditor(C.contact.channels, { title: c => c.label, subtitle: c => c.value, addLabel: 'Add contact card', make: () => ({ icon: 'globe', label: '', value: '', url: '' }),
      render: c => fields(c, [{ key: 'label', label: 'Label' }, { key: 'value', label: 'Shown text' }, { key: 'url', label: 'Link', placeholder: 'mailto:… or https://…' }, { key: 'icon', label: 'Icon', type: 'select', options: [...ICONS, 'in', 'be', 'yt', 'fb', 'ig', 'tg', 'x2'] }]) })),
    box('Form options', null, fields(C.contact, [{ key: 'needs', label: '"What do you need?" choices', type: 'tags' }])),
    box('Message Tanjid button', 'The round mascot button, the "Message Tanjid" pill and the greeting pop-up in the bottom-right corner. All of them open WhatsApp with your number above.', fields(C.assistant, [
      { key: 'enabled', label: 'Show the button and the pop-up', type: 'bool', defaultTrue: true },
      { key: 'label', label: 'Button name', placeholder: 'Message Tanjid' },
      { key: 'greeting', label: 'Pop-up greeting', type: 'textarea', rows: 2, placeholder: 'Hi there! Planning a project? Message me on WhatsApp and I’ll reply within a few hours.' },
      { key: 'waText', label: 'Message pre-filled in WhatsApp', placeholder: "Hi Tanjid! I found you on your website and I'd like to talk about a project.", full: true },
      { key: 'mascot', label: 'Mascot (round button)', type: 'media', accept: 'image', clearable: false, help: 'A transparent PNG/WebP works best.' },
      { key: 'avatar', label: 'Mascot face (greeting pop-up)', type: 'media', accept: 'image', clearable: false },
    ])),
  ] },
  socials: { title: 'Social links', render: () => [
    box('Social media', 'Shown in the showreel bar, the contact section and the footer. Empty links are hidden.', listEditor(C.socials, { title: s => (NETWORKS.find(n => n[0] === s.network) || [, s.network])[1], subtitle: s => s.url || 'empty — hidden', addLabel: 'Add social link', noDuplicate: true, make: () => ({ network: 'website', url: '' }),
      render: (s, redraw) => fields(s, [{ key: 'network', label: 'Network', type: 'select', options: NETWORKS, onChange: redraw }, { key: 'url', label: 'Link', placeholder: 'https://…' }]) })),
  ] },
  footer: { title: 'Footer', render: () => [
    box('Footer logo', 'With a logo, it replaces the big name text at the bottom of the site.', fields(C.footer, [{ key: 'logo', label: 'Logo (PNG or SVG)', type: 'media', accept: 'image' }, { key: 'giantText', label: 'Big text (when there is no logo)', full: true }])),
    box('Footer text', null, fields(C.footer, [{ key: 'copyright', label: 'Copyright' }, { key: 'tagline', label: 'Tagline' }, { key: 'showSocials', label: 'Show social icons', type: 'bool', defaultTrue: true }])),
    box('Footer links', null, listEditor(C.footer.links, { title: l => l.label, subtitle: l => l.url, addLabel: 'Add link', make: () => ({ label: '', url: '' }), render: l => fields(l, [{ key: 'label', label: 'Text' }, { key: 'url', label: 'Link', placeholder: '#contact or https://…' }]) })),
  ] },
  coffee: { title: 'Buy me a coffee', render: () => {
    const F = C.coffee, state = el('p', { class: 'help', role: 'status', style: 'margin:12px 0 0;font-size:14px' });
    const draw = () => { const n = F.methods.filter(m => m.value || m.url || m.qr).length; state.style.color = F.enabled && !n ? '#9B1F1C' : ''; state.textContent = !F.enabled ? 'Off: visitors do not see it, and your numbers are not on the website.' : n ? `On: visitors see it under the contact form, with ${n} way${n === 1 ? '' : 's'} to pay.` : 'On, but still hidden: add at least one number below first.'; };
    const wrap = el('div', {},
      box('Show or hide', 'A donation box under the "Send message" button. Remember to save after switching.', fields(F, [{ key: 'enabled', label: 'Show "Buy me a coffee" on the website', type: 'bool', full: true }]), state),
      box('Ways to pay', 'People send the money themselves with the number you give here. The website does not take the payment or check it, so look in your bKash or bank app.', listEditor(F.methods, { title: m => m.name, subtitle: m => m.value || (m.url || m.qr ? 'Link or QR code' : 'empty, not shown'), thumb: m => m.qr, addLabel: 'Add a way to pay', make: () => ({ name: '', value: '', details: '', url: '', qr: '' }),
        render: (m, redraw) => fields(m, [{ key: 'name', label: 'Name', placeholder: 'bKash, Nagad, Bank account…' }, { key: 'value', label: 'Number or account number', placeholder: 'e.g. 01XXXXXXXXX' },
          { key: 'details', label: 'More details (optional)', type: 'textarea', rows: 3, full: true, placeholder: 'bKash: Personal, use Send Money\nBank: account name, bank, branch, routing number' },
          { key: 'url', label: 'Payment link (optional)', placeholder: 'https://…' }, { key: 'qr', label: 'QR code (optional)', type: 'media', accept: 'image', onChange: redraw }]) })),
      box('Texts', null, fields(F, [{ key: 'title', label: 'Title' }, { key: 'button', label: 'Button text' }, { key: 'text', label: 'Short text', type: 'textarea', rows: 2 }, { key: 'note', label: 'Thank-you line' }])));
    ['input', 'change', 'click'].forEach(t => wrap.addEventListener(t, () => setTimeout(draw))); draw(); return [wrap];
  } },
  messages: { title: 'Messages', render: () => {
    const list = el('div', { class: 'list' }, el('div', { class: 'empty' }, 'Loading…')), state = el('p', { class: 'sub', style: 'margin:0 0 14px' });
    const load = () => api('/api/messages').then(({ mailReady, messages }) => {
      setUnread(messages.filter(m => !m.seen).length);
      state.textContent = C.contact.web3key ? 'New messages are also emailed to you through Web3Forms.' : mailReady ? `New messages are also emailed to ${C.contact.email || '(no address yet, see Contact)'}.` : 'Messages are saved here, but they are not emailed to you yet. Add a Web3Forms access key under Contact.';
      list.replaceChildren(...(messages.length ? messages.map(m => {
        const row = el('details', { class: 'item prow mailrow' + (m.seen ? '' : ' new') }, el('summary', {}, el('span', { class: 'dot ' + (m.seen ? 'off' : 'bad') }), el('b', {}, m.name), el('small', {}, m.email), el('span', { class: 'n' }, new Date(m.createdAt).toLocaleString())),
          el('div', { class: 'item-b' }, m.needs ? el('p', {}, el('b', {}, 'Needs: '), m.needs) : null, el('p', { style: 'white-space:pre-wrap;overflow-wrap:anywhere' }, m.message || '(no message)'),
            m.emailed ? null : el('p', { class: 'help', style: 'color:#9B1F1C' }, m.problem || 'This message was not emailed.'),
            el('div', { class: 'list-foot' }, el('a', { class: 'btn sm fire', href: `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent('Re: your message to ' + (C.profile.name || 'me'))}` }, 'Reply by email'),
              el('button', { class: 'btn sm', onclick: async () => { if (!confirm(`Delete the message from ${m.name}? This cannot be undone.`)) return; try { await api('/api/messages?id=' + m.id, { method: 'DELETE' }); load(); } catch (e) { toast(e.message, true); } } }, 'Delete'))));
        row.addEventListener('toggle', () => { if (!row.open || m.seen) return; m.seen = true; row.classList.remove('new'); row.querySelector('.dot').className = 'dot off'; setUnread(unread - 1); api('/api/messages', { method: 'PUT', body: JSON.stringify({ id: m.id, seen: true }) }).catch(() => {}); });
        return row; }) : [el('div', { class: 'empty' }, 'No messages yet. They appear here when someone uses the contact form.')]));
    }).catch(e => { if (e.message !== 'auth') list.replaceChildren(el('div', { class: 'empty' }, e.message)); });
    load();
    const test = el('button', { class: 'btn sm', onclick: async () => { test.disabled = true; test.textContent = 'Sending…'; try {
      if (C.contact.web3key) { const r = await fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ access_key: C.contact.web3key.trim(), subject: 'Test from your website', from_name: 'Your website', message: 'It works. Messages from your contact form will arrive here.' }) }).catch(() => null), j = r && await r.json().catch(() => ({}));
        if (!r || !r.ok || !j.success) throw new Error('Web3Forms did not accept it' + (j && j.message ? ': ' + j.message : '. Check the access key under Contact.')); toast('Test email sent. Look in Spam too.'); test.disabled = false; test.textContent = 'Send me a test email'; return; }
      await api('/api/mail-test', { method: 'POST' }); toast('Test email sent to ' + C.contact.email + '. Look in Spam too.'); } catch (e) { toast(e.message, true); } test.disabled = false; test.textContent = 'Send me a test email'; } }, 'Send me a test email');
    return [box('Messages from the contact form', null, state, list, el('div', { class: 'list-foot' }, test))];
  } },
  settings: { title: 'Settings', render: () => {
    const cur = el('input', { type: 'password', autocomplete: 'current-password' }), nw = el('input', { type: 'password', autocomplete: 'new-password' });
    const list = el('div', { class: 'backups' }, el('div', {}, el('span', {}, 'Loading…')));
    api('/api/backups').then(b => list.replaceChildren(...(b.length ? b.slice(0, 25).map(x => el('div', {}, el('span', {}, new Date(x.label).toLocaleString()), el('button', { class: 'btn sm', onclick: async () => { if (!confirm('Replace the current content with this backup? The current version is backed up first.')) return; try { await api('/api/restore', { method: 'POST', body: JSON.stringify({ name: x.name }) }); await load(); toast('Backup restored'); } catch (e) { toast(e.message, true); } } }, 'Restore'))) : [el('div', {}, el('span', {}, 'No backups yet. One is made every time you save.'))]))).catch(() => {});
    return [
      box('Change password', null, el('div', { class: 'grid' }, el('div', { class: 'f' }, el('label', {}, 'Current password'), cur), el('div', { class: 'f' }, el('label', {}, 'New password'), nw)),
        el('div', { style: 'margin-top:14px' }, el('button', { class: 'btn', onclick: async () => { try { const r = await api('/api/password', { method: 'POST', body: JSON.stringify({ current: cur.value, password: nw.value }) }); token = r.token; localStorage.setItem('ti_token', token); cur.value = nw.value = ''; toast('Password changed'); } catch (e) { toast(e.message, true); } } }, 'Change password'))),
      box('Backups', 'Every save keeps the previous version.', list),
      box('Export / import', 'Download all content as a file, or load one back.', el('div', { class: 'list-foot' },
        el('button', { class: 'btn sm', onclick: () => { const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(C, null, 2)], { type: 'application/json' })), download: 'content.json' }); a.click(); } }, 'Download content.json'),
        el('label', { class: 'btn sm' }, 'Load a content.json', el('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async e => { try { const d = JSON.parse(await e.target.files[0].text()); if (!d.portfolio || !d.profile) throw new Error('This file does not look like site content.'); C = d; markDirty(); renderPane(); toast('Loaded. Save to apply.'); } catch (er) { toast(er.message, true); } } })))),
    ];
  } },
};

/* ---------- media library ---------- */
let libPick = null;
async function openLibrary(onPick) {
  libPick = onPick; const lib = $('#lib'); lib.replaceChildren(el('h4', {}, 'Loading…')); $('#libDlg').showModal();
  await drawLibrary();
}
function usedAssets() { const s = new Set(); const walk = o => { if (typeof o === 'string') { if (/^(uploads|work|logos)\/|\.(webp|png|jpe?g|svg|gif|mp4|webm|mov)$/i.test(o) && !/^https?:/.test(o)) s.add(o); } else if (o && typeof o === 'object') Object.values(o).forEach(walk); }; walk(C); return [...s]; }
async function drawLibrary() {
  const lib = $('#lib');
  let ups = []; try { ups = await api('/api/uploads'); } catch {}
  const used = usedAssets().filter(p => !p.startsWith('uploads/'));
  const card = (p, del) => el('figure', {}, el('div', { class: 'pv', title: 'Use this file', onclick: () => { libPick && libPick(p); $('#libDlg').close(); } }, isVideo(p) ? el('video', { src: '/' + p, muted: true, preload: 'metadata' }) : el('img', { src: '/' + p, alt: '', loading: 'lazy' })),
    el('figcaption', {}, el('span', { title: p }, p.split('/').pop()), del ? el('button', { class: 'btn icon sm danger', 'aria-label': 'Delete file', onclick: async () => { if (usedAssets().includes(p) && !confirm('This file is used on the site. Delete it anyway?')) return; if (!del || !confirm('Delete ' + p + ' from the server?')) return; try { await api('/api/upload?path=' + encodeURIComponent(p), { method: 'DELETE' }); drawLibrary(); toast('Deleted'); } catch (e) { toast(e.message, true); } } }, svg('a-trash')) : null));
  lib.replaceChildren(el('h4', {}, 'Your uploads'), ...(ups.length ? ups.map(u => card(u.path, u.deletable)) : [el('div', { class: 'empty', style: 'grid-column:1/-1' }, 'No uploads yet.')]), el('h4', {}, 'Files already on the site'), ...used.map(p => card(p, false)));
}
$('#libClose').onclick = () => $('#libDlg').close();
$('#libUpload').onchange = async e => { for (const f of e.target.files) { try { await uploadWithPoster(f); } catch (er) { toast(er.message, true); } } e.target.value = ''; drawLibrary(); toast('Uploaded'); };

/* ---------- shell ---------- */
let unread = 0; const setUnread = n => { unread = Math.max(0, n); renderTabs(); };
function renderTabs() { $('#tabs').replaceChildren(...Object.entries(PANES).map(([k, p]) => el('button', { class: 'tab', 'aria-current': k === current, onclick: () => { current = k; renderTabs(); renderPane(); $('#side').classList.remove('open'); scrollTo(0, 0); } }, p.title, k === 'messages' && unread ? el('span', { class: 'badge-n' }, String(unread)) : null))); }
function renderPane() { const p = PANES[current]; $('#paneTitle').textContent = p.title; $('#pane').replaceChildren(...p.render()); }
function ensureShape() {
  const d = { seo: {}, brand: {}, intro: {}, hero: {}, profile: {}, spotlight: { cards: [], tags: [] }, portfolio: { sections: [] }, services: { items: [], steps: [] }, clients: { logos: [] }, reviews: { label: '(Client reviews)', title: 'What clients', accent: 'say', lede: '', items: [] }, about: { timeline: [], tools: [], stats: [] }, contact: { channels: [], needs: [] }, coffee: { enabled: false, title: 'Buy me a coffee', text: '', button: 'Buy me a coffee', note: '', methods: [] }, assistant: { enabled: true, label: 'Message Tanjid', greeting: 'Hi there! Planning a project? I can help you scope it in about two minutes.', opener: 'Hi there 👋 What are you dreaming up?', avatar: 'mascot-face.webp', head: 'mascot-face.webp', mascot: 'mascot.webp', services: ['Video editing', 'Reels & Shorts', 'Motion graphics', 'Posters & social design', 'Brand identity', 'AI video', 'Something else'], timelines: ['As soon as possible', 'Within 1–2 weeks', 'This month', "I'm flexible"] }, socials: [], footer: { links: [] } };
  for (const [k, v] of Object.entries(d)) { if (C[k] == null) C[k] = clone(v); else if (!Array.isArray(v)) for (const [k2, v2] of Object.entries(v)) if (C[k][k2] == null) C[k][k2] = clone(v2); }
  C.portfolio.sections.forEach(s => { s.items ||= []; s.tools ||= []; if (!s.id) s.id = uniqueId(s.title, C.portfolio.sections, s); });
}
async function load() { C = await api('/api/content'); ensureShape(); markClean(); api('/api/messages').then(r => setUnread(r.messages.filter(m => !m.seen).length)).catch(() => {}); renderTabs(); renderPane(); }
const skip = (k, v) => k === '_id' || k === 'slug' || (k === 'id' && typeof v === 'number') ? undefined : v;
$('#save').onclick = async () => {
  const ids = new Set(); for (const s of C.portfolio.sections) { if (!s.id || ids.has(s.id) || RESERVED.includes(s.id)) s.id = uniqueId(s.title, C.portfolio.sections, s); ids.add(s.id); }
  $('#save').disabled = true; $('#save').textContent = 'Saving…';
  const sent = JSON.stringify(C), secs = [...C.portfolio.sections], items = secs.map(s => [...s.items]);
  try {
    const r = await api('/api/content', { method: 'PUT', body: sent });
    r.sections.forEach((x, i) => { secs[i]._id = x._id; x.items.forEach((y, k) => Object.assign(items[i][k], y)); }); // new projects get their number and page address
    if (JSON.stringify(C, skip) === JSON.stringify(JSON.parse(sent), skip)) markClean(); else markDirty(); // something was typed while saving
    toast('Saved. The website shows it within a few seconds.');
  } catch (e) { if (e.message !== 'auth') toast(e.message, true); $('#save').disabled = false; }
  $('#save').textContent = 'Save changes';
};
addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); if (dirty) $('#save').click(); } });
$('#menuToggle').onclick = () => $('#side').classList.toggle('open');
$('#logout').onclick = async () => { if (dirty && !confirm('You have unsaved changes. Log out anyway?')) return; await api('/api/logout', { method: 'POST' }).catch(() => {}); token = ''; localStorage.removeItem('ti_token'); dirty = false; showLogin(); };

/* ---------- login ---------- */
let setupMode = false;
function showLogin(msg) { $('#app').classList.remove('on'); $('#login').hidden = false; $('#loginMsg').textContent = msg || ''; $('#pw').focus(); }
async function start() {
  let st; try { st = await fetch('/api/status', { headers: token ? { Authorization: 'Bearer ' + token } : {} }).then(r => r.json()); } catch { $('#login').hidden = false; $('#loginMsg').textContent = 'Cannot reach the server. Start it with "npm start" and open http://localhost:8000/admin.'; return; }
  if (st.setup) {
    const say = { database: ['Connect the database', 'The admin panel needs a MySQL database. Add DB_HOST, DB_NAME, DB_USER and DB_PASSWORD (or DATABASE_URL) in the .env file on your computer, or in the Environment Variables of your hosting. Then restart or redeploy.'],
      'database-error': ['The database does not answer', 'Reason: ' + (st.reason || 'unknown') + '. The website keeps showing the last known content.'],
      password: ['Set an admin password', 'Add ADMIN_PASSWORD (10 or more characters) to the Environment Variables of your hosting, then restart or redeploy.'], 'password-short': ['Longer password needed', 'ADMIN_PASSWORD needs at least 10 characters. Change it, then restart or redeploy.'] }[st.setup];
    $('#loginForm').replaceChildren(el('h1', {}, say[0]), el('p', {}, say[1]), el('a', { class: 'btn fire', href: '/admin' }, 'Try again')); $('#login').hidden = false; return;
  }
  limits = st;
  if (st.authed) { $('#login').hidden = true; $('#app').classList.add('on'); return load(); }
  setupMode = !st.hasPassword;
  $('#loginHint').textContent = setupMode ? 'Welcome! Choose a password for your admin panel (at least 10 characters).' : 'Log in to edit your website.';
  $('#pw2Wrap').hidden = !setupMode; $('#loginBtn').textContent = setupMode ? 'Set password & open admin' : 'Log in';
  $('#pw').autocomplete = setupMode ? 'new-password' : 'current-password';
  showLogin();
}
$('#loginForm').onsubmit = async e => {
  e.preventDefault(); const pw = $('#pw').value;
  if (setupMode && pw !== $('#pw2').value) { $('#loginMsg').textContent = 'The two passwords are different.'; return; }
  try { const r = await api(setupMode ? '/api/setup' : '/api/login', { method: 'POST', body: JSON.stringify({ password: pw }) }); token = r.token; localStorage.setItem('ti_token', token); $('#pw').value = $('#pw2').value = ''; $('#login').hidden = true; $('#app').classList.add('on'); await load(); }
  catch (er) { $('#loginMsg').textContent = er.message; }
};
start();
})();
