// Small client for Groq's API (speech-to-text and chat). The key stays on this server.
const config = require('./config');

class GroqError extends Error {
  constructor(message, { status, retryable }) {
    super(message);
    this.status = status;
    this.retryable = retryable;
  }
}

const isConfigured = () => Boolean(config.groq.apiKey);

async function request(endpoint, init, timeoutMs) {
  let res;
  try {
    res = await fetch(`${config.groq.baseUrl}${endpoint}`, {
      ...init,
      headers: { Authorization: `Bearer ${config.groq.apiKey}`, ...init.headers },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new GroqError(`Groq request failed: ${err.message}`, { retryable: true });
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const retryable = res.status === 408 || res.status === 429 || res.status >= 500;
    // Only the status goes to the log, never the content.
    throw new GroqError(`Groq ${endpoint} returned ${res.status}: ${body.slice(0, 200)}`, { status: res.status, retryable });
  }
  return res.json();
}

const STT_PROMPT =
  'Recorded ward round or consultation between a doctor and a patient in a Nigerian hospital. ' +
  'Nigerian-accented English and Nigerian Pidgin, with some Igbo, Yoruba or Hausa words, ' +
  'and medical abbreviations such as PCV, RBS, RVS, PCM, c/o, o/e, BP.';

async function transcribe(buffer, mimeType, fileName) {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimeType || 'application/octet-stream' }), fileName);
  form.append('model', config.groq.sttModel);
  form.append('language', 'en');
  form.append('temperature', '0');
  form.append('response_format', 'json');
  form.append('prompt', STT_PROMPT);
  const data = await request('/audio/transcriptions', { method: 'POST', body: form }, config.groq.sttTimeoutMs);
  return typeof data.text === 'string' ? data.text.trim() : '';
}

async function chatJson(messages) {
  const model = config.groq.llmModel;
  const data = await request('/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      ...(model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {}),
    }),
  }, config.groq.llmTimeoutMs);
  const content = data.choices?.[0]?.message?.content;
  try {
    return JSON.parse(content);
  } catch {
    throw new GroqError('Groq returned a completion that is not valid JSON', { retryable: true });
  }
}

module.exports = { GroqError, isConfigured, transcribe, chatJson };
