const { FieldValue } = require('firebase-admin/firestore');
const { normalizeId } = require('@foodmind/core/src/contracts');
const { adminDb } = require('../firebase');
const { fail, fromSnap } = require('./common');
const catalog = require('./catalog');

// users/{uid}/favourites/{id}: { restaurantId, menuItemId?, createdAt }. Ids are deterministic so adding twice is idempotent.
// Dish ids are only unique per restaurant, so a dish favourite always carries its restaurant id.
const col = uid => adminDb().collection(`users/${uid}/favourites`);
const restaurantKey = restaurantId => `r:${restaurantId}`;
const dishKey = (restaurantId, menuItemId) => `d:${restaurantId}:${menuItemId}`;

async function listFavourites(uid) {
  const snap = await col(uid).get();
  return snap.docs.map(fromSnap)
    .map(doc => ({ id: doc.id, restaurantId: doc.restaurantId, menuItemId: doc.menuItemId ?? null, createdAt: doc.createdAt ?? null }))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || a.id.localeCompare(b.id));
}

async function addOnce(uid, key, data) {
  const ref = col(uid).doc(key);
  let created = true;
  try {
    await ref.create({ ...data, createdAt: FieldValue.serverTimestamp() });
  } catch (error) {
    if (error.code !== 6) throw error; // ALREADY_EXISTS: favourites are idempotent
    created = false;
  }
  const doc = fromSnap(await ref.get());
  return { created, favourite: { id: doc.id, restaurantId: doc.restaurantId, menuItemId: doc.menuItemId ?? null, createdAt: doc.createdAt } };
}

async function addRestaurant(uid, restaurantId) {
  const id = normalizeId(restaurantId, 'restaurant id');
  if (!(await catalog.getRestaurant(id))) throw fail.notFound('Restaurant not found.');
  return addOnce(uid, restaurantKey(id), { restaurantId: id });
}

async function addDish(uid, restaurantId, menuItemId) {
  const rid = normalizeId(restaurantId, 'restaurant id');
  const mid = normalizeId(menuItemId, 'menu item id');
  if (!(await catalog.getMenuItem(rid, mid))) throw fail.notFound('Dish not found.');
  return addOnce(uid, dishKey(rid, mid), { restaurantId: rid, menuItemId: mid });
}

async function removeRestaurant(uid, restaurantId) {
  const id = normalizeId(restaurantId, 'restaurant id');
  await col(uid).doc(restaurantKey(id)).delete();
  return { id: restaurantKey(id) };
}

async function removeDish(uid, restaurantId, menuItemId) {
  const rid = normalizeId(restaurantId, 'restaurant id');
  const mid = normalizeId(menuItemId, 'menu item id');
  await col(uid).doc(dishKey(rid, mid)).delete();
  return { id: dishKey(rid, mid) };
}

module.exports = { listFavourites, addRestaurant, addDish, removeRestaurant, removeDish };
