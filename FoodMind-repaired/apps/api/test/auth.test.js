const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { FieldValue } = require('firebase-admin/firestore');
const app = require('../src/app');
const authService = require('../src/services/auth');
const { setAuthDeps, authenticate, requireRole } = require('../src/middleware/auth');

const tokenError = code => Object.assign(new Error(code), { code });

const identities = {
  'customer-token': { uid: 'u-customer', email: 'cara@food.com', name: 'Cara', role: 'customer' },
  'partner-token': { uid: 'u-partner', email: 'pat@food.com', role: 'partner' },
  'new-token': { uid: 'u-new', email: 'new@food.com' },
  'claim-only-token': { uid: 'u-claim', email: 'claim@food.com', role: 'rider' },
};

function stubVerifier(t, legacyIdForEmail = async () => 77) {
  const restore = setAuthDeps({
    verifyIdToken: async token => {
      if (token === 'expired-token') throw tokenError('auth/id-token-expired');
      if (token === 'outage-token') throw new Error('certificate fetch failed');
      if (identities[token]) return identities[token];
      throw tokenError('auth/argument-error');
    },
    legacyIdForEmail,
  });
  t.after(restore);
}

// In-memory stand-in for adminAuth()/adminDb(): documents by path plus the custom claims that were set.
function stubFirebase(t, seed = {}) {
  const docs = new Map(Object.entries(seed));
  const claims = [];
  const ref = path => ({ path, get: async () => ({ exists: docs.has(path), data: () => docs.get(path) }) });
  const tx = { get: reference => reference.get(), set: (reference, data) => docs.set(reference.path, data) };
  const previous = { ...authService.deps };
  authService.deps.db = () => ({
    collection: name => ({ doc: id => ref(`${name}/${id}`) }),
    runTransaction: async work => work(tx),
  });
  authService.deps.auth = () => ({ setCustomUserClaims: async (uid, value) => { claims.push([uid, value]); } });
  t.after(() => Object.assign(authService.deps, previous));
  return { docs, claims };
}

async function start(t) {
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  return async (path, { token, method = 'GET', body, headers = {} } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: response.status, json, headers: response.headers };
  };
}

const customerProfile = { role: 'customer', name: 'Cara Diner', email: 'cara@food.com', phone: '0300', approvalStatus: 'approved' };

test('missing or malformed Authorization headers are 401 UNAUTHENTICATED', async t => {
  stubVerifier(t);
  const call = await start(t);
  for (const headers of [{}, { Authorization: 'Token abc' }, { Authorization: 'Bearer' }, { Authorization: 'Bearer ' }]) {
    const response = await call('/api/v1/auth/me', { headers });
    assert.equal(response.status, 401);
    assert.equal(response.json.code, 'UNAUTHENTICATED');
  }
});

test('expired and invalid ID tokens are 401 UNAUTHENTICATED with different messages', async t => {
  stubVerifier(t);
  const call = await start(t);
  const expired = await call('/api/v1/auth/me', { token: 'expired-token' });
  assert.equal(expired.status, 401);
  assert.equal(expired.json.code, 'UNAUTHENTICATED');
  assert.match(expired.json.error, /expired/i);
  const invalid = await call('/api/v1/auth/me', { token: 'garbage' });
  assert.equal(invalid.status, 401);
  assert.equal(invalid.json.code, 'UNAUTHENTICATED');
  assert.doesNotMatch(invalid.json.error, /expired/i);
});

test('a verifier outage is a 503, not a misleading 401', async t => {
  stubVerifier(t);
  const call = await start(t);
  const response = await call('/api/v1/auth/me', { token: 'outage-token' });
  assert.equal(response.status, 503);
});

test('a valid token with a profile sets req.user and GET /auth/me returns the API user shape', async t => {
  stubVerifier(t);
  stubFirebase(t, { 'users/u-customer': customerProfile });
  const call = await start(t);
  const response = await call('/api/v1/auth/me', { token: 'customer-token' });
  assert.equal(response.status, 200);
  assert.deepEqual(response.json, {
    user: {
      id: 'u-customer', name: 'Cara Diner', email: 'cara@food.com', role: 'customer',
      phone: '0300', avatarUrl: null, approvalStatus: 'approved',
    },
  });

  let seen;
  await new Promise((resolve, reject) => {
    const req = { headers: { authorization: 'Bearer customer-token' } };
    authenticate(req, {}, error => { seen = req.user; error ? reject(error) : resolve(); });
  });
  assert.deepEqual(seen, {
    id: 'u-customer', role: 'customer', email: 'cara@food.com', name: 'Cara Diner', approvalStatus: 'approved',
  });
});

