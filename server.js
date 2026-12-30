#!/usr/bin/env node
/* Tanjid Islam portfolio.  Website: http://localhost:8000   Admin: http://localhost:8000/admin */
'use strict';
const http = require('http');
const handler = require('./server/app.js');
const db = require('./server/db.js');
const PORT = +process.env.PORT || 8000;

const server = http.createServer(handler);
server.requestTimeout = 0; // allow long video uploads
server.listen(PORT, async () => {
  console.log(`\n  Tanjid Islam portfolio is running\n  Website:  http://localhost:${PORT}\n  Admin:    http://localhost:${PORT}/admin`);
  if (!db.configured) console.log('  Database: not set up yet. Copy .env.example to .env, fill it in, then run: npm run setup');
  else await db.ready().then(() => console.log('  Database: connected'), e => console.log('  Database: cannot connect (' + db.explain(e) + ')'));
  console.log('  Stop with Ctrl+C\n');
});
