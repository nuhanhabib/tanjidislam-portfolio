/* What Google and link previews see: page titles, descriptions, structured data, sitemap, robots.txt, project pages. */
'use strict';
const fsp = require('fs').promises;
const path = require('path');
const core = require('../client/public/render-core.js');
const TPL = path.join(__dirname, '..', 'client', 'templates');
const escA = v => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const escT = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const theme = C => ['light', 'dark', 'auto'].includes((C.brand || {}).theme) ? C.brand.theme : 'light';
const siteName = C => (C.seo || {}).siteName || (C.profile || {}).name || 'Tanjid Islam';
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…'; };
const projectUrl = (base, it) => `${base}/project/${encodeURIComponent(it.slug)}`;
function siteUrl(C, req) {
  const set = ((C.seo || {}).siteUrl || '').trim().replace(/\/+$/, '');
  if (set) return set;
  const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0];
  return `${proto}://${req.headers['x-forwarded-host'] || req.headers.host || 'localhost'}`;
}
const abs = (base, p) => !p ? '' : core.driveId(p) ? core.M(p, 1600) : /^https?:\/\//i.test(p) ? p : `${base}/${String(p).replace(/^\.?\//, '')}`;
/* the lines every page starts with */
const token = v => { const m = /content=["']([^"']+)["']/i.exec(v || ''); return (m ? m[1] : String(v || '')).trim(); }; // the code alone, or the whole <meta> tag pasted
function common(C, title, desc, url, noindex) {
  const S = C.seo || {}, g = token(S.googleVerification), b = token(S.bingVerification);
  return [`<title>${escT(title)}</title>`, `<meta name="description" content="${escA(desc)}">`, `<link rel="canonical" href="${escA(url)}">`,
    `<meta name="robots" content="${S.hideFromGoogle || noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large, max-video-preview:-1'}">`,
    g && `<meta name="google-site-verification" content="${escA(g)}">`, b && `<meta name="msvalidate.01" content="${escA(b)}">`].filter(Boolean);
}
function seoHead(C, base) {
  const S = C.seo || {}, P = C.profile || {}, H = C.hero || {};
  const title = S.title || `${P.name || 'Portfolio'}`, desc = S.description || '';
  const img = abs(base, S.ogImage || 'og-image.jpg');
  const same = (C.socials || []).map(x => x.url).filter(u => /^https?:/i.test(u || ''));
  const services = ((C.services || {}).items || []).map(x => x.title).filter(Boolean);
  const areas = S.areaServed && S.areaServed.length ? S.areaServed : ['United States', 'Canada', 'United Kingdom', 'European Union', 'Australia', 'United Arab Emirates', 'Saudi Arabia', 'Qatar'];
  const person = { '@type': 'Person', '@id': base + '/#person', name: P.name, jobTitle: P.role, image: abs(base, P.photo), url: base + '/', sameAs: same,
    address: { '@type': 'PostalAddress', addressLocality: 'Dhaka', addressCountry: 'BD' }, knowsAbout: services, email: (C.contact || {}).email ? 'mailto:' + C.contact.email : undefined };
  const graph = [
    { '@type': 'WebSite', '@id': base + '/#website', url: base + '/', name: siteName(C), inLanguage: 'en', publisher: { '@id': base + '/#person' } },
    person,
    { '@type': 'ProfessionalService', '@id': base + '/#service', name: siteName(C), url: base + '/', image: img, description: desc, founder: { '@id': base + '/#person' },
      areaServed: areas.map(n => ({ '@type': 'Place', name: n })), serviceType: services, priceRange: '$$', sameAs: same,
      address: { '@type': 'PostalAddress', addressLocality: 'Dhaka', addressCountry: 'BD' } },
  ];
  if (H.video) graph.push({ '@type': 'VideoObject', name: `${P.name || ''} Showreel`.trim(), description: S.showreelDescription || `Showreel of video editing, motion graphics and design work by ${P.name || ''}.`,
    thumbnailUrl: abs(base, H.poster), contentUrl: abs(base, H.video), uploadDate: S.showreelDate || '2026-12-01', creator: { '@id': base + '/#person' } });
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
  return [
    ...common(C, title, desc, base + '/'),
    `<meta name="author" content="${escA(P.name)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${escA(siteName(C))}">`,
    `<meta property="og:title" content="${escA(S.ogTitle || title)}">`,
    `<meta property="og:description" content="${escA(desc)}">`,
    `<meta property="og:url" content="${escA(base + '/')}">`,
    `<meta property="og:image" content="${escA(img)}">`,
    `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${escA((P.name || '') + ' — ' + (P.role || ''))}">`,
    `<meta property="og:locale" content="en_US">`,
    H.video && !core.driveId(H.video) ? `<meta property="og:video" content="${escA(abs(base, H.video))}">` : '',
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${escA(S.ogTitle || title)}">`,
    `<meta name="twitter:description" content="${escA(desc)}">`,
    `<meta name="twitter:image" content="${escA(img)}">`,
    `<script type="application/ld+json">${ld}</script>`,
  ].filter(Boolean).join('\n');
}
function fillById(html, id, fn) {
  const re = new RegExp(`<([a-zA-Z0-9]+)([^>]*\\bid="${id}"[^>]*)>`);
  const m = re.exec(html); if (!m) return html;
  return fn(html, m);
}
async function renderHome(C, req) {
  const tpl = await fsp.readFile(path.join(TPL, 'index.html'), 'utf8'), base = siteUrl(C, req);
  let html = tpl.replace(/<title>[\s\S]*?<\/title>\s*/, '').replace(/<meta name="description"[^>]*>\s*/, '');
  html = html.replace('</head>', seoHead(C, base) + '\n</head>');
  let p; try { p = core.parts(C); } catch (e) { return html; }
  const insertAfterOpen = (h, m, inner) => { const at = m.index + m[0].length; return h.slice(at, at + 2) === '</' ? h.slice(0, at) + inner + h.slice(at) : h; };
  for (const [id, inner] of Object.entries(p.h)) if (!id.startsWith('__')) html = fillById(html, id, (h, m) => insertAfterOpen(h, m, inner));
  for (const [id, v] of Object.entries(p.t)) html = fillById(html, id, (h, m) => insertAfterOpen(h, m, escT(v)));
  for (const [id, attrs] of Object.entries(p.a)) html = fillById(html, id, (h, m) => {
    let open = m[0];
    for (const [k, v] of Object.entries(attrs)) {
      open = open.replace(new RegExp(`\\s${k}(="[^"]*")?(?=[\\s>/])`), '');
      if (v === true) open = open.replace(/>$/, ` ${k}>`); else if (v !== false) open = open.replace(/>$/, ` ${k}="${escA(v)}">`);
    }
    return h.slice(0, m.index) + open + h.slice(m.index + m[0].length);
  });
  html = html.replace('data-theme="light"', `data-theme="${theme(C)}"`);
  if ((C.intro || {}).enabled === false) html = html.replace('<body class="locked">', '<body>');
  html = html.split('<div data-socials></div>').join(`<div data-socials>${p.h.__socials || ''}</div>`);
  html = html.replace(/(<a [^>]*id="cta2"[^>]*>[\s\S]*?<span>)(<\/span>)/, `$1${escT(p.h.__cta2)}$2`);
  return html;
}