test('the role claim alone identifies the user, and partner/rider approval defaults to pending', async t => {
  stubVerifier(t);
  stubFirebase(t);
  const call = await start(t);
  const response = await call('/api/v1/auth/me', { token: 'claim-only-token' });
  assert.equal(response.status, 200);
  assert.equal(response.json.user.role, 'rider');
  assert.equal(response.json.user.approvalStatus, 'pending');
});

test('requireRole rejects other roles with 403', async t => {
  stubVerifier(t);
  stubFirebase(t, { 'users/u-partner': { role: 'partner', name: 'Pat', approvalStatus: 'approved' } });
  const call = await start(t);
  const response = await call('/api/v1/addresses', { token: 'partner-token' });
  assert.equal(response.status, 403);
  const unit = [];
  requireRole('rider')({ user: { role: 'customer' } }, {}, error => unit.push(error));
  assert.equal(unit[0].status, 403);
  requireRole('rider')({}, {}, error => unit.push(error));
  assert.equal(unit[1].status, 401);
});

test('a valid token without a profile: /auth/me is 404 PROFILE_REQUIRED, other routes 403', async t => {
  stubVerifier(t);
  stubFirebase(t);
  const call = await start(t);
  const me = await call('/api/v1/auth/me', { token: 'new-token' });
  assert.equal(me.status, 404);
  assert.equal(me.json.code, 'PROFILE_REQUIRED');
  const orders = await call('/api/v1/orders', { token: 'new-token' });
  assert.equal(orders.status, 403);
  assert.equal(orders.json.code, 'PROFILE_REQUIRED');
});

test('POST /auth/profile creates users/{uid} with server timestamps and sets the role claim', async t => {
  stubVerifier(t);
  const { docs, claims } = stubFirebase(t);
  const call = await start(t);
  const response = await call('/api/v1/auth/profile', {
    method: 'POST', token: 'new-token', body: { name: '  Nadia Rider ', phone: '0301', role: 'rider' },
  });
  assert.equal(response.status, 201);
  assert.deepEqual(response.json.user, {
    id: 'u-new', name: 'Nadia Rider', email: 'new@food.com', role: 'rider',
    phone: '0301', avatarUrl: null, approvalStatus: 'pending',
  });
  assert.deepEqual(claims, [['u-new', { role: 'rider' }]]);
  const doc = docs.get('users/u-new');
  assert.deepEqual(
    { role: doc.role, name: doc.name, email: doc.email, phone: doc.phone, approvalStatus: doc.approvalStatus },
    { role: 'rider', name: 'Nadia Rider', email: 'new@food.com', phone: '0301', approvalStatus: 'pending' }
  );
  assert.ok(doc.createdAt.isEqual(FieldValue.serverTimestamp()));
  assert.ok(doc.updatedAt.isEqual(FieldValue.serverTimestamp()));
});

test('customers are approved immediately and partners start pending', async t => {
  stubVerifier(t);
  const { docs } = stubFirebase(t);
  const call = await start(t);
  const customer = await call('/api/v1/auth/profile', { method: 'POST', token: 'new-token', body: { name: 'Newbie', role: 'customer' } });
  assert.equal(customer.json.user.approvalStatus, 'approved');
  assert.equal(customer.json.user.phone, null);
  docs.clear();
  const partner = await call('/api/v1/auth/profile', { method: 'POST', token: 'new-token', body: { name: 'Newbie', role: 'partner' } });
  assert.equal(partner.json.user.approvalStatus, 'pending');
});

