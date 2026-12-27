// Makes one demo doctor so you can sign in straight away. Everything here is fake.
const crypto = require('crypto');
const db = require('../src/db');
const auth = require('../src/auth');
const { seedNewDoctor } = require('../src/seed');

const EMAIL = 'demo@example.com';
const PASSWORD = 'Demo-Pass-2027';

(async () => {
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(EMAIL)) {
    console.log(`The demo doctor already exists: ${EMAIL} / ${PASSWORD}`);
    return;
  }
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, EMAIL, 'Dr Demo', await auth.hashPassword(PASSWORD), new Date().toISOString());
  seedNewDoctor(id);
  console.log(`Created the demo doctor. Sign in with: ${EMAIL} / ${PASSWORD}`);
})();