/* ---------- one page per project ---------- */
const allProjects = C => ((C.portfolio || {}).sections || []).flatMap(s => (s.items || []).filter(i => i.src && i.slug).map(it => ({ it, s })));
function projectSeo(C, it, s) {
  const who = (C.profile || {}).name || siteName(C), name = [it.title, it.subtitle].filter(Boolean).join(' — ') || s.title;
  return { name, title: it.seoTitle || `${name} | ${s.title} by ${who}`,
    desc: it.seoDescription || clip(it.details, 155) || clip(`${name}: ${s.title} project by ${who}, ${(C.profile || {}).role || ''}.`, 155), alt: it.alt || `${name} | ${s.title} by ${who}` };
}
async function renderProject(C, slug, req) {
  const list = allProjects(C), at = list.findIndex(x => x.it.slug === slug); if (at < 0) return null;
  const { it, s } = list[at], base = siteUrl(C, req), url = projectUrl(base, it), P = C.profile || {}, B = C.brand || {}, E = core.E;
  const { name, title, desc, alt } = projectSeo(C, it, s);
  const local = v => core.driveId(v) ? core.M(v, 1600) : /^https?:\/\//i.test(v) ? core.U(v) : '/' + String(v || '').replace(/^\.?\//, '');
  const cover = core.cover(it);
  const share = abs(base, it.ogImage || cover || (C.seo || {}).ogImage || 'og-image.jpg'), gid = core.driveId(it.src), yid = core.ytId(it.src), out = core.U(it.link) || (yid ? core.U(it.src) : '');
  const person = { '@type': 'Person', '@id': base + '/#person', name: P.name, url: base + '/' };
  const when = it.updatedAt ? new Date(it.updatedAt).toISOString() : undefined;
  const work = it.type === 'video'
    ? { '@type': 'VideoObject', name, description: desc, thumbnailUrl: share, uploadDate: when, ...(yid ? { embedUrl: `https://www.youtube.com/embed/${yid}` } : gid ? { embedUrl: `https://drive.google.com/file/d/${gid}/preview` } : { contentUrl: abs(base, it.src) }) }
    : { '@type': 'ImageObject', name, description: desc, contentUrl: abs(base, it.src), creditText: P.name, copyrightNotice: P.name };
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@graph': [
    { '@type': 'CreativeWork', '@id': url + '#work', name, description: desc, url, image: share, genre: s.title, keywords: [it.keyword, it.tag].filter(Boolean).join(', ') || undefined, dateModified: when, creator: person, associatedMedia: { ...work, creator: person } },
    { '@type': 'BreadcrumbList', itemListElement: [['Home', base + '/'], [s.title, `${base}/#${s.id}`], [name, url]].map(([n, item], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item })) },
  ] }).replace(/</g, '\\u003c');
  const head = [...common(C, title, desc, url, it.noindex), `<meta property="og:type" content="article">`, `<meta property="og:site_name" content="${escA(siteName(C))}">`, `<meta property="og:title" content="${escA(title)}">`, `<meta property="og:description" content="${escA(desc)}">`,
    `<meta property="og:url" content="${escA(url)}">`, `<meta property="og:image" content="${escA(share)}">`, `<meta property="og:image:alt" content="${escA(alt)}">`, `<meta name="twitter:card" content="summary_large_image">`, `<script type="application/ld+json">${ld}</script>`].join('\n');
  const ratio = { vertical: '9/16', horizontal: '16/9', square: '1/1' }[it.shape] || '16/9';
  const media = it.type !== 'video' ? `<img src="${E(local(it.src))}" alt="${E(alt)}" fetchpriority="high">`
    : yid ? `<iframe src="https://www.youtube-nocookie.com/embed/${E(yid)}" title="${E(name)}" allow="encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen style="aspect-ratio:${ratio}" class="${E(it.shape)}"></iframe>`
    : gid ? `<iframe src="https://drive.google.com/file/d/${E(gid)}/preview" title="${E(name)}" allow="autoplay; fullscreen" allowfullscreen style="aspect-ratio:${ratio}" class="${E(it.shape)}"></iframe>`
    : `<video src="${E(local(it.src))}"${cover ? ` poster="${E(local(cover))}"` : ''} controls playsinline preload="metadata" aria-label="${E(alt)}"></video>`;
  const more = [...list.slice(at + 1), ...list.slice(0, at)].sort((a, b) => (b.s === s) - (a.s === s)).slice(0, 3).map(({ it: o, s: os }) => {
    const c = core.cover(o), n = projectSeo(C, o, os);
    return `<a href="/project/${encodeURIComponent(o.slug)}">${c ? `<img src="${E(local(c))}" alt="${E(n.alt)}" loading="lazy">` : ''}<b>${E(o.title || os.title)}</b><small>${E(o.subtitle || os.title)}</small></a>`; }).join('');
  const wa = String((C.contact || {}).whatsapp || '').replace(/\D/g, '');
  const fill = { head, theme: theme(C), brand: `${E(B.first)}<i>${E(B.mid)}</i>${E(B.last)}`, brandlabel: E(siteName(C)), section: E(s.title), sectionurl: '/#' + encodeURIComponent(s.id), title: E(it.title || name), watch: out ? `<p class="go"><a class="btn" href="${E(out)}" target="_blank" rel="noopener">${core.ytId(out) ? 'Watch on YouTube' : 'Open the project'}</a></p>` : '', subtitle: E(it.subtitle), media,
    tag: it.tag ? `<span class="tag">${E(it.tag)}</span>` : '', details: String(it.details || '').split(/\n\s*\n/).filter(x => x.trim()).map(x => `<p>${E(x.trim()).replace(/\n/g, '<br>')}</p>`).join(''),
    cta: wa ? `https://wa.me/${wa}?text=${encodeURIComponent(`Hi! I saw "${name}" on your website and I'd like to talk about a project.`)}` : '/#contact', ctalabel: E(B.cta || 'Start a project'),
    more: more ? `<section class="more"><h2>More work</h2><div>${more}</div></section>` : '', copyright: E((C.footer || {}).copyright) };
  return (await fsp.readFile(path.join(TPL, 'project.html'), 'utf8')).replace(/\{\{(\w+)\}\}/g, (_, k) => fill[k] ?? '');
}