test('a role is set once: a different role is 409, the same role is idempotent', async t => {
  stubVerifier(t);
  const { docs, claims } = stubFirebase(t, { 'users/u-customer': customerProfile });
  const call = await start(t);
  const conflict = await call('/api/v1/auth/profile', { method: 'POST', token: 'customer-token', body: { name: 'Cara', role: 'rider' } });
  assert.equal(conflict.status, 409);
  assert.deepEqual(claims, []);
  assert.equal(docs.get('users/u-customer').role, 'customer');

  const again = await call('/api/v1/auth/profile', { method: 'POST', token: 'customer-token', body: { name: 'Renamed', role: 'customer' } });
  assert.equal(again.status, 200);
  assert.equal(again.json.user.name, 'Cara Diner');
  assert.deepEqual(docs.get('users/u-customer'), customerProfile);
  assert.deepEqual(claims, [['u-customer', { role: 'customer' }]]);
});

test('a role claim that differs from the requested role is 409 even without a profile document', async t => {
  stubVerifier(t);
  const { claims } = stubFirebase(t);
  const call = await start(t);
  const response = await call('/api/v1/auth/profile', { method: 'POST', token: 'claim-only-token', body: { name: 'Rida', role: 'customer' } });
  assert.equal(response.status, 409);
  assert.deepEqual(claims, []);
});

test('POST /auth/profile validates the body and needs a token', async t => {
  stubVerifier(t);
  const { docs } = stubFirebase(t);
  const call = await start(t);
  for (const body of [{ role: 'customer' }, { name: 'X', role: 'customer' }, { name: 'Valid Name', role: 'admin' }, { name: 'Valid Name' }]) {
    const response = await call('/api/v1/auth/profile', { method: 'POST', token: 'new-token', body });
    assert.equal(response.status, 400);
  }
  assert.equal(docs.size, 0);
  assert.equal((await call('/api/v1/auth/profile', { method: 'POST', body: { name: 'Valid Name', role: 'customer' } })).status, 401);
});

test('the custom JWT endpoints are gone', async t => {
  const call = await start(t);
  for (const path of ['login', 'register', 'refresh']) {
    assert.equal((await call(`/api/v1/auth/${path}`, { method: 'POST', body: { email: 'a@b.co', password: 'secret1' } })).status, 404);
  }
});

const legacyRequests = [
  ['GET', '/api/v1/restaurants'],
  ['GET', '/api/v1/restaurants/1'],
  ['GET', '/api/v1/restaurants/1/menu'],
  ['GET', '/api/v1/menu-items/1'],
  ['GET', '/api/v1/cuisines'],
  ['GET', '/api/v1/tags'],
  ['GET', '/api/v1/addresses'],
  ['GET', '/api/v1/orders'],
  ['GET', '/api/v1/partner/dashboard'],
  ['GET', '/api/v1/rider/status'],
  ['GET', '/api/v1/maps/orders/1'],
  ['POST', '/api/v1/ai/chat'],
  ['POST', '/api/ai/chat'],
];

test('every legacy router returns 401 UNAUTHENTICATED without a Firebase token', async t => {
  const call = await start(t);
  for (const [method, path] of legacyRequests) {
    const response = await call(path, { method, body: method === 'POST' ? { prompt: 'hi', menu: [] } : undefined });
    assert.equal(response.status, 401, `${method} ${path}`);
    assert.equal(response.json.code, 'UNAUTHENTICATED', `${method} ${path}`);
    const forged = await call(path, { method, token: 'garbage', body: method === 'POST' ? { prompt: 'hi', menu: [] } : undefined });
    assert.equal(forged.status, 401, `${method} ${path} with an invalid token`);
  }
});

test('CORS allows only the configured origins and leaves non-browser calls alone', async t => {
  const call = await start(t);
  const allowed = await call('/', { headers: { Origin: 'http://localhost:8082' } });
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:8082');
  const blocked = await call('/', { headers: { Origin: 'https://evil.example' } });
  assert.equal(blocked.status, 200);
  assert.equal(blocked.headers.get('access-control-allow-origin'), null);
  const server = await call('/');
  assert.equal(server.status, 200);
  assert.equal(server.headers.get('access-control-allow-origin'), null);
  const preflight = await call('/api/v1/auth/me', {
    method: 'OPTIONS',
    headers: { Origin: 'http://localhost:19006', 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' },
  });
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'http://localhost:19006');
});
