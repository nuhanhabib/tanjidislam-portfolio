/* Tanjid Islam — shared page templates. Used by the browser (site.js) and by server/seo.js,
   which pre-renders the same HTML so search engines and link previews see the full page. */
(function (root) {
'use strict';
/* ---------- helpers ---------- */
const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const U = u => { u = String(u ?? '').trim(); if (!u) return ''; if (/^(https?:|mailto:|tel:|#|\/|\.\/)/i.test(u) || !/^[a-z][a-z0-9+.-]*:/i.test(u)) return u; return ''; };
// Google Drive: a pasted share link is shown from Drive itself, resized by Google, so nothing is stored on the site
const driveId = u => { const m = /^https?:\/\/(?:drive|docs|lh3)\.google(?:usercontent)?\.com\/(?:(?:.*?\/)?d\/|(?:open|uc|thumbnail)\?(?:.*&)?id=)([\w-]{20,80})/i.exec(String(u ?? '').trim()); return m ? m[1] : ''; };
const M = (u, w = 1200) => { const id = driveId(u); return id ? `https://lh3.googleusercontent.com/d/${id}=w${w}` : U(u); };
const NET = {linkedin:['in','LinkedIn'],behance:['be','Behance'],youtube:['yt','YouTube'],facebook:['fb','Facebook'],instagram:['ig','Instagram'],threads:['threads','Threads'],whatsapp:['chat','WhatsApp'],telegram:['tg','Telegram'],x:['x2','X (Twitter)'],tiktok:['tt','TikTok'],website:['globe','Website'],email:['mail','Email'],mail:['mail','Email']};
const icon = (name, cls = 'i') => { const id = (NET[name] || [name])[0]; return `<svg class="${cls}"><use href="#i-${E(id)}"/></svg>`; };
const PLAY = '<span class="play" aria-hidden="true"><svg><use href="#i-play"/></svg></span>';
const waLink = n => { const digits = String(n || '').replace(/\D/g, ''); return digits ? `https://wa.me/${digits}` : ''; };
const accentTitle = (plain, accent, cls = 'fire') => `${E(plain)}${accent ? ` <em class="${cls}">${E(accent)}</em>` : ''}`;
const head = (sec, id) => `<div><span class="label">${E(sec.label)}</span><h2 class="h2" id="${id}">${accentTitle(sec.title, sec.accent)}</h2></div>${sec.lede ? `<p class="lede">${E(sec.lede)}</p>` : ''}`;

function socials(list) {
  const items = (list || []).filter(s => U(s.url));
  if (!items.length) return '';
  return `<nav class="socials" aria-label="Social media">${items.map(s => `<a href="${E(U(s.url))}" target="_blank" rel="noopener" aria-label="${E((NET[s.network] || [, s.network])[1])}">${icon(s.network)}</a>`).join('')}</nav>`;
}

// YouTube: watch, short, live or share links → the video's id
const ytId = u => { const m = /^https?:\/\/(?:(?:www|m|music)\.)?(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:shorts\/|embed\/|live\/|watch\?(?:.*&)?v=))([\w-]{11})(?![\w-])/i.exec(String(u || '').trim()); return m ? m[1] : ''; };
const cover = it => it.type !== 'video' ? it.src : it.poster || (driveId(it.src) ? it.src : ytId(it.src) ? `https://i.ytimg.com/vi/${ytId(it.src)}/hqdefault.jpg` : '');

function tile(it, cls = '', layout = '') {
  // every project has its own page (/project/…): Drive videos keep the tile for the player, so there the title is the link
  const page = it.slug ? '/project/' + encodeURIComponent(it.slug) : '', full = [it.title, it.subtitle].filter(Boolean).join(' — '), yt = ytId(it.src), out = U(it.link) || (yt ? U(it.src) : ''), drv = !out && it.type === 'video' && driveId(it.src);
  const altText = it.alt || full + (it.craft ? ' | ' + it.craft + ' by ' + (it.by || 'Tanjid Islam') : '');
  // with a link of its own (YouTube, Behance…) a click goes straight there
  const link = out ? `<a class="tl" href="${E(out)}" target="_blank" rel="noopener" aria-label="${E((ytId(out) ? 'Watch on YouTube: ' : 'Open: ') + (full || 'project'))}"></a>` : page && !drv ? `<a class="tl" href="${E(page)}" aria-label="${E(full || 'Project')}"></a>` : '';
  const cap = `<div class="cap"><div><b>${page && drv ? `<a href="${E(page)}">${E(it.title || 'Project')}</a>` : E(it.title)}</b><small>${E(it.subtitle)}</small></div>${it.tag ? `<span class="tag">${E(it.tag)}</span>` : ''}</div>`;
  const shape = it.shape === 'vertical' ? '9/16' : it.shape === 'horizontal' ? '16/9' : it.shape === 'square' ? '1/1' : '';
  if (it.type === 'video') {
    const style = layout === 'masonry' ? ` style="aspect-ratio:${shape || '16/9'}"` : '';
    const gid = driveId(it.src), name = [it.title, it.subtitle].filter(Boolean).join(' — ');
    // Drive does not let other sites play its videos directly: show the cover, open Drive's player on click
    if (out && (gid || yt)) return `<div class="tile ${cls}" data-cursor="Watch"${style}><img class="art" src="${E(M(cover(it)))}" alt="${E(altText)}" loading="lazy" decoding="async" style="position:absolute;inset:0;height:100%">${PLAY}${cap}${link}</div>`;
    if (gid) return `<div class="tile ${cls}" data-cursor="Play"${style}><img class="art" src="${E(M(it.poster || it.src))}" alt="${E(altText)}" loading="lazy" decoding="async" style="position:absolute;inset:0;height:100%">${PLAY}${cap}<button type="button" class="dv-open" data-drive="${E(gid)}" data-shape="${E(it.shape || '')}" aria-label="Play ${E(name || 'video')}"></button></div>`;
    return `<div class="tile ${cls}" data-cursor="Play"${style}><video class="art" src="${E(U(it.src))}"${it.poster ? ` poster="${E(M(it.poster))}"` : ''} muted loop playsinline preload="none" aria-label="${E(altText)}"></video>${PLAY}${cap}${link}</div>`;
  }
  const style = layout === 'masonry' && shape ? ` style="aspect-ratio:${shape}"` : '';
  const imgStyle = layout === 'masonry' && shape ? ' style="position:absolute;inset:0;height:100%"' : '';
  return `<div class="tile ${cls}" data-cursor="View"${style}><img class="art" src="${E(M(it.src))}" alt="${E(altText)}" loading="lazy" decoding="async"${imgStyle}>${cap}${link}</div>`;
}

const MORE = {};
function moreTile(s, cls = '') {
  const url = U(s.moreUrl), be = /behance\.net/i.test(url), yt = /youtube\.com|youtu\.be/i.test(url), list = yt && /[?&]list=/.test(url);
  return `<a class="tile more-tile ${cls}" href="${E(url)}" target="_blank" rel="noopener" data-cursor="Open"><span class="mt-in">${icon(be ? 'be' : yt ? 'yt' : 'arrow', 'i mt-ic')}<b>${E(s.moreTileLabel || 'Show more')}</b><small>${be ? 'See all my work on Behance' : list ? 'Watch the playlist on YouTube' : yt ? 'See all my work on YouTube' : 'See all my work'}</small><span class="mt-go">${icon('arrow')}</span></span></a>`;
}
function craft(s) {
  const items = (s.items || []).filter(i => i && i.src);
  const count = s.count || `${items.length} ${items.length === 1 ? 'piece' : 'pieces'}`;
  // a section with a link gets a "Show more" tile, last or at a chosen position; optional: show only the first N items
  const limit = +s.limit > 0 ? +s.limit : 0, hasTile = !!U(s.moreUrl), draw = (i, cls, craftCls) => i === MORE ? moreTile(s, cls) : tile(i, cls, craftCls);
  const shown = limit ? items.slice(0, limit) : items.slice();
  if (hasTile) shown.splice(Math.min(Math.max((+s.morePos || shown.length + 1) - 1, 0), shown.length), 0, MORE);
  let body = '';
  if (!items.length) body = `<div class="empty-note">No work added to this section yet.</div>`;
  else if (s.layout === 'masonry') body = `<div class="wall2 rm">${shown.map(i => i === MORE ? moreTile(s) : tile(i, '', 'masonry')).join('')}</div>`;
  else if (s.layout === 'reels') {
    const h = shown.filter(i => i.shape === 'horizontal'), v = shown.filter(i => i !== MORE && i.shape !== 'horizontal');
    if (hasTile) { if (+s.morePos > 0 && v.length) v.splice(Math.min(+s.morePos - 1, v.length), 0, MORE); else (h.length % 2 || !v.length ? h : v).push(MORE); }
    body = (v.length ? `<div class="reels6">${v.map(i => draw(i, 'reel-v')).join('')}</div>` : '') + (h.length ? `<div class="wide2">${h.map(i => draw(i, '')).join('')}</div>` : '');
  } else if (s.layout === 'bento') {
    // the tile takes the space that is left in the 4 × 2 grid
    const n = shown.filter(i => i !== MORE), big = n.some(i => i.size === 'big'), used = n.reduce((a, i) => a + (i.size === 'big' ? 4 : i.size === 'wide' ? 2 : 1), 0) % 8, fit = big ? { 4: 'w2 tall', 5: 'tall', 6: 'w2', 7: '' }[used] ?? 'w2' : 'w2';
    body = `<div class="bento">${shown.map(i => draw(i, i === MORE ? fit : i.size === 'big' ? 'w2 tall' : i.size === 'wide' ? 'w2' : '')).join('')}</div>`;
  } else if (s.layout === 'feature') {
    const [first, ...rest] = shown.filter(i => i !== MORE); if (hasTile) rest.splice(+s.morePos > 1 ? Math.min(+s.morePos - 2, rest.length) : rest.length, 0, MORE);
    body = `<div class="ai">${tile(first, 'ai-big')}<div>${rest.length ? `<div class="ai-grid${rest.length === 1 ? ' one' : ''}">${rest.map(i => draw(i, '')).join('')}</div>` : ''}${(s.tools || []).length ? `<div class="stack">${s.tools.map(t => `<span>${E(t)}</span>`).join('')}</div>` : ''}</div></div>`;
  } else body = `<div class="grid3">${shown.map(i => i === MORE ? moreTile(s) : tile(i)).join('')}</div>`;
  if (s.layout !== 'feature' && (s.tools || []).length) body += `<div class="stack">${s.tools.map(t => `<span>${E(t)}</span>`).join('')}</div>`;
  return `<article class="craft" id="${E(s.id)}"><div class="craft-head"><h3><span class="count">${E(count)}</span>${E(s.title)}</h3><p>${E(s.description)}</p></div>${body}</article>`;
}

function parts(C) {
  const h = {}, t = {}, a = {};
  const set = (id, html) => { h[id] = html; };
  const txt = (id, v) => { t[id] = v ?? ''; };
  const attr = (id, k, v) => { (a[id] = a[id] || {})[k] = v; };
  const P = C.profile || {}, H = C.hero || {}, S = C.spotlight || {}, B = C.brand || {}, CT = C.contact || {};

  // intro
  set('iwel', String((C.intro || {}).text || '').split(/\s+/).filter(Boolean).map(w => `<span class="wd">${E(w)}</span>`).join(' '));
  attr('iwel', 'aria-label', (C.intro || {}).text || '');
  if ((C.intro || {}).enabled === false) attr('intro', 'hidden', true);

  // nav
  set('brand', `${E(B.first)}${B.mid ? `<span class="bx">${E(B.mid)}</span>` : ''}${E(B.last)}`);
  attr('brand', 'aria-label', `${[B.first, B.mid, B.last].filter(Boolean).join(' ')}, home`);
  const NAV = [['home','Home'],['portfolio','Portfolio'],['services','Services'],['clients','Clients'],['about','About'],['contact','Contact']];
  set('navlinks', NAV.map(([h, l]) => `<li><a href="#${h}">${l}</a></li>`).join(''));
  txt('navcta', B.cta || 'Start a project');
  set('drawer', NAV.map(([h, l]) => `<a href="#${h}" role="menuitem">${l}</a>`).join('') + (waLink(CT.whatsapp) ? `<a href="${waLink(CT.whatsapp)}" class="dm-cta" role="menuitem">${icon('chat')}WhatsApp me</a>` : ''));

  // hero showreel
  if (H.video && !driveId(H.video)) attr('reelvid', 'data-src', U(H.video)); if (H.videoMobile && !driveId(H.videoMobile)) attr('reelvid', 'data-src-m', U(H.videoMobile)); if (H.poster) attr('reelvid', 'poster', M(H.poster, 1920)); if (H.poster) attr('reelblur', 'style', `--poster:url('${String(M(H.poster, 1920)).replace(/['()\\]/g, '')}')`); attr('reelvid', 'aria-label', H.title || 'Showreel');
  txt('reellabel', H.label); txt('reeltitle', H.title); txt('reelsub', H.subtitle);
  if (P.avatar) attr('reelavatar', 'src', M(P.avatar, 200)); attr('reelavatar', 'alt', P.name || ''); txt('reelname', P.name); txt('reelrole', P.role);
  h.__socials = socials(C.socials);

  // name + fan
  set('wordmark', `<span class="w"><span>${E(S.wordFirst)}</span></span> <span class="w"><span>${E(S.wordLast)}<span class="dot">.</span></span></span><span class="sr-only"> — ${E(P.role || '')}${P.location ? ', ' + E(P.location) : ''}</span>`);
  set('herosub', `<b>${E(S.subBold)}</b> ${E(S.subRest)} <span class="serif sub-accent">${E(S.subAccent)}</span>.`);
  const cards = (S.cards || []).filter(c => c.image).slice(0, 6), half = Math.ceil(cards.length / 2);
  const OFF = [['min(13.5vw,190px)', 5, 0], ['min(27vw,380px)', 11, 14], ['min(40vw,560px)', 16, 40]];
  const left = cards.slice(0, half).reverse(), right = cards.slice(half);
  const cardHTML = (c, i, side) => { const [x, r, y] = OFF[Math.min(i, 2)]; const tx = side < 0 ? `calc(${x} * -1)` : x;
    return `<div class="card" style="--tx:${tx};--r:${side * r}deg;--ty:${y}px" data-cursor="View"><img class="art" src="${E(M(c.image, 1000))}" alt="${E([c.title, c.subtitle].filter(Boolean).join(' — '))} | design by ${E(P.name || '')}" decoding="async"><div class="lbl">${E(c.title)}<small>${E(c.subtitle)}</small></div></div>`; };
  set('fan', left.map((c, i) => cardHTML(c, i, -1)).reverse().join('')
    + `<div class="card me" style="--tx:0px;--r:0deg;--ty:-10px" data-cursor="Hi!"><img src="${E(M(P.photo))}" alt="${E(P.name)}" width="720" height="960"></div>`
    + right.map((c, i) => cardHTML(c, i, 1)).join('')
    + (S.tags || []).slice(0, 4).map((t, i) => `<div class="tagfly t${i + 1}" aria-hidden="true"><svg><use href="#i-ptr"/></svg><span>${E(t)}</span></div>`).join(''));
  txt('herostatus', P.status); txt('heroloc', S.locationLine);
  txt('cta1', S.primaryCta); h.__cta2 = S.secondaryCta || 'WhatsApp'; attr('cta2', 'href', waLink(CT.whatsapp) || '#contact');

  // portfolio
  const PF = C.portfolio || {}, secs = (PF.sections || []).filter(s => s.visible !== false);
  set('pfhead', head(PF, 'pf-title'));
  set('jump', secs.map(s => `<a href="#${E(s.id)}">${icon(s.icon || 'spark')}${E(s.title)}</a>`).join(''));
  set('crafts', secs.map(s => craft(Object.assign({}, s, {items: (s.items || []).map(it => Object.assign({craft: s.title, by: P.name}, it))}))).join(''));

  // services
  const SV = C.services || {};
  set('svhead', head(SV, 'sv-title'));
  set('svcgrid', (SV.items || []).map(s => s.featured
    ? `<div class="svc lead-svc"><span class="ic">${icon(s.icon || 'film')}</span><h3>${E(s.title)}</h3><p>${E(s.text)}</p>${(s.bullets || []).length ? `<ul>${s.bullets.map(x => `<li>${E(x)}</li>`).join('')}</ul>` : ''}</div>`
    : `<div class="svc glass"><span class="ic">${icon(s.icon || 'spark')}</span><h3>${E(s.title)}</h3><p>${E(s.text)}</p></div>`).join(''));
  set('flow', (SV.steps || []).map(s => `<div><h4>${E(s.title)}</h4><p>${E(s.text)}</p></div>`).join(''));
  attr('flow', 'hidden', !(SV.steps || []).length);

  // clients
  const CL = C.clients || {};
  set('clhead', head(CL, 'cl-title'));
  // each cell holds one logo; with a website it becomes a link that covers the whole cell
  const site = u => { u = String(u || '').trim(); return !u ? '' : U(/^https?:\/\//i.test(u) ? u : /^[\w-]+(\.[\w-]+)+/.test(u) ? 'https://' + u : ''); };
  set('logos', (CL.logos || []).map(l => {
    const inner = `<span class="lg-box">${l.logo ? `<img src="${E(M(l.logo, 480))}" alt="${E(l.name)} logo" draggable="false">` : `<b class="wm">${E(l.name)}</b>`}</span><small>${E(l.logo ? l.name : l.subtitle)}</small>`;
    const href = site(l.url);
    return `<li${l.bg === 'dark' ? ' class="dk"' : ''}>${href ? `<a class="lg" href="${E(href)}" target="_blank" rel="noopener" aria-label="${E(l.name)} website (opens in a new tab)">${inner}<svg class="go" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg></a>` : `<span class="lg">${inner}</span>`}</li>`;
  }).join(''));

  // reviews: the client's own words when there are some, otherwise a short note on the work
  const RV = C.reviews || {}, rv = (RV.items || []).filter(x => x.visible !== false && (x.quote || x.work)), said = rv.some(x => x.quote);
  set('rvhead', head(said ? RV : { label: '(Client work)', title: 'What I made', accent: 'for them', lede: RV.lede }, 'rv-title'));
  const stars = n => { n = Math.round(+n); return n >= 1 && n <= 5 ? `<span class="rv-stars" role="img" aria-label="${n} out of 5 stars">${'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.6 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.2 1.2-6.5L2.5 9.5l6.6-.9z"/></svg>'.repeat(n)}</span>` : ''; };
  set('reviewrow', [...rv.filter(x => x.quote), ...rv.filter(x => !x.quote)].map(x => {
    const plate = `<div class="rv-logo${x.bg === 'dark' ? ' dk' : ''}">${x.logo ? `<img src="${E(M(x.logo, 480))}" alt="${E(x.name)} logo" draggable="false">` : `<b class="wm">${E(x.name || x.person)}</b>`}</div>`;
    if (!x.quote) return `<li class="rv">${plate}<h3>${E(x.name)}</h3><p class="rv-work"><small>What I did</small>${E(x.work)}</p></li>`;
    return `<li class="rv">${plate}<figure>${stars(x.rating)}<blockquote>${E(x.quote)}</blockquote><figcaption>${x.photo ? `<img src="${E(M(x.photo, 200))}" alt="" draggable="false">` : ''}<div><b>${E(x.person || x.name)}</b><small>${E([x.role, x.person ? x.name : ''].filter(Boolean).join(', '))}</small></div></figcaption></figure></li>`;
  }).join(''));
  attr('reviews', 'hidden', !rv.length);

  // about
  const AB = C.about || {};
  if (P.photo) attr('abphoto', 'src', M(P.photo)); attr('abphoto', 'alt', `Portrait of ${P.name || ''}, ${P.role || ''}`);
  txt('abname', P.name); txt('abloc', P.location); txt('abstatus', P.status);
  set('abhead', `<span class="label">${E(AB.label)}</span><h2 class="h2" id="ab-title">${accentTitle(AB.title, AB.accent)}</h2>`);
  set('abbio', String(AB.bio || '').split(/\n\s*\n/).filter(p => p.trim()).map(p => `<p class="lede">${E(p.trim())}</p>`).join(''));
  const st = (AB.stats || []).filter(x => String(x.value || '').trim());
  set('abstats', st.map(x => `<li><b${String(x.value).trim().length > 5 ? ' class="long"' : ''}>${E(String(x.value).trim()).replace(/\+/g, '<i>+</i>')}</b><span>${E(x.label)}</span></li>`).join(''));
  attr('abstats', 'hidden', !st.length);
  set('timeline', (AB.timeline || []).map(t => `<li class="stop"><span class="stop-logo" aria-hidden="true">${U(t.logo) ? `<img src="${E(M(t.logo, 240))}" alt="" loading="lazy">` : E(String(t.title || '').trim().charAt(0).toUpperCase())}</span><div><time>${E(t.time)}</time><h3>${E(t.title)}</h3><p>${E(t.role)}</p></div></li>`).join(''));
  attr('timeline', 'hidden', !(AB.timeline || []).length);
  set('tools', (AB.tools || []).map(t => `<span>${E(t)}</span>`).join(''));

  // contact
  set('ct-title', accentTitle(CT.title, CT.accent, 'serif fire'));
  txt('ctlede', CT.lede);
  set('channels', (CT.channels || []).filter(c => c.value).map(c => `<a href="${E(U(c.url) || '#')}" target="_blank" rel="noopener"><span class="ic">${icon(c.icon || 'globe')}</span><div><small>${E(c.label)}</small>${E(c.value)}</div>${icon('arrow', 'i go')}</a>`).join(''));
  set('needs', (CT.needs || []).map((n, i) => `<label><input type="checkbox" name="need" value="${E(n)}"${i === 0 ? ' checked' : ''}><span>${E(n)}</span></label>`).join(''));
  const CF = C.coffee || {}, ways = CF.enabled ? (CF.methods || []).filter(m => m.value || U(m.url) || U(m.qr)) : [];
  set('coffee', ways.length ? `<div class="cf-top"><span class="cf-ic">${icon('coffee')}</span><div><h3>${E(CF.title || 'Buy me a coffee')}</h3>${CF.text ? `<p>${E(CF.text)}</p>` : ''}</div></div>
    <button type="button" class="btn btn-line cf-btn" aria-expanded="false" aria-controls="cfways">${E(CF.button || 'Buy me a coffee')}</button>
    <div class="cf-ways" id="cfways" hidden><ul>${ways.map(m => `<li><b>${E(m.name)}</b>${m.value ? `<div class="cf-no"><span>${E(m.value)}</span><button type="button" data-copy="${E(m.value)}" aria-label="Copy ${E(m.name)} number">Copy</button></div>` : ''}${m.details ? `<p>${E(m.details)}</p>` : ''}${U(m.qr) ? `<img src="${E(M(m.qr, 600))}" alt="${E(m.name)} QR code" loading="lazy">` : ''}${U(m.url) ? `<a href="${E(U(m.url))}" target="_blank" rel="noopener">Open ${E(m.name)}</a>` : ''}</li>`).join('')}</ul>${CF.note ? `<p class="cf-note">${E(CF.note)}</p>` : ''}</div>` : '');
  attr('coffee', 'hidden', !ways.length);
  attr('wa', 'href', waLink(CT.whatsapp) || '#contact'); attr('wa', 'hidden', !waLink(CT.whatsapp));

  // footer
  const F = C.footer || {};
  set('footbrand', F.logo ? `<div class="foot-logo"><img src="${E(M(F.logo, 1200))}" alt="${E(F.giantText || P.name || 'Logo')}"></div>` : `<div class="giant" aria-hidden="true">${E(F.giantText || P.name)}</div>`);
  set('footsoc', F.showSocials !== false ? socials(C.socials) : '');
  txt('copyright', F.copyright); txt('tagline', F.tagline);
  set('footlinks', (F.links || []).filter(l => l.label).map(l => `<a href="${E(U(l.url) || '#')}"${/^https?:/i.test(l.url) ? ' target="_blank" rel="noopener"' : ''}>${E(l.label)}</a>`).join(''));
  return {h, t, a};
}


const api = {parts, E, U, M, driveId, ytId, cover};
if (typeof module === 'object' && module.exports) module.exports = api; else root.TTA_CORE = api;
})(typeof self !== 'undefined' ? self : this);
