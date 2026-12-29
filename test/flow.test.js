// Runs the real server against a pretend Groq, so no key and no internet are needed.
process.env.NODE_ENV = 'test';
process.env.DB_FILE = ':memory:';
process.env.GROQ_API_KEY = 'test-key';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const mock = { sttStatus: 200, sttText: '', chatBody: null, chatReply: null, sttCalls: 0, lastChat: null };
let groqServer;
let server;
let base;

before(async () => {
  groqServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (req.url === '/audio/transcriptions') {
        mock.sttCalls += 1;
        if (mock.sttStatus !== 200) { res.writeHead(mock.sttStatus).end('upstream trouble'); return; }
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ text: mock.sttText }));
      } else if (req.url === '/chat/completions') {
        mock.lastChat = JSON.parse(Buffer.concat(chunks).toString());
        res.writeHead(200, { 'Content-Type': 'application/json' })
          .end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(mock.chatReply) } }] }));
      } else res.writeHead(404).end();
    });
  });
  await new Promise((r) => groqServer.listen(0, '127.0.0.1', r));
  process.env.GROQ_BASE_URL = `http://127.0.0.1:${groqServer.address().port}`;
  const app = require('../src/app');
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); groqServer.close(); });

async function api(method, path, { token, body, headers = {}, raw } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}
async function signup(name, email) {
  const r = await api('POST', '/api/auth/signup', { body: { name, email, password: 'a-good-password' } });
  assert.equal(r.status, 201);
  return r.json.token;
}
const audio = (token, pid, recordingId, headers = {}) =>
  api('POST', `/api/patients/${pid}/recordings`, { token, raw: Buffer.from('fake-audio-bytes'), headers: { 'Content-Type': 'audio/webm', 'X-Recording-Id': recordingId, ...headers } });

let ada, bola, adaPatient;

test('sign up, sign in, wrong password, weak password', async () => {
  ada = await signup('Dr Ada', 'ada@example.com');
  bola = await signup('Dr Bola', 'bola@example.com');
  assert.equal((await api('POST', '/api/auth/signup', { body: { name: 'X', email: 'ADA@example.com', password: 'a-good-password' } })).status, 409);
  assert.equal((await api('POST', '/api/auth/signup', { body: { name: 'X', email: 'x@example.com', password: 'short' } })).status, 400);
  assert.equal((await api('POST', '/api/auth/login', { body: { email: 'ada@example.com', password: 'wrong-password' } })).status, 401);
  assert.equal((await api('POST', '/api/auth/login', { body: { email: 'nobody@example.com', password: 'wrong-password' } })).status, 401);
  const ok = await api('POST', '/api/auth/login', { body: { email: 'Ada@Example.com', password: 'a-good-password' } });
  assert.equal(ok.status, 200);
  assert.equal((await api('GET', '/api/auth/me', { token: ok.json.token })).json.user.email, 'ada@example.com');
  assert.equal((await api('GET', '/api/patients')).status, 401);
  assert.equal((await api('GET', '/api/patients', { token: 'garbage.token' })).status, 401);
});

test('a new doctor starts with demo patients and a glossary; each doctor sees only their own', async () => {
  const list = await api('GET', '/api/patients', { token: ada });
  assert.equal(list.json.patients.length, 3);
  assert.ok((await api('GET', '/api/glossary', { token: ada })).json.terms.length > 40);

  const made = await api('POST', '/api/patients', { token: ada, body: { name: 'Fake Patient', age: 33, sex: 'female', ward: 'Female Medical', bed: '7' } });
  assert.equal(made.status, 201);
  adaPatient = made.json.patient;
  assert.equal((await api('POST', '/api/patients', { token: ada, body: { name: '' } })).status, 400);
  assert.equal((await api('POST', '/api/patients', { token: ada, body: { name: 'X', age: 400 } })).status, 400);

  const found = await api('GET', '/api/patients?q=fake', { token: ada });
  assert.deepEqual(found.json.patients.map((p) => p.name), ['Fake Patient']);
  assert.equal((await api('GET', '/api/patients?q=female%20medical', { token: ada })).json.patients.length, 1);

  const bolaList = await api('GET', '/api/patients', { token: bola });
  assert.ok(!bolaList.json.patients.some((p) => p.id === adaPatient.id));
  assert.equal((await api('GET', `/api/patients/${adaPatient.id}`, { token: bola })).status, 404);
  assert.equal((await audio(bola, adaPatient.id, 'rec-bola-0001')).status, 404);
});

