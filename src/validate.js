const { HttpError } = require('./errors');

function text(value, field, { max = 200, required = true } = {}) {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s) {
    if (required) throw new HttpError(400, `Please fill in: ${field}.`, 'invalid');
    return null;
  }
  if (s.length > max) throw new HttpError(400, `${field} is too long.`, 'invalid');
  return s;
}

function optionalInt(value, field, min, max) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${field} must be a whole number from ${min} to ${max}.`, 'invalid');
  return n;
}

module.exports = { text, optionalInt };
