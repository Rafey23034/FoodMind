const { FieldValue } = require('firebase-admin/firestore');
const { adminDb } = require('../firebase');
const { fail, trimmed } = require('./common');

const ROLES = ['customer', 'partner', 'rider'];

// Seed/rules docs say `status: 'active'`; the Phase 02 contract says `approvalStatus`. Read both, write the latter.
function approvalOf(data) {
  if (data.approvalStatus) return data.approvalStatus;
  return data.status === 'active' ? 'approved' : data.status || 'pending';
}

const toUser = (id, data) => ({
  id,
  name: data.name,
  email: data.email,
  role: data.role,
  phone: data.phone ?? null,
  avatarUrl: data.avatarUrl ?? null,
  approvalStatus: approvalOf(data),
});

async function getUser(uid) {
  const snap = await adminDb().doc(`users/${uid}`).get();
  return snap.exists ? toUser(snap.id, snap.data()) : null;
}

async function createUser({ uid, name, email, phone = null, role, approvalStatus, isDemo }) {
  if (!uid || typeof uid !== 'string') throw fail.badRequest('INVALID_UID', 'A user id is required.');
  if (!ROLES.includes(role)) throw fail.badRequest('INVALID_ROLE', 'Choose customer, partner or rider.');
  const cleanName = trimmed(name);
  if (typeof cleanName !== 'string' || !cleanName || cleanName.length > 80) throw fail.badRequest('INVALID_NAME', 'Enter a name of up to 80 characters.');

  const data = {
    name: cleanName,
    email: email ?? null,
    phone: phone || null,
    role,
    approvalStatus: approvalStatus || (role === 'customer' ? 'approved' : 'pending'),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    ...(isDemo ? { isDemo: true } : {}),
  };
  try {
    await adminDb().doc(`users/${uid}`).create(data);
  } catch (error) {
    if (error.code === 6) throw fail.conflict('PROFILE_EXISTS', 'A profile already exists for this account.'); // ALREADY_EXISTS
    throw error;
  }
  return getUser(uid);
}

const PHONE = /^[+0-9 ()-]{7,20}$/;

// Same allow-list as the users update rule: name, phone and the uploaded avatar link. Role, email and approval are never editable here.
async function updateProfile(uid, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw fail.badRequest('INVALID_PROFILE', 'The profile details are missing.');
  const forbidden = Object.keys(input).filter(key => !['name', 'phone', 'avatarUrl'].includes(key));
  if (forbidden.length) throw fail.badRequest('PROFILE_FIELD_NOT_EDITABLE', `${forbidden.join(', ')} cannot be changed here.`);
  const changes = {};
  if (input.name !== undefined) {
    const name = trimmed(input.name);
    if (typeof name !== 'string' || !name || name.length > 80) throw fail.badRequest('INVALID_NAME', 'Enter a name of up to 80 characters.');
    changes.name = name;
  }
  if (input.phone !== undefined) {
    const phone = input.phone === null ? '' : trimmed(input.phone);
    if (typeof phone !== 'string' || (phone && !PHONE.test(phone))) throw fail.badRequest('INVALID_PHONE', 'Enter a valid phone number.');
    changes.phone = phone || null;
  }
  if (input.avatarUrl !== undefined) {
    if (input.avatarUrl === null || input.avatarUrl === '') changes.avatarUrl = null;
    else {
      const avatarUrl = trimmed(input.avatarUrl);
      if (typeof avatarUrl !== 'string' || avatarUrl.length > 500 || !/^https?:\/\/\S+$/.test(avatarUrl)) throw fail.badRequest('INVALID_AVATAR', 'Use an uploaded image link for the avatar.');
      changes.avatarUrl = avatarUrl;
    }
  }
  if (!Object.keys(changes).length) throw fail.badRequest('NOTHING_TO_UPDATE', 'Provide a name, phone number or avatar.');
  const ref = adminDb().doc(`users/${uid}`);
  try {
    await ref.update({ ...changes, updatedAt: FieldValue.serverTimestamp() });
  } catch (error) {
    if (error.code === 5) throw fail.notFound('Profile not found.', 'PROFILE_REQUIRED'); // NOT_FOUND
    throw error;
  }
  return getUser(uid);
}

module.exports = { getUser, createUser, updateProfile, approvalOf };
