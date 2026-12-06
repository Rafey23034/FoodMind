const { FieldValue } = require('firebase-admin/firestore');
const firebase = require('../firebase');
const { conflict } = require('../errors');

const ROLES = ['customer', 'partner', 'rider'];

// Indirection so tests can supply an in-memory Auth/Firestore without the emulator.
const deps = {
  auth: () => firebase.adminAuth(),
  db: () => firebase.adminDb(),
};

const userRef = uid => deps.db().collection('users').doc(uid);

const defaultApproval = role => (role === 'customer' ? 'approved' : 'pending');

async function getProfile(uid) {
  const snapshot = await userRef(uid).get();
  return snapshot.exists ? snapshot.data() : null;
}

// API user shape sent to clients. `base` carries the verified identity, `profile` the users/{uid} document.
function toApiUser(base, profile) {
  return {
    id: base.id,
    name: profile?.name ?? base.name ?? null,
    email: base.email ?? profile?.email ?? null,
    role: base.role,
    phone: profile?.phone || null,
    avatarUrl: profile?.avatarUrl || null,
    approvalStatus: base.approvalStatus ?? profile?.approvalStatus ?? defaultApproval(base.role),
  };
}

// Creates users/{uid} and the `role` claim. The role is set once: a different role is a conflict and the
// same role is idempotent, re-applying the claim in case an earlier attempt stored the profile but not the claim.
async function createProfile(identity, { name, phone, role }) {
  if (identity.role && identity.role !== role) throw conflict('Your account role is already set and cannot be changed.', 'ROLE_ALREADY_SET');

  const ref = userRef(identity.uid);
  const { created, profile } = await deps.db().runTransaction(async transaction => {
    const snapshot = await transaction.get(ref);
    if (snapshot.exists) {
      const existing = snapshot.data();
      if (existing.role !== role) throw conflict('Your account role is already set and cannot be changed.', 'ROLE_ALREADY_SET');
      return { created: false, profile: existing };
    }
    const data = {
      role,
      name,
      email: identity.email || null,
      phone: phone || null,
      status: 'active',
      approvalStatus: defaultApproval(role),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    transaction.set(ref, data);
    return { created: true, profile: data };
  });

  await deps.auth().setCustomUserClaims(identity.uid, { role });
  return {
    created,
    user: toApiUser({ id: identity.uid, email: identity.email, role }, profile),
  };
}

module.exports = { ROLES, deps, getProfile, toApiUser, createProfile, defaultApproval };