test('glossary: add, edit, delete, no duplicates, private to each doctor', async () => {
  const added = await api('POST', '/api/glossary', { token: ada, body: { local_term: 'belle full', clinical_equivalent: 'abdominal distension', category: 'symptom' } });
  assert.equal(added.status, 201);
  assert.equal((await api('POST', '/api/glossary', { token: ada, body: { local_term: 'BELLE FULL', clinical_equivalent: 'x' } })).status, 409);
  const id = added.json.term.id;
  assert.equal((await api('PUT', `/api/glossary/${id}`, { token: ada, body: { local_term: 'belle full', clinical_equivalent: 'bloating', category: 'symptom', confidence: 'low' } })).json.term.clinical_equivalent, 'bloating');
  assert.equal((await api('PUT', `/api/glossary/${id}`, { token: bola, body: { local_term: 'belle full', clinical_equivalent: 'hacked' } })).status, 404);
  assert.equal((await api('DELETE', `/api/glossary/${id}`, { token: bola })).status, 404);
  assert.equal((await api('DELETE', `/api/glossary/${id}`, { token: ada })).status, 204);
});

test('the whole flow: record -> clinical English -> SOAP -> edit -> approve', async () => {
  mock.sttText = 'Patient Emeka dey cough, hot body for three days. Temperature thirty eight. No allergy talk. Na malaria, call me on 08031234567.';
  mock.chatReply = { subjective: 'Patient reports cough and fever for three days.', objective: 'Temperature 38.', assessment: 'Malaria.', plan: '', flags: ['no_allergy_history'] };

  const first = await audio(ada, adaPatient.id, 'rec-flow-0001');
  assert.equal(first.status, 201);
  const visit = first.json.visit;
  assert.match(visit.normalized, /fever/);
  assert.ok(visit.replaced.some((r) => r.heard.toLowerCase() === 'hot body' && r.understood === 'fever'));
  assert.equal(visit.status, 'transcribed');

  // The same recording sent again (a dropped connection) gives the same visit and costs nothing.
  const callsBefore = mock.sttCalls;
  const again = await audio(ada, adaPatient.id, 'rec-flow-0001');
  assert.equal(again.status, 200);
  assert.equal(again.json.visit.id, visit.id);
  assert.equal(mock.sttCalls, callsBefore);

  const soap = await api('POST', `/api/visits/${visit.id}/soap`, { token: ada, body: {} });
  assert.equal(soap.status, 200);
  assert.equal(soap.json.visit.status, 'draft');
  assert.equal(soap.json.visit.soap.plan, 'Not stated', 'an empty section must say Not stated');
  assert.deepEqual(soap.json.visit.flags, ['no_allergy_history']);
  // The name and phone number must not reach the AI.
  const sent = mock.lastChat.messages.map((m) => m.content).join('\n');
  assert.ok(!sent.includes('Emeka') && !sent.includes('08031234567'), 'name and number were sent to the AI');

  assert.equal((await api('GET', `/api/visits/${visit.id}`, { token: bola })).status, 404);
  const edited = await api('PUT', `/api/visits/${visit.id}`, { token: ada, body: { soap: { ...soap.json.visit.soap, plan: 'Artesunate. Review in 48 hours.' } } });
  assert.equal(edited.json.visit.status, 'draft');
  const approved = await api('PUT', `/api/visits/${visit.id}`, { token: ada, body: { soap: edited.json.visit.soap, approve: true } });
  assert.equal(approved.json.visit.status, 'approved');
  assert.ok(approved.json.visit.approved_at);
  assert.equal((await api('PUT', `/api/visits/${visit.id}`, { token: ada, body: { soap: edited.json.visit.soap } })).status, 409);
  assert.equal((await api('DELETE', `/api/visits/${visit.id}`, { token: ada })).status, 409);

  const history = await api('GET', `/api/patients/${adaPatient.id}`, { token: ada });
  assert.equal(history.json.visits.length, 1);
  assert.equal(history.json.visits[0].status, 'approved');
});

