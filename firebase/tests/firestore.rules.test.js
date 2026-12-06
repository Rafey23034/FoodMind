'use strict';
// Firestore rules tests. Run through the emulator (see firebase/README.md):
//   npx firebase emulators:exec --only firestore --project foodmind-d01fc "node --test firebase/tests/firestore.rules.test.js"
// Needs devDependencies: firebase-tools, @firebase/rules-unit-testing, firebase.
const { test, before, after, beforeEach, describe } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const {
  doc, getDoc, getDocs, collection, collectionGroup, query, where,
  setDoc, updateDoc, deleteDoc, addDoc, serverTimestamp,
} = require('firebase/firestore');

const PROJECT_ID = 'foodmind-d01fc';
const [HOST, PORT] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');

let env;

const as = (uid, role) => env.authenticatedContext(uid, role ? { role } : {}).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const customer = () => as('cust-1', 'customer');
const otherCustomer = () => as('cust-2', 'customer');
const partner = () => as('partner-1', 'partner');
const otherPartner = () => as('partner-2', 'partner');
const rider = () => as('rider-1', 'rider');
const otherRider = () => as('rider-2', 'rider');

async function seed() {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const writes = {
      'users/cust-1': { name: 'Demo Customer', phone: '+920000000101', role: 'customer', status: 'active', isDemo: true, updatedAt: new Date() },
      'users/cust-2': { name: 'Other Customer', role: 'customer', status: 'active', isDemo: true, updatedAt: new Date() },
      'users/cust-1/addresses/home': { label: 'Home', address: 'Fictional Street', lat: 31.5, lng: 74.3, isDemo: true },
      'restaurants/rest-1': { ownerId: 'partner-1', name: 'Rest One', status: 'active', isDemo: true },
      'restaurants/rest-2': { ownerId: 'partner-2', name: 'Rest Two', status: 'active', isDemo: true },
      'restaurants/rest-hidden': { ownerId: 'partner-1', name: 'Hidden', status: 'paused', isDemo: true },
      'restaurants/rest-1/menuItems/dish-1': { restaurantId: 'rest-1', ownerId: 'partner-1', name: 'Dish', price: 500, category: 'Pasta', status: 'active', available: true, sortOrder: 10 },
      'restaurants/rest-1/menuItems/dish-old': { restaurantId: 'rest-1', ownerId: 'partner-1', name: 'Old', price: 100, category: 'Pasta', status: 'archived', available: false, sortOrder: 20 },
      'orders/order-1': { customerId: 'cust-1', restaurantId: 'rest-1', partnerId: 'partner-1', riderId: 'rider-1', status: 'preparing', total: 1250, items: [{ name: 'Dish', unitPrice: 500, quantity: 2 }] },
      'orders/order-2': { customerId: 'cust-2', restaurantId: 'rest-2', partnerId: 'partner-2', riderId: null, status: 'placed', total: 900, items: [] },
      'deliveryOffers/order-2_rider-1': { orderId: 'order-2', riderId: 'rider-1', status: 'pending' },
      'deliveryLocations/order-1': { customerId: 'cust-1', partnerId: 'partner-1', riderId: 'rider-1', lat: 31.5, lng: 74.3, simulated: true },
      'checkoutAttempts/attempt-1': { uid: 'cust-1', orderId: 'order-1' },
      'rewardLedger/entry-1': { userId: 'cust-1', orderId: 'order-1', points: 10 },
      'reviews/review-1': { customerId: 'cust-1', partnerId: 'partner-1', restaurantId: 'rest-1', orderId: 'order-1', rating: 5 },
      'riderProfiles/rider-1': { vehicle: 'Demo Motorbike', approved: true },
    };
    for (const [docPath, data] of Object.entries(writes)) await setDoc(doc(db, docPath), data);
  });
}

before(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { host: HOST, port: Number(PORT), rules: fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8') },
  });
});