function robotsTxt(C, req) {
  if ((C.seo || {}).hideFromGoogle) return `# Pages carry a "noindex" tag while the site is hidden\nUser-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n`;
  return `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${siteUrl(C, req)}/sitemap.xml\n`;
}
function sitemapXml(C, req) {
  const base = siteUrl(C, req), x = s => escT(s).replace(/"/g, '&quot;'), day = d => new Date(d || Date.now()).toISOString().slice(0, 10);
  const list = allProjects(C).filter(({ it }) => !it.noindex), H = C.hero || {};
  const img = src => src ? `<image:image><image:loc>${x(abs(base, src))}</image:loc></image:image>` : '';
  const video = H.video && H.poster ? `<video:video><video:thumbnail_loc>${x(abs(base, H.poster))}</video:thumbnail_loc><video:title>${x(((C.profile || {}).name || '') + ' Showreel')}</video:title><video:description>${x((C.seo || {}).description || 'Showreel')}</video:description><video:content_loc>${x(abs(base, H.video))}</video:content_loc></video:video>` : '';
  const newest = list.map(l => +new Date(l.it.updatedAt || 0)).reduce((a, b) => Math.max(a, b), 0);
  const urls = (C.seo || {}).hideFromGoogle ? [] : [`<url><loc>${x(base + '/')}</loc>${newest ? `<lastmod>${day(newest)}</lastmod>` : ''}${img((C.profile || {}).photo)}${video}</url>`,
    ...list.map(({ it }) => `<url><loc>${x(projectUrl(base, it))}</loc><lastmod>${day(it.updatedAt)}</lastmod>${img(core.cover(it))}</url>`)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">\n${urls.join('\n')}\n</urlset>\n`;
}
module.exports = { renderHome, renderProject, robotsTxt, sitemapXml };
