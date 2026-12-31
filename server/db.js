/* MySQL through Sequelize: connection, tables, first-time import. */
'use strict';
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { Sequelize, DataTypes: T } = require('sequelize');
const mysql2 = require('mysql2'); // named here so hosts like Vercel include it

const env = process.env;
function settings() {
  if (env.DATABASE_URL) {
    const u = new URL(env.DATABASE_URL);
    const ssl = /^(true|1|require|required)$/i.test(env.DB_SSL || '') || /ssl-?mode=(require|verify)/i.test(u.search) || /[?&]ssl=/.test(u.search) && !/ssl=(false|0)/.test(u.search);
    return { host: u.hostname, port: +u.port || 3306, database: decodeURIComponent(u.pathname.slice(1)), user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), ssl };
  }
  if (env.DB_HOST && env.DB_NAME) return { host: env.DB_HOST, port: +env.DB_PORT || 3306, database: env.DB_NAME, user: env.DB_USER || 'root', password: env.DB_PASSWORD || '', ssl: /^(true|1)$/i.test(env.DB_SSL || '') };
  return null;
}
const S = settings();
const configured = !!S;
// MySQL 8's default login needs its key fetched without SSL. Fine on this same computer; anywhere else use DB_SSL=true.
const LOCAL = S && !S.ssl && /^(localhost|127\.0\.0\.1|::1)$/i.test(S.host) ? { allowPublicKeyRetrieval: true } : {};
// online databases with their own certificate authority: paste the CA certificate into DB_SSL_CA
const sslOptions = () => ({ minVersion: 'TLSv1.2', rejectUnauthorized: true, ...(env.DB_SSL_CA ? { ca: env.DB_SSL_CA.replace(/\\n/g, '\n') } : {}) });

