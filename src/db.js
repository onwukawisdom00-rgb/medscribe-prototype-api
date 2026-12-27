// A single SQLite file. Node 22 has SQLite built in, so there is nothing to install.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');

if (config.dbFile !== ':memory:') fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });
const db = new DatabaseSync(config.dbFile);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS patients (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  age INTEGER,
  sex TEXT,
  ward TEXT,
  bed TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS patients_user_idx ON patients (user_id);
CREATE TABLE IF NOT EXISTS visits (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  recording_id TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'groq',          -- 'groq' or 'sample'
  status TEXT NOT NULL DEFAULT 'transcribed',   -- transcribed -> draft -> approved
  transcript TEXT NOT NULL,
  normalized TEXT NOT NULL,
  replaced TEXT NOT NULL DEFAULT '[]',          -- JSON: what was heard and how it was understood
  soap TEXT,                                    -- JSON: subjective, objective, assessment, plan
  flags TEXT NOT NULL DEFAULT '[]',
  sample_index INTEGER,
  created_at TEXT NOT NULL,
  approved_at TEXT,
  UNIQUE (user_id, recording_id)
);
CREATE INDEX IF NOT EXISTS visits_patient_idx ON visits (patient_id, created_at);
CREATE TABLE IF NOT EXISTS glossary (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  local_term TEXT NOT NULL,
  clinical_equivalent TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  confidence TEXT NOT NULL DEFAULT 'high',
  UNIQUE (user_id, local_term COLLATE NOCASE)
);
`);

module.exports = db;
