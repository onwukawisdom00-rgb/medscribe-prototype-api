const fs = require('fs');
const path = require('path');
const express = require('express');
const config = require('./config');
const groq = require('./groq');
const { HttpError } = require('./errors');

const app = express();
app.disable('x-powered-by');
// Behind a host's proxy (TRUST_PROXY=1) the real visitor address is in a header.
app.set('trust proxy', process.env.TRUST_PROXY ? 1 : false);

app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'no-referrer');
  // The website and this server may be on different addresses (two terminals).
  // Sign-in uses a header token, not cookies, so allowing any origin is safe here.
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Recording-Id, X-Sample-Mode');
  res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.set('Access-Control-Max-Age', '600');
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});
app.use(express.json({ limit: '200kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, ai_configured: groq.isConfigured() });
});
app.use('/api/auth', require('./routes/auth'));
app.use('/api/patients', require('./routes/patients'));
app.use('/api/glossary', require('./routes/glossary'));
app.use('/api', require('./routes/visits'));
app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found.', 'not_found')));

// Optionally serve the built website from here too: one address for the phone.
if (config.webDist && fs.existsSync(path.join(config.webDist, 'index.html'))) {
  app.use(express.static(config.webDist));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(config.webDist, 'index.html')));
}

// Last stop for every error. It never prints the request: no emails, no transcripts.
app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code, ...err.extra });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That upload is too large.', code: 'too_large' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request was not valid.', code: 'invalid' });
  console.error('Unexpected error:', err.name, err.message);
  res.status(500).json({ error: 'Something went wrong on the server.', code: 'server_error' });
});

module.exports = app;
