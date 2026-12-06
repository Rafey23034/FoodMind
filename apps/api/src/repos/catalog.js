const { FieldValue } = require('firebase-admin/firestore');
const { normalizeId } = require('@foodmind/core/src/contracts');
const { adminDb } = require('../firebase');
const { fail, fromSnap, isPlainObject, trimmed } = require('./common');

const restaurantRef = id => adminDb().doc(`restaurants/${id}`);
const menuCol = restaurantId => adminDb().collection(`restaurants/${restaurantId}/menuItems`);
const bySortOrder = (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || String(a.name).localeCompare(String(b.name));

// ---------------------------------------------------------------- public reads (active only)
async function listActiveRestaurants() {
  const snap = await adminDb().collection('restaurants').where('status', '==', 'active').get();
  return snap.docs.map(fromSnap)
    .sort((a, b) => Number(Boolean(b.acceptingOrders)) - Number(Boolean(a.acceptingOrders)) || String(a.name).localeCompare(String(b.name)));
}

async function getRestaurant(restaurantId) {
  const restaurant = fromSnap(await restaurantRef(restaurantId).get());
  return restaurant && restaurant.status === 'active' ? restaurant : null;
}

async function listMenuItems(restaurantId, { availableOnly = false } = {}) {
  if (!(await getRestaurant(restaurantId))) return [];
  const snap = await menuCol(restaurantId).where('status', '==', 'active').get();
  const items = snap.docs.map(fromSnap).sort(bySortOrder);
  return availableOnly ? items.filter(item => item.available) : items;
}

// Item ids are unique per restaurant, so the restaurant id is part of the lookup.
async function getMenuItem(restaurantId, itemId) {
  if (!(await getRestaurant(restaurantId))) return null;
  const item = fromSnap(await menuCol(restaurantId).doc(itemId).get());
  return item && item.status === 'active' ? item : null;
}

// Lookup without a restaurant id (the old /menu-items/:id route): the first active restaurant that has an active item with this id.
async function findMenuItem(itemId) {
  const restaurants = await listActiveRestaurants();
  const found = await Promise.all(restaurants.map(async restaurant => {
    const item = fromSnap(await menuCol(restaurant.id).doc(itemId).get());
    return item && item.status === 'active' ? { restaurant, item } : null;
  }));
  return found.find(Boolean) || null;
}

// Cuisines and tags are derived from the active catalog (no separate collections): one read per active restaurant.
const CUISINE_SPLIT = /\s*[•·|,]\s*|\s+[-–—]\s+/;
const slug = value => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

async function listCuisines() {
  const names = new Map();
  for (const restaurant of await listActiveRestaurants()) {
    for (const part of String(restaurant.cuisine || '').split(CUISINE_SPLIT)) {
      const name = part.trim();
      if (name && slug(name) && !names.has(slug(name))) names.set(slug(name), name);
    }
  }
  return [...names].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

async function listTags() {
  const restaurants = await listActiveRestaurants();
  const lists = await Promise.all(restaurants.map(restaurant => menuCol(restaurant.id).where('status', '==', 'active').get()));
  const names = new Map();
  for (const snap of lists) {
    for (const doc of snap.docs) {
      for (const tag of doc.get('tags') || []) {
        const name = String(tag).trim();
        if (name && slug(name) && !names.has(slug(name))) names.set(slug(name), name);
      }
    }
  }
  return [...names].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------- owner reads and writes
async function listOwnerRestaurants(ownerId) {
  const snap = await adminDb().collection('restaurants').where('ownerId', '==', ownerId).get();
  return snap.docs.map(fromSnap).sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

async function getRestaurantByOwner(ownerId) {
  const snap = await adminDb().collection('restaurants').where('ownerId', '==', ownerId).limit(10).get();
  return snap.docs.map(fromSnap)
    .sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active') || a.id.localeCompare(b.id))[0] || null;
}

// Resolves the owner's restaurant (restaurantId optional for single-restaurant partners); 404 unknown, 403 not theirs.
async function ownedRestaurant(ownerId, restaurantId) {
  const restaurant = restaurantId ? fromSnap(await restaurantRef(restaurantId).get()) : await getRestaurantByOwner(ownerId);
  if (!restaurant) throw fail.notFound('Restaurant not found.');
  if (!ownerId || restaurant.ownerId !== ownerId) throw fail.forbidden('FORBIDDEN', 'This restaurant belongs to another partner.');
  return restaurant;
}

async function listOwnerMenu({ ownerId, restaurantId }) {
  const restaurant = await ownedRestaurant(ownerId, restaurantId);
  return (await menuCol(restaurant.id).get()).docs.map(fromSnap).sort(bySortOrder);
}

async function setAcceptingOrders({ ownerId, restaurantId, accepting }) {
  const restaurant = await ownedRestaurant(ownerId, restaurantId);
  if (accepting && restaurant.status !== 'active') throw fail.conflict('RESTAURANT_INACTIVE', 'This restaurant is not active yet.');
  await restaurantRef(restaurant.id).update({ acceptingOrders: Boolean(accepting), updatedAt: FieldValue.serverTimestamp() });
  return { acceptingOrders: Boolean(accepting) };
}

// ---------------------------------------------------------------- menu item validation
const invalid = message => fail.badRequest('INVALID_MENU_ITEM', message);

function text(value, label, max, { required = true } = {}) {
  const clean = trimmed(value);
  if (clean === undefined || clean === null || clean === '') {
    if (required) throw invalid(`${label} is required.`);
    return '';
  }
  if (typeof clean !== 'string' || clean.length > max) throw invalid(`${label} must be text of at most ${max} characters.`);
  return clean;
}

function wholeRupees(value, label, min) {
  if (!Number.isSafeInteger(value) || value < min) throw invalid(`${label} must be a whole number of rupees${min > 0 ? ' above zero' : ''}.`);
  return value;
}

function optionList(value) {
  if (!Array.isArray(value) || value.length > 20) throw invalid('Add-ons must be a list of at most 20.');
  const options = value.map((option, index) => {
    if (!isPlainObject(option)) throw invalid('Every add-on must be an object.');
    return {
      id: option.id === undefined ? `opt-${index + 1}` : normalizeId(option.id, 'add-on id'),
      name: text(option.name, 'Add-on name', 60),
      priceDelta: wholeRupees(option.priceDelta ?? 0, 'Add-on price', 0),
      available: option.available === undefined ? true : Boolean(option.available),
    };
  });
  if (new Set(options.map(option => option.id)).size !== options.length) throw invalid('Add-on ids must be unique.');
  return options;
}

function tagList(value) {
  if (!Array.isArray(value) || value.length > 20) throw invalid('Tags must be a list of at most 20.');
  return value.map(tag => text(tag, 'Tag', 30));
}

// restaurantId, ownerId and status are never taken from input: they are set by the repo.
function menuFields(data, { partial }) {
  if (!isPlainObject(data)) throw invalid('The menu item is missing.');
  const has = key => data[key] !== undefined;
  const out = {};
  if (!partial || has('name')) out.name = text(data.name, 'Name', 120);
  if (!partial || has('category')) out.category = text(data.category, 'Category', 60);
  if (!partial || has('price')) out.price = wholeRupees(data.price, 'Price', 1);
  if (has('description')) out.description = text(data.description, 'Description', 500, { required: false });
  if (has('options')) out.options = optionList(data.options);
  if (has('tags')) out.tags = tagList(data.tags);
  if (has('available')) out.available = Boolean(data.available);
  if (has('recommended')) out.recommended = Boolean(data.recommended);
  if (has('sortOrder')) out.sortOrder = wholeRupees(data.sortOrder, 'Sort order', 0);
  if (has('imageRef')) out.imageRef = data.imageRef === null ? null : text(data.imageRef, 'Image', 200);
  if (has('imageUrl')) out.imageUrl = data.imageUrl === null ? null : text(data.imageUrl, 'Image link', 500);
  if (has('symbol')) out.symbol = text(data.symbol, 'Symbol', 8, { required: false });
  return out;
}

async function createMenuItem({ ownerId, restaurantId, data }) {
  const restaurant = await ownedRestaurant(ownerId, restaurantId);
  const fields = menuFields(data, { partial: false });
  const ref = menuCol(restaurant.id).doc();
  await ref.create({
    description: '', tags: [], options: [], available: true, sortOrder: 100,
    ...fields,
    restaurantId: restaurant.id, ownerId, status: 'active',
    createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  });
  return fromSnap(await ref.get());
}

// Owner-checked read-modify-write of one menu item. `changesFor(item)` returns the fields to set.
async function mutateMenuItem({ ownerId, restaurantId, itemId }, changesFor) {
  const restaurant = await ownedRestaurant(ownerId, restaurantId);
  const ref = menuCol(restaurant.id).doc(itemId);
  await adminDb().runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw fail.notFound('Menu item not found.');
    const item = snap.data();
    if (item.ownerId !== ownerId) throw fail.forbidden('FORBIDDEN', 'This item belongs to another partner.');
    if (item.status === 'archived') throw fail.conflict('ITEM_ARCHIVED', 'This item has been archived.');
    tx.update(ref, { ...changesFor(item), updatedAt: FieldValue.serverTimestamp() });
  });
  return fromSnap(await ref.get());
}

const updateMenuItem = ({ ownerId, restaurantId, itemId, data }) =>
  mutateMenuItem({ ownerId, restaurantId, itemId }, () => menuFields(data, { partial: true }));

const setMenuItemAvailability = ({ ownerId, restaurantId, itemId, available }) =>
  mutateMenuItem({ ownerId, restaurantId, itemId }, () => ({ available: Boolean(available) }));

const archiveMenuItem = ({ ownerId, restaurantId, itemId }) =>
  mutateMenuItem({ ownerId, restaurantId, itemId }, () => ({ status: 'archived', available: false }));

// Lists the owner's items in menu order; `itemIds` (the new order, first to last) must be live items of the restaurant.
// Listed items come first in the given order, live items that were not listed keep their relative order after them.
async function reorderMenu({ ownerId, restaurantId, itemIds }) {
  if (!Array.isArray(itemIds) || !itemIds.length || itemIds.length > 500) throw invalid('Send the item ids in the new order.');
  const ids = itemIds.map(id => normalizeId(id, 'menu item id'));
  if (new Set(ids).size !== ids.length) throw invalid('Every item can appear only once.');
  const restaurant = await ownedRestaurant(ownerId, restaurantId);
  await adminDb().runTransaction(async tx => {
    const live = (await tx.get(menuCol(restaurant.id))).docs.filter(doc => doc.get('status') !== 'archived')
      .map(doc => ({ ref: doc.ref, id: doc.id, order: doc.get('sortOrder') ?? 0, name: String(doc.get('name')) }));
    const known = new Set(live.map(item => item.id));
    const unknown = ids.find(id => !known.has(id));
    if (unknown) throw fail.notFound(`Menu item ${unknown} not found.`);
    const rest = live.filter(item => !ids.includes(item.id)).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
    [...ids.map(id => live.find(item => item.id === id)), ...rest].forEach((item, index) => {
      tx.update(item.ref, { sortOrder: (index + 1) * 10, updatedAt: FieldValue.serverTimestamp() });
    });
  });
  return (await listOwnerMenu({ ownerId, restaurantId: restaurant.id })).filter(item => item.status !== 'archived');
}

// ---------------------------------------------------------------- store profile (restaurant document)
const badStore = message => fail.badRequest('INVALID_RESTAURANT', message);
const PHONE = /^[+0-9 ()-]{7,20}$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

function storeText(value, label, max, { required = true } = {}) {
  const clean = trimmed(value);
  if (clean === undefined || clean === null || clean === '') {
    if (required) throw badStore(`${label} is required.`);
    return '';
  }
  if (typeof clean !== 'string' || clean.length > max) throw badStore(`${label} must be text of at most ${max} characters.`);
  return clean;
}

function hoursList(value) {
  if (!Array.isArray(value) || value.length > 7) throw badStore('Opening hours must be a list of at most 7 days.');
  const hours = value.map(entry => {
    if (!isPlainObject(entry) || !Number.isInteger(entry.day) || entry.day < 0 || entry.day > 6) throw badStore('Every opening-hours entry needs a day from 0 (Sunday) to 6.');
    if (entry.closed === true) return { day: entry.day, closed: true };
    if (!CLOCK.test(entry.open || '') || !CLOCK.test(entry.close || '')) throw badStore('Opening hours use HH:MM times.');
    return { day: entry.day, open: entry.open, close: entry.close, closed: false };
  });
  if (new Set(hours.map(entry => entry.day)).size !== hours.length) throw badStore('Each day can appear only once.');
  return hours.sort((a, b) => a.day - b.day);
}

// ownerId, status and ratings are never taken from input.
function storeFields(data) {
  if (!isPlainObject(data)) throw badStore('The restaurant details are missing.');
  const has = key => data[key] !== undefined;
  const out = {};
  if (has('name')) out.name = storeText(data.name, 'Name', 80);
  if (has('description')) out.description = storeText(data.description, 'Description', 500, { required: false });
  if (has('cuisine')) out.cuisine = storeText(data.cuisine, 'Cuisine', 120);
  if (has('address')) out.address = storeText(data.address, 'Address', 240);
  if (has('city')) out.city = storeText(data.city, 'City', 60, { required: false });
  if (has('phone')) {
    const phone = data.phone === null ? '' : storeText(data.phone, 'Phone', 20, { required: false });
    if (phone && !PHONE.test(phone)) throw badStore('Enter a valid phone number.');
    out.phone = phone || null;
  }
  if (has('deliveryFee')) {
    if (!Number.isSafeInteger(data.deliveryFee) || data.deliveryFee < 0 || data.deliveryFee > 5000) throw badStore('Delivery fee must be whole rupees from 0 to 5000.');
    out.deliveryFee = data.deliveryFee;
  }
  if (has('avgPrepMinutes')) {
    if (!Number.isInteger(data.avgPrepMinutes) || data.avgPrepMinutes < 5 || data.avgPrepMinutes > 180) throw badStore('Preparation time must be 5 to 180 minutes.');
    out.avgPrepMinutes = data.avgPrepMinutes;
    out.prepTimeLabel = `${data.avgPrepMinutes}-${data.avgPrepMinutes + 10} min`;
  }
  if (has('imageRef')) out.imageRef = data.imageRef === null ? null : storeText(data.imageRef, 'Image', 200);
  if (has('logoUrl')) out.logoUrl = data.logoUrl === null ? null : storeText(data.logoUrl, 'Logo link', 500);
  if (has('coverUrl')) out.coverUrl = data.coverUrl === null ? null : storeText(data.coverUrl, 'Cover link', 500);
  if (has('symbol')) out.symbol = storeText(data.symbol, 'Symbol', 8, { required: false });
  if (has('location')) {
    const { lat, lng } = isPlainObject(data.location) ? data.location : {};
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) throw badStore('Location needs a latitude and longitude.');
    out.location = { lat, lng };
  }
  if (has('hours')) out.hours = hoursList(data.hours);
  const accepting = has('acceptingOrders') ? data.acceptingOrders : data.isAccepting;
  if (accepting !== undefined) out.acceptingOrders = Boolean(accepting);
  return out;
}

async function updateRestaurant({ ownerId, restaurantId, data }) {
  const changes = storeFields(data);
  if (!Object.keys(changes).length) throw fail.badRequest('NOTHING_TO_UPDATE', 'Provide at least one field to change.');
  const restaurant = await ownedRestaurant(ownerId, restaurantId);
  if (changes.acceptingOrders && restaurant.status !== 'active') throw fail.conflict('RESTAURANT_INACTIVE', 'This restaurant is not active yet.');
  await restaurantRef(restaurant.id).update({ ...changes, updatedAt: FieldValue.serverTimestamp() });
  return fromSnap(await restaurantRef(restaurant.id).get());
}

module.exports = {
  listActiveRestaurants, getRestaurant, listMenuItems, getMenuItem, findMenuItem, listCuisines, listTags,
  getRestaurantByOwner, listOwnerRestaurants, ownedRestaurant, listOwnerMenu, setAcceptingOrders, updateRestaurant,
  createMenuItem, updateMenuItem, setMenuItemAvailability, archiveMenuItem, reorderMenu,
};
