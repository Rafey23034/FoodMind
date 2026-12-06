const { badRequest } = require('./errors.js');
const { normalizeId, normalizeRequestedItems } = require('./items.js');

const MAX_NOTE_LENGTH = 300;
const SUPPORTED_PAYMENT_METHODS = Object.freeze(['cash']);
const ATTEMPT_ID_PATTERN = /^[A-Za-z0-9_-]{16,100}$/;

const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');

// UUID v4. Web Crypto exists in browsers and Node 20+; React Native's Hermes may lack it, so fall back to
// Math.random (fine for uniqueness, not a security token). Generate once per checkout and reuse on retry.
function newCheckoutAttemptId() {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === 'function') return webCrypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') webCrypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = hex(bytes);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const isCheckoutAttemptId = value => typeof value === 'string' && ATTEMPT_ID_PATTERN.test(value);

function normalizeNote(note) {
  if (note === undefined || note === null) return '';
  if (typeof note !== 'string') throw badRequest('INVALID_NOTE', 'The delivery note must be text.');
  const trimmed = note.trim();
  if (trimmed.length > MAX_NOTE_LENGTH) throw badRequest('INVALID_NOTE', `The delivery note can be at most ${MAX_NOTE_LENGTH} characters.`);
  return trimmed;
}

function normalizePayment(method) {
  if (method === undefined) return 'cash';
  if (!SUPPORTED_PAYMENT_METHODS.includes(method)) throw badRequest('UNSUPPORTED_PAYMENT', 'Only cash on delivery is available right now.');
  return method;
}

/**
 * Validates and canonicalises a checkout request. Throws ContractError on bad input.
 * Prices and totals sent by the client are ignored: the server recomputes them with computeQuote.
 * `idempotencyKey` is accepted as the older name for `checkoutAttemptId`.
 */
function normalizeCheckoutRequest(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw badRequest('INVALID_REQUEST', 'The checkout request is missing.');
  const attemptId = raw.checkoutAttemptId ?? raw.idempotencyKey;
  if (!isCheckoutAttemptId(attemptId)) throw badRequest('INVALID_ATTEMPT_ID', 'The checkout attempt id is missing or invalid.');

  return {
    checkoutAttemptId: attemptId,
    restaurantId: normalizeId(raw.restaurantId, 'restaurant id'),
    addressId: normalizeId(raw.addressId, 'address id'),
    items: normalizeRequestedItems(raw.items),
    note: normalizeNote(raw.note),
    paymentMethod: normalizePayment(raw.paymentMethod),
    voucherId: raw.voucherId == null ? null : normalizeId(raw.voucherId, 'voucher id'),
  };
}

// Canonical string of everything except the attempt id. Store it with the attempt: a retry with the same
// fingerprint returns the existing order, a different one is a conflict. Option order is irrelevant.
function checkoutFingerprint(request) {
  const { checkoutAttemptId, ...payload } = request;
  return JSON.stringify({
    ...payload,
    items: payload.items.map(item => ({ ...item, optionIds: [...item.optionIds].sort() })),
  });
}

module.exports = {
  MAX_NOTE_LENGTH, SUPPORTED_PAYMENT_METHODS,
  newCheckoutAttemptId, isCheckoutAttemptId, normalizeCheckoutRequest, checkoutFingerprint,
};
