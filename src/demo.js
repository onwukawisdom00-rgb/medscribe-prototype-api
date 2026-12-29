// The demo doctor (fake). Used by `npm run seed` and, on a free host, at every start,
// because a free host forgets its files whenever it restarts.
const crypto = require('crypto');
const db = require('./db');
const auth = require('./auth');
const { seedNewDoctor } = require('./seed');

const EMAIL = 'demo@example.com';
const PASSWORD = 'Demo-Pass-2027';

async function ensureDemoDoctor() {
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(EMAIL)) return false;
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, EMAIL, 'Dr Demo', await auth.hashPassword(PASSWORD), new Date().toISOString());
  seedNewDoctor(id);
  return true;
}

module.exports = { ensureDemoDoctor, EMAIL, PASSWORD };
