const crypto = require('crypto');
const express = require('express');
const db = require('../db');
const { HttpError } = require('../errors');
const { requireAuth } = require('../auth');
const { text, optionalInt } = require('../validate');

const router = express.Router();
router.use(requireAuth);

const SEX = new Set(['male', 'female', 'other']);

router.get('/', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase().slice(0, 100) : '';
  const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const rows = db.prepare(`
    SELECT p.id, p.name, p.age, p.sex, p.ward, p.bed, p.created_at,
      (SELECT COUNT(*) FROM visits v WHERE v.patient_id = p.id) AS visit_count,
      (SELECT COUNT(*) FROM visits v WHERE v.patient_id = p.id AND v.status != 'approved') AS unfinished_count,
      (SELECT MAX(v.created_at) FROM visits v WHERE v.patient_id = p.id) AS last_visit_at
    FROM patients p
    WHERE p.user_id = ?1 AND (?2 = '' OR lower(p.name) LIKE ?3 ESCAPE '\\' OR lower(COALESCE(p.ward, '')) LIKE ?3 ESCAPE '\\')
    ORDER BY COALESCE(last_visit_at, p.created_at) DESC
  `).all(req.userId, q, like);
  res.json({ patients: rows });
});

router.post('/', (req, res) => {
  const sex = typeof req.body?.sex === 'string' && req.body.sex ? req.body.sex : null;
  if (sex && !SEX.has(sex)) throw new HttpError(400, 'Sex must be male, female or other.', 'invalid');
  const patient = {
    id: crypto.randomUUID(),
    name: text(req.body?.name, "the patient's name", { max: 100 }),
    age: optionalInt(req.body?.age, 'Age', 0, 120),
    sex,
    ward: text(req.body?.ward, 'ward', { max: 60, required: false }),
    bed: text(req.body?.bed, 'bed', { max: 20, required: false }),
    created_at: new Date().toISOString(),
  };
  db.prepare('INSERT INTO patients (id, user_id, name, age, sex, ward, bed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(patient.id, req.userId, patient.name, patient.age, patient.sex, patient.ward, patient.bed, patient.created_at);
  res.status(201).json({ patient });
});

router.get('/:id', (req, res) => {
  const patient = db.prepare('SELECT id, name, age, sex, ward, bed, created_at FROM patients WHERE id = ? AND user_id = ?').get(req.params.id, req.userId);
  if (!patient) throw new HttpError(404, 'Patient not found.', 'not_found');
  const visits = db.prepare(
    'SELECT id, status, source, created_at, approved_at, soap FROM visits WHERE patient_id = ? AND user_id = ? ORDER BY created_at DESC'
  ).all(patient.id, req.userId).map((v) => {
    const soap = v.soap ? JSON.parse(v.soap) : null;
    return { id: v.id, status: v.status, source: v.source, created_at: v.created_at, approved_at: v.approved_at, summary: soap ? soap.assessment : null };
  });
  res.json({ patient, visits });
});

module.exports = router;
