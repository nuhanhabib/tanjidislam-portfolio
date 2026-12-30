/* npm run setup — creates the MySQL database (if your user may do that), the tables, and fills them from data/content.json the first time. */
'use strict';
const db = require('../server/db.js');
(async () => {
  if (!db.configured) { console.error('No database settings found. Copy .env.example to .env and fill it in first.'); process.exit(1); }
  try { await db.createDatabase(); } catch (e) { console.log('Could not create the database itself (' + db.explain(e) + '). Trying to use it as it is…'); }
  await db.ready();
  const [sections, projects] = await Promise.all([db.Section.count(), db.Project.count()]);
  console.log(`Database ready: ${sections} portfolio sections, ${projects} projects.`);
  await db.sequelize.close();
})().catch(e => { console.error('Setup failed: ' + db.explain(e)); process.exit(1); });
