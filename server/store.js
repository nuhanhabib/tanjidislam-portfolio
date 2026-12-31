/* Website content: read from MySQL, saved to MySQL. The rest of the site sees one "content" object. */
'use strict';
const fs = require('fs').promises;
const path = require('path');
const db = require('./db.js');
const { Setting, Section, Project, OldSlug, Revision, sequelize } = db;
const SEED = path.join(__dirname, '..', 'data', 'content.json');
const KEEP = 40;
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });

const SECTION_FIELDS = ['id', '_id', 'title', 'visible', 'items'];
const TEXTS = { src: 4000, poster: 4000, title: 255, subtitle: 255, tag: 120, shape: 20, size: 20, details: 15000, alt: 255, seoTitle: 255, seoDescription: 500, keyword: 120, ogImage: 4000, link: 4000 };
const LABELS = { src: 'image or video link', seoTitle: 'SEO title', seoDescription: 'SEO description', ogImage: 'share image', keyword: 'focus keyword', alt: 'image description' };
const slugify = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\p{M}]+/gu, '-').replace(/^-+|-+$/g, '').normalize('NFC').slice(0, 120).replace(/-+$/, '');

function cleanItem(it) {
  const o = { type: it.type === 'video' ? 'video' : 'image', published: it.published !== false, noindex: !!it.noindex };
  for (const [k, max] of Object.entries(TEXTS)) {
    o[k] = String(it[k] ?? '').trim();
    if (o[k].length > max) throw bad(`"${String(it.title || 'A project').slice(0, 40)}": the ${LABELS[k] || k} is too long (limit ${max} characters).`);
  }
  o.shape ||= 'auto'; o.size ||= 'normal';
  return o;
}
/* every project gets its own web address; an address already in use gets -2, -3… */
function giveSlugs(sections) {
  const all = sections.flatMap(s => s.items || []), taken = new Set();
  const claim = (it, base) => { let s = base, n = 1; while (taken.has(s)) s = `${base}-${++n}`; taken.add(s); it.slug = s; };
  const wanted = all.filter(i => slugify(i.slug)); // chosen addresses first, so new projects never push them aside
  wanted.forEach(i => claim(i, slugify(i.slug)));
  all.filter(i => !wanted.includes(i)).forEach(i => claim(i, slugify([i.title, i.subtitle].filter(Boolean).join(' ')) || 'project'));
}
function check(C) {
  if (!C || typeof C !== 'object' || Array.isArray(C) || !C.profile || !C.portfolio || !Array.isArray(C.portfolio.sections)) throw bad('This does not look like the site content.');
  for (const s of C.portfolio.sections) if (!s || typeof s !== 'object' || (s.items != null && !Array.isArray(s.items))) throw bad('A portfolio section is damaged.');
}

async function readDb(transaction) {
  const [settings, sections, projects] = await Promise.all([
    Setting.findAll({ transaction }), Section.findAll({ order: [['position', 'ASC'], ['id', 'ASC']], transaction }), Project.findAll({ order: [['position', 'ASC'], ['id', 'ASC']], transaction })]);
  const C = {}; let rev = '0';
  for (const s of settings) if (s.key === '_rev') rev = String(s.value); else if (!s.key.startsWith('_')) C[s.key] = s.value;
  C.portfolio = { ...(C.portfolio || {}), sections: sections.map(s => ({ ...s.options, id: s.key, _id: s.id, title: s.title, visible: !!s.visible,
    items: projects.filter(p => p.sectionId === s.id).map(p => { const o = { id: p.id, type: p.type, published: !!p.published, noindex: !!p.noindex, slug: p.slug || '', updatedAt: p.updatedAt }; for (const k of Object.keys(TEXTS)) o[k] = p[k] ?? ''; return o; }) })) };
  return { C, rev };
}

