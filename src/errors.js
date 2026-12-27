class HttpError extends Error {
  constructor(status, message, code, extra = {}) {
    super(message);
    this.status = status;
    this.code = code || 'error';
    this.extra = extra;
  }
}
module.exports = { HttpError };
