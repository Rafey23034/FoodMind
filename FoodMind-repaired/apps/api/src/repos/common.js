const { Timestamp } = require('firebase-admin/firestore');
const errors = require('../errors');

// Every error thrown by a repo has `status` (HTTP) and `code` (stable string), like the core ContractErrors.
const coded = (error, code) => Object.assign(error, { code });
const fail = {
  badRequest: (code, message) => coded(errors.badRequest(message), code),
  forbidden: (code, message) => coded(errors.forbidden(message), code),
  notFound: (message, code = 'NOT_FOUND') => coded(errors.notFound(message), code),
  conflict: (code, message) => coded(errors.conflict(message), code),
};

// Core validators report instead of throw: { ok: false, error: { code, message, status } }.
function assertOk(result) {
  if (result.ok) return result;
  const { code, message, status } = result.error;
  throw coded(new errors.HttpError(status, message), code);
}

// Firestore Timestamps become ISO strings so documents stay plain and JSON-serialisable.
function plain(value) {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, plain(inner)]));
  return value;
}

const fromSnap = snap => (snap.exists ? { id: snap.id, ...plain(snap.data()) } : null);

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const trimmed = value => (typeof value === 'string' ? value.trim() : value);

module.exports = { fail, assertOk, plain, fromSnap, isPlainObject, trimmed };
