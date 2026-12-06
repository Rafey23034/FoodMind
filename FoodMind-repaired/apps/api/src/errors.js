class HttpError extends Error {
  constructor(status, message, details, code) {
    super(message);
    this.status = status;
    this.details = details;
    this.code = code;
  }
}

const badRequest = (message, details) => new HttpError(400, message, details);
const unauthorized = message => new HttpError(401, message || 'Sign in is required.', undefined, 'UNAUTHENTICATED');
const forbidden = (message, code) => new HttpError(403, message || 'You cannot access this resource.', undefined, code);
const notFound = (message, code) => new HttpError(404, message || 'Resource not found.', undefined, code);
const conflict = (message, code) => new HttpError(409, message, undefined, code);
const unavailable = message => new HttpError(503, message || 'The service is temporarily unavailable.', undefined, 'SERVICE_UNAVAILABLE');

module.exports = { HttpError, badRequest, unauthorized, forbidden, notFound, conflict, unavailable };