const sequelize = new Sequelize(S ? S.database : 'none', S ? S.user : '', S ? S.password : '', {
  host: S ? S.host : 'localhost', port: S ? S.port : 3306, dialect: 'mysql', dialectModule: mysql2, logging: false,
  pool: { max: env.VERCEL ? 2 : 8, min: 0, idle: 10000, acquire: 20000 },
  dialectOptions: { connectTimeout: 10000, ...LOCAL, ...(S && S.ssl ? { ssl: sslOptions() } : {}) },
  define: { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' },
});

// JSON is kept as text, so it works the same on MySQL and MariaDB (XAMPP)
const json = (name, empty) => ({ type: T.TEXT('long'), get() { const v = this.getDataValue(name); if (v == null) return empty; try { return JSON.parse(v); } catch { return empty; } }, set(v) { this.setDataValue(name, JSON.stringify(v ?? empty)); } });

const Admin = sequelize.define('Admin', { salt: T.STRING(64), hash: T.STRING(200), secret: { type: T.STRING(128), allowNull: false } }, { tableName: 'admins' });
const Setting = sequelize.define('Setting', { key: { type: T.STRING(60), primaryKey: true }, value: json('value', null) }, { tableName: 'settings' });
const Section = sequelize.define('Section', {
  key: { type: T.STRING(120), allowNull: false }, position: { type: T.INTEGER, defaultValue: 0 }, title: { type: T.STRING(255), defaultValue: '' },
  visible: { type: T.BOOLEAN, defaultValue: true }, options: json('options', {}),
}, { tableName: 'sections' });
const Project = sequelize.define('Project', {
  position: { type: T.INTEGER, defaultValue: 0 }, type: { type: T.STRING(10), defaultValue: 'image' }, src: T.TEXT, poster: T.TEXT,
  title: { type: T.STRING(255), defaultValue: '' }, subtitle: { type: T.STRING(255), defaultValue: '' }, tag: { type: T.STRING(120), defaultValue: '' },
  shape: { type: T.STRING(20), defaultValue: 'auto' }, size: { type: T.STRING(20), defaultValue: 'normal' }, published: { type: T.BOOLEAN, defaultValue: true },
  details: T.TEXT, slug: { type: T.STRING(160), unique: 'project_slug' }, alt: { type: T.STRING(255), defaultValue: '' },
  seoTitle: { type: T.STRING(255), defaultValue: '' }, seoDescription: { type: T.STRING(500), defaultValue: '' }, keyword: { type: T.STRING(120), defaultValue: '' },
  ogImage: T.TEXT, link: T.TEXT, noindex: { type: T.BOOLEAN, defaultValue: false },
}, { tableName: 'projects' });
const OldSlug = sequelize.define('OldSlug', { slug: { type: T.STRING(160), primaryKey: true } }, { tableName: 'old_slugs', updatedAt: false });
const Upload = sequelize.define('Upload', { name: { type: T.STRING(190), unique: 'upload_name' }, mime: T.STRING(80), bytes: T.INTEGER, data: T.BLOB('long') }, { tableName: 'uploads', updatedAt: false });
const Message = sequelize.define('Message', { name: T.STRING(120), email: T.STRING(200), needs: T.STRING(800), message: T.TEXT, emailed: { type: T.BOOLEAN, defaultValue: false }, problem: { type: T.STRING(300), defaultValue: '' }, seen: { type: T.BOOLEAN, defaultValue: false } }, { tableName: 'messages', updatedAt: false });
const Revision = sequelize.define('Revision', { content: T.TEXT('long') }, { tableName: 'revisions', updatedAt: false });
Section.hasMany(Project, { foreignKey: { name: 'sectionId', allowNull: false }, onDelete: 'CASCADE' });
Project.belongsTo(Section, { foreignKey: 'sectionId' });
Project.hasMany(OldSlug, { foreignKey: { name: 'projectId', allowNull: false }, onDelete: 'CASCADE' });
OldSlug.belongsTo(Project, { foreignKey: 'projectId' });

let started = null;
function ready() {
  if (!configured) return Promise.reject(Object.assign(new Error('No database settings'), { code: 'NO_DB' }));
  return started ||= (async () => {
    // one server at a time creates the tables and the first import (several can start at once online)
    await sequelize.transaction(async transaction => {
      const [[got]] = await sequelize.query("SELECT GET_LOCK(CONCAT('ti_setup_', DATABASE()), 25) AS ok", { transaction });
      if (!got || +got.ok !== 1) throw new Error('Another copy of the website is setting up the database. Try again in a moment.');
      try {
        await sequelize.sync();
        // sync() makes new tables but not new columns in old ones
        const q = sequelize.getQueryInterface(); if (!(await q.describeTable('projects')).link) await q.addColumn('projects', 'link', { type: T.TEXT });
        if (!(await Setting.findByPk('_rev'))) await require('./store.js').importSeed();
        else await require('./store.js').upgrade();
      } finally { await sequelize.query("SELECT RELEASE_LOCK(CONCAT('ti_setup_', DATABASE()))", { transaction }); }
    });
  })().catch(e => { started = null; throw e; });
}
async function createDatabase() {
  const c = await mysql2.createConnection({ host: S.host, port: S.port, user: S.user, password: S.password, connectTimeout: 10000, ...LOCAL, ...(S.ssl ? { ssl: sslOptions() } : {}) }).promise();
  try { await c.query(`CREATE DATABASE IF NOT EXISTS \`${S.database.replace(/`/g, '``')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`); } finally { await c.end(); }
}
function explain(e) {
  const code = (e && (e.original && e.original.code || e.parent && e.parent.code || e.code)) || '';
  if (/caching_sha2_password.*public key/i.test((e && e.message) || '')) return 'this database needs a secure connection: set DB_SSL=true';
  return { NO_DB: 'no database settings', ECONNREFUSED: 'MySQL is not running at this address', ENOTFOUND: 'the database host name was not found', ETIMEDOUT: 'the database did not answer', ER_ACCESS_DENIED_ERROR: 'wrong database user or password', ER_DBACCESS_DENIED_ERROR: 'this user may not use this database', ER_BAD_DB_ERROR: 'the database does not exist yet, run: npm run setup' }[code] || (e && e.message) || 'unknown error';
}
module.exports = { sequelize, configured, ready, createDatabase, explain, Admin, Setting, Section, Project, OldSlug, Upload, Revision, Message };