test('a failed AI call loses nothing and can be retried', async () => {
  mock.sttStatus = 500;
  const failed = await audio(ada, adaPatient.id, 'rec-retry-0001');
  assert.equal(failed.status, 503);
  assert.equal(failed.json.retryable, true);
  mock.sttStatus = 429;
  assert.equal((await audio(ada, adaPatient.id, 'rec-retry-0001')).status, 503);
  mock.sttStatus = 400;
  const bad = await audio(ada, adaPatient.id, 'rec-retry-0001');
  assert.equal(bad.status, 502);
  assert.equal(bad.json.retryable, false);
  mock.sttStatus = 200;
  mock.sttText = 'Belle dey pain am.';
  const ok = await audio(ada, adaPatient.id, 'rec-retry-0001');
  assert.equal(ok.status, 201);
  assert.match(ok.json.visit.normalized, /abdominal pain/);
});

test('silence is reported, not turned into a note', async () => {
  mock.sttText = '   ';
  const r = await audio(ada, adaPatient.id, 'rec-silent-0001');
  assert.equal(r.status, 422);
  assert.equal(r.json.code, 'no_speech');
});

test('typed text works when the microphone does not', async () => {
  mock.chatReply = { subjective: 'Cough.', objective: [], assessment: 'Not documented.', plan: 'Rest.', flags: [] };
  const r = await api('POST', `/api/patients/${adaPatient.id}/recordings`, { token: ada, body: { recording_id: 'typed-0000001', transcript: 'Patient dey cough for two days. Make am rest.' } });
  assert.equal(r.status, 201);
  const soap = await api('POST', `/api/visits/${r.json.visit.id}/soap`, { token: ada, body: {} });
  assert.equal(soap.json.visit.soap.objective, 'Not stated');
  assert.equal(soap.json.visit.soap.assessment, 'Not stated');
  assert.equal((await api('POST', `/api/patients/${adaPatient.id}/recordings`, { token: ada, body: { recording_id: 'typed-0000002', transcript: '  ' } })).status, 400);
});

test('sample mode needs no key, is labelled, and still runs the real Pidgin step', async () => {
  const config = require('../src/config');
  const key = config.groq.apiKey;
  config.groq.apiKey = '';
  try {
    // Without sample mode and without a key: a clear message, nothing is lost.
    const blocked = await audio(ada, adaPatient.id, 'rec-nokey-0001');
    assert.equal(blocked.status, 503);
    assert.equal(blocked.json.code, 'ai_not_configured');

    const r = await audio(ada, adaPatient.id, 'rec-sample-0001', { 'X-Sample-Mode': '1' });
    assert.equal(r.status, 201);
    assert.equal(r.json.visit.source, 'sample');
    assert.match(r.json.visit.normalized, /fever/);
    assert.ok(r.json.visit.replaced.length >= 3);
    const soap = await api('POST', `/api/visits/${r.json.visit.id}/soap`, { token: ada, body: {} });
    assert.equal(soap.json.visit.soap.assessment, 'Not stated');
    assert.equal(soap.json.visit.source, 'sample');
  } finally {
    config.groq.apiKey = key;
  }
});

test('health and unknown routes', async () => {
  assert.equal((await api('GET', '/api/health')).json.ok, true);
  assert.equal((await api('GET', '/api/nope', { token: ada })).status, 404);
});

test('a recording is named by what is inside it, and AMR gets a clear message', async () => {
  const { sniff } = require('../src/audio');
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypM4A '), Buffer.alloc(20)]);
  const amr = Buffer.from('#!AMR\n' + 'x'.repeat(40));
  assert.equal(sniff(mp4), 'm4a');
  assert.equal(sniff(Buffer.from('ID3' + 'x'.repeat(30))), 'mp3');
  assert.equal(sniff(amr), 'amr');
  assert.equal(sniff(Buffer.from('short')), null);

  const calls = mock.sttCalls;
  const r = await api('POST', `/api/patients/${adaPatient.id}/recordings`, { token: ada, raw: amr, headers: { 'Content-Type': 'audio/amr', 'X-Recording-Id': 'rec-amr-00001' } });
  assert.equal(r.status, 415);
  assert.equal(r.json.code, 'unsupported_audio');
  assert.match(r.json.error, /AMR/);
  assert.equal(mock.sttCalls, calls, 'Groq must not be called for a format it rejects');
});
