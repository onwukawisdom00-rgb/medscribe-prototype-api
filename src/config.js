// All settings come from the environment (a .env file on your own computer).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Node 22 can read a .env file by itself. A missing file is fine.
try { process.loadEnvFile(path.join(__dirname, '..', '.env')); } catch { /* no .env: use defaults */ }

const root = path.join(__dirname, '..');
const dataDir = path.resolve(root, process.env.DATA_DIR || 'data');
const isTest = process.env.NODE_ENV === 'test';

function sessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (isTest) return 'test-secret-test-secret-test-secret';
  // First start: make a random secret and keep it next to the database (never committed).
  const file = path.join(dataDir, 'session-secret');
  fs.mkdirSync(dataDir, { recursive: true });
  try { return fs.readFileSync(file, 'utf8').trim(); } catch { /* make one below */ }
  const secret = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

module.exports = {
  isTest,
  port: Number(process.env.PORT || 3001),
  dbFile: process.env.DB_FILE || path.join(dataDir, 'prototype.db'),
  dataDir,
  sessionSecret: sessionSecret(),
  sessionDays: 7,
  webDist: process.env.WEB_DIST ? path.resolve(root, process.env.WEB_DIST) : '',
  maxAudioBytes: 25 * 1024 * 1024,
  groq: {
    apiKey: process.env.GROQ_API_KEY || '',
    baseUrl: process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1',
    sttModel: process.env.GROQ_STT_MODEL || 'whisper-large-v3',
    llmModel: process.env.GROQ_LLM_MODEL || 'openai/gpt-oss-120b',
    sttTimeoutMs: 120000,
    llmTimeoutMs: 60000,
  },
};
