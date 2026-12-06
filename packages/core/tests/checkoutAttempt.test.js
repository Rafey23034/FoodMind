const test = require('node:test');
const assert = require('node:assert/strict');
const {
  newCheckoutAttemptId, isCheckoutAttemptId, normalizeCheckoutRequest, checkoutFingerprint, MAX_NOTE_LENGTH,
} = require('../src/contracts/checkoutAttempt.js');

const valid = () => ({
  checkoutAttemptId: newCheckoutAttemptId(),
  restaurantId: 'urban-bites',
  addressId: 'addr-1',
  items: [{ menuItemId: 'classic-smash', quantity: 2, optionIds: ['extra-chicken'] }, { menuItemId: 'loaded-fries' }],
  note: '  no onions  ',
  paymentMethod: 'cash',
});
const failure = fn => { try { fn(); } catch (error) { return error; } return null; };

test('attempt IDs are unique, URL-safe, validated strings of API-compatible length', () => {
  const ids = new Set(Array.from({ length: 500 }, newCheckoutAttemptId));
  assert.equal(ids.size, 500);
  for (const id of ids) {
    assert.equal(typeof id, 'string');
    assert.match(id, /^[A-Za-z0-9_-]{16,100}$/);
    assert.equal(isCheckoutAttemptId(id), true);
  }
  assert.match([...ids][0], /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('falls back to Math.random when no Web Crypto exists', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true, writable: true });
  try {
    const a = newCheckoutAttemptId();
    const b = newCheckoutAttemptId();
    assert.notEqual(a, b);
    assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  } finally {
    if (original) Object.defineProperty(globalThis, 'crypto', original); else delete globalThis.crypto;
  }
});

test('isCheckoutAttemptId rejects weak, short, long or path-like values', () => {
  for (const bad of ['', 'short', 'a'.repeat(101), 'has space 1234567890', 'a/b/c/d/e/f/g/h/i/j', 42, null, undefined, {}]) assert.equal(isCheckoutAttemptId(bad), false, String(bad));
});

test('normalizes a valid request into stable string IDs, trimmed note and cash', () => {
  const raw = valid();
  const result = normalizeCheckoutRequest(raw);
  assert.deepEqual(result, {
    checkoutAttemptId: raw.checkoutAttemptId,
    restaurantId: 'urban-bites',
    addressId: 'addr-1',
    items: [
      { menuItemId: 'classic-smash', quantity: 2, optionIds: ['extra-chicken'] },
      { menuItemId: 'loaded-fries', quantity: 1, optionIds: [] },
    ],
    note: 'no onions',
    paymentMethod: 'cash',
    voucherId: null,
  });
});

test('numeric ids from legacy clients become strings; idempotencyKey is accepted as an alias', () => {
  const raw = { ...valid(), restaurantId: 3, addressId: 12, items: [{ id: 9, quantity: '3', optionIds: [4] }] };
  const key = raw.checkoutAttemptId;
  delete raw.checkoutAttemptId;
  raw.idempotencyKey = key;
  const result = normalizeCheckoutRequest(raw);
  assert.equal(result.checkoutAttemptId, key);
  assert.equal(result.restaurantId, '3');
  assert.equal(result.addressId, '12');
  assert.deepEqual(result.items, [{ menuItemId: '9', quantity: 3, optionIds: ['4'] }]);
});

test('payment defaults to cash and anything else is rejected', () => {
  const { paymentMethod, ...rest } = valid();
  assert.equal(normalizeCheckoutRequest(rest).paymentMethod, 'cash');
  for (const method of ['card', 'online', 'CASH ', '', null, 0]) {
    assert.equal(failure(() => normalizeCheckoutRequest({ ...valid(), paymentMethod: method }))?.code, 'UNSUPPORTED_PAYMENT', String(method));
  }
});

test('missing or malformed ids are rejected with a specific code', () => {
  assert.equal(failure(() => normalizeCheckoutRequest(null))?.code, 'INVALID_REQUEST');
  assert.equal(failure(() => normalizeCheckoutRequest('x'))?.code, 'INVALID_REQUEST');
  assert.equal(failure(() => normalizeCheckoutRequest({ ...valid(), checkoutAttemptId: undefined }))?.code, 'INVALID_ATTEMPT_ID');
  assert.equal(failure(() => normalizeCheckoutRequest({ ...valid(), checkoutAttemptId: 'short' }))?.code, 'INVALID_ATTEMPT_ID');
  for (const bad of [undefined, '', '  ', 'a/b', '..', {}, [], true, NaN, 1.5, -1, 0]) {
    assert.equal(failure(() => normalizeCheckoutRequest({ ...valid(), restaurantId: bad }))?.code, 'INVALID_ID', `restaurant ${String(bad)}`);
    assert.equal(failure(() => normalizeCheckoutRequest({ ...valid(), addressId: bad }))?.code, 'INVALID_ID', `address ${String(bad)}`);
  }
  assert.equal(failure(() => normalizeCheckoutRequest({ ...valid(), items: [{ menuItemId: '', quantity: 1 }] }))?.code, 'INVALID_ID');
  assert.equal(failure(() => normalizeCheckoutRequest({ ...valid(), items: [{ menuItemId: 'a', optionIds: [''] }] }))?.code, 'INVALID_ID');
  assert.equal(failure(() => normalizeCheckoutRequest({ ...valid(), voucherId: 'a/b' }))?.code, 'INVALID_ID');
});

