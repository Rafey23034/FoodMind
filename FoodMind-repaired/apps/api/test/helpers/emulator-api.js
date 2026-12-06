// Shared setup for the route tests that need the Auth + Firestore emulators (run through `firebase emulators:exec`).
// They start the real Express app on an ephemeral port and sign in with real emulator ID tokens.
// Test files run in parallel against one emulator, so every test uses unique ids and asserts with "includes", not totals.
const http = require('node:http');
const { randomUUID } = require('node:crypto');

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const EMULATORS_SKIP = authHost && process.env.FIRESTORE_EMULATOR_HOST
  ? false
  : 'Auth/Firestore emulators are not configured: run through `firebase emulators:exec --only auth,firestore` (see firebase/README.md).';

const suffix = () => randomUUID().replace(/-/g, '').slice(0, 10);

async function startApi(t) {
  const app = require('../../src/app');
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;

  async function call(path, { token, method = 'GET', body } = {}) {
    const response = await fetch(base + path, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: response.status, json };
  }

  // Registers an Auth emulator user and creates its profile through the real POST /auth/profile.
  async function signUp(role, name = `Test ${role}`) {
    const email = `${role}-${suffix()}@foodmind.test`;
    const response = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'DemoPass123!', returnSecureToken: true }),
    });
    if (response.status !== 200) throw new Error(`Auth emulator signUp failed: ${response.status}`);
    const { idToken, localId } = await response.json();
    const profile = await call('/auth/profile', { method: 'POST', token: idToken, body: { name, phone: '+920000000555', role } });
    if (profile.status !== 201) throw new Error(`POST /auth/profile failed: ${profile.status}`);
    return { uid: localId, token: idToken, email, name };
  }

  return { base, call, signUp };
}

// Direct Admin SDK seeding for restaurants and menu items (the API creates restaurants only on approval).
async function seedRestaurant(ownerId, over = {}) {
  const { adminDb } = require('../../src/firebase');
  const id = over.id || `rest-${suffix()}`;
  const { id: ignored, ...rest } = over;
  const now = new Date();
  await adminDb().doc(`restaurants/${id}`).set({
    ownerId, name: `Rest ${id}`, cuisine: 'Test Cuisine', description: 'Fictional', location: { lat: 31.52, lng: 74.35 },
    address: 'Fictional Plaza', phone: '+920000000001', deliveryFee: 150, prepTimeLabel: '25-35 min', ratingAverage: 4.5, ratingCount: 2,
    status: 'active', acceptingOrders: true, isDemo: true, createdAt: now, updatedAt: now, ...rest,
  });
  return id;
}

async function seedItem(restaurantId, ownerId, over = {}) {
  const { adminDb } = require('../../src/firebase');
  const id = over.id || `item-${suffix()}`;
  const { id: ignored, ...rest } = over;
  const now = new Date();
  await adminDb().doc(`restaurants/${restaurantId}/menuItems/${id}`).set({
    restaurantId, ownerId, name: `Dish ${id}`, category: 'Mains', price: 500, description: '', tags: [], options: [],
    available: true, status: 'active', sortOrder: 10, isDemo: true, createdAt: now, updatedAt: now, ...rest,
  });
  return id;
}

module.exports = { EMULATORS_SKIP, suffix, startApi, seedRestaurant, seedItem };
