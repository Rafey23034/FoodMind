// Shared setup for the order route tests that run against the Auth + Firestore emulators (never the cloud):
// real Firebase ID tokens from the Auth emulator, accounts created through POST /auth/profile, fictional venue data.
const http = require('node:http');
const { randomUUID } = require('node:crypto');

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const EMULATOR_SKIP = authHost && process.env.FIRESTORE_EMULATOR_HOST
  ? false
  : 'Auth/Firestore emulators are not configured: run through `firebase emulators:exec --only auth,firestore` (see firebase/README.md).';

async function startApi(t) {
  const app = require('../../src/app');
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;

  // Resolves { status, headers, json, body }: `json` is null and `body` holds the raw bytes for non-JSON responses.
  return async function call(path, { token, method = 'GET', body, headers = {} } = {}) {
    const response = await fetch(base + path, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const bytes = Buffer.from(await response.arrayBuffer());
    const isJson = (response.headers.get('content-type') || '').includes('json');
    return { status: response.status, headers: response.headers, json: isJson ? JSON.parse(bytes.toString()) : null, body: bytes };
  };
}

// A new Auth-emulator account with a profile of the given role. Returns { uid, token, email }.
async function signUp(call, role, name = `${role} test`) {
  const email = `${role}-${randomUUID().slice(0, 8)}@foodmind.test`;
  const response = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'DemoPass123!', returnSecureToken: true }),
  });
  if (response.status !== 200) throw new Error(`signUp failed: ${response.status}`);
  const account = await response.json();
  const created = await call('/auth/profile', { method: 'POST', token: account.idToken, body: { name, phone: '0300', role } });
  if (created.status !== 201) throw new Error(`profile failed: ${created.status}`);
  return { uid: account.localId, token: account.idToken, email };
}

// One restaurant owned by `partner` with two dishes and a delivery address for `customer`.
async function seedVenue({ partner, customer, restaurantOver = {} }) {
  const { adminDb } = require('../../src/firebase');
  const db = adminDb();
  const id = randomUUID().slice(0, 8);
  const now = new Date();
  const w = { restaurantId: `rest-${id}`, pasta: `pasta-${id}`, burger: `burger-${id}`, addressId: `home-${id}` };
  const item = (itemId, over) => ({
    restaurantId: w.restaurantId, ownerId: partner.uid, name: itemId, category: 'Mains', price: 500, description: '', tags: [], options: [],
    available: true, status: 'active', sortOrder: 10, isDemo: true, createdAt: now, updatedAt: now, ...over,
  });
  await Promise.all([
    db.doc(`restaurants/${w.restaurantId}`).set({
      ownerId: partner.uid, name: `Rest ${id}`, cuisine: 'Test', description: '', location: { lat: 31.47, lng: 74.27 }, address: 'Fictional Plaza',
      phone: '+920000000001', deliveryFee: 150, prepTimeLabel: '20-30 min', ratingAverage: 0, ratingCount: 0,
      status: 'active', acceptingOrders: true, isDemo: true, createdAt: now, updatedAt: now, ...restaurantOver,
    }),
    db.doc(`restaurants/${w.restaurantId}/menuItems/${w.pasta}`).set(item(w.pasta, {
      name: 'Creamy Pasta', price: 1000,
      options: [{ id: 'extra-chicken', name: 'Extra Chicken', priceDelta: 200, available: true }, { id: 'truffle', name: 'Truffle', priceDelta: 300, available: false }],
    })),
    db.doc(`restaurants/${w.restaurantId}/menuItems/${w.burger}`).set(item(w.burger, { name: 'Zinger Burger', price: 500 })),
    db.doc(`users/${customer.uid}/addresses/${w.addressId}`).set({
      label: 'Home', address: 'House 0, Fictional Street', lat: 31.52, lng: 74.35, isDefault: true, instructions: 'Gate 2', createdAt: now, updatedAt: now,
    }),
  ]);
  return w;
}

// An approved rider (account + Firestore profile) for lifecycle tests that need a delivery.
async function seedApprovedRider(call) {
  const { adminDb } = require('../../src/firebase');
  const rider = await signUp(call, 'rider', 'Rider Test');
  await adminDb().doc(`riderProfiles/${rider.uid}`).set({ vehicle: 'Demo Bike', approved: true, isOnline: true, ratingAverage: 0, isDemo: true });
  return rider;
}

// Walks a placed order through the whole lifecycle: the partner accepts and marks it ready over HTTP, the rider
// claims, picks up (with the code the partner sees) and delivers through the repo. Returns the delivered order.
async function deliverOrder(call, { partner, rider, orderId }) {
  const orders = require('../../src/repos/orders');
  const as = { token: partner.token, method: 'POST' };
  await call(`/partner/orders/${orderId}/accept`, { ...as, body: { prepMinutes: 15 } });
  await orders.acceptDelivery({ orderId, riderId: rider.uid });
  await call(`/partner/orders/${orderId}/ready`, as);
  const { pickupCode } = (await call(`/partner/orders/${orderId}`, { token: partner.token })).json.order;
  const actor = { role: 'rider', id: rider.uid };
  await orders.transitionOrder({ orderId, actor, to: 'picked_up', pickupCode });
  return orders.transitionOrder({ orderId, actor, to: 'delivered' });
}

const checkoutBody = (w, over = {}) => ({
  checkoutAttemptId: randomUUID(),
  restaurantId: w.restaurantId,
  addressId: w.addressId,
  items: [{ menuItemId: w.pasta, quantity: 2, optionIds: ['extra-chicken'] }],
  note: 'Ring the bell',
  ...over,
});

module.exports = { EMULATOR_SKIP, startApi, signUp, seedVenue, seedApprovedRider, deliverOrder, checkoutBody };
