const { FieldValue } = require('firebase-admin/firestore');
const { adminDb } = require('../firebase');
const { fail, fromSnap, isPlainObject, trimmed } = require('./common');

// Same shape and limits as the addresses rules in firestore.rules (label, address, lat, lng, isDefault, instructions).
const col = uid => adminDb().collection(`users/${uid}/addresses`);

function text(value, label, max, { required = true } = {}) {
  const clean = trimmed(value);
  if (clean === undefined || clean === null || clean === '') {
    if (required) throw fail.badRequest('INVALID_ADDRESS', `${label} is required.`);
    return '';
  }
  if (typeof clean !== 'string' || clean.length > max) throw fail.badRequest('INVALID_ADDRESS', `${label} must be text of at most ${max} characters.`);
  return clean;
}

function coordinate(value, label, limit) {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > limit) {
    throw fail.badRequest('INVALID_ADDRESS', `${label} must be a number between -${limit} and ${limit}.`);
  }
  return value;
}

const PARTS = ['street', 'area', 'city'];
const joinParts = parts => PARTS.map(key => parts[key]).filter(Boolean).join(', ');

function fields(input, { partial }) {
  if (!isPlainObject(input)) throw fail.badRequest('INVALID_ADDRESS', 'The address is missing.');
  const has = key => input[key] !== undefined;
  const out = {};
  if (!partial || has('label')) out.label = text(input.label, 'Label', 40);
  // Clients that collect street/area/city keep them as optional parts; `address` is always the full text.
  for (const key of PARTS) {
    if (has(key)) out[key] = input[key] === null ? '' : text(input[key], key[0].toUpperCase() + key.slice(1), 100, { required: false });
  }
  if (has('address')) out.address = text(input.address, 'Address', 240);
  else if (!partial) out.address = text(joinParts(out), 'Address', 240);
  if (!partial || has('lat')) out.lat = coordinate(input.lat, 'Latitude', 90);
  if (!partial || has('lng')) out.lng = coordinate(input.lng, 'Longitude', 180);
  if (has('instructions')) out.instructions = text(input.instructions, 'Instructions', 200, { required: false });
  if (has('isDefault')) out.isDefault = Boolean(input.isDefault);
  return out;
}

const byDefaultThenNewest = (a, b) => Number(b.isDefault) - Number(a.isDefault) || String(b.createdAt).localeCompare(String(a.createdAt));

async function listAddresses(uid) {
  const snap = await col(uid).get();
  return snap.docs.map(fromSnap).sort(byDefaultThenNewest);
}

async function getAddress(uid, addressId) {
  return fromSnap(await col(uid).doc(addressId).get());
}

async function createAddress(uid, input) {
  const data = fields(input, { partial: false });
  const ref = col(uid).doc();
  await adminDb().runTransaction(async tx => {
    const existing = await tx.get(col(uid));
    const isDefault = Boolean(data.isDefault) || existing.empty;
    if (isDefault) existing.docs.filter(doc => doc.get('isDefault')).forEach(doc => tx.update(doc.ref, { isDefault: false, updatedAt: FieldValue.serverTimestamp() }));
    tx.create(ref, { ...data, isDefault, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  });
  return fromSnap(await ref.get());
}

async function updateAddress(uid, addressId, patch) {
  const changes = fields(patch, { partial: true });
  const ref = col(uid).doc(addressId);
  await adminDb().runTransaction(async tx => {
    const all = await tx.get(col(uid));
    const current = all.docs.find(doc => doc.id === addressId);
    if (!current) throw fail.notFound('Address not found.');
    if (changes.address === undefined && PARTS.some(key => changes[key] !== undefined)) {
      // Addresses saved as one line (seed data, other clients) have no parts: the line becomes the street.
      const stored = PARTS.some(key => current.get(key)) ? Object.fromEntries(PARTS.map(key => [key, current.get(key)])) : { street: current.get('address') };
      if (changes.street === undefined && stored.street !== undefined && !current.get('street')) changes.street = stored.street;
      changes.address = text(joinParts(Object.fromEntries(PARTS.map(key => [key, changes[key] ?? stored[key]]))), 'Address', 240);
    }
    if (changes.isDefault) all.docs.filter(doc => doc.id !== addressId && doc.get('isDefault')).forEach(doc => tx.update(doc.ref, { isDefault: false, updatedAt: FieldValue.serverTimestamp() }));
    tx.update(ref, { ...changes, updatedAt: FieldValue.serverTimestamp() });
  });
  return fromSnap(await ref.get());
}

async function deleteAddress(uid, addressId) {
  await adminDb().runTransaction(async tx => {
    const all = await tx.get(col(uid));
    const current = all.docs.find(doc => doc.id === addressId);
    if (!current) throw fail.notFound('Address not found.');
    tx.delete(current.ref);
    if (current.get('isDefault')) {
      const next = all.docs.filter(doc => doc.id !== addressId).map(fromSnap).sort(byDefaultThenNewest)[0];
      if (next) tx.update(col(uid).doc(next.id), { isDefault: true, updatedAt: FieldValue.serverTimestamp() });
    }
  });
  return { id: addressId };
}

async function makeDefault(uid, addressId) {
  await updateAddress(uid, addressId, { isDefault: true });
  return { id: addressId };
}

module.exports = { listAddresses, getAddress, createAddress, updateAddress, deleteAddress, makeDefault };