async function writeDb(C, transaction) {
  const { portfolio: { sections, ...heading }, ...rest } = C;
  const blocks = { ...rest, portfolio: heading };
  for (const [key, value] of Object.entries(blocks)) if (!key.startsWith('_') && key.length <= 60) await Setting.upsert({ key, value }, { transaction });

  giveSlugs(sections);
  const oldS = new Map((await Section.findAll({ transaction })).map(s => [s.id, s]));
  const oldP = new Map((await Project.findAll({ transaction })).map(p => [p.id, p]));
  const rows = [], usedS = new Set(), usedP = new Set();
  for (const [i, s] of sections.entries()) {
    const title = String(s.title || ''), key = String(s.id || slugify(title) || 'section');
    if (title.length > 255 || key.length > 120) throw bad('A section name is too long.');
    const options = Object.fromEntries(Object.entries(s).filter(([k]) => !SECTION_FIELDS.includes(k)));
    const v = { key, position: i, title, visible: s.visible !== false, options };
    let row = !usedS.has(s._id) && oldS.get(s._id);
    if (row) await row.update(v, { transaction }); else row = await Section.create(v, { transaction });
    usedS.add(row.id);
    (s.items || []).forEach((it, position) => {
      const known = !usedP.has(it.id) && oldP.get(it.id); if (known) usedP.add(known.id); // a copied project carries the same id: the copy becomes a new one
      rows.push({ known, v: { ...cleanItem(it), slug: it.slug, position, sectionId: row.id } });
    });
  }
  const gone = [...oldP.keys()].filter(id => !usedP.has(id)); if (gone.length) await Project.destroy({ where: { id: gone }, transaction });
  // free addresses that change hands before giving them out; remember the old ones so old links still work
  const moved = rows.filter(r => r.known && r.known.slug && r.known.slug !== r.v.slug);
  if (moved.length) {
    for (const r of moved) await OldSlug.upsert({ slug: r.known.slug, projectId: r.known.id }, { transaction });
    await Project.update({ slug: null }, { where: { id: moved.map(r => r.known.id) }, silent: true, transaction });
  }
  for (const { known, v } of rows) {
    if (!known) { await Project.create(v, { transaction }); continue; }
    const real = Object.entries(v).some(([k, x]) => !['position', 'sectionId', 'slug'].includes(k) && (known[k] ?? '') !== x) || moved.some(r => r.known === known);
    known.set(v); if (moved.some(r => r.known === known)) known.changed('slug', true);
    if (known.changed()) await known.save({ transaction, silent: !real }); // reordering alone does not count as an update for Google
  }
  const goneS = [...oldS.keys()].filter(id => !usedS.has(id)); if (goneS.length) await Section.destroy({ where: { id: goneS }, transaction });
  const live = rows.map(r => r.v.slug); if (live.length) await OldSlug.destroy({ where: { slug: live }, transaction });
}

async function importSeed() {
  const C = JSON.parse(await fs.readFile(SEED, 'utf8')); check(C);
  await sequelize.transaction(async transaction => { await writeDb(C, transaction); await Setting.bulkCreate([{ key: '_rev', value: 1 }, { key: '_schema', value: SCHEMA }], { transaction }); });
}
/* Websites that are already running get new features added to their own content, once. Nothing the owner wrote is replaced. */
const SCHEMA = 5;
async function upgrade() {
  const now = await Setting.findByPk('_schema'); if (now && now.value >= SCHEMA) return;
  const seed = JSON.parse(await fs.readFile(SEED, 'utf8'));
  await sequelize.transaction(async transaction => {
    const rev = await Setting.findByPk('_rev', { transaction, lock: transaction.LOCK.UPDATE });
    const { C } = await readDb(transaction);
    await Revision.create({ content: JSON.stringify(C) }, { transaction });
    const put = (key, value) => Setting.upsert({ key, value }, { transaction });
    if (!now || now.value < 2) {
      const clients = C.clients || {}, logos = clients.logos || [], quotes = (clients.quotes || []).filter(q => q.quote);
      if (!C.reviews) await put('reviews', { ...seed.reviews, items: [
        ...quotes.map(q => ({ name: q.role || q.name || '', logo: '', work: '', quote: q.quote, person: q.name || '', role: q.role || '', photo: q.photo || '', rating: '', visible: true })), ...seed.reviews.items] });
      const { quotes: _, ...rest } = clients;
      await put('clients', { ...rest, logos: logos.map(l => l.name === 'Infusions Tech' && !l.logo ? { ...l, logo: 'logos/infusions.png' } : l) });
      const socials = Array.isArray(C.socials) ? [...C.socials] : [];
      if (!socials.some(s => s.network === 'threads')) { const i = socials.findIndex(s => s.network === 'instagram'); socials.splice(i < 0 ? socials.length : i + 1, 0, { network: 'threads', url: '' }); await put('socials', socials); }
    }
    if (!now || now.value < 3) {
    // 3: numbers in About, "Show more" tile in every portfolio section, no budget question
    if (!(C.about || {}).stats) await put('about', { ...C.about, stats: seed.about.stats });
    if (C.contact && C.contact.budgets) { const { budgets: _, ...contact } = C.contact; await put('contact', contact); }
    const youtube = ((C.socials || []).find(s => s.network === 'youtube') || {}).url || '';
    for (const row of await Section.findAll({ transaction })) {
      const o = { ...row.options }; if (!o.moreUrl) o.moreUrl = youtube;
      if (['reels', 'bento', 'feature'].includes(o.layout)) o.morePos = ''; // had no effect in these layouts until now: the tile goes last
      delete o.moreLabel; await row.update({ options: o }, { transaction });
    }
    }
    // 4: every section shows four pieces, then "Show more"
    if (!now || now.value < 4) for (const row of await Section.findAll({ transaction })) await row.update({ options: { ...row.options, limit: '4', morePos: '' } }, { transaction });
    // 5: form emails through Web3Forms, "Buy me a coffee" (switched off)
    const contact = ((await Setting.findByPk('contact', { transaction })) || {}).value || {};
    if (!contact.web3key) await put('contact', { ...contact, web3key: seed.contact.web3key });
    if (!C.coffee) await put('coffee', seed.coffee);
    await put('_schema', SCHEMA);
    await rev.update({ value: +rev.value + 1 }, { transaction });
  });
}

