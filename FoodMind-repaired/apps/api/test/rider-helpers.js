// Shared setup for the rider/dispatch emulator tests (Auth + Firestore emulators only, never the cloud).
const http = require('node:http');
const { randomUUID } = require('node:crypto');
const { Timestamp } = require('firebase-admin/firestore');
const { EMULATOR_SKIP, seedWorld, attemptId, checkoutRequest } = require('./repos-helpers');

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const SKIP = EMULATOR_SKIP || (authHost ? false : 'FIREBASE_AUTH_EMULATOR_HOST is not set: run through `firebase emulators:exec --only auth,firestore`.');

// Dispatch looks at every online rider, so tests run side by side in one emulator would otherwise see each
// other's riders. Each test gets its own random "city" far from the others (radius is 5 km).
function uniqueSpot() {
  return { lat: 24 + Math.random() * 12, lng: 62 + Math.random() * 14 };
}
const near = (spot, metres) => ({ lat: spot.lat + metres / 111000, lng: spot.lng });

async function startApi(t) {
  const app = require('../src/app');
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const call = async (path, { token, method = 'GET', body } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, json: await response.json() };
  };
  return { base, call };
}

async function signUp(call, role, name) {
  const response = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${role}-${randomUUID()}@foodmind.test`, password: 'DemoPass123!', returnSecureToken: true }),
  });
  if (response.status !== 200) throw new Error(`Auth emulator signUp failed: ${response.status}`);
  const { idToken, localId } = await response.json();
  const created = await call('/auth/profile', { method: 'POST', token: idToken, body: { name, phone: '0300', role } });
  if (created.status !== 201) throw new Error(`/auth/profile failed: ${created.status}`);
  return { uid: localId, token: idToken };
}

// A real Auth rider plus an operational profile document (approval normally comes from the demo-approve flow).
async function newRider(call, { name = 'Test Rider', approved = true, isOnline = false, spot = null } = {}) {
  const { adminDb } = require('../src/firebase');
  const rider = await signUp(call, 'rider', name);
  await adminDb().doc(`riderProfiles/${rider.uid}`).set({
    vehicle: 'Demo Bike', approved, isOnline, ratingAverage: 4.8, isDemo: true,
    ...(spot ? { lastLocation: { lat: spot.lat, lng: spot.lng, accuracyM: null, simulated: false }, lastLocationAt: Timestamp.now() } : {}),
  });
  return rider;
}

// A rider document without an Auth account, for repo-level dispatch tests.
async function seedRider(id, { approved = true, isOnline = true, spot, seenAgoMs = 0 } = {}) {
  const { adminDb } = require('../src/firebase');
  await adminDb().doc(`users/${id}`).set({ name: `Rider ${id}`, email: `${id}@demo.test`, phone: '+920000000000', role: 'rider', approvalStatus: 'approved', isDemo: true });
  await adminDb().doc(`riderProfiles/${id}`).set({
    vehicle: 'Demo Bike', approved, isOnline, ratingAverage: 4.5, isDemo: true,
    ...(spot ? { lastLocation: { lat: spot.lat, lng: spot.lng, accuracyM: null, simulated: false }, lastLocationAt: Timestamp.fromMillis(Date.now() - seenAgoMs) } : {}),
  });
  return id;
}

// World whose restaurant sits at `spot`; resolves { w, partner, order } with the order placed and moved to `status`.
async function worldAt(spot) {
  const { adminDb } = require('../src/firebase');
  const w = await seedWorld();
  await adminDb().doc(`restaurants/${w.restaurantId}`).update({ location: { lat: spot.lat, lng: spot.lng } });
  return { w, partner: { role: 'partner', id: w.partnerId } };
}

async function placeOrder(w, partner, status = 'ready') {
  const orders = require('../src/repos/orders');
  const order = await orders.createOrder({ customerId: w.customerId, checkoutAttemptId: attemptId(), request: checkoutRequest(w) });
  if (status === 'placed') return order;
  await orders.transitionOrder({ orderId: order.id, actor: partner, to: 'preparing' });
  if (status === 'preparing') return orders.getOrder({ orderId: order.id, actor: { role: 'customer', id: w.customerId } });
  return orders.transitionOrder({ orderId: order.id, actor: partner, to: 'ready' });
}

module.exports = { SKIP, uniqueSpot, near, startApi, signUp, newRider, seedRider, worldAt, placeOrder };
