// The ward-round flow:
//   1. POST /patients/:id/recordings  audio (or typed text) -> transcript in clinical English
//   2. POST /visits/:id/soap          transcript -> SOAP draft
//   3. PUT  /visits/:id               doctor edits, then approves -> saved to the patient's history
// Step 1 is safe to repeat: the phone sends the same recording id again after a dropped
// connection and gets the same visit back. Audio is never stored on the server.
const crypto = require('crypto');
const express = require('express');
const db = require('../db');
const config = require('../config');
const { HttpError } = require('../errors');
const { requireAuth } = require('../auth');
const groq = require('../groq');
const glossary = require('../glossary');
const soapService = require('../soap');
const { deidentify } = require('../deid');
const { ROUNDS } = require('../sample');
const { sniff } = require('../audio');

const router = express.Router();
router.use(requireAuth);

// Real AI calls cost money: at most 20 a minute per doctor.
const calls = new Map();
function aiLimit(userId) {
  const now = Date.now();
  const recent = (calls.get(userId) || []).filter((t) => now - t < 60000);
  if (recent.length >= 20) throw new HttpError(429, 'Too many requests. Please wait a minute.', 'rate_limited');
  calls.set(userId, [...recent, now]);
}

const audioParser = express.raw({
  type: (req) => /^(audio|video)\//.test(req.headers['content-type'] || '') || req.headers['content-type'] === 'application/octet-stream',
  limit: config.maxAudioBytes,
});

const EXT = {
  'audio/webm': 'webm', 'video/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a',
  'audio/m4a': 'm4a', 'audio/aac': 'm4a', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav',
  'audio/x-wav': 'wav', 'audio/flac': 'flac', 'video/mp4': 'mp4', 'audio/3gpp': 'm4a',
};

const RECORDING_ID = /^[A-Za-z0-9_-]{8,64}$/;
const wantsSample = (req) => req.get('x-sample-mode') === '1';

function requireGroq() {
  if (!groq.isConfigured()) {
    throw new HttpError(503, 'The AI key is not set on this server. Turn on sample mode to demo, or add GROQ_API_KEY to the .env file.', 'ai_not_configured');
  }
}

/** Turns a Groq failure into an answer the phone can act on. */
function groqFailure(err) {
  if (!(err instanceof groq.GroqError)) return err;
  console.error(err.message);
  return err.retryable
    ? new HttpError(503, 'The AI service is busy or cannot be reached. Your recording is safe. Try again.', 'ai_unavailable', { retryable: true })
    : new HttpError(502, 'The AI service could not process this. Your recording is safe on your phone.', 'ai_failed', { retryable: false });
}

function serialize(v) {
  return {
    id: v.id,
    patient_id: v.patient_id,
    recording_id: v.recording_id,
    source: v.source,
    status: v.status,
    transcript: v.transcript,
    normalized: v.normalized,
    replaced: JSON.parse(v.replaced),
    soap: v.soap ? JSON.parse(v.soap) : null,
    flags: JSON.parse(v.flags),
    created_at: v.created_at,
    approved_at: v.approved_at,
  };
}

function loadVisit(id, userId) {
  const v = db.prepare('SELECT * FROM visits WHERE id = ? AND user_id = ?').get(id, userId);
  if (!v) throw new HttpError(404, 'Visit not found.', 'not_found');
  return v;
}