after(async () => { if (env) await env.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await seed();
});

describe('anonymous access', () => {
  test('cannot read private data', async () => {
    const db = anon();
    await assertFails(getDoc(doc(db, 'orders/order-1')));
    await assertFails(getDoc(doc(db, 'users/cust-1')));
    await assertFails(getDoc(doc(db, 'users/cust-1/addresses/home')));
    await assertFails(getDocs(query(collection(db, 'orders'), where('customerId', '==', 'cust-1'))));
    await assertFails(getDoc(doc(db, 'rewardLedger/entry-1')));
  });

  test('cannot write anything', async () => {
    const db = anon();
    await assertFails(setDoc(doc(db, 'orders/new-order'), { customerId: 'cust-1', total: 1 }));
    await assertFails(setDoc(doc(db, 'restaurants/rest-x'), { name: 'x', status: 'active' }));
  });
});

describe('customer', () => {
  test('reads own order by id and by scoped query', async () => {
    const db = customer();
    await assertSucceeds(getDoc(doc(db, 'orders/order-1')));
    await assertSucceeds(getDocs(query(collection(db, 'orders'), where('customerId', '==', 'cust-1'))));
  });

  test('cannot read another customer\'s orders', async () => {
    const db = customer();
    await assertFails(getDoc(doc(db, 'orders/order-2')));
    await assertFails(getDocs(query(collection(db, 'orders'), where('customerId', '==', 'cust-2'))));
    await assertFails(getDocs(collection(db, 'orders')));
  });

  test('cannot write order status, price or create/delete orders', async () => {
    const db = customer();
    await assertFails(updateDoc(doc(db, 'orders/order-1'), { status: 'delivered' }));
    await assertFails(updateDoc(doc(db, 'orders/order-1'), { total: 1 }));
    await assertFails(updateDoc(doc(db, 'orders/order-1'), { 'items.0.unitPrice': 1 }));
    await assertFails(setDoc(doc(db, 'orders/forged'), { customerId: 'cust-1', restaurantId: 'rest-1', partnerId: 'partner-1', total: 1, status: 'placed' }));
    await assertFails(deleteDoc(doc(db, 'orders/order-1')));
  });

  test('cannot read or write backend-only collections', async () => {
    const db = customer();
    await assertFails(getDoc(doc(db, 'checkoutAttempts/attempt-1')));
    await assertFails(setDoc(doc(db, 'rewardLedger/forged'), { userId: 'cust-1', points: 9999 }));
    await assertFails(setDoc(doc(db, 'vouchers/forged'), { ownerId: 'cust-1', value: 9999 }));
    await assertFails(setDoc(doc(db, 'deliveryLocations/order-1'), { customerId: 'cust-1', partnerId: 'partner-1', riderId: 'rider-1', lat: 0, lng: 0 }));
    await assertFails(setDoc(doc(db, 'unknownCollection/x'), { a: 1 }));
  });

  test('reads own ledger, reviews, profile and addresses only', async () => {
    const db = customer();
    await assertSucceeds(getDoc(doc(db, 'rewardLedger/entry-1')));
    await assertSucceeds(getDoc(doc(db, 'reviews/review-1')));
    await assertSucceeds(getDoc(doc(db, 'users/cust-1')));
    await assertSucceeds(getDoc(doc(db, 'users/cust-1/addresses/home')));
    await assertFails(getDoc(doc(db, 'users/cust-2')));
    await assertFails(getDoc(doc(otherCustomer(), 'users/cust-1/addresses/home')));
    await assertFails(getDoc(doc(otherCustomer(), 'reviews/review-1')));
    await assertFails(getDoc(doc(otherCustomer(), 'rewardLedger/entry-1')));
  });

  test('can manage own validated addresses but not invalid or foreign ones', async () => {
    const db = customer();
    const base = { label: 'Work', address: 'Fictional Office', lat: 31.5, lng: 74.3 };
    const stamps = () => ({ createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    await assertSucceeds(setDoc(doc(db, 'users/cust-1/addresses/work'), { ...base, ...stamps() }));
    await assertSucceeds(updateDoc(doc(db, 'users/cust-1/addresses/work'), { label: 'Office', updatedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(doc(db, 'users/cust-1/addresses/work')));
    await assertFails(setDoc(doc(db, 'users/cust-1/addresses/bad-lat'), { ...base, lat: 200, ...stamps() }));
    await assertFails(setDoc(doc(db, 'users/cust-1/addresses/extra'), { ...base, role: 'partner', ...stamps() }));
    await assertFails(setDoc(doc(db, 'users/cust-2/addresses/work'), { ...base, ...stamps() }));
  });
});

describe('role escalation and profile writes', () => {
  test('cannot change role, status or any privileged profile field', async () => {
    const db = customer();
    await assertFails(updateDoc(doc(db, 'users/cust-1'), { role: 'partner', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, 'users/cust-1'), { status: 'admin', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, 'users/cust-1'), { name: 'Name', role: 'rider', updatedAt: serverTimestamp() }));
  });

  test('cannot create a profile document with a chosen role', async () => {
    await assertFails(setDoc(doc(as('new-user', 'customer'), 'users/new-user'), { name: 'New', role: 'partner' }));
    await assertFails(setDoc(doc(as('new-user'), 'users/new-user'), { name: 'New', role: 'rider' }));
  });

  test('cannot edit another user\'s profile', async () => {
    await assertFails(updateDoc(doc(otherCustomer(), 'users/cust-1'), { name: 'Hacked', updatedAt: serverTimestamp() }));
  });

  test('can update own name and phone with a server timestamp', async () => {
    const db = customer();
    await assertSucceeds(updateDoc(doc(db, 'users/cust-1'), { name: 'Renamed Customer', phone: '+920000000999', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, 'users/cust-1'), { name: 'No timestamp' }));
    await assertFails(updateDoc(doc(db, 'users/cust-1'), { name: '', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, 'users/cust-1'), { phone: 'not a phone!', updatedAt: serverTimestamp() }));
  });

  test('a user without the role claim cannot read orders', async () => {
    await assertFails(getDoc(doc(as('cust-1'), 'orders/order-1')));
  });

  test('a claim for a different role does not grant access', async () => {
    await assertFails(getDoc(doc(as('cust-1', 'rider'), 'orders/order-1')));
    await assertFails(getDoc(doc(as('rider-1', 'customer'), 'orders/order-1')));
  });
});

describe('partner', () => {
  test('reads own restaurant orders, not other restaurants\'', async () => {
    await assertSucceeds(getDoc(doc(partner(), 'orders/order-1')));
    await assertSucceeds(getDocs(query(collection(partner(), 'orders'), where('partnerId', '==', 'partner-1'))));
    await assertFails(getDoc(doc(partner(), 'orders/order-2')));
    await assertFails(getDoc(doc(otherPartner(), 'orders/order-1')));
    await assertFails(getDocs(query(collection(partner(), 'orders'), where('partnerId', '==', 'partner-2'))));
  });

  test('cannot mutate orders, restaurants or menu items directly', async () => {
    const db = partner();
    await assertFails(updateDoc(doc(db, 'orders/order-1'), { status: 'ready' }));
    await assertFails(updateDoc(doc(db, 'restaurants/rest-1'), { name: 'Renamed' }));
    await assertFails(updateDoc(doc(db, 'restaurants/rest-1/menuItems/dish-1'), { price: 1 }));
    await assertFails(addDoc(collection(db, 'restaurants/rest-1/menuItems'), { name: 'New', status: 'active', ownerId: 'partner-1', restaurantId: 'rest-1' }));
  });

  test('sees own inactive restaurant and archived items, others do not', async () => {
    await assertSucceeds(getDoc(doc(partner(), 'restaurants/rest-hidden')));
    await assertSucceeds(getDoc(doc(partner(), 'restaurants/rest-1/menuItems/dish-old')));
    await assertFails(getDoc(doc(otherPartner(), 'restaurants/rest-hidden')));
    await assertFails(getDoc(doc(otherPartner(), 'restaurants/rest-1/menuItems/dish-old')));
  });

  test('reads reviews about own restaurant only', async () => {
    await assertSucceeds(getDoc(doc(partner(), 'reviews/review-1')));
    await assertFails(getDoc(doc(otherPartner(), 'reviews/review-1')));
  });
});

describe('rider', () => {
  test('reads assigned order and own offers/profile', async () => {
    await assertSucceeds(getDoc(doc(rider(), 'orders/order-1')));
    await assertSucceeds(getDocs(query(collection(rider(), 'orders'), where('riderId', '==', 'rider-1'))));
    await assertSucceeds(getDoc(doc(rider(), 'deliveryOffers/order-2_rider-1')));
    await assertSucceeds(getDoc(doc(rider(), 'riderProfiles/rider-1')));
    await assertSucceeds(getDoc(doc(rider(), 'deliveryLocations/order-1')));
  });

  test('cannot read unassigned or other riders\' orders', async () => {
    await assertFails(getDoc(doc(rider(), 'orders/order-2')));
    await assertFails(getDoc(doc(otherRider(), 'orders/order-1')));
    await assertFails(getDocs(collection(rider(), 'orders')));
    await assertFails(getDocs(query(collection(rider(), 'orders'), where('riderId', '==', null))));
  });

  test('cannot see or alter offers of other riders, or accept directly', async () => {
    await assertFails(getDoc(doc(otherRider(), 'deliveryOffers/order-2_rider-1')));
    await assertFails(getDoc(doc(customer(), 'deliveryOffers/order-2_rider-1')));
    await assertFails(updateDoc(doc(rider(), 'deliveryOffers/order-2_rider-1'), { status: 'accepted' }));
    await assertFails(updateDoc(doc(rider(), 'orders/order-2'), { riderId: 'rider-1' }));
    await assertFails(getDoc(doc(otherRider(), 'deliveryLocations/order-1')));
    await assertFails(getDoc(doc(otherRider(), 'riderProfiles/rider-1')));
  });
});

describe('public browsing', () => {
  test('anyone can read active restaurants and active menu items', async () => {
    const db = anon();
    await assertSucceeds(getDoc(doc(db, 'restaurants/rest-1')));
    await assertSucceeds(getDocs(query(collection(db, 'restaurants'), where('status', '==', 'active'))));
    await assertSucceeds(getDoc(doc(db, 'restaurants/rest-1/menuItems/dish-1')));
    await assertSucceeds(getDocs(query(collection(db, 'restaurants/rest-1/menuItems'), where('status', '==', 'active'))));
    await assertSucceeds(getDocs(query(collectionGroup(db, 'menuItems'), where('status', '==', 'active'))));
  });

  test('inactive restaurants and archived items stay hidden', async () => {
    const db = anon();
    await assertFails(getDoc(doc(db, 'restaurants/rest-hidden')));
    await assertFails(getDoc(doc(db, 'restaurants/rest-1/menuItems/dish-old')));
    await assertFails(getDocs(collection(db, 'restaurants')));
    await assertFails(getDocs(collection(db, 'restaurants/rest-1/menuItems')));
  });

  test('nobody can write restaurants or menu items from a client', async () => {
    for (const db of [anon(), customer(), partner(), rider()]) {
      await assertFails(setDoc(doc(db, 'restaurants/rest-new'), { ownerId: 'partner-1', name: 'x', status: 'active' }));
      await assertFails(updateDoc(doc(db, 'restaurants/rest-1/menuItems/dish-1'), { price: 1 }));
      await assertFails(deleteDoc(doc(db, 'restaurants/rest-1')));
    }
  });
});
