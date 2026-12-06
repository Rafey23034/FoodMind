// Mirrors apps/api/src/errors.js: `status` is the HTTP status a server should answer with.
class ContractError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'ContractError';
    this.code = code;
    this.status = status;
  }
}

const badRequest = (code, message) => new ContractError(code, message, 400);
const forbidden = (message = 'You are not allowed to do this.') => new ContractError('FORBIDDEN', message, 403);
const conflict = (code, message) => new ContractError(code, message, 409);

// For validators that report instead of throw.
const toResult = error => ({ ok: false, error: { code: error.code, message: error.message, status: error.status } });

module.exports = { ContractError, badRequest, forbidden, conflict, toResult };