/* ---------- used by the website and the admin ---------- */
let cache = null; // { at, C, savedAt }
const FRESH = 5000;
async function seedContent() {
  const [raw, st] = await Promise.all([fs.readFile(SEED, 'utf8'), fs.stat(SEED)]);
  const C = JSON.parse(raw); giveSlugs(C.portfolio.sections); C.portfolio.sections.forEach(s => (s.items || []).forEach(i => { i.updatedAt = st.mtime; }));
  return C;
}
/* content for visitors: never fails because the database is away. { C, degraded } */
async function forVisitors() {
  if (cache && Date.now() - cache.at < FRESH) return { C: cache.C, degraded: false };
  if (!db.configured) return { C: visible(await seedContent()), degraded: false };
  try {
    await db.ready(); const { C } = await readDb();
    cache = { at: Date.now(), C: visible(C) }; return { C: cache.C, degraded: false };
  } catch (e) {
    console.error('Database problem, showing the last known content:', db.explain(e));
    return { C: cache ? cache.C : visible(await seedContent()), degraded: true };
  }
}
/* hidden sections and drafts never leave the server */
function visible(C) {
  const reviews = C.reviews && { ...C.reviews, items: (C.reviews.items || []).filter(r => r.visible !== false) };
  // account numbers stay on the server while the donation box is off
  const coffee = C.coffee && C.coffee.enabled ? { ...C.coffee, methods: (C.coffee.methods || []).filter(m => m.value || m.url || m.qr) } : { enabled: false };
  return { ...C, coffee, ...(reviews ? { reviews } : {}), portfolio: { ...C.portfolio, sections: (C.portfolio.sections || []).filter(s => s.visible !== false).map(({ _id, ...s }) => ({ ...s, items: (s.items || []).filter(i => i.published !== false && i.src) })) } };
}
async function forAdmin() { await db.ready(); return readDb(); }

async function save(C, rev) {
  check(C); await db.ready();
  const out = await sequelize.transaction(async transaction => {
    const row = await Setting.findByPk('_rev', { transaction, lock: transaction.LOCK.UPDATE });
    if (rev != null && String(row.value) !== String(rev)) throw bad('The website was changed somewhere else in the meantime. Reload this page, then make your change again.', 409);
    const before = await readDb(transaction);
    await Revision.create({ content: JSON.stringify(before.C) }, { transaction });
    await writeDb(C, transaction);
    await row.update({ value: +row.value + 1 }, { transaction });
    const old = await Revision.findAll({ attributes: ['id'], order: [['id', 'DESC']], offset: KEEP, limit: 100, transaction });
    if (old.length) await Revision.destroy({ where: { id: old.map(r => r.id) }, transaction });
    return readDb(transaction);
  });
  cache = null; return out;
}
const revisions = async () => { await db.ready(); return Revision.findAll({ attributes: ['id', 'createdAt'], order: [['id', 'DESC']], limit: KEEP }); };
async function restore(id) { await db.ready(); const r = await Revision.findByPk(id); if (!r) throw bad('Backup not found.', 404); return save(JSON.parse(r.content), null); }
async function movedTo(slug) { if (!db.configured) return ''; await db.ready(); const o = await OldSlug.findByPk(slug, { include: Project }); return o && o.Project && o.Project.slug || ''; }

module.exports = { importSeed, upgrade, forVisitors, forAdmin, save, revisions, restore, movedTo, slugify };