test('items: non-empty array, quantity 1..99 integers, option list sane', () => {
  assert.equal(failure(() => normalizeCheckoutRequest({ ...valid(), items: [] }))?.code, 'EMPTY_CART');
  assert.equal(failure(() => normalizeCheckoutRequest({ ...valid(), items: undefined }))?.code, 'EMPTY_CART');
  assert.equal(failure(() => normalizeCheckoutRequest({ ...valid(), items: 'x' }))?.code, 'EMPTY_CART');
  for (const quantity of [0, -3, 100, 2.5, 'two', NaN, null]) {
    assert.equal(failure(() => normalizeCheckoutRequest({ ...valid(), items: [{ menuItemId: 'a', quantity }] }))?.code, 'INVALID_QUANTITY', String(quantity));
  }
  assert.equal(normalizeCheckoutRequest({ ...valid(), items: [{ menuItemId: 'a', quantity: 99 }] }).items[0].quantity, 99);
  assert.equal(failure(() => normalizeCheckoutRequest({ ...valid(), items: [{ menuItemId: 'a', optionIds: ['x', 'x'] }] }))?.code, 'INVALID_OPTION');
  assert.equal(failure(() => normalizeCheckoutRequest({ ...valid(), items: [{ menuItemId: 'a', optionIds: 'x' }] }))?.code, 'INVALID_OPTION');
  assert.equal(failure(() => normalizeCheckoutRequest({ ...valid(), items: Array.from({ length: 51 }, () => ({ menuItemId: 'a' })) }))?.code, 'TOO_MANY_ITEMS');
});

test('note is trimmed, empty becomes an empty string and over-long notes are rejected', () => {
  assert.equal(normalizeCheckoutRequest({ ...valid(), note: undefined }).note, '');
  assert.equal(normalizeCheckoutRequest({ ...valid(), note: null }).note, '');
  assert.equal(normalizeCheckoutRequest({ ...valid(), note: '   ' }).note, '');
  assert.equal(normalizeCheckoutRequest({ ...valid(), note: 'x'.repeat(MAX_NOTE_LENGTH) }).note.length, 300);
  assert.equal(failure(() => normalizeCheckoutRequest({ ...valid(), note: 'x'.repeat(301) }))?.code, 'INVALID_NOTE');
  assert.equal(failure(() => normalizeCheckoutRequest({ ...valid(), note: 5 }))?.code, 'INVALID_NOTE');
});

test('client-supplied prices and totals are ignored, never echoed back', () => {
  const result = normalizeCheckoutRequest({ ...valid(), total: 1, subtotal: 1, items: [{ menuItemId: 'a', price: 1, unitPrice: 1, quantity: 1 }] });
  assert.equal('total' in result, false);
  assert.deepEqual(Object.keys(result.items[0]).sort(), ['menuItemId', 'optionIds', 'quantity']);
});

test('fingerprint is stable for a retry and changes when the payload changes', () => {
  const raw = valid();
  const a = checkoutFingerprint(normalizeCheckoutRequest(raw));
  assert.equal(checkoutFingerprint(normalizeCheckoutRequest({ ...raw, checkoutAttemptId: newCheckoutAttemptId() })), a, 'attempt id is not part of the payload');
  assert.equal(checkoutFingerprint(normalizeCheckoutRequest({ ...raw, note: 'no onions' })), a, 'normalization first');
  assert.equal(checkoutFingerprint(normalizeCheckoutRequest({ ...raw, items: [{ menuItemId: 'classic-smash', quantity: 2, optionIds: ['extra-chicken'] }, { menuItemId: 'loaded-fries', quantity: 1 }] })), a);
  assert.notEqual(checkoutFingerprint(normalizeCheckoutRequest({ ...raw, note: 'extra sauce' })), a);
  assert.notEqual(checkoutFingerprint(normalizeCheckoutRequest({ ...raw, addressId: 'addr-2' })), a);
  assert.notEqual(checkoutFingerprint(normalizeCheckoutRequest({ ...raw, items: [{ menuItemId: 'classic-smash', quantity: 3 }] })), a);
  assert.notEqual(checkoutFingerprint(normalizeCheckoutRequest({ ...raw, voucherId: 'v1' })), a);
});

test('option order does not change the fingerprint', () => {
  const base = valid();
  const one = normalizeCheckoutRequest({ ...base, items: [{ menuItemId: 'a', optionIds: ['x', 'y'] }] });
  const two = normalizeCheckoutRequest({ ...base, items: [{ menuItemId: 'a', optionIds: ['y', 'x'] }] });
  assert.equal(checkoutFingerprint(one), checkoutFingerprint(two));
});
