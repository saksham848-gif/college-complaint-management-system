require('dotenv').config();
const bcrypt = require('bcrypt');
const { loadConfig } = require('./src/config');
const { createDatabase } = require('./src/db');

async function seed() {
  const config = loadConfig();
  const db = createDatabase(config.database);
  const accounts = [
    { fullName: 'Campus Administrator', email: 'admin@college.local', password: 'Admin123!', role: 'admin' },
    { fullName: 'Campus Staff', email: 'staff@college.local', password: 'Staff123!', role: 'staff' }
  ];

  try {
    for (const account of accounts) {
      const passwordHash = await bcrypt.hash(account.password, 12);
      await db.query(
        `INSERT INTO users (full_name, email, password_hash, role)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), password_hash = VALUES(password_hash),
           role = VALUES(role), is_active = TRUE`,
        [account.fullName, account.email, passwordHash, account.role]
      );
      console.log(`Seeded ${account.role} account: ${account.email}`);
    }
  } finally {
    await db.close();
  }
}

seed().catch((error) => {
  console.error('Could not seed demo accounts:', error);
  process.exitCode = 1;
});
