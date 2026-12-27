const crypto = require('crypto');
const express = require('express');
const db = require('../db');
const { HttpError } = require('../errors');
const { requireAuth } = require('../auth');
const { text } = require('../validate');

const router = express.Router();
router.use(requireAuth);

const CATEGORIES = new Set(['symptom', 'condition', 'shorthand', 'general']);

function fields(body) {
  const category = typeof body?.category === 'string' && body.category ? body.category : 'general';
  if (!CATEGORIES.has(category)) throw new HttpError(400, 'Unknown category.', 'invalid');
  return {
    local_term: text(body?.local_term, 'the Pidgin word or phrase', { max: 80 }),
    clinical_equivalent: text(body?.clinical_equivalent, 'the clinical meaning', { max: 120 }),
    category,
    confidence: body?.confidence === 'low' ? 'low' : 'high',
  };
}

router.get('/', (req, res) => {
  const terms = db.prepare('SELECT id, local_term, clinical_equivalent, category, confidence FROM glossary WHERE user_id = ? ORDER BY lower(local_term)').all(req.userId);
  res.json({ terms });
});

router.post('/', (req, res) => {
  const f = fields(req.body);
  if (db.prepare('SELECT 1 FROM glossary WHERE user_id = ? AND local_term = ? COLLATE NOCASE').get(req.userId, f.local_term)) {
    throw new HttpError(409, 'That word or phrase is already in the glossary. Edit it instead.', 'duplicate');
  }
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO glossary (id, user_id, local_term, clinical_equivalent, category, confidence) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, req.userId, f.local_term, f.clinical_equivalent, f.category, f.confidence);
  res.status(201).json({ term: { id, ...f } });
});

router.put('/:id', (req, res) => {
  const f = fields(req.body);
  const clash = db.prepare('SELECT id FROM glossary WHERE user_id = ? AND local_term = ? COLLATE NOCASE AND id != ?').get(req.userId, f.local_term, req.params.id);
  if (clash) throw new HttpError(409, 'Another entry already uses that word or phrase.', 'duplicate');
  const r = db.prepare('UPDATE glossary SET local_term = ?, clinical_equivalent = ?, category = ?, confidence = ? WHERE id = ? AND user_id = ?')
    .run(f.local_term, f.clinical_equivalent, f.category, f.confidence, req.params.id, req.userId);
  if (!r.changes) throw new HttpError(404, 'Entry not found.', 'not_found');
  res.json({ term: { id: req.params.id, ...f } });
});

router.delete('/:id', (req, res) => {
  const r = db.prepare('DELETE FROM glossary WHERE id = ? AND user_id = ?').run(req.params.id, req.userId);
  if (!r.changes) throw new HttpError(404, 'Entry not found.', 'not_found');
  res.status(204).end();
});

module.exports = router;
