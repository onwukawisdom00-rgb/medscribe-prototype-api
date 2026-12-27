// What a new doctor starts with: a copy of the Pidgin glossary (editable) and three made-up patients.
const crypto = require('crypto');
const db = require('./db');
const terms = require('../data/glossary.seed.json');

const DEMO_PATIENTS = [
  { name: 'Chika Demo', age: 40, sex: 'male', ward: 'Male Medical', bed: '4' },
  { name: 'Amina Demo', age: 3, sex: 'female', ward: 'Children', bed: '2' },
  { name: 'Tunde Demo', age: 62, sex: 'male', ward: 'Male Medical', bed: '9' },
];

function seedNewDoctor(userId) {
  const now = new Date().toISOString();
  const addTerm = db.prepare(
    'INSERT OR IGNORE INTO glossary (id, user_id, local_term, clinical_equivalent, category, confidence) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const addPatient = db.prepare(
    'INSERT INTO patients (id, user_id, name, age, sex, ward, bed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  db.exec('BEGIN');
  try {
    for (const t of terms) addTerm.run(crypto.randomUUID(), userId, t.local_term, t.clinical_equivalent, t.category || 'general', t.confidence || 'high');
    for (const p of DEMO_PATIENTS) addPatient.run(crypto.randomUUID(), userId, p.name, p.age, p.sex, p.ward, p.bed, now);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

module.exports = { seedNewDoctor };
