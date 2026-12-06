const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const emulators = Boolean(authHost && process.env.FIRESTORE_EMULATOR_HOST);

// Runs against the Auth + Firestore emulators only (never the cloud):
//   npx firebase emulators:exec --only auth,firestore --project foodmind-d01fc "node --test apps/api/test/auth.emulator.test.js"
test('Firebase Auth emulator: profile creation, /auth/me and the role claim after a token refresh', { skip: !emulators && 'Auth/Firestore emulators are not configured' }, async t => {
  const app = require('../src/app');
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;

  const emulator = async (path, body, contentType = 'application/json') => {
    const response = await fetch(`http://${authHost}/${path}?key=fake-api-key`, {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body: contentType === 'application/json' ? JSON.stringify(body) : new URLSearchParams(body).toString(),
    });
    assert.equal(response.status, 200, `${path} failed`);
    return response.json();
  };
  const call = async (path, { token, method = 'GET', body } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, json: await response.json() };
  };
  const claimsOf = idToken => JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString());

  const email = `emulator-${Date.now()}@foodmind.test`;
  const signUp = await emulator('identitytoolkit.googleapis.com/v1/accounts:signUp', { email, password: 'DemoPass123!', returnSecureToken: true });

  const before = await call('/auth/me', { token: signUp.idToken });
  assert.equal(before.status, 404);
  assert.equal(before.json.code, 'PROFILE_REQUIRED');
  assert.equal((await call('/auth/me')).status, 401);
  assert.equal((await call('/auth/me', { token: 'not-a-token' })).status, 401);

  const created = await call('/auth/profile', { method: 'POST', token: signUp.idToken, body: { name: 'Emulator Diner', phone: '0300', role: 'customer' } });
  assert.equal(created.status, 201);
  assert.equal(created.json.user.id, signUp.localId);
  assert.equal(created.json.user.role, 'customer');
  assert.equal(created.json.user.approvalStatus, 'approved');

  // The old token has no claim yet; the API still answers from the profile document.
  assert.equal(claimsOf(signUp.idToken).role, undefined);
  const refreshed = await emulator('securetoken.googleapis.com/v1/token', { grant_type: 'refresh_token', refresh_token: signUp.refreshToken }, 'application/x-www-form-urlencoded');
  assert.equal(claimsOf(refreshed.id_token).role, 'customer');

  const me = await call('/auth/me', { token: refreshed.id_token });
  assert.equal(me.status, 200);
  assert.deepEqual(me.json.user, {
    id: signUp.localId, name: 'Emulator Diner', email, role: 'customer', phone: '0300', avatarUrl: null, approvalStatus: 'approved',
  });

  const again = await call('/auth/profile', { method: 'POST', token: refreshed.id_token, body: { name: 'Emulator Diner', role: 'customer' } });
  assert.equal(again.status, 200);
  const change = await call('/auth/profile', { method: 'POST', token: refreshed.id_token, body: { name: 'Emulator Diner', role: 'rider' } });
  assert.equal(change.status, 409);

  const wrongRole = await call('/partner/dashboard', { token: refreshed.id_token });
  assert.equal(wrongRole.status, 403);
});