router.post('/patients/:pid/recordings', audioParser, async (req, res) => {
  const patient = db.prepare('SELECT id FROM patients WHERE id = ? AND user_id = ?').get(req.params.pid, req.userId);
  if (!patient) throw new HttpError(404, 'Patient not found.', 'not_found');

  const typed = req.is('application/json');
  const recordingId = typed ? req.body?.recording_id : req.get('x-recording-id');
  if (typeof recordingId !== 'string' || !RECORDING_ID.test(recordingId)) {
    throw new HttpError(400, 'A recording id is required.', 'invalid');
  }

  // Repeat of a request that already worked: give back the same visit.
  const existing = db.prepare('SELECT * FROM visits WHERE user_id = ? AND recording_id = ?').get(req.userId, recordingId);
  if (existing) {
    if (existing.patient_id !== patient.id) throw new HttpError(409, 'That recording belongs to another patient.', 'conflict');
    return res.status(200).json({ visit: serialize(existing), repeated: true });
  }

  let transcript;
  let source = 'groq';
  let sampleIndex = null;
  if (typed) {
    transcript = typeof req.body?.transcript === 'string' ? req.body.transcript.trim() : '';
    if (!transcript) throw new HttpError(400, 'Please type or paste what was said.', 'invalid');
    if (transcript.length > 20000) throw new HttpError(400, 'That text is too long.', 'invalid');
  } else if (wantsSample(req)) {
    const used = db.prepare("SELECT COUNT(*) AS n FROM visits WHERE user_id = ? AND source = 'sample'").get(req.userId).n;
    sampleIndex = used % ROUNDS.length;
    transcript = ROUNDS[sampleIndex].transcript;
    source = 'sample';
  } else {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new HttpError(400, 'No audio was received.', 'invalid');
    const mime = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const real = sniff(req.body);
    if (real === 'amr') {
      console.error('Unreadable audio: this recorder saves AMR, which Groq does not accept.');
      throw new HttpError(415, 'This phone recorder saves audio in a format the AI cannot read (AMR). In the recorder settings pick MP3, M4A or WAV, or type what was said.', 'unsupported_audio', { retryable: false });
    }
    // Trust the file's real format first, then what the phone said it was.
    const ext = (real === 'aac' ? 'm4a' : real) || EXT[mime] || (mime === 'application/octet-stream' ? 'webm' : null);
    if (!ext) throw new HttpError(415, 'This audio format is not supported. Use MP3, M4A or WAV, or type what was said.', 'unsupported_audio', { retryable: false });
    if (!real) console.error(`Audio format not recognised from its bytes; trying the label (${mime}).`);
    requireGroq();
    aiLimit(req.userId);
    try {
      transcript = await groq.transcribe(req.body, mime, `round.${ext}`);
    } catch (err) {
      throw groqFailure(err);
    }
    if (!transcript) throw new HttpError(422, 'No speech was heard in this recording. You can delete it and record again.', 'no_speech', { retryable: false });
  }

  const terms = db.prepare('SELECT local_term, clinical_equivalent, category, confidence FROM glossary WHERE user_id = ?').all(req.userId);
  const { text: normalized, replaced } = glossary.normalize(terms, transcript);
  const id = crypto.randomUUID();
  db.prepare(`INSERT INTO visits (id, user_id, patient_id, recording_id, source, status, transcript, normalized, replaced, sample_index, created_at)
              VALUES (?, ?, ?, ?, ?, 'transcribed', ?, ?, ?, ?, ?)`)
    .run(id, req.userId, patient.id, recordingId, source, transcript, normalized, JSON.stringify(replaced), sampleIndex, new Date().toISOString());
  res.status(201).json({ visit: serialize(loadVisit(id, req.userId)) });
});

router.get('/visits/:id', (req, res) => {
  res.json({ visit: serialize(loadVisit(req.params.id, req.userId)) });
});

router.post('/visits/:id/soap', async (req, res) => {
  const v = loadVisit(req.params.id, req.userId);
  if (v.status === 'approved') throw new HttpError(409, 'This note is already approved.', 'approved');
  if (v.soap && !req.body?.regenerate) return res.json({ visit: serialize(v) });

  let soap;
  let flags;
  if (v.source === 'sample') {
    const round = ROUNDS[v.sample_index ?? 0];
    soap = round.soap;
    flags = round.flags;
  } else {
    requireGroq();
    aiLimit(req.userId);
    try {
      // Names and numbers are removed before the text leaves this server.
      ({ soap, flags } = await soapService.generate(deidentify(v.normalized)));
    } catch (err) {
      throw groqFailure(err);
    }
  }
  db.prepare("UPDATE visits SET soap = ?, flags = ?, status = 'draft' WHERE id = ? AND user_id = ?")
    .run(JSON.stringify(soap), JSON.stringify(flags), v.id, req.userId);
  res.json({ visit: serialize(loadVisit(v.id, req.userId)) });
});

router.put('/visits/:id', (req, res) => {
  const v = loadVisit(req.params.id, req.userId);
  if (v.status === 'approved') throw new HttpError(409, 'This note is already approved and cannot be changed.', 'approved');
  if (!v.soap) throw new HttpError(409, 'Generate the note first.', 'no_note');
  const input = req.body?.soap || {};
  const soap = {};
  for (const key of ['subjective', 'objective', 'assessment', 'plan']) {
    if (typeof input[key] !== 'string' || input[key].length > 10000) throw new HttpError(400, `The ${key} section is not valid.`, 'invalid');
    soap[key] = soapService.toText(input[key]);
  }
  const approve = req.body?.approve === true;
  db.prepare('UPDATE visits SET soap = ?, status = ?, approved_at = ? WHERE id = ? AND user_id = ?')
    .run(JSON.stringify(soap), approve ? 'approved' : 'draft', approve ? new Date().toISOString() : null, v.id, req.userId);
  res.json({ visit: serialize(loadVisit(v.id, req.userId)) });
});

router.delete('/visits/:id', (req, res) => {
  const v = loadVisit(req.params.id, req.userId);
  if (v.status === 'approved') throw new HttpError(409, 'An approved note stays in the history.', 'approved');
  db.prepare('DELETE FROM visits WHERE id = ? AND user_id = ?').run(v.id, req.userId);
  res.status(204).end();
});

module.exports = router;
