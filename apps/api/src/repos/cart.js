const { FieldValue } = require('firebase-admin/firestore');
const { adminDb } = require('../firebase');
const { fromSnap } = require('./common');

// One document per customer: carts/{uid}. It is how a cart follows the account between the web and mobile apps.
// The lines hold display snapshots only (name, price shown); checkout never reads them, the server prices the order.
const ref = userId => adminDb().doc(`carts/${userId}`);
const empty = () => ({ items: [], note: '', voucherId: null, updatedAt: null });
const shape = doc => (doc ? { items: doc.items || [], note: doc.note || '', voucherId: doc.voucherId ?? null, updatedAt: doc.updatedAt ?? null } : empty());

async function getCart({ userId }) {
  return shape(fromSnap(await ref(userId).get()));
}

async function clearCart({ userId }) {
  await ref(userId).delete();
  return empty();
}

async function saveCart({ userId, items, note = '', voucherId = null }) {
  if (!items.length && !note && !voucherId) return clearCart({ userId });
  await ref(userId).set({ userId, items, note, voucherId, updatedAt: FieldValue.serverTimestamp() });
  return getCart({ userId });
}

module.exports = { getCart, saveCart, clearCart };
