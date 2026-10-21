require('dotenv').config();
const { loadConfig } = require('./src/config');
const { createDatabase } = require('./src/db');
const { createApp } = require('./src/app');

const config = loadConfig();
const db = createDatabase(config.database);
const { app, sessionStore } = createApp({ config, db });
const server = app.listen(config.port, () => {
  console.log(`College Complaint Management System listening on http://localhost:${config.port}`);
});

async function shutdown() {
  server.close();
  sessionStore.close();
  await db.close();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
