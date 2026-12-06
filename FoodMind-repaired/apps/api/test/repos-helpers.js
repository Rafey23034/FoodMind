// Shared setup for the Firestore repository tests. They run against the emulator only and use unique ids
// per test (no global wipe) because node --test runs the repos-*.test.js files in parallel.
const { randomUUID } = require('node:crypto');

const EMULATOR_SKIP = process.env.FIRESTORE_EMULATOR_HOST
  ? false
  : 'FIRESTORE_EMULATOR_HOST is not set: run through `firebase emulators:exec --only firestore` (see firebase/README.md).';

const suffix = () => randomUUID().replace(/-/g, '').slice(0, 10);
const attemptId = () => randomUUID();

// Seeds one fictional world: customer, two partners with a restaurant each, an approved rider and a pending one.
async function seedWorld() {
  const { adminDb } = require('../src/firebase');
  const db = adminDb();
  const p = suffix();
  const w = {
    p,
    customerId: `cust-${p}`,
    otherCustomerId: `cust2-${p}`,
    partnerId: `partner-${p}`,
    partner2Id: `partner2-${p}`,
    riderId: `rider-${p}`,
    rider2Id: `rider2-${p}`,
    pendingRiderId: `rider-pending-${p}`,
    restaurantId: `rest-${p}`,
    restaurant2Id: `rest2-${p}`,
    pausedRestaurantId: `rest-paused-${p}`,
    addressId: `home-${p}`,
    pasta: `pasta-${p}`,
    burger: `burger-${p}`,
    soldOut: `soldout-${p}`,
    archived: `archived-${p}`,
    foreign: `foreign-${p}`,
  };

  const now = new Date();
  const user = (name, role) => ({ name, email: `${name}@demo.test`, phone: '+920000000000', role, approvalStatus: 'approved', isDemo: true, createdAt: now, updatedAt: now });
  const item = (restaurantId, ownerId, id, over) => ({
    restaurantId, ownerId, name: id, category: 'Mains', price: 500, description: '', tags: [], options: [], available: true,
    status: 'active', sortOrder: 10, isDemo: true, createdAt: now, updatedAt: now, ...over,
  });
  const restaurant = (id, ownerId, over) => ({
    ownerId, name: `Rest ${id}`, cuisine: 'Test', description: '', location: { lat: 31.52, lng: 74.35 }, address: 'Fictional Plaza',
    phone: '+920000000001', deliveryFee: 150, prepTimeLabel: '20-30 min', ratingAverage: 4.5, ratingCount: 0,
    status: 'active', acceptingOrders: true, isDemo: true, createdAt: now, updatedAt: now, ...over,
  });

  const writes = {
    [`users/${w.customerId}`]: user('Customer One', 'customer'),
    [`users/${w.otherCustomerId}`]: user('Customer Two', 'customer'),
    [`users/${w.partnerId}`]: user('Partner One', 'partner'),
    [`users/${w.partner2Id}`]: user('Partner Two', 'partner'),
    [`users/${w.riderId}`]: user('Rider One', 'rider'),
    [`users/${w.rider2Id}`]: user('Rider Two', 'rider'),
    [`users/${w.customerId}/addresses/${w.addressId}`]: { label: 'Home', address: 'House 0, Fictional Street', lat: 31.47, lng: 74.27, isDefault: true, instructions: 'Demo', createdAt: now, updatedAt: now },
    [`riderProfiles/${w.riderId}`]: { vehicle: 'Demo Bike', approved: true, isOnline: false, ratingAverage: 4.9, isDemo: true },
    [`riderProfiles/${w.rider2Id}`]: { vehicle: 'Demo Bike 2', approved: true, isOnline: false, ratingAverage: 4.8, isDemo: true },
    [`riderProfiles/${w.pendingRiderId}`]: { vehicle: 'Demo Bike 3', approved: false, isOnline: false, ratingAverage: 0, isDemo: true },
    [`restaurants/${w.restaurantId}`]: restaurant(w.restaurantId, w.partnerId),
    [`restaurants/${w.restaurant2Id}`]: restaurant(w.restaurant2Id, w.partner2Id),
    [`restaurants/${w.pausedRestaurantId}`]: restaurant(w.pausedRestaurantId, w.partnerId, { status: 'paused' }),
    [`restaurants/${w.restaurantId}/menuItems/${w.pasta}`]: item(w.restaurantId, w.partnerId, w.pasta, {
      name: 'Creamy Pasta', price: 1000, sortOrder: 10,
      options: [{ id: 'extra-chicken', name: 'Extra Chicken', priceDelta: 200, available: true }, { id: 'truffle', name: 'Truffle', priceDelta: 300, available: false }],
    }),
    [`restaurants/${w.restaurantId}/menuItems/${w.burger}`]: item(w.restaurantId, w.partnerId, w.burger, { name: 'Zinger Burger', price: 500, sortOrder: 20 }),
    [`restaurants/${w.restaurantId}/menuItems/${w.soldOut}`]: item(w.restaurantId, w.partnerId, w.soldOut, { available: false, sortOrder: 30 }),
    [`restaurants/${w.restaurantId}/menuItems/${w.archived}`]: item(w.restaurantId, w.partnerId, w.archived, { status: 'archived', available: false, sortOrder: 40 }),
    [`restaurants/${w.restaurant2Id}/menuItems/${w.foreign}`]: item(w.restaurant2Id, w.partner2Id, w.foreign, { name: 'Other Dish', price: 300 }),
  };
  await Promise.all(Object.entries(writes).map(([path, data]) => db.doc(path).set(data)));
  return w;
}

const checkoutRequest = (w, over = {}) => ({
  restaurantId: w.restaurantId,
  addressId: w.addressId,
  items: [{ menuItemId: w.pasta, quantity: 2, optionIds: ['extra-chicken'] }],
  note: 'Ring the bell',
  ...over,
});

module.exports = { EMULATOR_SKIP, suffix, attemptId, seedWorld, checkoutRequest };
