/* Contact form: every message is kept in MySQL (admin → Messages) and sent to the owner's inbox. */
'use strict';
const fs = require('fs');
const nodemailer = require('nodemailer');
const db = require('./db.js');
const env = process.env;
const SENDMAIL = env.SENDMAIL_PATH || ['/usr/sbin/sendmail', '/usr/lib/sendmail'].find(p => fs.existsSync(p));
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const line = (v, n) => String(v ?? '').replace(/[\r\n\t\0]+/g, ' ').trim().slice(0, n);
const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const isMail = v => /^[^\s@<>,;:"()]+@[^\s@<>,;:"()]+\.[^\s@<>,;:"()]+$/.test(v) && v.length <= 200;

/* ways to send, best first: a real mailbox from the settings, then the hosting's own mail program (cPanel has one) */
function ways() {
  const list = [], user = (env.MAIL_USER || '').trim(), pass = env.MAIL_PASSWORD || '';
  if (user && pass) {
    const gmail = /@(gmail|googlemail)\.com$/i.test(user), port = +env.MAIL_PORT || 465;
    list.push({ from: user, make: () => nodemailer.createTransport({ host: env.MAIL_HOST || (gmail ? 'smtp.gmail.com' : 'mail.' + user.split('@')[1]), port, secure: port === 465, requireTLS: port !== 465,
      auth: { user, pass: gmail ? pass.replace(/\s+/g, '') : pass }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 }) });
  }
  if (SENDMAIL) list.push({ from: '', make: () => nodemailer.createTransport({ sendmail: true, path: SENDMAIL, newline: 'unix' }) });
  return list;
}
const ready = () => ways().length > 0;
function why(e) {
  if (e.code === 'EAUTH') return 'the mailbox did not accept MAIL_USER / MAIL_PASSWORD (Gmail needs an "app password")';
  if (['ETIMEDOUT', 'ESOCKET', 'ECONNECTION', 'EDNS', 'ECONNREFUSED'].includes(e.code)) return 'the mail server could not be reached';
  return line(e.message, 200) || 'unknown problem';
}
async function deliver(C, mail) {
  const to = String((C.contact || {}).email || '').trim(); if (!isMail(to)) throw new Error('There is no valid email address under Contact.');
  const list = ways(); if (!list.length) throw new Error('Sending email is not set up yet: add MAIL_USER and MAIL_PASSWORD.');
  let host = 'localhost.localdomain'; try { host = new URL((C.seo || {}).siteUrl).hostname.replace(/^www\./, ''); } catch {}
  let last; for (const w of list) {
    try { await w.make().sendMail({ to, from: { name: line((C.seo || {}).siteName || 'Website', 60) + ' website', address: w.from || `website@${host}` }, ...mail }); return; }
    catch (e) { last = e; console.error('Email problem:', e.message); }
  }
  throw new Error('The email was not sent: ' + why(last) + '.');
}

const seen = new Map(); let hour = { at: 0, n: 0 };
function limit(req) { // the last forwarded address is the one our own host wrote, so it cannot be faked
  const ip = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress || 'x', now = Date.now();
  const f = (seen.get(ip) || []).filter(t => now - t < 10 * 60000);
  if (now - hour.at > 3600000) hour = { at: now, n: 0 };
  if (f.length >= 4 || hour.n >= 60) throw fail(429, 'Too many messages at once. Please try again in a few minutes.');
  f.push(now); hour.n++; if (seen.size > 5000) seen.clear(); seen.set(ip, f);
}

async function receive(req, b, C) {
  if (!/^application\/json/i.test(req.headers['content-type'] || '')) throw fail(415, 'Please use the form on the website.');
  if (b.website) return { ok: true }; // hidden field: only spam robots fill it in
  const m = { name: line(b.name, 120), email: line(b.email, 200), needs: (Array.isArray(b.needs) ? b.needs : []).slice(0, 12).map(x => line(x, 60)).filter(Boolean).join(', '), message: String(b.message ?? '').replace(/\0/g, '').trim().slice(0, 5000) };
  if (m.name.length < 2 || !isMail(m.email)) throw fail(400, 'Please add your name and a valid email address.');
  limit(req);
  let row = null; if (db.configured) try { await db.ready(); row = await db.Message.create(m); } catch (e) { console.error('Message not saved:', db.explain(e)); }
  // the visitor's browser already delivered it through Web3Forms
  if (b.delivered === true && row) { await row.update({ emailed: true }).catch(() => {}); return { ok: true }; }
  let problem = ''; try {
    await deliver(C, { replyTo: { name: m.name, address: m.email }, subject: `New project message from ${m.name}`,
      text: `Name: ${m.name}\nEmail: ${m.email}\nNeeds: ${m.needs || '-'}\n\n${m.message || '(no message)'}\n\nPress Reply to answer ${m.name}.`,
      html: `<div style="font:16px/1.55 Arial,sans-serif;color:#140707;max-width:600px"><h2 style="margin:0 0 14px;font-size:21px">New project message</h2><p style="margin:0 0 4px"><b>Name:</b> ${esc(m.name)}</p><p style="margin:0 0 4px"><b>Email:</b> <a href="mailto:${esc(m.email)}">${esc(m.email)}</a></p><p style="margin:0 0 16px"><b>Needs:</b> ${esc(m.needs || '-')}</p><div style="border-left:4px solid #9B1F1C;padding:4px 0 4px 14px;white-space:pre-wrap">${esc(m.message || '(no message)')}</div><p style="margin:20px 0 0;color:#5F4B48;font-size:14px">Press Reply to answer ${esc(m.name)}.</p></div>` });
  } catch (e) { problem = e.message; }
  if (row) await row.update({ emailed: !problem, problem: problem.slice(0, 300) }).catch(() => {});
  if (problem && !row) throw fail(502, 'Your message could not be sent.');
  return { ok: true };
}
const test = C => deliver(C, { subject: 'Test from your website', text: 'It works. Messages from your contact form will arrive here.' });
module.exports = { receive, test, ready };
